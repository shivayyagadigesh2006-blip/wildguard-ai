from __future__ import annotations

import base64
import binascii
import json
import math
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote

BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BACKEND_DIR.parent
ROOT_DIR = (
    PROJECT_ROOT
    if (PROJECT_ROOT / "backend").is_dir() and (PROJECT_ROOT / "src").is_dir()
    else BACKEND_DIR
)
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import requests
from dotenv import load_dotenv
from flask import Flask, Response, jsonify, request, send_from_directory
from flask_cors import CORS

if __package__:
    from .detector import AnimalModelDetector, ModelNotConfiguredError
    from .gemini_service import GeminiAnimalDetailsService, GeminiServiceError
    from .mongodb_service import MongoDBService, MongoDBServiceError
else:
    from detector import AnimalModelDetector, ModelNotConfiguredError
    from gemini_service import GeminiAnimalDetailsService, GeminiServiceError
    from mongodb_service import MongoDBService, MongoDBServiceError

DIST_DIR = ROOT_DIR / "dist"

ATLAS_GUILD_TAXON_IDS: dict[str, int] = {
    "all": 1,
    "mammals": 40151,
    "birds": 3,
    "reptiles": 26036,
    "amphibians": 20978,
    "marine": 47178,
    "insects": 47158,
    "arachnids": 47119,
    "molluscs": 47115,
}


def resolve_atlas_taxon_id(guild: str | None) -> int:
    if not guild:
        return 1
    return ATLAS_GUILD_TAXON_IDS.get(guild.strip().lower(), 1)


def _to_title_case(value: str) -> str:
    return " ".join(
        word[:1].upper() + word[1:].lower()
        for word in value.strip().split()
        if word
    )


def normalize_atlas_taxa_response(raw_results: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_results, list):
        return []

    seen: set[int] = set()
    entries: list[dict[str, Any]] = []
    for item in raw_results:
        if not isinstance(item, dict):
            continue
        taxon_id = item.get("id")
        scientific_name = item.get("name")
        if not isinstance(taxon_id, int) or taxon_id in seen:
            continue
        if not isinstance(scientific_name, str) or not scientific_name.strip():
            continue

        seen.add(taxon_id)
        scientific_name = scientific_name.strip()

        raw_common = item.get("preferred_common_name")
        common_name = (
            _to_title_case(raw_common)
            if isinstance(raw_common, str) and raw_common.strip()
            else scientific_name
        )

        conservation_obj = item.get("conservation_status")
        raw_status = (
            conservation_obj.get("status_name")
            if isinstance(conservation_obj, dict)
            else None
        )
        conservation_status = (
            _to_title_case(raw_status)
            if isinstance(raw_status, str) and raw_status.strip()
            else "Documented Taxon"
        )

        photo_obj = item.get("default_photo")
        photo_url = None
        if isinstance(photo_obj, dict):
            if isinstance(photo_obj.get("medium_url"), str) and photo_obj["medium_url"]:
                photo_url = photo_obj["medium_url"]
            elif isinstance(photo_obj.get("url"), str) and photo_obj["url"]:
                photo_url = photo_obj["url"]

        obs_count = item.get("observations_count")
        wiki_url = item.get("wikipedia_url")
        iconic_name = item.get("iconic_taxon_name")

        entries.append(
            {
                "id": taxon_id,
                "commonName": common_name,
                "scientificName": scientific_name,
                "taxonomicClass": (
                    iconic_name if isinstance(iconic_name, str) and iconic_name else "Animalia"
                ),
                "conservationStatus": conservation_status,
                "observationsCount": (
                    obs_count if isinstance(obs_count, int) and obs_count >= 0 else 0
                ),
                "photoUrl": photo_url,
                "wikipediaUrl": wiki_url if isinstance(wiki_url, str) and wiki_url else None,
            }
        )
    return entries


def _extract_observation_location(raw_location: Any) -> dict[str, Any] | None:
    if raw_location is None:
        return None
    if isinstance(raw_location, str):
        try:
            raw_location = json.loads(raw_location)
        except json.JSONDecodeError as exc:
            raise ValueError("Invalid observation location.") from exc
    if not isinstance(raw_location, dict):
        raise ValueError("Observation location must be an object.")

    latitude = raw_location.get("latitude")
    longitude = raw_location.get("longitude")
    accuracy = raw_location.get("accuracyMeters")
    captured_at = raw_location.get("capturedAt")
    if (
        isinstance(latitude, bool)
        or not isinstance(latitude, (int, float))
        or not math.isfinite(latitude)
        or isinstance(longitude, bool)
        or not isinstance(longitude, (int, float))
        or not math.isfinite(longitude)
        or isinstance(accuracy, bool)
        or not isinstance(accuracy, (int, float))
        or not math.isfinite(accuracy)
    ):
        raise ValueError("Observation location contains invalid coordinates.")
    if not -90 <= latitude <= 90 or not -180 <= longitude <= 180 or accuracy < 0:
        raise ValueError("Observation location is outside valid coordinate ranges.")
    if not isinstance(captured_at, str) or not captured_at.strip():
        raise ValueError("Observation location is missing its capture time.")

    return {
        "latitude": float(latitude),
        "longitude": float(longitude),
        "accuracyMeters": float(accuracy),
        "capturedAt": captured_at,
    }


def _extract_image_from_request() -> tuple[bytes, str, str, dict[str, Any] | None]:
    """Extract raw image bytes, mimeType, sourceType, and optional GPS location."""
    if request.files:
        file_storage = request.files.get("image") or request.files.get("file")
        if file_storage is None:
            raise ValueError("Multipart upload must include an 'image' or 'file' field.")
        image_bytes = file_storage.read()
        if not image_bytes:
            raise ValueError("Uploaded image file is empty.")
        mime_type = file_storage.mimetype or "image/jpeg"
        source_type = request.form.get("sourceType", "upload")
        location = _extract_observation_location(request.form.get("location"))
        return image_bytes, mime_type, source_type, location

    payload = request.get_json(silent=True) or {}
    image_base64 = payload.get("imageBase64")
    if not isinstance(image_base64, str) or not image_base64.strip():
        raise ValueError(
            "A live camera frame or uploaded wildlife image is required for detection."
        )

    mime_type = payload.get("mimeType")
    if not isinstance(mime_type, str) or not mime_type.strip():
        mime_type = "image/jpeg"

    if "," in image_base64:
        header, encoded = image_base64.split(",", 1)
        if "image/" in header and ";" in header:
            extracted_mime = header.split(":", 1)[-1].split(";", 1)[0].strip()
            if extracted_mime:
                mime_type = extracted_mime
    else:
        encoded = image_base64

    try:
        image_bytes = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("Invalid base64 image payload.") from exc

    if not image_bytes:
        raise ValueError("Decoded image payload is empty.")

    source_type = payload.get("sourceType")
    if not isinstance(source_type, str) or not source_type.strip():
        source_type = "upload"

    location = _extract_observation_location(payload.get("location"))
    return image_bytes, mime_type, source_type, location


def create_app(
    detector: AnimalModelDetector | None = None,
    gemini_service: GeminiAnimalDetailsService | None = None,
    mongo_service: MongoDBService | None = None,
    load_env: bool = True,
) -> Flask:
    if load_env:
        load_dotenv(ROOT_DIR / ".env")
        load_dotenv(ROOT_DIR / ".env.local", override=True)

    app = Flask(__name__, static_folder=None)
    app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024  # 16 MB upload guard
    CORS(app, resources={r"/api/*": {"origins": "*"}})

    active_detector = detector or AnimalModelDetector()
    active_gemini = gemini_service or GeminiAnimalDetailsService()
    active_mongo = mongo_service or MongoDBService.from_environment()

    def add_persistence_result(
        response_data: dict[str, Any],
        *,
        image_bytes: bytes,
        mime_type: str,
        source_type: str,
        detected_at: str,
        location: dict[str, Any] | None,
    ) -> dict[str, Any]:
        detection = response_data["detection"]
        if not detection.get("animalDetected"):
            return {
                **response_data,
                "persistence": {
                    "configured": active_mongo.is_configured,
                    "saved": False,
                    "reason": "no_animal_detected",
                },
            }
        if not active_mongo.is_configured:
            return {
                **response_data,
                "persistence": {
                    "configured": False,
                    "saved": False,
                    "message": "MongoDB is not configured; this detection was not saved.",
                },
            }

        try:
            observation_id = active_mongo.persist_detection(
                image_bytes=image_bytes,
                mime_type=mime_type,
                source_type=source_type,
                detected_at=detected_at,
                model_name=response_data.get("modelName", ""),
                gemini_model=response_data.get("geminiModel", ""),
                detection=detection,
                location=location,
            )
        except MongoDBServiceError:
            app.logger.error("MongoDB persistence failed; the detection was not saved.")
            persistence = {
                "configured": True,
                "saved": False,
                "message": "MongoDB could not save this detection; check backend configuration and logs.",
            }
        else:
            persistence = {
                "configured": True,
                "saved": True,
                "observationId": observation_id,
                "imageUrl": f"/api/wildlife/detections/{observation_id}/image",
            }
        return {**response_data, "persistence": persistence}

    @app.get("/api/health")
    def health() -> tuple[Response, int]:
        model_info = active_detector.status()
        return (
            jsonify(
                {
                    "status": "ok",
                    "backend": "flask",
                    "geminiConfigured": active_gemini.is_configured,
                    "geminiModel": active_gemini.model_name,
                    "mongodbConfigured": active_mongo.is_configured,
                    **model_info,
                }
            ),
            200,
        )

    @app.get("/api/wildlife/model-status")
    def model_status() -> tuple[Response, int]:
        return (
            jsonify(
                {
                    **active_detector.status(),
                    "geminiConfigured": active_gemini.is_configured,
                    "geminiModel": active_gemini.model_name,
                }
            ),
            200,
        )

    @app.post("/api/wildlife/model/reload")
    def reload_model() -> tuple[Response, int]:
        status = active_detector.reload()
        return jsonify(status), 200

    @app.post("/api/wildlife/detect")
    def detect_wildlife() -> tuple[Response, int]:
        try:
            image_bytes, mime_type, source_type, location = _extract_image_from_request()
        except ValueError as err:
            return jsonify({"error": str(err)}), 400

        # Stage 1: Animal Detection & Classification via user-provided model
        try:
            model_result = active_detector.detect_bytes(image_bytes)
        except ModelNotConfiguredError as err:
            return jsonify({"error": str(err), "code": "MODEL_NOT_LOADED"}), 503
        except Exception as err:
            return jsonify({"error": f"Animal detection model inference failed: {err}"}), 500

        detected_at = datetime.now(timezone.utc).isoformat()
        model_detections = [
            item
            for item in model_result.all_detections
            if isinstance(item, dict)
            and isinstance(item.get("detectionBox"), dict)
            and (
                item["detectionBox"].get("xmax", 0) > item["detectionBox"].get("xmin", 0)
                and item["detectionBox"].get("ymax", 0) > item["detectionBox"].get("ymin", 0)
            )
        ]

        if (
            not model_detections
            and model_result.animal_detected
            and model_result.detection_box.get("xmax", 0) > model_result.detection_box.get("xmin", 0)
            and model_result.detection_box.get("ymax", 0) > model_result.detection_box.get("ymin", 0)
        ):
            model_detections = [
                {
                    "label": model_result.common_name,
                    "rawLabel": model_result.raw_label or model_result.common_name,
                    "confidence": model_result.confidence,
                    "detectionBox": model_result.detection_box,
                    "category": model_result.category,
                }
            ]

        if not model_detections and model_result.model_name.startswith("YOLO ("):
            empty_detection = {
                "animalDetected": False,
                "commonName": "No animal detected",
                "animals": [],
                "scientificName": "",
                "category": "other",
                "confidence": 0.0,
                "detectionBox": {"ymin": 0, "xmin": 0, "ymax": 0, "xmax": 0},
                "observedActivity": "",
                "iucnStatus": "",
                "habitatBiome": "",
                "primaryBehaviorSummary": "",
                "behaviorKeyPoints": [],
                "ecologicalKnowledgePoints": [],
                "acousticAndMovementSignals": "",
                "conservationInsight": "",
            }
            response_data = {
                "source": model_result.model_name,
                "modelName": model_result.model_name,
                "geminiModel": active_gemini.model_name,
                "detectedAt": detected_at,
                "detection": empty_detection,
            }
            return jsonify(
                add_persistence_result(
                    response_data,
                    image_bytes=image_bytes,
                    mime_type=mime_type,
                    source_type=source_type,
                    detected_at=detected_at,
                    location=location,
                )
            ), 200

        if not active_gemini.is_configured:
            return (
                jsonify(
                    {
                        "error": (
                            "GEMINI_API_KEY is not configured in the backend environment. "
                            "For Cloud Run, set it in Variables & Secrets and deploy a new "
                            "revision. Gemini vision detection and animal details are "
                            "unavailable until a valid key is configured."
                        ),
                        "code": "GEMINI_NOT_CONFIGURED",
                        "modelDetection": model_result.to_dict(),
                    }
                ),
                503,
            )

        if not model_detections:
            try:
                animals = active_gemini.detect_animals(image_bytes, mime_type)
            except GeminiServiceError as err:
                return jsonify({"error": err.message}), err.status

            if not animals:
                empty_detection = {
                    "animalDetected": False,
                    "commonName": "No animal detected",
                    "animals": [],
                    "scientificName": "",
                    "category": "other",
                    "confidence": 0.0,
                    "detectionBox": {"ymin": 0, "xmin": 0, "ymax": 0, "xmax": 0},
                    "observedActivity": "",
                    "iucnStatus": "",
                    "habitatBiome": "",
                    "primaryBehaviorSummary": "",
                    "behaviorKeyPoints": [],
                    "ecologicalKnowledgePoints": [],
                    "acousticAndMovementSignals": "",
                    "conservationInsight": "",
                }
            else:
                empty_detection = {
                    "animalDetected": True,
                    **animals[0],
                    "animals": animals,
                }

            response_data = {
                "source": f"{model_result.model_name} + {active_gemini.model_name} vision",
                "modelName": model_result.model_name,
                "geminiModel": active_gemini.model_name,
                "detectedAt": detected_at,
                "detection": empty_detection,
            }
            return jsonify(
                add_persistence_result(
                    response_data,
                    image_bytes=image_bytes,
                    mime_type=mime_type,
                    source_type=source_type,
                    detected_at=detected_at,
                    location=location,
                )
            ), 200

        # Object-detection models provide per-animal boxes; Gemini enriches each box.
        try:
            animal_details = active_gemini.fetch_animals_details(
                detections=model_detections,
                image_bytes=image_bytes,
                mime_type=mime_type,
            )
        except GeminiServiceError as err:
            return jsonify({"error": err.message}), err.status

        animals = [
            {
                **details,
                "commonName": details.get("commonName") or model_detection["label"],
                "confidence": round(float(model_detection.get("confidence", 0.0)), 1),
                "detectionBox": model_detection["detectionBox"],
                "modelLabel": model_detection.get("rawLabel") or model_detection["label"],
            }
            for model_detection, details in zip(model_detections, animal_details)
        ]
        primary_animal = animals[0]
        combined_detection = {
            "animalDetected": True,
            **primary_animal,
            "animals": animals,
            "allDetections": model_result.all_detections,
        }

        response_data = {
            "source": f"{model_result.model_name} + {active_gemini.model_name}",
            "modelName": model_result.model_name,
            "geminiModel": active_gemini.model_name,
            "detectedAt": detected_at,
            "detection": combined_detection,
        }
        return jsonify(
            add_persistence_result(
                response_data,
                image_bytes=image_bytes,
                mime_type=mime_type,
                source_type=source_type,
                detected_at=detected_at,
                location=location,
            )
        ), 200

    @app.get("/api/wildlife/detections")
    def list_wildlife_detections() -> tuple[Response, int]:
        if not active_mongo.is_configured:
            return jsonify({"error": "MongoDB is not configured."}), 503

        try:
            limit = int(request.args.get("limit", "100"))
        except ValueError:
            return jsonify({"error": "Detection page size must be an integer."}), 400
        cursor = request.args.get("cursor")
        try:
            detections, next_cursor = active_mongo.list_detections(
                limit=limit,
                cursor=cursor,
            )
        except ValueError as err:
            return jsonify({"error": str(err)}), 400
        except MongoDBServiceError:
            app.logger.error("MongoDB could not load detection history.")
            return jsonify({"error": "MongoDB could not load detection history."}), 503

        return jsonify({"detections": detections, "nextCursor": next_cursor}), 200

    @app.get("/api/wildlife/detections/<detection_id>/image")
    def get_wildlife_detection_image(detection_id: str) -> tuple[Response, int]:
        if not active_mongo.is_configured:
            return jsonify({"error": "MongoDB is not configured."}), 503
        try:
            image = active_mongo.get_detection_image(detection_id)
        except MongoDBServiceError:
            app.logger.error("MongoDB could not load a detection image.")
            return jsonify({"error": "MongoDB could not load the detection image."}), 503
        if image is None:
            return jsonify({"error": "Detection image was not found."}), 404

        image_bytes, mime_type = image
        if mime_type not in {"image/jpeg", "image/png", "image/webp"}:
            mime_type = "application/octet-stream"
        response = Response(
            image_bytes,
            mimetype=mime_type,
            headers={
                "Cache-Control": "public, max-age=3600",
                "X-Content-Type-Options": "nosniff",
            },
        )
        return response, 200

    @app.get("/api/species/atlas")
    def species_atlas() -> tuple[Response, int]:
        try:
            q = (request.args.get("q") or "").strip()
            guild = (request.args.get("guild") or "all").strip()
            try:
                page_num = max(1, int(request.args.get("page") or "1"))
            except ValueError:
                page_num = 1
            taxon_id = resolve_atlas_taxon_id(guild)

            if q:
                url = (
                    f"https://api.inaturalist.org/v1/taxa/autocomplete"
                    f"?q={quote(q)}&taxon_id={taxon_id}&per_page=24&locale=en"
                )
            else:
                url = (
                    f"https://api.inaturalist.org/v1/taxa"
                    f"?taxon_id={taxon_id}&rank=species&per_page=24&page={page_num}"
                    f"&order=desc&order_by=observations_count&locale=en"
                )

            upstream = requests.get(
                url,
                headers={"Accept": "application/json", "User-Agent": "WildGuardAI/1.0"},
                timeout=15,
            )
            if not upstream.ok:
                return (
                    jsonify({"error": f"Global species atlas returned status {upstream.status_code}."}),
                    502,
                )

            payload = upstream.json()
            species = normalize_atlas_taxa_response(payload.get("results", []))
            total_results = payload.get("total_results")
            return (
                jsonify(
                    {
                        "species": species,
                        "page": page_num,
                        "totalResults": total_results if isinstance(total_results, int) else len(species),
                    }
                ),
                200,
            )
        except Exception as exc:
            return jsonify({"error": str(exc) or "Unable to reach global species atlas."}), 502

    @app.get("/api/species/detail")
    def species_detail() -> tuple[Response, int]:
        try:
            name = (request.args.get("name") or "").strip()
            if not name:
                return jsonify({"error": "Species name is required."}), 400

            slug = quote("_".join(name.split()))
            wiki_url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{slug}"
            upstream = requests.get(
                wiki_url,
                headers={
                    "Accept": "application/json",
                    "User-Agent": "WildGuardAI/1.0 (Conservation Observatory)",
                },
                timeout=15,
            )
            if not upstream.ok:
                return (
                    jsonify({"error": "Detailed field monograph is not available for this species yet."}),
                    404,
                )

            data = upstream.json()
            thumb = data.get("thumbnail") or {}
            desktop = (data.get("content_urls") or {}).get("desktop") or {}
            return (
                jsonify(
                    {
                        "title": data.get("title") or name,
                        "description": data.get("description") or "Wildlife species",
                        "extract": data.get("extract") or "No field summary available.",
                        "thumbnailUrl": thumb.get("source"),
                        "articleUrl": desktop.get("page"),
                    }
                ),
                200,
            )
        except Exception as exc:
            return jsonify({"error": str(exc) or "Failed to load species monograph."}), 502

    # Serve built Vite production assets if dist/ exists
    @app.route("/", defaults={"req_path": ""})
    @app.route("/<path:req_path>")
    def serve_frontend(req_path: str) -> Any:
        if req_path.startswith("api/"):
            return jsonify({"error": "API route not found."}), 404
        if DIST_DIR.exists():
            candidate = DIST_DIR / req_path
            if req_path and candidate.is_file():
                return send_from_directory(DIST_DIR, req_path)
            index_file = DIST_DIR / "index.html"
            if index_file.exists():
                return send_from_directory(DIST_DIR, "index.html")
        return (
            jsonify(
                {
                    "message": "WildGuard AI Python Flask backend is running.",
                    "frontendDevHint": "Run 'npm run dev' for the Vite frontend (proxied to this Flask server), or run 'npm run build' to serve dist/ directly from Flask.",
                }
            ),
            200,
        )

    return app


def main() -> None:
    app = create_app()
    host = os.getenv("FLASK_HOST", "0.0.0.0")
    port = int(os.getenv("FLASK_PORT", "5000"))
    debug = os.getenv("FLASK_DEBUG", "false").strip().lower() in {"1", "true", "yes"}
    print(f"WildGuard AI Flask backend running at http://localhost:{port}")
    app.run(host=host, port=port, debug=debug)


if __name__ == "__main__":
    main()

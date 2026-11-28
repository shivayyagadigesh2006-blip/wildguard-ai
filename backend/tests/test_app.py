from __future__ import annotations

import base64
import io
import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from PIL import Image

from backend.app import create_app, normalize_atlas_taxa_response, resolve_atlas_taxon_id
from backend.detector import (
    AnimalModelDetector,
    DetectionOutput,
    ModelNotConfiguredError,
    clamp_box_to_thousand,
    format_class_label,
    infer_species_category,
    parse_confidence_threshold,
)
from backend.gemini_service import GeminiAnimalDetailsService, GeminiServiceError
from backend.mongodb_service import MongoDBService
from backend.seed_mongodb import load_catalog_records


def make_test_jpeg_base64() -> str:
    img = Image.new("RGB", (200, 100), color=(34, 90, 48))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    encoded = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{encoded}"


class FakeDetector(AnimalModelDetector):
    def __init__(self, result: DetectionOutput | None = None, loaded: bool = True) -> None:
        self._fake_result = result
        self._fake_loaded = loaded
        self.models_dir = Path("backend/models")
        self.custom_module_path = Path("backend/custom_model.py")
        self.confidence_threshold = 0.35
        self.input_size = 224
        self.requested_type = "custom"
        self.configured_model_path = Path("backend/models/fake.pt") if loaded else None
        self.labels_path = None
        self.labels = {0: "bengal_tiger"}
        self._model = object() if loaded else None
        self._loaded_type = "yolo" if loaded else None
        self._load_error = None

    @property
    def is_loaded(self) -> bool:
        return self._fake_loaded

    def detect_bytes(self, image_bytes: bytes) -> DetectionOutput:
        if not self._fake_loaded:
            raise ModelNotConfiguredError("No animal model loaded yet.")
        assert len(image_bytes) > 0
        assert self._fake_result is not None
        return self._fake_result


class FakeGeminiService(GeminiAnimalDetailsService):
    def __init__(self, configured: bool = True, details: dict[str, Any] | None = None) -> None:
        self.api_key = "test-key" if configured else ""
        self.model_name = "gemini-3.5-flash-lite"
        self.send_frame_for_behavior = True
        self._client = object() if configured else None
        self._details = details or {
            "commonName": "Bengal Tiger",
            "scientificName": "Panthera tigris tigris",
            "category": "carnivore",
            "observedActivity": "Territorial Patrol",
            "iucnStatus": "Endangered",
            "habitatBiome": "Tropical Moist Broadleaf Forest",
            "primaryBehaviorSummary": "Alert solitary carnivore moving across forest trail.",
            "behaviorKeyPoints": [
                "Stealthy crepuscular patrol posture",
                "Visual scanning along corridor edge",
                "Scent-marking territorial boundary",
            ],
            "ecologicalKnowledgePoints": [
                "Apex predator regulating ungulate populations",
                "Requires connected forest corridors",
                "Solitary home ranges spanning dense cover",
            ],
            "acousticAndMovementSignals": "Low-frequency territorial roars and silent padded stride.",
            "conservationInsight": "Protect corridor connectivity and prevent poaching.",
        }

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key)

    def fetch_animal_details(
        self,
        detected_label: str,
        confidence: float,
        fallback_category: str = "other",
        image_bytes: bytes | None = None,
        mime_type: str = "image/jpeg",
    ) -> dict[str, Any]:
        if not self.is_configured:
            raise GeminiServiceError(503, "GEMINI_API_KEY missing")
        return self._details

    def fetch_animals_details(
        self,
        detections: list[dict[str, Any]],
        image_bytes: bytes | None = None,
        mime_type: str = "image/jpeg",
    ) -> list[dict[str, Any]]:
        if not self.is_configured:
            raise GeminiServiceError(503, "GEMINI_API_KEY missing")
        return [
            {
                **self._details,
                "commonName": detection.get("label", self._details["commonName"]),
            }
            for detection in detections
        ]

    def detect_animals(
        self,
        image_bytes: bytes,
        mime_type: str = "image/jpeg",
    ) -> list[dict[str, Any]]:
        if not self.is_configured:
            raise GeminiServiceError(503, "GEMINI_API_KEY missing")
        return [
            {
                **self._details,
                "commonName": "Asian Elephant",
                "confidence": 92.4,
                "detectionBox": {"ymin": 100, "xmin": 50, "ymax": 700, "xmax": 480},
                "modelLabel": "Asian Elephant",
            },
            {
                **self._details,
                "commonName": "Bengal Tiger",
                "confidence": 88.7,
                "detectionBox": {"ymin": 210, "xmin": 510, "ymax": 900, "xmax": 970},
                "modelLabel": "Bengal Tiger",
            },
        ]


class FakeMongoService(MongoDBService):
    def __init__(self, configured: bool = False) -> None:
        super().__init__(uri="mongodb://test" if configured else None)
        self.saved_detections: list[dict[str, Any]] = []
        self.detection_page: tuple[list[dict[str, Any]], str | None] = ([], None)
        self.detection_image: tuple[bytes, str] | None = None

    def persist_detection(
        self,
        *,
        image_bytes: bytes,
        mime_type: str,
        source_type: str,
        detected_at: str,
        model_name: str,
        gemini_model: str,
        detection: dict[str, Any],
        location: dict[str, Any] | None,
    ) -> str:
        self.saved_detections.append(
            {
                "image_bytes": image_bytes,
                "mime_type": mime_type,
                "source_type": source_type,
                "detected_at": detected_at,
                "model_name": model_name,
                "gemini_model": gemini_model,
                "detection": detection,
                "location": location,
            }
        )
        return "mongodb-observation-id"

    def list_detections(
        self,
        *,
        limit: int,
        cursor: str | None = None,
    ) -> tuple[list[dict[str, Any]], str | None]:
        return self.detection_page

    def get_detection_image(self, detection_id: str) -> tuple[bytes, str] | None:
        return self.detection_image


def create_test_app(
    *,
    detector: AnimalModelDetector,
    gemini_service: GeminiAnimalDetailsService,
    mongo_service: MongoDBService | None = None,
):
    return create_app(
        detector=detector,
        gemini_service=gemini_service,
        mongo_service=mongo_service or FakeMongoService(),
        load_env=False,
    )


def test_detector_helpers() -> None:
    assert parse_confidence_threshold("0.45") == pytest.approx(0.45)
    assert parse_confidence_threshold("65") == pytest.approx(0.65)
    assert format_class_label("bengal_tiger") == "Bengal Tiger"
    assert infer_species_category("great_hornbill") == "avian"
    assert infer_species_category("bengal_tiger") == "carnivore"
    assert infer_species_category("asian_elephant") == "herbivore"
    assert clamp_box_to_thousand(20, 10, 180, 90, 200, 100) == {
        "ymin": 100,
        "xmin": 100,
        "ymax": 900,
        "xmax": 900,
    }


def test_catalog_seed_records_have_distinct_species_and_story_types() -> None:
    records = load_catalog_records(
        {
            "species": [{"id": "species-1"}],
            "stories": [{"id": "story-1"}],
        }
    )

    assert [record["recordType"] for record in records] == ["species", "story"]


def test_catalog_seed_rejects_missing_collection() -> None:
    with pytest.raises(ValueError, match="stories"):
        load_catalog_records({"species": []})


def test_gemini_batch_details_preserve_detection_order(monkeypatch: pytest.MonkeyPatch) -> None:
    service = GeminiAnimalDetailsService(api_key="test-key", send_frame_for_behavior=False)

    def fake_generate(
        contents: Any,
        max_attempts: int = 3,
        response_schema: Any = None,
    ) -> str:
        return json.dumps(
            {
                "animals": [
                    {"detectionIndex": 2, "commonName": "Asian Elephant"},
                    {"detectionIndex": 1, "commonName": "Bengal Tiger"},
                ]
            }
        )

    monkeypatch.setattr(service, "_generate_with_retry", fake_generate)
    details = service.fetch_animals_details(
        [
            {"label": "Bengal Tiger", "confidence": 95.0},
            {"label": "Asian Elephant", "confidence": 88.0},
        ]
    )

    assert [animal["commonName"] for animal in details] == ["Bengal Tiger", "Asian Elephant"]


def test_gemini_requests_use_interactions_api_without_storage() -> None:
    service = GeminiAnimalDetailsService(api_key="test-key", send_frame_for_behavior=False)
    captured_request: dict[str, Any] = {}

    class FakeInteractions:
        def create(self, **request: Any) -> Any:
            captured_request.update(request)
            return SimpleNamespace(output_text='{"result":"ok"}')

    service._client = SimpleNamespace(interactions=FakeInteractions())
    response_text = service._generate_with_retry("test prompt")

    assert response_text == '{"result":"ok"}'
    assert captured_request["model"] == "gemini-3.5-flash-lite"
    assert captured_request["store"] is False
    assert captured_request["generation_config"] == {"thinking_level": "minimal"}
    schema = captured_request["response_format"]["schema"]
    assert schema["type"] == "object"
    assert schema["properties"]["commonName"]["type"] == "string"


def test_gemini_vision_detection_parses_multiple_animals(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    service = GeminiAnimalDetailsService(api_key="test-key", send_frame_for_behavior=False)

    def fake_generate(
        contents: Any,
        max_attempts: int = 3,
        response_schema: Any = None,
    ) -> str:
        return json.dumps(
            {
                "animals": [
                    {
                        "commonName": "Elephant",
                        "confidence": 91.3,
                        "detectionBox": {"ymin": 50, "xmin": 60, "ymax": 700, "xmax": 470},
                    },
                    {
                        "commonName": "Tiger",
                        "confidence": 84.9,
                        "detectionBox": {"ymin": 200, "xmin": 500, "ymax": 900, "xmax": 990},
                    },
                ]
            }
        )

    monkeypatch.setattr(service, "_generate_with_retry", fake_generate)
    animals = service.detect_animals(b"test-image")

    assert [animal["commonName"] for animal in animals] == ["Elephant", "Tiger"]
    assert animals[0]["detectionBox"]["xmin"] == 60
    assert animals[1]["confidence"] == pytest.approx(84.9)


def test_health_and_model_status() -> None:
    detector = FakeDetector(loaded=False)
    gemini = FakeGeminiService(configured=True)
    app = create_test_app(detector=detector, gemini_service=gemini)
    client = app.test_client()

    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.get_json()
    assert data["status"] == "ok"
    assert data["backend"] == "flask"
    assert data["modelLoaded"] is False
    assert data["geminiConfigured"] is True
    assert data["mongodbConfigured"] is False


def test_detect_returns_503_when_no_model_loaded() -> None:
    detector = FakeDetector(loaded=False)
    gemini = FakeGeminiService(configured=True)
    app = create_test_app(detector=detector, gemini_service=gemini)
    client = app.test_client()

    res = client.post(
        "/api/wildlife/detect",
        json={"imageBase64": make_test_jpeg_base64(), "mimeType": "image/jpeg", "sourceType": "upload"},
    )
    assert res.status_code == 503
    data = res.get_json()
    assert data["code"] == "MODEL_NOT_LOADED"


def test_detect_combines_model_output_and_gemini_details() -> None:
    detector = FakeDetector(
        loaded=True,
        result=DetectionOutput(
            animal_detected=True,
            common_name="Bengal Tiger",
            confidence=95.4,
            detection_box={"ymin": 120, "xmin": 200, "ymax": 860, "xmax": 790},
            category="carnivore",
            model_name="YOLO (wildlife.pt)",
            raw_label="bengal_tiger",
        ),
    )
    gemini = FakeGeminiService(configured=True)
    app = create_test_app(detector=detector, gemini_service=gemini)
    client = app.test_client()

    res = client.post(
        "/api/wildlife/detect",
        json={"imageBase64": make_test_jpeg_base64(), "mimeType": "image/jpeg", "sourceType": "camera"},
    )
    assert res.status_code == 200
    body = res.get_json()
    assert "YOLO (wildlife.pt)" in body["source"]
    assert body["detection"]["animalDetected"] is True
    assert body["detection"]["commonName"] == "Bengal Tiger"
    assert body["detection"]["scientificName"] == "Panthera tigris tigris"
    assert body["detection"]["confidence"] == 95.4
    assert body["detection"]["detectionBox"] == {"ymin": 120, "xmin": 200, "ymax": 860, "xmax": 790}
    assert len(body["detection"]["behaviorKeyPoints"]) == 3


def test_detect_persists_detection_image_and_fresh_gps_location() -> None:
    detector = FakeDetector(
        result=DetectionOutput(
            animal_detected=True,
            common_name="Bengal Tiger",
            confidence=95.4,
            detection_box={"ymin": 120, "xmin": 200, "ymax": 860, "xmax": 790},
            category="carnivore",
            model_name="YOLO (wildlife.pt)",
            raw_label="bengal_tiger",
        )
    )
    mongo = FakeMongoService(configured=True)
    app = create_test_app(
        detector=detector,
        gemini_service=FakeGeminiService(),
        mongo_service=mongo,
    )
    location = {
        "latitude": 11.25,
        "longitude": 76.62,
        "accuracyMeters": 15.0,
        "capturedAt": "2026-01-02T03:04:05.000Z",
    }

    response = app.test_client().post(
        "/api/wildlife/detect",
        json={
            "imageBase64": make_test_jpeg_base64(),
            "mimeType": "image/jpeg",
            "sourceType": "camera",
            "location": location,
        },
    )

    assert response.status_code == 200
    body = response.get_json()
    assert body["persistence"]["saved"] is True
    assert body["persistence"]["observationId"] == "mongodb-observation-id"
    assert len(mongo.saved_detections) == 1
    saved = mongo.saved_detections[0]
    assert saved["source_type"] == "camera"
    assert saved["mime_type"] == "image/jpeg"
    assert saved["image_bytes"]
    assert saved["location"] == location
    assert saved["detection"]["animals"][0]["commonName"] == "Bengal Tiger"


def test_detect_rejects_invalid_gps_coordinates() -> None:
    detector = FakeDetector(result=DetectionOutput(
        animal_detected=False,
        common_name="No animal detected",
        confidence=0.0,
        detection_box={"ymin": 0, "xmin": 0, "ymax": 0, "xmax": 0},
        model_name="YOLO (wildlife.pt)",
    ))
    app = create_test_app(detector=detector, gemini_service=FakeGeminiService())

    response = app.test_client().post(
        "/api/wildlife/detect",
        json={
            "imageBase64": make_test_jpeg_base64(),
            "location": {
                "latitude": 91,
                "longitude": 0,
                "accuracyMeters": 1,
                "capturedAt": "2026-01-02T03:04:05.000Z",
            },
        },
    )

    assert response.status_code == 400
    assert "valid coordinate ranges" in response.get_json()["error"]


def test_public_detection_history_includes_gps_details_and_image_endpoint() -> None:
    mongo = FakeMongoService(configured=True)
    mongo.detection_page = (
        [
            {
                "id": "mongodb-observation-id",
                "detectedAt": "2026-11-29T00:00:00Z",
                "sourceType": "camera",
                "modelName": "YOLO (wildlife.pt)",
                "geminiModel": "gemini-3.5-flash-lite",
                "detection": {"animalDetected": True, "animals": []},
                "location": {
                    "latitude": 11.25,
                    "longitude": 76.62,
                    "accuracyMeters": 15,
                    "capturedAt": "2026-11-29T00:00:00Z",
                },
                "image": {
                    "url": "/api/wildlife/detections/mongodb-observation-id/image",
                    "mimeType": "image/jpeg",
                    "sizeBytes": 12,
                },
            }
        ],
        "next-page-cursor",
    )
    mongo.detection_image = (b"public-image", "image/jpeg")
    app = create_test_app(
        detector=FakeDetector(),
        gemini_service=FakeGeminiService(),
        mongo_service=mongo,
    )
    client = app.test_client()

    history = client.get("/api/wildlife/detections?limit=1")
    assert history.status_code == 200
    body = history.get_json()
    assert body["nextCursor"] == "next-page-cursor"
    assert body["detections"][0]["location"]["latitude"] == 11.25
    assert body["detections"][0]["image"]["url"].endswith("/image")

    image = client.get("/api/wildlife/detections/mongodb-observation-id/image")
    assert image.status_code == 200
    assert image.mimetype == "image/jpeg"
    assert image.data == b"public-image"


def test_detect_returns_details_for_each_bounded_animal() -> None:
    detector = FakeDetector(
        loaded=True,
        result=DetectionOutput(
            animal_detected=True,
            common_name="Bengal Tiger",
            confidence=95.4,
            detection_box={"ymin": 100, "xmin": 50, "ymax": 600, "xmax": 450},
            category="carnivore",
            model_name="YOLO (wildlife.pt)",
            raw_label="bengal_tiger",
            all_detections=[
                {
                    "label": "Bengal Tiger",
                    "rawLabel": "bengal_tiger",
                    "confidence": 95.4,
                    "detectionBox": {"ymin": 100, "xmin": 50, "ymax": 600, "xmax": 450},
                    "category": "carnivore",
                },
                {
                    "label": "Asian Elephant",
                    "rawLabel": "asian_elephant",
                    "confidence": 88.2,
                    "detectionBox": {"ymin": 200, "xmin": 520, "ymax": 900, "xmax": 980},
                    "category": "herbivore",
                },
            ],
        ),
    )
    app = create_test_app(detector=detector, gemini_service=FakeGeminiService())
    client = app.test_client()

    response = client.post(
        "/api/wildlife/detect",
        json={"imageBase64": make_test_jpeg_base64(), "mimeType": "image/jpeg"},
    )

    assert response.status_code == 200
    animals = response.get_json()["detection"]["animals"]
    assert len(animals) == 2
    assert [animal["commonName"] for animal in animals] == ["Bengal Tiger", "Asian Elephant"]
    assert animals[0]["detectionBox"]["xmin"] == 50
    assert animals[1]["detectionBox"]["xmax"] == 980
    assert animals[1]["confidence"] == 88.2


def test_classifier_uses_gemini_vision_to_find_multiple_animals() -> None:
    detector = FakeDetector(
        loaded=True,
        result=DetectionOutput(
            animal_detected=True,
            common_name="Elephant",
            confidence=100.0,
            detection_box={"ymin": 0, "xmin": 0, "ymax": 0, "xmax": 0},
            category="herbivore",
            model_name="PyTorch (classifier.pth)",
            raw_label="elephant",
        ),
    )
    app = create_test_app(detector=detector, gemini_service=FakeGeminiService())
    response = app.test_client().post(
        "/api/wildlife/detect",
        json={"imageBase64": make_test_jpeg_base64(), "mimeType": "image/jpeg"},
    )

    assert response.status_code == 200
    body = response.get_json()
    assert "vision" in body["source"]
    assert [animal["commonName"] for animal in body["detection"]["animals"]] == [
        "Asian Elephant",
        "Bengal Tiger",
    ]


def test_detect_empty_frame_skips_gemini_and_returns_false() -> None:
    detector = FakeDetector(
        loaded=True,
        result=DetectionOutput(
            animal_detected=False,
            common_name="No animal detected",
            confidence=0.0,
            detection_box={"ymin": 0, "xmin": 0, "ymax": 0, "xmax": 0},
            model_name="YOLO (wildlife.pt)",
        ),
    )
    gemini = FakeGeminiService(configured=False)
    app = create_test_app(detector=detector, gemini_service=gemini)
    client = app.test_client()

    res = client.post(
        "/api/wildlife/detect",
        json={"imageBase64": make_test_jpeg_base64(), "mimeType": "image/jpeg"},
    )
    assert res.status_code == 200
    assert res.get_json()["detection"]["animalDetected"] is False


def test_detect_multipart_upload_and_missing_gemini_key() -> None:
    detector = FakeDetector(
        loaded=True,
        result=DetectionOutput(
            animal_detected=True,
            common_name="Great Hornbill",
            confidence=89.1,
            detection_box={"ymin": 100, "xmin": 100, "ymax": 900, "xmax": 900},
            category="avian",
            model_name="ONNX (avian.onnx)",
        ),
    )
    gemini = FakeGeminiService(configured=False)
    app = create_test_app(detector=detector, gemini_service=gemini)
    client = app.test_client()

    img = Image.new("RGB", (64, 64), color=(120, 80, 40))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    buf.seek(0)

    res = client.post(
        "/api/wildlife/detect",
        data={"image": (buf, "hornbill.jpg")},
        content_type="multipart/form-data",
    )
    assert res.status_code == 503
    assert res.get_json()["code"] == "GEMINI_NOT_CONFIGURED"


def test_custom_python_model_hook_end_to_end(tmp_path: Path) -> None:
    custom_file = tmp_path / "custom_model.py"
    custom_file.write_text(
        "def predict(image, labels=None):\n"
        "    return {\n"
        "        'animalDetected': True,\n"
        "        'commonName': 'snow_leopard',\n"
        "        'confidence': 0.912,\n"
        "        'detectionBox': {'ymin': 50, 'xmin': 80, 'ymax': 910, 'xmax': 880},\n"
        "    }\n",
        encoding="utf-8",
    )
    detector = AnimalModelDetector(
        model_type="custom",
        models_dir=tmp_path,
        custom_module_path=custom_file,
    )
    assert detector.is_loaded is True

    img = Image.new("RGB", (100, 100), color=(200, 200, 200))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    out = detector.detect_bytes(buf.getvalue())
    assert out.animal_detected is True
    assert out.common_name == "Snow Leopard"
    assert out.confidence == pytest.approx(91.2, abs=0.1)
    assert out.category == "carnivore"


def test_atlas_helpers() -> None:
    assert resolve_atlas_taxon_id("mammals") == 40151
    assert resolve_atlas_taxon_id("unknown") == 1
    normalized = normalize_atlas_taxa_response(
        [
            {
                "id": 41967,
                "name": "Panthera uncia",
                "preferred_common_name": "snow leopard",
                "iconic_taxon_name": "Mammalia",
                "observations_count": 1420,
                "conservation_status": {"status_name": "vulnerable"},
                "default_photo": {"medium_url": "https://example.org/snow-leopard.jpg"},
                "wikipedia_url": "https://en.wikipedia.org/wiki/Snow_leopard",
            }
        ]
    )
    assert len(normalized) == 1
    assert normalized[0]["commonName"] == "Snow Leopard"
    assert normalized[0]["conservationStatus"] == "Vulnerable"


def test_real_b3_checkpoint_loads_if_present() -> None:
    model_file = Path("backend/models/best_wild_animal_classifier_b3.pth")
    if not model_file.exists():
        pytest.skip("best_wild_animal_classifier_b3.pth not present")
    detector = AnimalModelDetector(model_path=model_file, model_type="pytorch")
    assert detector.is_loaded is True
    assert detector.input_size == 300
    assert len(detector.labels) == 27
    tiger_img = Path("src/assets/images/story_bengal_tiger_1795873720630.jpg")
    if tiger_img.exists():
        out = detector.detect_bytes(tiger_img.read_bytes())
        assert out.animal_detected is True
        assert out.common_name == "Tiger"
        assert out.confidence > 90.0
        assert out.detection_box == {"ymin": 0, "xmin": 0, "ymax": 0, "xmax": 0}

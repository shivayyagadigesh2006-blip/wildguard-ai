from __future__ import annotations

import base64
import json
import os
import re
import time
from typing import Any

from google import genai
from google.genai import types

VALID_CATEGORIES = {"carnivore", "herbivore", "avian", "other"}


class GeminiServiceError(RuntimeError):
    def __init__(self, status: int, message: str, retryable: bool = False) -> None:
        super().__init__(message)
        self.status = status
        self.message = message
        self.retryable = retryable


def parse_gemini_error(exc: Exception) -> GeminiServiceError:
    raw_message = str(exc) or "Failed to retrieve animal details from Gemini."
    status = 500
    message = raw_message
    status_text = ""

    for attr in ("code", "status_code"):
        val = getattr(exc, attr, None)
        if isinstance(val, int) and 400 <= val < 600:
            status = val
            break

    match = re.search(r"\{[\s\S]*\}", raw_message)
    if match:
        try:
            parsed = json.loads(match.group(0))
            inner = parsed.get("error", parsed) if isinstance(parsed, dict) else {}
            if isinstance(inner, dict):
                if isinstance(inner.get("code"), int) and 400 <= inner["code"] < 600:
                    status = inner["code"]
                if isinstance(inner.get("message"), str) and inner["message"].strip():
                    message = inner["message"].strip()
                if isinstance(inner.get("status"), str):
                    status_text = inner["status"].upper()
        except Exception:
            pass

    lower = f"{message} {status_text}".lower()
    retryable = (
        status in {429, 500, 502, 503, 504}
        or any(
            token in lower
            for token in (
                "unavailable",
                "high demand",
                "resource_exhausted",
                "rate limit",
                "overloaded",
            )
        )
    )

    if status == 503 or "high demand" in lower or "unavailable" in lower:
        return GeminiServiceError(
            503,
            "Gemini model is temporarily experiencing high demand. Please retry in a moment.",
            retryable=True,
        )

    if status == 429 or "rate limit" in lower or "resource_exhausted" in lower:
        return GeminiServiceError(
            429,
            "Gemini API rate limit reached momentarily. Please wait a few seconds before retrying.",
            retryable=True,
        )

    if status in {401, 403} or "api key" in lower or "permission" in lower:
        return GeminiServiceError(
            403,
            "Gemini rejected the API key or its project lacks access. Verify GEMINI_API_KEY "
            "in the deployed backend environment (Cloud Run Variables & Secrets), confirm "
            "the key is active and the Gemini API is enabled for its project, then deploy "
            "a new revision.",
            retryable=False,
        )

    return GeminiServiceError(status if 400 <= status < 600 else 500, message, retryable=retryable)


def _normalize_category(value: Any, fallback: str = "other") -> str:
    if isinstance(value, str) and value.strip().lower() in VALID_CATEGORIES:
        return value.strip().lower()
    return fallback if fallback in VALID_CATEGORIES else "other"


class GeminiAnimalDetailsService:
    """Queries the Gemini API for structured wildlife details based on model classification."""

    def __init__(
        self,
        api_key: str | None = None,
        model_name: str | None = None,
        send_frame_for_behavior: bool | None = None,
    ) -> None:
        self.api_key = (api_key if api_key is not None else os.getenv("GEMINI_API_KEY", "")).strip()
        self.model_name = (
            (model_name or os.getenv("GEMINI_MODEL") or "gemini-3.5-flash-lite").strip()
        )
        if send_frame_for_behavior is None:
            env_flag = os.getenv("GEMINI_SEND_FRAME_FOR_BEHAVIOR", "true").strip().lower()
            self.send_frame_for_behavior = env_flag not in {"0", "false", "no"}
        else:
            self.send_frame_for_behavior = send_frame_for_behavior

        self._client = genai.Client(api_key=self.api_key) if self.api_key else None

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key and self._client is not None)

    def _response_schema(self) -> types.Schema:
        return types.Schema(
            type=types.Type.OBJECT,
            properties={
                "commonName": types.Schema(type=types.Type.STRING),
                "scientificName": types.Schema(type=types.Type.STRING),
                "category": types.Schema(type=types.Type.STRING),
                "observedActivity": types.Schema(type=types.Type.STRING),
                "iucnStatus": types.Schema(type=types.Type.STRING),
                "habitatBiome": types.Schema(type=types.Type.STRING),
                "primaryBehaviorSummary": types.Schema(type=types.Type.STRING),
                "behaviorKeyPoints": types.Schema(
                    type=types.Type.ARRAY,
                    items=types.Schema(type=types.Type.STRING),
                ),
                "ecologicalKnowledgePoints": types.Schema(
                    type=types.Type.ARRAY,
                    items=types.Schema(type=types.Type.STRING),
                ),
                "acousticAndMovementSignals": types.Schema(type=types.Type.STRING),
                "conservationInsight": types.Schema(type=types.Type.STRING),
            },
            required=[
                "commonName",
                "scientificName",
                "category",
                "observedActivity",
                "iucnStatus",
                "habitatBiome",
                "primaryBehaviorSummary",
                "behaviorKeyPoints",
                "ecologicalKnowledgePoints",
                "acousticAndMovementSignals",
                "conservationInsight",
            ],
        )

    @staticmethod
    def _to_interactions_json_schema(schema: types.Schema) -> dict[str, Any]:
        def normalize_types(value: Any) -> Any:
            if isinstance(value, dict):
                return {
                    key: (
                        item.lower()
                        if key == "type" and isinstance(item, str)
                        else normalize_types(item)
                    )
                    for key, item in value.items()
                }
            if isinstance(value, list):
                return [normalize_types(item) for item in value]
            return value

        return normalize_types(
            schema.model_dump(mode="json", by_alias=True, exclude_none=True)
        )

    def _generate_with_retry(
        self,
        contents: Any,
        max_attempts: int = 3,
        response_schema: types.Schema | None = None,
    ) -> str:
        if not self._client:
            raise GeminiServiceError(
                503,
                "GEMINI_API_KEY is not configured in the backend environment. Set it in "
                "Cloud Run Variables & Secrets for deployed services, then deploy a new "
                "revision.",
                retryable=False,
            )

        last_err: GeminiServiceError | None = None
        for attempt in range(1, max_attempts + 1):
            try:
                interaction = self._client.interactions.create(
                    model=self.model_name,
                    input=contents,
                    generation_config={"thinking_level": "minimal"},
                    system_instruction=(
                        "You are WildGuard AI, a wildlife ethology and conservation knowledge assistant. "
                        "Provide careful, evidence-based visual observations and wildlife information. "
                        "Do not invent animals, behaviors, or conservation facts."
                    ),
                    response_format={
                        "type": "text",
                        "mime_type": "application/json",
                        "schema": self._to_interactions_json_schema(
                            response_schema or self._response_schema()
                        ),
                    },
                    store=False,
                )
                text = (interaction.output_text or "").strip()
                if not text:
                    raise GeminiServiceError(502, "Gemini returned an empty response.", retryable=True)
                return text
            except GeminiServiceError as svc_err:
                last_err = svc_err
                if not svc_err.retryable or attempt == max_attempts:
                    raise
            except Exception as exc:
                parsed = parse_gemini_error(exc)
                last_err = parsed
                if not parsed.retryable or attempt == max_attempts:
                    raise parsed from exc

            time.sleep(0.8 * (2 ** (attempt - 1)))

        assert last_err is not None
        raise last_err

    def fetch_animal_details(
        self,
        detected_label: str,
        confidence: float,
        fallback_category: str = "other",
        image_bytes: bytes | None = None,
        mime_type: str = "image/jpeg",
    ) -> dict[str, Any]:
        prompt_text = (
            f"The wildlife detection & classification model identified the animal as "
            f"'{detected_label}' with {confidence:.1f}% confidence.\n"
            "Provide detailed wildlife intelligence for this animal in JSON:\n"
            "- commonName: clean English common name\n"
            "- scientificName: binomial scientific name\n"
            "- category: exactly one of 'carnivore', 'herbivore', 'avian', or 'other'\n"
            "- observedActivity: concise 2-5 word label of its posture/activity (inspect image if provided, otherwise typical signature activity)\n"
            "- iucnStatus: IUCN Red List status (e.g., 'Endangered', 'Vulnerable', 'Least Concern', 'Near Threatened')\n"
            "- habitatBiome: primary native habitat/biome\n"
            "- primaryBehaviorSummary: one short sentence about observed or characteristic behavior\n"
            "- behaviorKeyPoints: array of 3 short ethology/behavior points\n"
            "- ecologicalKnowledgePoints: array of 3 short ecological role, diet, and habitat facts\n"
            "- acousticAndMovementSignals: one short phrase about vocalizations and movement\n"
            "- conservationInsight: one short actionable conservation note"
        )

        contents: Any
        if self.send_frame_for_behavior and image_bytes:
            contents = [
                {"type": "text", "text": prompt_text},
                {
                    "type": "image",
                    "data": base64.b64encode(image_bytes).decode("ascii"),
                    "mime_type": mime_type or "image/jpeg",
                },
            ]
        else:
            contents = [{"type": "text", "text": prompt_text}]

        raw_json = self._generate_with_retry(contents)
        try:
            data = json.loads(raw_json)
        except json.JSONDecodeError as exc:
            raise GeminiServiceError(502, "Gemini returned invalid JSON for animal details.") from exc

        if not isinstance(data, dict):
            raise GeminiServiceError(502, "Gemini returned an unexpected payload format.")

        return self._normalize_animal_details(data, detected_label, fallback_category)

    def fetch_animals_details(
        self,
        detections: list[dict[str, Any]],
        image_bytes: bytes | None = None,
        mime_type: str = "image/jpeg",
    ) -> list[dict[str, Any]]:
        if not detections:
            return []

        model_labels = [
            str(detection.get("label") or detection.get("rawLabel") or "Unidentified Animal")
            for detection in detections
        ]
        labels_text = "\n".join(
            f"detectionIndex={index + 1}: {label} "
            f"({float(detection.get('confidence', 0.0)):.1f}% model confidence)"
            for index, (label, detection) in enumerate(zip(model_labels, detections))
        )
        prompt_text = (
            "Return one wildlife-information object for each input detection. Include its exact "
            "detectionIndex from the list so results can be matched even if the response is reordered. "
            "Do not add detections, merge individual animals, or change the identified species. "
            "Use the supplied model label as the species identity; use the image only to describe "
            "visible activity. Keep separate detections separate, including animals of the same species.\n"
            f"Model detections:\n{labels_text}\n"
            "For every item provide commonName, scientificName, category (exactly one of "
            "'carnivore', 'herbivore', 'avian', or 'other'), observedActivity, iucnStatus, "
            "habitatBiome, primaryBehaviorSummary, behaviorKeyPoints (3 concise points), "
            "ecologicalKnowledgePoints (3 concise points), acousticAndMovementSignals, "
            "and conservationInsight. Keep every text field to one short phrase or sentence."
        )
        detail_schema = self._response_schema()
        batch_animal_schema = types.Schema(
            type=types.Type.OBJECT,
            properties={
                "detectionIndex": types.Schema(type=types.Type.INTEGER),
                **(detail_schema.properties or {}),
            },
            required=["detectionIndex", *(detail_schema.required or [])],
        )
        batch_schema = types.Schema(
            type=types.Type.OBJECT,
            properties={
                "animals": types.Schema(
                    type=types.Type.ARRAY,
                    items=batch_animal_schema,
                )
            },
            required=["animals"],
        )
        contents: Any = prompt_text
        if self.send_frame_for_behavior and image_bytes:
            contents = [
                {"type": "text", "text": prompt_text},
                {
                    "type": "image",
                    "data": base64.b64encode(image_bytes).decode("ascii"),
                    "mime_type": mime_type or "image/jpeg",
                },
            ]
        else:
            contents = [{"type": "text", "text": prompt_text}]

        raw_json = self._generate_with_retry(contents, response_schema=batch_schema)
        try:
            data = json.loads(raw_json)
        except json.JSONDecodeError as exc:
            raise GeminiServiceError(502, "Gemini returned invalid JSON for animal details.") from exc

        raw_animals = data.get("animals") if isinstance(data, dict) else None
        if not isinstance(raw_animals, list) or len(raw_animals) != len(detections):
            raise GeminiServiceError(
                502,
                "Gemini returned a different number of animal details than the model detections.",
            )
        indices = [
            item.get("detectionIndex") if isinstance(item, dict) else None
            for item in raw_animals
        ]
        if sorted(index for index in indices if isinstance(index, int)) != list(
            range(1, len(detections) + 1)
        ):
            raise GeminiServiceError(
                502,
                "Gemini returned animal details with invalid detection indexes.",
            )
        ordered_animals = sorted(raw_animals, key=lambda item: item["detectionIndex"])

        return [
            self._normalize_animal_details(
                details,
                model_labels[index],
                str(detections[index].get("category") or "other"),
            )
            for index, details in enumerate(ordered_animals)
        ]

    def detect_animals(
        self,
        image_bytes: bytes,
        mime_type: str = "image/jpeg",
    ) -> list[dict[str, Any]]:
        prompt = (
            "Inspect the entire image and identify every clearly visible individual animal. "
            "Return one item per individual, including separate animals of the same species. "
            "Do not infer animals hidden by foliage or invent animals from ambiguous shapes. "
            "For each animal provide a tight bounding box as integer-like coordinates from 0 to 1000 "
            "in ymin, xmin, ymax, xmax order, plus a cautious visual confidence from 0 to 100. "
            "If no animal is clearly visible, return an empty animals array. Include the same wildlife "
            "information fields used for every detected species. Keep every text field concise: "
            "one short phrase or sentence, and three brief points in each points array."
        )
        details_schema = self._response_schema()
        animal_schema = types.Schema(
            type=types.Type.OBJECT,
            properties={
                **(details_schema.properties or {}),
                "confidence": types.Schema(type=types.Type.NUMBER),
                "detectionBox": types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "ymin": types.Schema(type=types.Type.NUMBER),
                        "xmin": types.Schema(type=types.Type.NUMBER),
                        "ymax": types.Schema(type=types.Type.NUMBER),
                        "xmax": types.Schema(type=types.Type.NUMBER),
                    },
                    required=["ymin", "xmin", "ymax", "xmax"],
                ),
            },
            required=[
                *(details_schema.required or []),
                "confidence",
                "detectionBox",
            ],
        )
        response_schema = types.Schema(
            type=types.Type.OBJECT,
            properties={
                "animals": types.Schema(type=types.Type.ARRAY, items=animal_schema)
            },
            required=["animals"],
        )
        contents = [
            {"type": "text", "text": prompt},
            {
                "type": "image",
                "data": base64.b64encode(image_bytes).decode("ascii"),
                "mime_type": mime_type or "image/jpeg",
            },
        ]
        raw_json = self._generate_with_retry(contents, response_schema=response_schema)
        try:
            data = json.loads(raw_json)
        except json.JSONDecodeError as exc:
            raise GeminiServiceError(502, "Gemini returned invalid JSON for animal detection.") from exc

        raw_animals = data.get("animals") if isinstance(data, dict) else None
        if not isinstance(raw_animals, list):
            raise GeminiServiceError(502, "Gemini returned an invalid animal detection list.")

        animals: list[dict[str, Any]] = []
        for item in raw_animals:
            if not isinstance(item, dict):
                raise GeminiServiceError(502, "Gemini returned an invalid animal detection.")
            raw_box = item.get("detectionBox")
            confidence = item.get("confidence")
            if (
                not isinstance(raw_box, dict)
                or not isinstance(confidence, (int, float))
                or isinstance(confidence, bool)
            ):
                raise GeminiServiceError(502, "Gemini returned invalid animal coordinates or confidence.")

            coordinates = {
                key: raw_box.get(key)
                for key in ("ymin", "xmin", "ymax", "xmax")
            }
            if any(
                not isinstance(value, (int, float)) or isinstance(value, bool)
                for value in coordinates.values()
            ):
                raise GeminiServiceError(502, "Gemini returned invalid animal bounding-box coordinates.")
            box = {
                key: max(0, min(1000, round(value)))
                for key, value in coordinates.items()
            }
            if box["xmax"] <= box["xmin"] or box["ymax"] <= box["ymin"]:
                raise GeminiServiceError(502, "Gemini returned an invalid animal bounding box.")

            common_name = str(item.get("commonName") or "Unidentified Animal").strip()
            animal = self._normalize_animal_details(item, common_name, "other")
            animal.update(
                {
                    "confidence": max(0.0, min(100.0, round(float(confidence), 1))),
                    "detectionBox": box,
                    "modelLabel": common_name,
                }
            )
            animals.append(animal)

        return animals

    def _normalize_animal_details(
        self,
        data: dict[str, Any],
        detected_label: str,
        fallback_category: str,
    ) -> dict[str, Any]:
        behavior_points = [
            str(x)
            for x in (data.get("behaviorKeyPoints") or [])
            if isinstance(x, str) and x.strip()
        ]
        eco_points = [
            str(x)
            for x in (data.get("ecologicalKnowledgePoints") or [])
            if isinstance(x, str) and x.strip()
        ]
        return {
            "commonName": str(data.get("commonName") or detected_label).strip(),
            "scientificName": str(data.get("scientificName") or "").strip(),
            "category": _normalize_category(data.get("category"), fallback_category),
            "observedActivity": str(data.get("observedActivity") or "Observed in Frame").strip(),
            "iucnStatus": str(data.get("iucnStatus") or "Status Pending").strip(),
            "habitatBiome": str(data.get("habitatBiome") or "Wildlife Habitat").strip(),
            "primaryBehaviorSummary": str(data.get("primaryBehaviorSummary") or "").strip(),
            "behaviorKeyPoints": behavior_points[:4],
            "ecologicalKnowledgePoints": eco_points[:4],
            "acousticAndMovementSignals": str(data.get("acousticAndMovementSignals") or "").strip(),
            "conservationInsight": str(data.get("conservationInsight") or "").strip(),
        }

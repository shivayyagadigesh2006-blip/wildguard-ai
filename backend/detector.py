from __future__ import annotations

import importlib.util
import io
import json
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

SUPPORTED_MODEL_EXTENSIONS = {".pt", ".pth", ".onnx", ".h5", ".keras"}
DEFAULT_MODELS_DIR = Path(__file__).resolve().parent / "models"
DEFAULT_CUSTOM_MODULE_PATH = Path(__file__).resolve().parent / "custom_model.py"

AVIAN_KEYWORDS = {
    "bird", "eagle", "hawk", "falcon", "owl", "hornbill", "parrot", "macaw",
    "penguin", "flamingo", "crane", "heron", "kingfisher", "peacock", "swan",
    "duck", "goose", "crow", "raven", "sparrow", "vulture", "stork", "pelican",
}
CARNIVORE_KEYWORDS = {
    "tiger", "lion", "leopard", "jaguar", "cheetah", "panther", "cougar", "lynx",
    "wolf", "fox", "bear", "hyena", "jackal", "crocodile", "alligator", "komodo",
    "shark", "orca", "otter", "mongoose", "badger", "weasel", "cobra", "python",
}
HERBIVORE_KEYWORDS = {
    "elephant", "deer", "elk", "moose", "antelope", "gazelle", "zebra", "giraffe",
    "rhino", "rhinoceros", "hippo", "hippopotamus", "buffalo", "bison", "panda",
    "koala", "kangaroo", "camel", "horse", "cow", "sheep", "goat", "tapir",
    "sloth", "gorilla", "orangutan", "rabbit", "hare", "porcupine", "warthog", "boar",
}


class ModelNotConfiguredError(RuntimeError):
    """Raised when no animal detection/classification model has been provided yet."""


@dataclass
class DetectionOutput:
    animal_detected: bool
    common_name: str
    confidence: float
    detection_box: dict[str, int]
    category: str = "other"
    model_name: str = "custom-model"
    raw_label: str = ""
    all_detections: list[dict[str, Any]] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "animalDetected": self.animal_detected,
            "commonName": self.common_name,
            "confidence": round(float(self.confidence), 1),
            "detectionBox": self.detection_box,
            "category": self.category,
            "modelName": self.model_name,
            "rawLabel": self.raw_label,
            "allDetections": self.all_detections,
        }


def parse_confidence_threshold(raw_value: str | float | None, default: float = 0.35) -> float:
    if raw_value is None or raw_value == "":
        return default
    try:
        val = float(raw_value)
    except (TypeError, ValueError):
        return default
    if val > 1.0:
        val = val / 100.0
    return max(0.01, min(0.99, val))


def infer_species_category(label: str) -> str:
    tokens = set(label.lower().replace("_", " ").replace("-", " ").split())
    if tokens & AVIAN_KEYWORDS:
        return "avian"
    if tokens & CARNIVORE_KEYWORDS:
        return "carnivore"
    if tokens & HERBIVORE_KEYWORDS:
        return "herbivore"
    return "other"


def format_class_label(label: str) -> str:
    cleaned = label.replace("_", " ").replace("-", " ").strip()
    if not cleaned:
        return "Unidentified Animal"
    if cleaned.islower() or cleaned.isupper() or "_" in label:
        return " ".join(word.capitalize() for word in cleaned.split())
    return cleaned


def clamp_box_to_thousand(
    xmin: float, ymin: float, xmax: float, ymax: float, width: int, height: int
) -> dict[str, int]:
    if width <= 0 or height <= 0:
        return {"ymin": 0, "xmin": 0, "ymax": 0, "xmax": 0}
    norm_ymin = max(0, min(1000, round((ymin / height) * 1000)))
    norm_xmin = max(0, min(1000, round((xmin / width) * 1000)))
    norm_ymax = max(0, min(1000, round((ymax / height) * 1000)))
    norm_xmax = max(0, min(1000, round((xmax / width) * 1000)))
    return {
        "ymin": min(norm_ymin, norm_ymax),
        "xmin": min(norm_xmin, norm_xmax),
        "ymax": max(norm_ymin, norm_ymax),
        "xmax": max(norm_xmin, norm_xmax),
    }


def _softmax(values: np.ndarray) -> np.ndarray:
    arr = np.asarray(values, dtype=np.float32).flatten()
    if arr.size == 0:
        return arr
    # If already normalized probabilities in [0, 1] summing near 1, keep them
    if np.all(arr >= 0.0) and np.all(arr <= 1.0) and abs(float(arr.sum()) - 1.0) < 1e-2:
        return arr
    shifted = arr - np.max(arr)
    exps = np.exp(shifted)
    return exps / np.sum(exps)


def load_labels_file(labels_path: Path | None) -> dict[int, str]:
    if labels_path is None or not labels_path.exists():
        return {}

    suffix = labels_path.suffix.lower()
    if suffix == ".json":
        data = json.loads(labels_path.read_text(encoding="utf-8"))
        if isinstance(data, list):
            return {idx: str(name) for idx, name in enumerate(data)}
        if isinstance(data, dict):
            mapping: dict[int, str] = {}
            for k, v in data.items():
                try:
                    mapping[int(k)] = str(v)
                except (TypeError, ValueError):
                    continue
            return mapping
        return {}

    lines = [
        line.strip()
        for line in labels_path.read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.strip().startswith("#")
    ]
    return {idx: line for idx, line in enumerate(lines)}


class AnimalModelDetector:
    """Loads and executes a user-provided animal detection & classification model."""

    def __init__(
        self,
        model_path: str | Path | None = None,
        model_type: str | None = None,
        labels_path: str | Path | None = None,
        confidence_threshold: float | str | None = None,
        models_dir: Path = DEFAULT_MODELS_DIR,
        custom_module_path: Path = DEFAULT_CUSTOM_MODULE_PATH,
    ) -> None:
        self.models_dir = Path(models_dir)
        self.custom_module_path = Path(custom_module_path)
        self.confidence_threshold = parse_confidence_threshold(
            confidence_threshold
            if confidence_threshold is not None
            else os.getenv("ANIMAL_CONFIDENCE_THRESHOLD"),
            default=0.35,
        )
        self.input_size = int(os.getenv("ANIMAL_INPUT_SIZE", "224") or "224")
        self.requested_type = (
            (model_type or os.getenv("ANIMAL_MODEL_TYPE") or "auto").strip().lower()
        )
        self.configured_model_path = self._resolve_model_path(
            model_path if model_path is not None else os.getenv("ANIMAL_MODEL_PATH")
        )
        self.labels_path = self._resolve_labels_path(
            labels_path if labels_path is not None else os.getenv("ANIMAL_LABELS_PATH")
        )
        self.labels: dict[int, str] = load_labels_file(self.labels_path)

        self._model: Any = None
        self._loaded_type: str | None = None
        self._load_error: str | None = None

        self._initialize_model()

    def _resolve_model_path(self, explicit_path: str | Path | None) -> Path | None:
        if explicit_path:
            candidate = Path(explicit_path)
            if not candidate.is_absolute():
                candidate = Path.cwd() / candidate
            return candidate

        if self.models_dir.exists():
            candidates = sorted(
                p
                for p in self.models_dir.iterdir()
                if p.is_file() and p.suffix.lower() in SUPPORTED_MODEL_EXTENSIONS
            )
            if candidates:
                return candidates[0]
        return None

    def _resolve_labels_path(self, explicit_labels: str | Path | None) -> Path | None:
        if explicit_labels:
            candidate = Path(explicit_labels)
            if not candidate.is_absolute():
                candidate = Path.cwd() / candidate
            return candidate

        for name in ("labels.txt", "classes.txt", "classes.json", "labels.json"):
            candidate = self.models_dir / name
            if candidate.exists():
                return candidate
        return None

    def _infer_model_type(self) -> str | None:
        if self.requested_type != "auto":
            return self.requested_type

        if self.configured_model_path is None:
            if self.custom_module_path.exists():
                return "custom"
            return None

        ext = self.configured_model_path.suffix.lower()
        if ext == ".onnx":
            return "onnx"
        if ext in {".h5", ".keras"}:
            return "keras"
        if ext in {".pt", ".pth"}:
            # Prefer Ultralytics YOLO for .pt unless explicitly set to pytorch
            return "yolo" if ext == ".pt" else "pytorch"
        return None

    def _initialize_model(self) -> None:
        resolved_type = self._infer_model_type()
        if resolved_type is None:
            self._loaded_type = None
            self._model = None
            return

        if resolved_type != "custom":
            if self.configured_model_path is None or not self.configured_model_path.exists():
                self._load_error = (
                    f"Configured animal model file not found: {self.configured_model_path}"
                )
                return

        try:
            if resolved_type == "custom":
                self._model = self._load_custom_module(self.custom_module_path)
                self._loaded_type = "custom"
            elif resolved_type == "yolo":
                from ultralytics import YOLO

                self._model = YOLO(str(self.configured_model_path))
                self._loaded_type = "yolo"
            elif resolved_type == "onnx":
                import onnxruntime as ort

                self._model = ort.InferenceSession(
                    str(self.configured_model_path),
                    providers=["CPUExecutionProvider"],
                )
                self._loaded_type = "onnx"
            elif resolved_type == "pytorch":
                import torch

                self._model = self._load_pytorch_model(
                    torch, self.configured_model_path
                )
                if hasattr(self._model, "eval"):
                    self._model.eval()
                self._loaded_type = "pytorch"
            elif resolved_type == "keras":
                import tensorflow as tf

                self._model = tf.keras.models.load_model(str(self.configured_model_path))
                self._loaded_type = "keras"
            else:
                self._load_error = f"Unsupported ANIMAL_MODEL_TYPE '{resolved_type}'."
        except Exception as exc:
            self._load_error = f"Failed to load {resolved_type} model: {exc}"
            self._model = None
            self._loaded_type = None

    @staticmethod
    def _load_custom_module(module_path: Path) -> Any:
        if not module_path.exists():
            raise FileNotFoundError(f"Custom model module not found at {module_path}")
        spec = importlib.util.spec_from_file_location("wildguard_custom_model", module_path)
        if spec is None or spec.loader is None:
            raise ImportError(f"Unable to load custom model spec from {module_path}")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        if not callable(getattr(module, "predict", None)):
            raise AttributeError("custom_model.py must define a callable predict(image, labels=None)")
        return module

    @property
    def is_loaded(self) -> bool:
        return self._model is not None and self._loaded_type is not None

    def status(self) -> dict[str, Any]:
        return {
            "modelLoaded": self.is_loaded,
            "modelType": self._loaded_type,
            "modelPath": str(self.configured_model_path) if self.configured_model_path else None,
            "labelsCount": len(self.labels),
            "confidenceThreshold": self.confidence_threshold,
            "loadError": self._load_error,
            "modelsDirectory": str(self.models_dir),
        }

    def reload(self) -> dict[str, Any]:
        self._load_error = None
        self.configured_model_path = self._resolve_model_path(os.getenv("ANIMAL_MODEL_PATH"))
        self.labels_path = self._resolve_labels_path(os.getenv("ANIMAL_LABELS_PATH"))
        self.labels = load_labels_file(self.labels_path)
        self._initialize_model()
        return self.status()

    def detect_bytes(self, image_bytes: bytes) -> DetectionOutput:
        if not self.is_loaded:
            hint = self._load_error or (
                f"No animal detection/classification model is loaded yet. "
                f"Place your model (.pt, .onnx, .pth, .h5, .keras) in '{self.models_dir}' "
                f"or set ANIMAL_MODEL_PATH in .env (or implement backend/custom_model.py)."
            )
            raise ModelNotConfiguredError(hint)

        image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        return self.detect_image(image)

    def detect_image(self, image: Image.Image) -> DetectionOutput:
        if not self.is_loaded:
            raise ModelNotConfiguredError(
                self._load_error or "Animal detection model is not loaded."
            )

        if self._loaded_type == "custom":
            return self._predict_custom(image)
        if self._loaded_type == "yolo":
            return self._predict_yolo(image)
        if self._loaded_type == "onnx":
            return self._predict_onnx(image)
        if self._loaded_type == "pytorch":
            return self._predict_pytorch(image)
        if self._loaded_type == "keras":
            return self._predict_keras(image)
        raise ModelNotConfiguredError(f"Unsupported loaded model type: {self._loaded_type}")

    def _empty_detection(self, model_name: str) -> DetectionOutput:
        return DetectionOutput(
            animal_detected=False,
            common_name="No animal detected",
            confidence=0.0,
            detection_box={"ymin": 0, "xmin": 0, "ymax": 0, "xmax": 0},
            category="other",
            model_name=model_name,
            raw_label="",
        )

    def _label_for_index(self, idx: int, model_names: Any = None) -> str:
        if isinstance(model_names, dict) and idx in model_names:
            return str(model_names[idx])
        if isinstance(model_names, (list, tuple)) and 0 <= idx < len(model_names):
            return str(model_names[idx])
        if idx in self.labels:
            return self.labels[idx]
        return f"Class {idx}"

    def _predict_custom(self, image: Image.Image) -> DetectionOutput:
        raw = self._model.predict(image, labels=self.labels)
        if not isinstance(raw, dict):
            raise ValueError("custom_model.predict() must return a dictionary.")

        detected = bool(raw.get("animalDetected", False))
        if not detected:
            return self._empty_detection("Custom Python Model")

        raw_label = str(raw.get("commonName") or raw.get("label") or "Unidentified Animal")
        confidence = float(raw.get("confidence", 0.0))
        if confidence <= 1.0:
            confidence *= 100.0
        box = raw.get("detectionBox") or {"ymin": 100, "xmin": 100, "ymax": 900, "xmax": 900}
        return DetectionOutput(
            animal_detected=True,
            common_name=format_class_label(raw_label),
            confidence=max(0.0, min(100.0, confidence)),
            detection_box={
                "ymin": int(box.get("ymin", 100)),
                "xmin": int(box.get("xmin", 100)),
                "ymax": int(box.get("ymax", 900)),
                "xmax": int(box.get("xmax", 900)),
            },
            category=str(raw.get("category") or infer_species_category(raw_label)),
            model_name=str(raw.get("modelName") or "Custom Python Model"),
            raw_label=raw_label,
            all_detections=list(raw.get("allDetections") or []),
        )

    def _predict_yolo(self, image: Image.Image) -> DetectionOutput:
        width, height = image.size
        model_label = self.configured_model_path.name if self.configured_model_path else "YOLO"
        results = self._model.predict(
            image, conf=self.confidence_threshold, verbose=False
        )
        if not results:
            return self._empty_detection(f"YOLO ({model_label})")

        res = results[0]
        names = getattr(res, "names", None) or getattr(self._model, "names", None)

        # Object detection branch
        boxes = getattr(res, "boxes", None)
        if boxes is not None and len(boxes) > 0:
            detections: list[dict[str, Any]] = []
            for i in range(len(boxes)):
                conf_val = float(boxes.conf[i].item())
                cls_idx = int(boxes.cls[i].item())
                xyxy = boxes.xyxy[i].tolist()
                raw_name = self._label_for_index(cls_idx, names)
                box_dict = clamp_box_to_thousand(
                    xyxy[0], xyxy[1], xyxy[2], xyxy[3], width, height
                )
                detections.append(
                    {
                        "label": format_class_label(raw_name),
                        "rawLabel": raw_name,
                        "confidence": round(conf_val * 100.0, 1),
                        "detectionBox": box_dict,
                        "category": infer_species_category(raw_name),
                    }
                )
            detections.sort(key=lambda d: d["confidence"], reverse=True)
            top = detections[0]
            return DetectionOutput(
                animal_detected=True,
                common_name=top["label"],
                confidence=top["confidence"],
                detection_box=top["detectionBox"],
                category=top["category"],
                model_name=f"YOLO ({model_label})",
                raw_label=top["rawLabel"],
                all_detections=detections,
            )

        # Classification branch (YOLO-cls)
        probs = getattr(res, "probs", None)
        if probs is not None:
            top1_idx = int(probs.top1)
            top1_conf = float(probs.top1conf.item())
            if top1_conf < self.confidence_threshold:
                return self._empty_detection(f"YOLO-Cls ({model_label})")
            raw_name = self._label_for_index(top1_idx, names)
            return DetectionOutput(
                animal_detected=True,
                common_name=format_class_label(raw_name),
                confidence=round(top1_conf * 100.0, 1),
                detection_box={"ymin": 0, "xmin": 0, "ymax": 0, "xmax": 0},
                category=infer_species_category(raw_name),
                model_name=f"YOLO-Cls ({model_label})",
                raw_label=raw_name,
            )

        return self._empty_detection(f"YOLO ({model_label})")

    def _predict_onnx(self, image: Image.Image) -> DetectionOutput:
        model_label = self.configured_model_path.name if self.configured_model_path else "ONNX"
        input_meta = self._model.get_inputs()[0]
        input_shape = input_meta.shape

        # Determine NCHW vs NHWC and target height/width
        channels_first = len(input_shape) == 4 and input_shape[1] == 3
        if len(input_shape) == 4:
            if channels_first:
                h = input_shape[2] if isinstance(input_shape[2], int) else self.input_size
                w = input_shape[3] if isinstance(input_shape[3], int) else self.input_size
            else:
                h = input_shape[1] if isinstance(input_shape[1], int) else self.input_size
                w = input_shape[2] if isinstance(input_shape[2], int) else self.input_size
        else:
            h = w = self.input_size

        resized = image.resize((int(w), int(h)), Image.Resampling.BILINEAR)
        arr = np.asarray(resized, dtype=np.float32) / 255.0
        if channels_first:
            arr = np.transpose(arr, (2, 0, 1))
        tensor = np.expand_dims(arr, axis=0).astype(np.float32)

        outputs = self._model.run(None, {input_meta.name: tensor})
        out = np.asarray(outputs[0])

        # Standard classification output (1, num_classes)
        if out.ndim <= 2:
            probs = _softmax(out)
            best_idx = int(np.argmax(probs))
            best_conf = float(probs[best_idx])
            if best_conf < self.confidence_threshold:
                return self._empty_detection(f"ONNX ({model_label})")
            raw_name = self._label_for_index(best_idx)
            return DetectionOutput(
                animal_detected=True,
                common_name=format_class_label(raw_name),
                confidence=round(best_conf * 100.0, 1),
                detection_box={"ymin": 0, "xmin": 0, "ymax": 0, "xmax": 0},
                category=infer_species_category(raw_name),
                model_name=f"ONNX ({model_label})",
                raw_label=raw_name,
            )

        # YOLO-style ONNX detection output: (1, 4+C, N) or (1, N, 4+C)
        pred = np.squeeze(out, axis=0)
        if pred.ndim == 2 and pred.shape[0] < pred.shape[1] and pred.shape[0] >= 5:
            pred = pred.T  # -> (N, 4+C)
        if pred.ndim == 2 and pred.shape[1] >= 5:
            boxes_xywh = pred[:, :4]
            class_scores = pred[:, 4:]
            cls_indices = np.argmax(class_scores, axis=1)
            confs = class_scores[np.arange(len(pred)), cls_indices]
            best_row = int(np.argmax(confs))
            best_conf = float(confs[best_row])
            if best_conf < self.confidence_threshold:
                return self._empty_detection(f"ONNX ({model_label})")

            cx, cy, bw, bh = boxes_xywh[best_row]
            # Handle both pixel coordinates (0..w) and normalized (0..1)
            scale_x = float(w) if max(cx, cy, bw, bh) > 2.0 else 1.0
            scale_y = float(h) if max(cx, cy, bw, bh) > 2.0 else 1.0
            xmin = (cx - bw / 2.0) / scale_x
            ymin = (cy - bh / 2.0) / scale_y
            xmax = (cx + bw / 2.0) / scale_x
            ymax = (cy + bh / 2.0) / scale_y
            box = {
                "ymin": max(0, min(1000, round(ymin * 1000))),
                "xmin": max(0, min(1000, round(xmin * 1000))),
                "ymax": max(0, min(1000, round(ymax * 1000))),
                "xmax": max(0, min(1000, round(xmax * 1000))),
            }
            raw_name = self._label_for_index(int(cls_indices[best_row]))
            return DetectionOutput(
                animal_detected=True,
                common_name=format_class_label(raw_name),
                confidence=round(min(1.0, best_conf) * 100.0, 1),
                detection_box=box,
                category=infer_species_category(raw_name),
                model_name=f"ONNX ({model_label})",
                raw_label=raw_name,
            )

        return self._empty_detection(f"ONNX ({model_label})")

    def _load_pytorch_model(self, torch: Any, model_path: Path) -> Any:
        try:
            return torch.jit.load(str(model_path), map_location="cpu")
        except Exception:
            pass

        checkpoint = torch.load(str(model_path), map_location="cpu", weights_only=False)
        if not isinstance(checkpoint, dict):
            return checkpoint

        # Extract embedded class names & input resolution if present in checkpoint
        raw_classes = (
            checkpoint.get("class_names")
            or checkpoint.get("classes")
            or checkpoint.get("labels")
        )
        if isinstance(raw_classes, (list, tuple)) and not self.labels:
            self.labels = {idx: str(name) for idx, name in enumerate(raw_classes)}
        elif isinstance(raw_classes, dict) and not self.labels:
            self.labels = {int(k): str(v) for k, v in raw_classes.items()}

        idx_to_class = checkpoint.get("idx_to_class")
        if isinstance(idx_to_class, dict) and not self.labels:
            self.labels = {int(k): str(v) for k, v in idx_to_class.items()}

        input_res = checkpoint.get("input_resolution")
        if isinstance(input_res, (list, tuple)) and len(input_res) >= 2:
            if isinstance(input_res[0], int) and input_res[0] > 0:
                self.input_size = int(input_res[0])
        elif isinstance(input_res, int) and input_res > 0:
            self.input_size = input_res

        state_dict = (
            checkpoint.get("model_state_dict")
            or checkpoint.get("state_dict")
            or (checkpoint if all(isinstance(k, str) for k in checkpoint.keys()) else None)
        )
        if not isinstance(state_dict, dict):
            raise ValueError("PyTorch checkpoint dict does not contain a recognizable model_state_dict.")

        # Strip optional DataParallel 'module.' prefix
        cleaned_sd = {
            (k[7:] if k.startswith("module.") else k): v for k, v in state_dict.items()
        }
        return self._build_torchvision_from_state_dict(torch, cleaned_sd)

    def _build_torchvision_from_state_dict(self, torch: Any, state_dict: dict[str, Any]) -> Any:
        import torch.nn as nn
        import torchvision.models as tv_models

        stem_weight = state_dict.get("features.0.0.weight")
        head_conv = state_dict.get("features.8.0.weight")

        if stem_weight is not None and head_conv is not None:
            stem_out = tuple(stem_weight.shape)[0]
            head_out = tuple(head_conv.shape)[0]
            if stem_out == 40 and head_out == 1536:
                model = tv_models.efficientnet_b3(weights=None)
                if not isinstance(self.input_size, int) or self.input_size == 224:
                    self.input_size = 300
            elif stem_out == 32 and head_out == 1280:
                model = tv_models.efficientnet_b0(weights=None)
            elif stem_out == 48 and head_out == 1792:
                model = tv_models.efficientnet_b4(weights=None)
            else:
                model = tv_models.efficientnet_b3(weights=None)

            in_features = model.classifier[1].in_features
            if "classifier.1.0.weight" in state_dict and "classifier.1.3.weight" in state_dict:
                hidden_dim = int(state_dict["classifier.1.0.weight"].shape[0])
                num_classes = int(state_dict["classifier.1.3.weight"].shape[0])
                model.classifier[1] = nn.Sequential(
                    nn.Linear(in_features, hidden_dim),
                    nn.ReLU(),
                    nn.Dropout(0.3),
                    nn.Linear(hidden_dim, num_classes),
                )
            elif "classifier.1.weight" in state_dict:
                num_classes = int(state_dict["classifier.1.weight"].shape[0])
                model.classifier[1] = nn.Linear(in_features, num_classes)

            model.load_state_dict(state_dict, strict=True)
            return model

        raise ValueError(
            "Unable to infer model architecture from state_dict keys. "
            "Provide a TorchScript .pt/.pth file or implement backend/custom_model.py."
        )

    def _predict_pytorch(self, image: Image.Image) -> DetectionOutput:
        import torch

        model_label = self.configured_model_path.name if self.configured_model_path else "PyTorch"
        size = self.input_size
        resized = image.resize((size, size), Image.Resampling.BILINEAR)
        arr = np.asarray(resized, dtype=np.float32) / 255.0
        mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
        std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
        arr = (arr - mean) / std
        tensor = torch.from_numpy(np.transpose(arr, (2, 0, 1))).unsqueeze(0)

        with torch.no_grad():
            output = self._model(tensor)
            if isinstance(output, (tuple, list)):
                output = output[0]
            probs = _softmax(output.detach().cpu().numpy())

        best_idx = int(np.argmax(probs))
        best_conf = float(probs[best_idx])
        if best_conf < self.confidence_threshold:
            return self._empty_detection(f"PyTorch ({model_label})")

        top_indices = np.argsort(probs)[::-1][:3]
        top_detections = [
            {
                "label": format_class_label(self._label_for_index(int(idx))),
                "rawLabel": self._label_for_index(int(idx)),
                "confidence": round(float(probs[int(idx)]) * 100.0, 1),
                "detectionBox": {"ymin": 0, "xmin": 0, "ymax": 0, "xmax": 0},
                "category": infer_species_category(self._label_for_index(int(idx))),
            }
            for idx in top_indices
        ]

        raw_name = self._label_for_index(best_idx)
        return DetectionOutput(
            animal_detected=True,
            common_name=format_class_label(raw_name),
            confidence=round(best_conf * 100.0, 1),
            detection_box={"ymin": 0, "xmin": 0, "ymax": 0, "xmax": 0},
            category=infer_species_category(raw_name),
            model_name=f"PyTorch ({model_label})",
            raw_label=raw_name,
            all_detections=top_detections,
        )

    def _predict_keras(self, image: Image.Image) -> DetectionOutput:
        model_label = self.configured_model_path.name if self.configured_model_path else "Keras"
        input_shape = getattr(self._model, "input_shape", None)
        h = w = self.input_size
        if isinstance(input_shape, (list, tuple)) and len(input_shape) >= 3:
            if isinstance(input_shape[1], int) and isinstance(input_shape[2], int):
                h, w = input_shape[1], input_shape[2]

        resized = image.resize((w, h), Image.Resampling.BILINEAR)
        arr = np.asarray(resized, dtype=np.float32) / 255.0
        batch = np.expand_dims(arr, axis=0)
        preds = self._model.predict(batch, verbose=0)
        probs = _softmax(np.asarray(preds))

        best_idx = int(np.argmax(probs))
        best_conf = float(probs[best_idx])
        if best_conf < self.confidence_threshold:
            return self._empty_detection(f"Keras ({model_label})")

        raw_name = self._label_for_index(best_idx)
        return DetectionOutput(
            animal_detected=True,
            common_name=format_class_label(raw_name),
            confidence=round(best_conf * 100.0, 1),
            detection_box={"ymin": 0, "xmin": 0, "ymax": 0, "xmax": 0},
            category=infer_species_category(raw_name),
            model_name=f"Keras ({model_label})",
            raw_label=raw_name,
        )

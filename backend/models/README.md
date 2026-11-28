# Animal Detection & Classification Models

Place your trained animal detection / classification model file in this directory (`backend/models/`), or point `ANIMAL_MODEL_PATH` in `.env` to its path.

## Supported Formats

1. **Ultralytics YOLO (`.pt`)** — Recommended for object detection + species classification.
   - Example: `backend/models/wildlife_yolo.pt`
   - Set `ANIMAL_MODEL_TYPE=yolo` (or leave as `auto`).
   - Returns one bounding box (`ymin, xmin, ymax, xmax`), class name, and confidence per detected animal.
   - Use a model trained on the animal classes you need; the bundled B3 `.pth` is only a single-label image classifier and cannot locate multiple animals.

2. **ONNX (`.onnx`)** — Classification or YOLO-format ONNX object detection.
   - Example: `backend/models/animal_model.onnx`
   - Optionally place `labels.txt` (one class name per line) or `classes.json` (`["Tiger", "Leopard", ...]` or `{"0": "Tiger"}`) in `backend/models/`.

3. **PyTorch (`.pt` / `.pth`)** — TorchScript (`torch.jit.script` / `trace`) or pickled `nn.Module`.
   - Set `ANIMAL_MODEL_TYPE=pytorch` if using a non-YOLO `.pt` classification model.
   - Place `labels.txt` or `classes.json` alongside it. The bundled B3 `.pth` is a classifier,
     so it predicts a species for the full image and does not produce an animal bounding box.

4. **TensorFlow / Keras (`.h5` / `.keras`)** — Image classification models.
   - Place `labels.txt` or `classes.json` alongside it.

5. **Custom Python Inference Hook (`backend/custom_model.py`)**
   - For any custom architecture, `state_dict` loading, or ensemble pipeline, create `backend/custom_model.py` implementing:
     ```python
     def predict(image, labels=None):
         # image is a PIL.Image.Image in RGB mode
         return {
             "animalDetected": True,
             "commonName": "Bengal Tiger",
             "confidence": 94.5,  # 0..100
             "detectionBox": {"ymin": 120, "xmin": 180, "ymax": 860, "xmax": 820},
             "category": "carnivore",  # optional: carnivore | herbivore | avian | other
         }
     ```

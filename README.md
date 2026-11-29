<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# WildGuard AI — Wildlife Detection & Gemini Ethology Observatory

WildGuard AI pairs a **React + Vite** frontend with a **Python Flask** backend:
1. **Stage 1 (Animal Detection & Classification)**: Your custom ML model (`backend/models/` or `ANIMAL_MODEL_PATH`) classifies the animal species; models that support object localization also return bounding boxes.
2. **Stage 2 (Animal Details via Gemini API)**: Using your `GEMINI_API_KEY`, the Flask backend queries Gemini for scientific taxonomy, IUCN conservation status, behavior insights, ecological knowledge, and acoustic/movement signals.

Gemini requests use the Google GenAI SDK Interactions API with the low-latency multimodal `gemini-3.5-flash-lite` model by default and minimal thinking for faster wildlife responses. Animal details remain available, with concise text to reduce generation time. Automatic camera detection analyzes a frame immediately and then checks every three seconds; actual response time still depends on the model, network, and API availability. Wildlife image interactions use `store=false` to avoid retaining camera frames in interaction history.

The monitoring dashboard includes a Leaflet map using OpenStreetMap tiles. It requests browser geolocation when you start the camera or select an image. With MongoDB configured, positive detections, their structured Gemini/model details, the raw image in GridFS, and any fresh GPS coordinates are saved to MongoDB. Empty frames are not stored. Gemini image interactions use `store=false`; image retention in MongoDB is separate and controlled by `MONGODB_URI`.

The dashboard loads saved detections from MongoDB, including exact GPS coordinates and public image URLs. The detection-history and image endpoints are unauthenticated and publicly readable; anyone who can reach the deployed app can view this data.

## Run Locally

**Prerequisites:** Node.js and Python 3.10+

1. **Install frontend dependencies:**
   ```bash
   npm install
   ```
2. **Install Python Flask backend dependencies:**
   ```bash
   pip install -r backend/requirements.txt
   ```
   This installs PyTorch and torchvision, which are required by the bundled `.pth` model.
3. **Configure environment variables:**
   Copy `.env.example` to the project-root `.env` and set `GEMINI_API_KEY` and a newly rotated `MONGODB_URI` there.
   `.env.example` is only a template and is not loaded by the backend. Keep the key
   in `.env`; do not put credentials in frontend code or commit them to source control. The MongoDB URI previously shared in chat must be rotated before use.
4. **Add your animal detection/classification model:**
   Place your model (`.pt` YOLO/PyTorch, `.onnx`, `.pth`, `.h5`, `.keras`, or `backend/custom_model.py`) inside `backend/models/` or set `ANIMAL_MODEL_PATH` in `.env`. See `backend/models/README.md` for details.
5. **Start the Python Flask backend (port 5000):**
   ```bash
   python backend/app.py
   ```
6. **Start the Vite frontend (port 3000, proxied to Flask `/api`):**
   ```bash
   npm run dev
   ```
7. **Sync the built-in species catalog directly to MongoDB** (after configuring the rotated `MONGODB_URI`):
   ```bash
   npm run catalog:sync
   ```
   The command streams catalog data to the Python seeder and writes it directly to MongoDB;
   it does not create a local JSON export. Re-run it after changing the built-in species
   or wildlife stories. Positive detection records and image files are also written
   automatically by the Flask backend.

The bundled `best_wild_animal_classifier_b3.pth` is an image classifier: it predicts a
species for the whole image and does not localize the animal. The interface therefore
shows a bounding box only when the configured model returns real localization data
(for example, an object-detection YOLO model). Classification confidence depends on the
model's training data and image quality; Gemini enriches the predicted species with
information, but does not improve the classifier's accuracy.

## Deploy with Render and Vercel

The deployment is split into a Flask API on Render and a Vite frontend on Vercel.

1. Push the project to a GitHub repository. Do not commit `.env`; the bundled model
   file is already included in the repository.
2. In Render, create a Blueprint from that repository and use `render.yaml`. Set
   the service Root Directory to `backend` and set `GEMINI_API_KEY` and `MONGODB_URI`
   in the Render service's environment settings. The `backend/.python-version` file
   pins the service to Python 3.11.11. Render exposes the Flask health check at
   `/api/health`.
3. In Vercel, import the same repository. The included `vercel.json` configures the
   Vite build and SPA fallback. Set the production environment variable
   `VITE_API_BASE_URL` to the Render service origin, for example
   `https://wildguard-api.onrender.com` (no trailing slash and no `/api` suffix), then
   redeploy.
4. Open the Vercel URL and test detection, species search, and saved history.

The Render blueprint uses the free plan as a starting point. Free services can sleep
when idle and have limited memory; because this backend loads PyTorch, upgrade the
Render service to a larger paid plan if startup or inference runs out of memory or is
too slow. Detection history and images are publicly readable, including saved GPS
coordinates; do not deploy sensitive observations without adding authentication.

For Google Cloud Run source deployments, use `backend` as the build context. The
`backend/project.toml` buildpack descriptor pins Python 3.13.18, which is available
on the Ubuntu 24.04 builder. This setting overrides `backend/.python-version`, which
remains pinned to Python 3.11.11 for Render.
# wildguard-ai
# wildguard-ai
# wildguard-ai
# wildguard-ai
# wildguard-ai
# wildguard-ai
# wildguard-ai
# wildguard-ai
# wildguard-ai

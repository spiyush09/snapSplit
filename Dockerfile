# SnapSplit: one container serving the API and the built frontend on port 7860 (Hugging Face Spaces).

# ---- Stage 1: build the frontend ----
FROM node:20-slim AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
COPY backend/samples/bill_cafe.expected.json /backend/samples/
RUN npm run build

# ---- Stage 2: the Python API, serving the build ----
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    EASYOCR_MODULE_PATH=/app/.easyocr \
    STATIC_DIR=/app/static

# OpenCV's runtime libraries
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# CPU-only torch first, from the CPU index, so EasyOCR doesn't pull the multi-GB CUDA build
RUN pip install torch==2.5.1 torchvision==0.20.1 --index-url https://download.pytorch.org/whl/cpu
COPY backend/requirements.txt ./
RUN pip install -r requirements.txt

# Download the English model at build time, so the first scan isn't slow
RUN python -c "import easyocr; easyocr.Reader(['en'], gpu=False, model_storage_directory='/app/.easyocr/model')"

COPY backend/app ./app
COPY --from=frontend /frontend/dist ./static

RUN useradd --create-home --uid 1000 snapsplit && chown -R snapsplit:snapsplit /app
USER snapsplit

EXPOSE 7860
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "7860"]

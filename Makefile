# SnapSplit. Override ports if 8000/5173 are taken, e.g. `make dev-backend API_PORT=8077`.
API_PORT ?= 8000
WEB_PORT ?= 5173
IMAGE ?= snapsplit
DOCKER ?= docker
OCR_ENGINE ?= paddle
ifeq ($(OCR_ENGINE),easy)
VENV := .venv-easy
else ifeq ($(OCR_ENGINE),paddle)
VENV := .venv
else
$(error OCR_ENGINE must be paddle or easy)
endif

.PHONY: setup setup-backend dev-backend dev-frontend test samples docker-build docker-run

setup: setup-backend
	cd frontend && npm ci

setup-backend:
	test -x backend/$(VENV)/bin/python || uv venv --python 3.11 backend/$(VENV)
ifeq ($(OCR_ENGINE),easy)
	cd backend && uv pip install --python $(VENV) torch==2.5.1 torchvision==0.20.1 --index-url https://download.pytorch.org/whl/cpu
	cd backend && uv pip install --python $(VENV) -r requirements-easyocr.txt
else
	cd backend && uv pip install --python $(VENV) -r requirements.txt
	cd backend && $(VENV)/bin/python -m app.ocr.weights
endif

dev-backend:
	cd backend && SNAPSPLIT_OCR_ENGINE=$(OCR_ENGINE) $(VENV)/bin/uvicorn app.main:app --reload --port $(API_PORT)

dev-frontend:
	cd frontend && API_URL=http://localhost:$(API_PORT) npx vite --port $(WEB_PORT)

test:
	cd backend && SNAPSPLIT_OCR_ENGINE=$(OCR_ENGINE) $(VENV)/bin/pytest
	cd frontend && npm run test

samples:
	cd backend && $(VENV)/bin/python scripts/make_sample_bills.py

docker-build:
	$(DOCKER) build --build-arg OCR_ENGINE=$(OCR_ENGINE) -t $(IMAGE) .

docker-run:
	$(DOCKER) run --rm -p 7860:7860 $(IMAGE)

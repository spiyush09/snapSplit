# SnapSplit. Override ports if 8000/5173 are taken, e.g. `make dev-backend API_PORT=8077`.
API_PORT ?= 8000
WEB_PORT ?= 5173
IMAGE ?= snapsplit
DOCKER ?= docker
PY := backend/.venv/bin/python

.PHONY: setup dev-backend dev-frontend test samples docker-build docker-run

setup:
	cd backend && uv venv --python 3.11 .venv
	cd backend && uv pip install --python .venv torch==2.5.1 torchvision==0.20.1 --index-url https://download.pytorch.org/whl/cpu
	cd backend && uv pip install --python .venv -r requirements.txt
	cd frontend && npm ci

dev-backend:
	cd backend && .venv/bin/uvicorn app.main:app --reload --port $(API_PORT)

dev-frontend:
	cd frontend && API_URL=http://localhost:$(API_PORT) npx vite --port $(WEB_PORT)

test:
	cd backend && .venv/bin/pytest
	cd frontend && npm run test

samples:
	cd backend && .venv/bin/python scripts/make_sample_bills.py

docker-build:
	$(DOCKER) build -t $(IMAGE) .

docker-run:
	$(DOCKER) run --rm -p 7860:7860 $(IMAGE)

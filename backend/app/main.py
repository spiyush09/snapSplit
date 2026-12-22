"""SnapSplit API: GET /api/health, POST /api/scan, and the built frontend (with SPA fallback)."""

from __future__ import annotations

import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import (
    ALLOWED_CONTENT_TYPES,
    ALLOWED_EXTENSIONS,
    CORS_ORIGINS,
    ERR_BAD_TYPE,
    ERR_NO_TEXT,
    ERR_SERVER,
    ERR_TOO_LARGE,
    MAX_UPLOAD_BYTES,
    STATIC_DIR,
)
from .ocr import reader
from .ocr.models import ScanResult
from .ocr.parse import NoTextFound
from .ocr.pipeline import scan_bill
from .ocr.preprocess import BadImageError

log = logging.getLogger("snapsplit")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Load the selected OCR model once, before the first request (skippable for fast unit tests)."""
    if os.environ.get("SNAPSPLIT_SKIP_MODEL_LOAD") != "1":
        await run_in_threadpool(reader.get_reader)
        log.info("OCR reader ready (%s)", reader.ENGINE)
    yield


app = FastAPI(title="SnapSplit API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["GET", "POST"], allow_headers=["*"])


@app.exception_handler(RequestValidationError)
async def missing_file_handler(_: Request, __: RequestValidationError) -> JSONResponse:
    """A request without a `file` field gets the same friendly 400 as a bad file."""
    return JSONResponse(status_code=400, content={"detail": ERR_BAD_TYPE})


@app.get("/api/health")
def health() -> dict[str, object]:
    """Liveness plus whether the OCR model is loaded."""
    return {"status": "ok", "ocr_ready": reader.is_ready()}


def _is_allowed(upload: UploadFile) -> bool:
    """Accept by content type or, failing that, by file extension (some phones send octet-stream)."""
    ctype = (upload.content_type or "").lower()
    ext = Path(upload.filename or "").suffix.lower()
    return ctype in ALLOWED_CONTENT_TYPES or ext in ALLOWED_EXTENSIONS


@app.post("/api/scan", response_model=ScanResult)
async def scan(file: UploadFile) -> ScanResult:
    """Read a bill photo and return its items, charges and totals in paise."""
    if not _is_allowed(file):
        raise HTTPException(400, ERR_BAD_TYPE)
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, ERR_TOO_LARGE)
    if not data:
        raise HTTPException(400, ERR_BAD_TYPE)
    try:
        return await run_in_threadpool(scan_bill, data)
    except BadImageError as e:
        raise HTTPException(400, ERR_BAD_TYPE) from e
    except NoTextFound as e:
        raise HTTPException(422, ERR_NO_TEXT) from e
    except Exception as e:  # any other failure: log it, show a friendly message
        log.exception("scan failed")
        raise HTTPException(500, ERR_SERVER) from e


# ---- Built frontend (Docker): serve /app/static, and index.html for every non-API route ----
if STATIC_DIR.is_dir():
    if (STATIC_DIR / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str) -> FileResponse:
        """Static files if they exist, otherwise index.html so client-side routes work on refresh."""
        if full_path.startswith("api/") or full_path == "api":
            raise HTTPException(404, "Not found")
        candidate = (STATIC_DIR / full_path).resolve()
        if full_path and candidate.is_file() and STATIC_DIR.resolve() in candidate.parents:
            return FileResponse(candidate)
        return FileResponse(STATIC_DIR / "index.html")

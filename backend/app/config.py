"""App-wide constants."""

from __future__ import annotations

import os
from pathlib import Path

MAX_UPLOAD_BYTES: int = 10 * 1024 * 1024  # 10 MB

ALLOWED_EXTENSIONS: frozenset[str] = frozenset({".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"})
ALLOWED_CONTENT_TYPES: frozenset[str] = frozenset(
    {"image/jpeg", "image/jpg", "image/png", "image/webp", "image/heic", "image/heif"}
)

# The built frontend. In Docker this is /app/static; locally it doesn't exist and Vite serves the UI.
STATIC_DIR: Path = Path(os.environ.get("STATIC_DIR", Path(__file__).resolve().parent.parent / "static"))

CORS_ORIGINS: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]

ERR_BAD_TYPE = "That file isn't an image we can read. Try a JPG or PNG."
ERR_TOO_LARGE = "That photo is over 10 MB. Try a smaller one."
ERR_NO_TEXT = "Couldn't find any text on this bill. Try a clearer, well-lit photo."
ERR_SERVER = "Something went wrong reading the bill. Try again."

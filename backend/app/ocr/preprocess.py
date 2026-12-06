"""Image preprocessing: make a phone photo of a thermal receipt easy for OCR.

Steps (each a separate function so they can be tested and tuned alone):
  load_image       EXIF orientation fix + HEIC support, to an RGB array
  resize_longest   longest side 1600px, never upscaling past 2x
  to_gray          grayscale
  enhance_contrast CLAHE, to lift faded thermal print
  denoise          light non-local-means to remove grain
  deskew           straighten when the text leans 0.5-15 degrees

The result stays grayscale: EasyOCR reads cleaned grayscale better than a hard
black-and-white threshold, so we never binarise.
"""

from __future__ import annotations

import io

import cv2
import numpy as np
from PIL import Image, ImageOps

try:
    import pillow_heif

    pillow_heif.register_heif_opener()
except Exception:  # pragma: no cover - optional at runtime
    pillow_heif = None

TARGET_LONGEST = 1600
MAX_UPSCALE = 2.0
MIN_SKEW_DEG = 0.5
MAX_SKEW_DEG = 15.0


class BadImageError(ValueError):
    """The upload isn't an image we can decode."""


def load_image(data: bytes) -> np.ndarray:
    """Decode bytes (jpg/png/webp/heic) into an RGB numpy array with EXIF rotation applied."""
    try:
        img = Image.open(io.BytesIO(data))
        img = ImageOps.exif_transpose(img)
        img = img.convert("RGB")
    except Exception as e:  # PIL raises many kinds of errors for junk input
        raise BadImageError("Couldn't open that file as an image.") from e
    if min(img.size) < 50:
        raise BadImageError("That image is too small to read.")
    return np.array(img)


def resize_longest(img: np.ndarray, target: int = TARGET_LONGEST) -> np.ndarray:
    """Scale so the longest side is `target` px, keeping the aspect ratio and never upscaling past 2x."""
    h, w = img.shape[:2]
    scale = min(target / max(h, w), MAX_UPSCALE)
    if abs(scale - 1) < 0.05:
        return img
    interp = cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC
    return cv2.resize(img, (round(w * scale), round(h * scale)), interpolation=interp)


def to_gray(img: np.ndarray) -> np.ndarray:
    """RGB to single-channel grayscale."""
    return img if img.ndim == 2 else cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)


def denoise(gray: np.ndarray) -> np.ndarray:
    """Remove sensor noise and paper grain."""
    # Light non-local-means: removes grain without eating thin thermal strokes.
    return cv2.fastNlMeansDenoising(gray, None, h=7, templateWindowSize=7, searchWindowSize=21)


def enhance_contrast(gray: np.ndarray) -> np.ndarray:
    """CLAHE: local contrast boost that rescues faded thermal print and uneven lighting."""
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    return clahe.apply(gray)


def estimate_skew(gray: np.ndarray) -> float:
    """Estimate text angle in degrees (positive = text rises to the right… in image coords, see deskew).

    Smears characters horizontally into line-shaped blobs, fits a rotated
    rectangle to each long thin blob and takes the length-weighted median angle.
    """
    h, w = gray.shape[:2]
    bw = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 31, 15)
    kx = max(15, w // 45)
    blobs = cv2.morphologyEx(bw, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (kx, 3)))
    blobs = cv2.morphologyEx(blobs, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (kx // 2, 1)))
    contours, _ = cv2.findContours(blobs, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    angles: list[tuple[float, float]] = []
    for c in contours:
        (_, _), (rw, rh), ang = cv2.minAreaRect(c)
        if rw < rh:
            rw, rh = rh, rw
            ang -= 90
        while ang <= -45:
            ang += 90
        while ang > 45:
            ang -= 90
        if rw > 6 * rh and rw > w * 0.06 and rh < h * 0.04:
            angles.append((ang, rw))
    if len(angles) < 3:
        return 0.0
    angles.sort()
    total = sum(wt for _, wt in angles)
    acc = 0.0
    for ang, wt in angles:
        acc += wt
        if acc >= total / 2:
            return float(ang)
    return 0.0


def deskew(gray: np.ndarray, angle: float | None = None) -> tuple[np.ndarray, float]:
    """Rotate the image straight. Only acts on angles between 0.5 and 15 degrees; returns (image, angle used)."""
    if angle is None:
        angle = estimate_skew(gray)
    if abs(angle) < MIN_SKEW_DEG or abs(angle) > MAX_SKEW_DEG:
        return gray, 0.0
    h, w = gray.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    border = int(np.median(gray[:, :5]))  # fill with the photo's own edge colour
    rotated = cv2.warpAffine(gray, m, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=border)
    return rotated, angle


def preprocess(image_bytes: bytes) -> np.ndarray:
    """Full preprocessing chain: returns the cleaned grayscale image to OCR."""
    rgb = load_image(image_bytes)
    rgb = resize_longest(rgb)
    gray = to_gray(rgb)
    gray = enhance_contrast(gray)
    gray = denoise(gray)
    gray, _ = deskew(gray)
    return gray

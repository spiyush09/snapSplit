"""API tests with FastAPI's TestClient. The sample-bill tests run the real EasyOCR pipeline (slow, ~10 s each)."""

from __future__ import annotations

import io
import json
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.ocr.preprocess import BadImageError, deskew, estimate_skew, load_image, preprocess, resize_longest

SAMPLES = Path(__file__).resolve().parent.parent / "samples"
SAMPLE_NAMES = ["bill_cafe", "bill_service_charge", "bill_discount"]

pytestmark = pytest.mark.filterwarnings("ignore::UserWarning")


def png(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def edit_distance(a: str, b: str) -> int:
    """Levenshtein distance, case-insensitive."""
    a, b = a.lower(), b.lower()
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:  # the lifespan loads the EasyOCR model once
        yield c


def test_health(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "ocr_ready": True}


@pytest.mark.parametrize("name", SAMPLE_NAMES)
def test_sample_bill(client, name):
    expected = json.loads((SAMPLES / f"{name}.expected.json").read_text())
    image = (SAMPLES / f"{name}.png").read_bytes()
    res = client.post("/api/scan", files={"file": (f"{name}.png", image, "image/png")})
    assert res.status_code == 200, res.text
    data = res.json()

    assert len(data["items"]) == len(expected["items"])
    assert data["grand_total"] == expected["grand_total"]
    for got, want in zip(data["items"], expected["items"]):
        assert edit_distance(got["name"], want["name"]) <= 2, (got["name"], want["name"])
        assert (got["qty"], got["price"]) == (want["qty"], want["price"])
    assert [(c["type"], c["amount"]) for c in data["charges"]] == [(c["type"], c["amount"]) for c in expected["charges"]]
    assert data["subtotal"] == expected["subtotal"]
    assert data["restaurant_name"].lower() == expected["restaurant_name"].lower()
    assert data["warnings"] == []
    assert data["items"][0]["id"] == "item_1" and data["charges"][0]["id"] == "charge_1"
    assert data["processing_ms"] > 0


def test_wrong_file_type_is_400(client):
    res = client.post("/api/scan", files={"file": ("notes.txt", b"hello", "text/plain")})
    assert res.status_code == 400
    assert res.json() == {"detail": "That file isn't an image we can read. Try a JPG or PNG."}


def test_corrupt_image_is_400(client):
    res = client.post("/api/scan", files={"file": ("bill.jpg", b"\xff\xd8not really a jpeg", "image/jpeg")})
    assert res.status_code == 400
    assert res.json()["detail"] == "That file isn't an image we can read. Try a JPG or PNG."


def test_missing_file_is_400(client):
    assert client.post("/api/scan").status_code == 400


def test_over_10mb_is_413(client):
    big = b"\x89PNG" + b"0" * (10 * 1024 * 1024 + 10)
    res = client.post("/api/scan", files={"file": ("big.png", big, "image/png")})
    assert res.status_code == 413
    assert res.json() == {"detail": "That photo is over 10 MB. Try a smaller one."}


def test_blank_image_is_422(client):
    res = client.post("/api/scan", files={"file": ("blank.png", png(Image.new("RGB", (600, 900), "white")), "image/png")})
    assert res.status_code == 422
    assert res.json() == {"detail": "Couldn't find any text on this bill. Try a clearer, well-lit photo."}


def test_unexpected_error_is_500(client, monkeypatch):
    import app.main as main

    def boom(_: bytes) -> None:
        raise RuntimeError("kaboom")

    monkeypatch.setattr(main, "scan_bill", boom)
    res = client.post("/api/scan", files={"file": ("x.png", png(Image.new("RGB", (60, 60), "white")), "image/png")})
    assert res.status_code == 500
    assert res.json() == {"detail": "Something went wrong reading the bill. Try again."}


# ---------------------------------------------------------------- preprocessing


def test_preprocess_returns_grayscale_1600():
    out = preprocess((SAMPLES / "bill_cafe.png").read_bytes())
    assert out.ndim == 2 and max(out.shape) == 1600


def test_resize_never_upscales_past_2x():
    small = np.zeros((300, 200, 3), dtype=np.uint8)
    assert resize_longest(small).shape[:2] == (600, 400)


def test_deskew_straightens_a_tilted_bill():
    gray = load_image((SAMPLES / "bill_service_charge.png").read_bytes())[:, :, 0]
    tilted = np.array(Image.fromarray(gray).rotate(4, fillcolor=28, resample=Image.BICUBIC))
    angle = estimate_skew(tilted)
    assert 2 < abs(angle) < 6
    straight, used = deskew(tilted, angle)
    assert used == angle
    assert abs(estimate_skew(straight)) < 1


def test_deskew_ignores_tiny_and_huge_angles():
    gray = np.full((200, 200), 255, dtype=np.uint8)
    assert deskew(gray, 0.3)[1] == 0.0
    assert deskew(gray, 20.0)[1] == 0.0


def test_load_image_rejects_junk():
    with pytest.raises(BadImageError):
        load_image(b"definitely not an image")


def test_compressed_discount_receipt(client):
    """A low-resolution minus sign can be read as a leading five."""
    import cv2

    image = cv2.imread(str(SAMPLES / "bill_discount.png"))
    h, w = image.shape[:2]
    small = cv2.resize(image, (480, round(h * 480 / w)), interpolation=cv2.INTER_AREA)
    ok, encoded = cv2.imencode(".jpg", small, [cv2.IMWRITE_JPEG_QUALITY, 74])
    assert ok
    response = client.post("/api/scan", files={"file": ("small.jpg", encoded.tobytes(), "image/jpeg")})
    assert response.status_code == 200
    bill = response.json()
    assert bill["charges"][0]["amount"] == -5200
    assert bill["grand_total"] == 49100
    assert bill["warnings"] == []

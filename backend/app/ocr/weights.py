"""Install the pinned English PP-OCRv4 recognizer at setup time."""
from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

MODEL = Path(__file__).resolve().parents[2] / ".models" / "en_PP-OCRv4_rec_mobile.onnx"
URL = "https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/v3.10.0/onnx/PP-OCRv4/rec/" + MODEL.name
DIGEST = "e8770c967605983d1570cdf5352041dfb68fa0c21664f49f47b155abd3e0e318"


def verify(path: Path) -> None:
    if not path.is_file() or sha256(path.read_bytes()).hexdigest() != DIGEST:
        raise RuntimeError(f"Missing or invalid PP-OCRv4 model at {path}. Run python -m app.ocr.weights from backend.")


def install(path: Path = MODEL) -> None:
    if path.is_file() and sha256(path.read_bytes()).hexdigest() == DIGEST:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        staged = Path(tmp.name)
    try:
        with urlopen(URL, timeout=90) as response:
            staged.write_bytes(response.read(8 * 1024 * 1024))
        verify(staged)
        staged.replace(path)
    finally:
        staged.unlink(missing_ok=True)


if __name__ == "__main__":
    install()

"""Data shapes shared by the OCR pipeline and the API."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal, Optional

from pydantic import BaseModel

ChargeType = Literal["tax", "service", "discount", "roundoff", "other"]


# ---------- internal pipeline types ----------


@dataclass
class OcrBox:
    """One recognized text box. Coordinates may be None so tests can build lines from plain text."""

    text: str
    confidence: float = 1.0
    x_min: Optional[float] = None
    x_max: Optional[float] = None
    y_min: Optional[float] = None
    y_max: Optional[float] = None

    @property
    def y_center(self) -> float:
        """Vertical centre of the box (0 when the box has no position)."""
        return ((self.y_min or 0) + (self.y_max or 0)) / 2

    @property
    def height(self) -> float:
        """Box height in pixels (0 when the box has no position)."""
        return (self.y_max or 0) - (self.y_min or 0)


@dataclass
class OcrLine:
    """A row of boxes on the bill, ordered left to right."""

    boxes: list[OcrBox]

    @property
    def text(self) -> str:
        """Box texts joined by single spaces."""
        return " ".join(b.text for b in self.boxes)

    @property
    def tokens(self) -> list[str]:
        """Box texts in left-to-right order."""
        return [b.text for b in self.boxes]

    @property
    def confidence(self) -> float:
        """The weakest box decides how much we trust the line."""
        return min((b.confidence for b in self.boxes), default=0.0)

    @property
    def y(self) -> float:
        """Mean vertical centre of the line's boxes."""
        return sum(b.y_center for b in self.boxes) / len(self.boxes) if self.boxes else 0.0

    @property
    def x0(self) -> Optional[float]:
        """Left edge of the line, if positions are known."""
        xs = [b.x_min for b in self.boxes if b.x_min is not None]
        return min(xs) if xs else None

    @property
    def height(self) -> Optional[float]:
        """Median box height, if positions are known."""
        hs = sorted(b.height for b in self.boxes if b.y_min is not None)
        return hs[len(hs) // 2] if hs else None

    @property
    def has_position(self) -> bool:
        """True when the boxes carry pixel coordinates (real OCR output)."""
        return any(b.y_min is not None for b in self.boxes)

    @classmethod
    def from_text(cls, text: str, confidence: float = 1.0) -> "OcrLine":
        """Build a position-less line, splitting on whitespace like OCR word boxes."""
        return cls([OcrBox(w, confidence) for w in text.split()])


LineKind = Literal["empty", "ignore", "header", "item", "qty_only", "charge", "tax_summary", "subtotal", "total", "text"]


@dataclass
class LineInfo:
    kind: LineKind
    raw: str
    label: str = ""
    amount: Optional[int] = None  # paise
    qty: Optional[int] = None
    unit: Optional[int] = None
    charge_type: Optional[ChargeType] = None
    total_priority: int = 0  # 2 = grand/net total, 1 = plain "Total"
    conf: float = 1.0
    x0: Optional[float] = None
    height: Optional[float] = None
    y: Optional[float] = None
    notes: list[str] = field(default_factory=list)


# ---------- API response ----------


class ScanItem(BaseModel):
    id: str
    name: str
    qty: int
    unit_price: Optional[int]
    price: int
    confidence: float


class ScanCharge(BaseModel):
    id: str
    label: str
    type: ChargeType
    amount: int


class ScanResult(BaseModel):
    restaurant_name: Optional[str]
    items: list[ScanItem]
    charges: list[ScanCharge]
    subtotal: Optional[int]
    grand_total: Optional[int]
    warnings: list[str]
    processing_ms: int = 0

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Optional


@dataclass
class OCRPageResult:
    page_number: int
    text: str
    confidence: float
    ocr_provider: str
    ocr_model_version: str
    inference_ms: int
    box_count: int = 0
    bounding_boxes: list[Any] = field(default_factory=list)


@dataclass
class OCRDocumentResult:
    filename: str
    page_count: int
    pages: list[OCRPageResult]
    avg_confidence: float
    total_inference_ms: int
    provider_used: str
    model_version: str


class OCRProvider(ABC):
    name: str
    model_version: str
    requires_high_memory: bool = False

    @abstractmethod
    def is_available(self) -> tuple[bool, str]:
        ...

    @abstractmethod
    def extract_image(self, raw_bytes: bytes) -> OCRPageResult:
        ...

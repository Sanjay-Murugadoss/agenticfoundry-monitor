from __future__ import annotations

import re
from typing import Any

# Thresholds for 3-way Quality Gate
VERIFIED_CONFIDENCE_THRESHOLD = 0.82
REVIEW_CONFIDENCE_THRESHOLD = 0.55


def classify_quality_gate(
    confidence: float,
    has_required_fields: bool = True,
    text_length: int = 100,
) -> str:
    """Classify an extraction into VERIFIED, NEEDS_REVIEW, or REJECTED."""
    if text_length < 15 or confidence < REVIEW_CONFIDENCE_THRESHOLD:
        return "REJECTED"
    if not has_required_fields or confidence < VERIFIED_CONFIDENCE_THRESHOLD:
        return "NEEDS_REVIEW"
    return "VERIFIED"


def evaluate_ocr_page(
    text: str,
    confidence: float,
    box_count: int = 0,
) -> dict[str, Any]:
    """Evaluate OCR quality for a single page and recommend whether retry is warranted."""
    clean = (text or "").strip()
    char_count = len(clean)
    alnum_count = sum(1 for ch in clean if ch.isalnum())
    alnum_ratio = (alnum_count / char_count) if char_count > 0 else 0.0

    reasons: list[str] = []
    if char_count < 25:
        reasons.append("sparse_text")
    if confidence < 0.72:
        reasons.append("low_confidence")
    if char_count > 20 and alnum_ratio < 0.45:
        reasons.append("noisy_characters")

    # Garbled symbol runs (e.g., repeated non-ASCII noise)
    if re.search(r"[^\x20-\x7E\n\r\t]{6,}", clean):
        reasons.append("encoding_artifacts")

    quality_score = round(
        max(0.0, min(1.0, confidence * 0.7 + min(1.0, alnum_ratio) * 0.3)),
        3,
    )
    needs_retry = bool(reasons) and confidence < 0.78

    return {
        "quality_score": quality_score,
        "char_count": char_count,
        "alnum_ratio": round(alnum_ratio, 3),
        "box_count": box_count,
        "needs_retry": needs_retry,
        "reasons": reasons,
    }


def evaluate_extraction_field(
    field_name: str,
    field_value: str,
    confidence: float,
    ocr_provider: str,
    ocr_model_version: str,
    normalized_value: str | None = None,
    has_required_fields: bool = True,
) -> dict[str, Any]:
    """Build a structured field preservation record with verification metadata."""
    norm = (normalized_value if normalized_value is not None else field_value).strip()
    verification_status = classify_quality_gate(
        confidence=confidence,
        has_required_fields=has_required_fields and bool(norm),
        text_length=max(len(norm), 20),
    )
    review_status = (
        "approved"
        if verification_status == "VERIFIED"
        else ("rejected" if verification_status == "REJECTED" else "pending")
    )
    return {
        "field_name": field_name,
        "field_value": str(field_value),
        "normalized_value": norm,
        "ocr_provider": ocr_provider,
        "ocr_model_version": ocr_model_version,
        "confidence": round(float(confidence), 3),
        "verification_status": verification_status,
        "review_status": review_status,
    }

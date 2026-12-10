from __future__ import annotations

import os
import tempfile
import time
from typing import Any

from app.services.ocr.native_pdf_provider import extract_native_document
from app.services.ocr.provider_registry import get_ocr_provider
from app.services.ocr.quality_evaluator import evaluate_ocr_page

IMAGE_EXTS = (".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff", ".tif")


def detect_document_format(filename: str, content_type: str | None = None) -> str:
    lower = (filename or "").lower()
    if lower.endswith(".pdf") or (content_type and "pdf" in content_type.lower()):
        return "pdf"
    if lower.endswith(IMAGE_EXTS) or (content_type and content_type.lower().startswith("image/")):
        return "image"
    if lower.endswith(".docx"):
        return "docx"
    if lower.endswith(".xlsx"):
        return "xlsx"
    if lower.endswith(".csv"):
        return "csv"
    return "text"


def _select_fallback_provider(primary_name: str) -> str | None:
    """Return a higher-tier fallback provider if configured and distinct."""
    if primary_name != "mistral_ocr" and (os.getenv("MISTRAL_API_KEY") or "").strip():
        return "mistral_ocr"
    if primary_name != "rapidocr":
        p = get_ocr_provider("rapidocr")
        ok, _ = p.is_available()
        if ok:
            return "rapidocr"
    return None


def route_and_extract(
    filename: str,
    raw_bytes: bytes | None = None,
    file_path: str | None = None,
    preferred_provider: str = "auto",
    max_pages_scan: int = 75,
) -> dict[str, Any]:
    """Route a document through native extraction and/or OCR providers with quality retry."""
    t0 = time.perf_counter()
    fmt = detect_document_format(filename)
    pages: list[dict[str, Any]] = []
    engine_used = "native-text-parser"
    retried = False

    if fmt == "image":
        if raw_bytes is None and file_path and os.path.exists(file_path):
            with open(file_path, "rb") as f:
                raw_bytes = f.read()
        raw_bytes = raw_bytes or b""

        provider_name = (
            "rapidocr" if preferred_provider in ("auto", "", None) else preferred_provider
        )
        provider = get_ocr_provider(provider_name)
        ok, reason = provider.is_available()
        if not ok:
            fallback_name = _select_fallback_provider(provider_name)
            if fallback_name:
                provider = get_ocr_provider(fallback_name)
                ok, reason = provider.is_available()

        if ok:
            res = provider.extract_image(raw_bytes)
            q = evaluate_ocr_page(res.text, res.confidence, res.box_count)
            if q["needs_retry"]:
                retry_name = _select_fallback_provider(provider.name)
                if retry_name:
                    retry_provider = get_ocr_provider(retry_name)
                    retry_res = retry_provider.extract_image(raw_bytes)
                    if retry_res.confidence > res.confidence and len(retry_res.text) >= len(res.text):
                        res = retry_res
                        q = evaluate_ocr_page(res.text, res.confidence, res.box_count)
                        retried = True
            engine_used = f"{res.ocr_provider} ({res.ocr_model_version})"
            pages.append(
                {
                    "page": 1,
                    "text": res.text,
                    "confidence": res.confidence,
                    "box_count": res.box_count,
                    "engine": res.ocr_provider,
                    "model_version": res.ocr_model_version,
                    "quality": q,
                }
            )
        else:
            pages.append(
                {
                    "page": 1,
                    "text": (
                        f"[Image uploaded: {filename} ({len(raw_bytes)} bytes). "
                        f"OCR unavailable in current runtime: {reason}]"
                    ),
                    "confidence": 0.62,
                    "box_count": 0,
                    "engine": "image-metadata-fallback",
                    "model_version": "none",
                    "quality": evaluate_ocr_page(filename, 0.62, 0),
                }
            )
            engine_used = "image-metadata-fallback"
    else:
        tmp_path: str | None = None
        target_path = file_path
        if not target_path and raw_bytes is not None:
            suffix = os.path.splitext(filename or "")[1] or ".bin"
            fd, tmp_path = tempfile.mkstemp(prefix="af_doc_", suffix=suffix)
            os.close(fd)
            with open(tmp_path, "wb") as f:
                f.write(raw_bytes)
            target_path = tmp_path

        try:
            if target_path and os.path.exists(target_path):
                native_pages, native_engine = extract_native_document(
                    filename=filename,
                    file_path=target_path,
                    max_pages_scan=max_pages_scan,
                )
                engine_used = native_engine
                for p in native_pages:
                    q = evaluate_ocr_page(p.get("text", ""), float(p.get("confidence", 0.85)), 0)
                    pages.append(
                        {
                            "page": p.get("page", len(pages) + 1),
                            "text": p.get("text", ""),
                            "confidence": float(p.get("confidence", 0.85)),
                            "box_count": int(p.get("box_count", 0)),
                            "engine": p.get("engine", native_engine),
                            "model_version": p.get("model_version", "native-v1"),
                            "quality": q,
                        }
                    )
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass

    if not pages:
        pages.append(
            {
                "page": 1,
                "text": f"No extractable text found in {filename}.",
                "confidence": 0.50,
                "box_count": 0,
                "engine": engine_used,
                "model_version": "none",
                "quality": evaluate_ocr_page("", 0.50, 0),
            }
        )

    avg_conf = round(sum(float(p["confidence"]) for p in pages) / len(pages), 3)
    total_ms = max(1, int((time.perf_counter() - t0) * 1000))
    return {
        "filename": filename,
        "format": fmt,
        "engine": engine_used,
        "pages": pages,
        "total_pages": len(pages),
        "avg_confidence": avg_conf,
        "retried": retried,
        "ocr_ms": total_ms,
    }

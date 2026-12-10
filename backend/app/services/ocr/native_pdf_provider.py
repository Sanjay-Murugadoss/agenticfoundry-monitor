import csv
import gc
import io
import time
from typing import Any


def extract_native_document(filename: str, file_path: str, max_pages_scan: int = 75) -> tuple[list[dict[str, Any]], str]:
    """Format-specific native parser for PDF, DOCX, XLSX, CSV, and plain text."""
    lower = (filename or "").lower()
    pages: list[dict[str, Any]] = []

    if lower.endswith(".pdf"):
        from pypdf import PdfReader

        reader = PdfReader(file_path)
        total_pages = len(reader.pages)
        indices = list(range(total_pages))
        if total_pages > max_pages_scan:
            indices = list(range(60)) + list(range(max(60, total_pages - 15), total_pages))

        for idx in indices:
            t0 = time.perf_counter()
            page = reader.pages[idx]
            txt = (page.extract_text() or "").strip()
            ms = max(1, int((time.perf_counter() - t0) * 1000))
            pages.append(
                {
                    "pageNumber": idx + 1,
                    "text": txt,
                    "confidence": 0.97 if len(txt) >= 40 else 0.65,
                    "needsOcr": len(txt) < 40,
                    "boxCount": len(txt.splitlines()),
                    "inferenceMs": ms,
                    "engine": "native-pdf-pypdf",
                    "_page_obj": page,
                }
            )
            if len(pages) % 10 == 0:
                gc.collect()
        return pages, "native_pdf"

    if lower.endswith(".csv"):
        with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
            rows = list(csv.reader(f))
        text = "\n".join(", ".join(r) for r in rows[:500])
        return [{"pageNumber": 1, "text": text, "confidence": 0.99, "needsOcr": False, "boxCount": len(rows), "inferenceMs": 2, "engine": "native-csv"}], "native_csv"

    if lower.endswith(".docx"):
        try:
            import docx  # type: ignore

            doc = docx.Document(file_path)
            text = "\n".join(p.text for p in doc.paragraphs if p.text.strip())
            return [{"pageNumber": 1, "text": text, "confidence": 0.99, "needsOcr": False, "boxCount": len(doc.paragraphs), "inferenceMs": 5, "engine": "native-docx"}], "native_docx"
        except Exception:
            pass

    if lower.endswith(".xlsx"):
        try:
            import openpyxl  # type: ignore

            wb = openpyxl.load_workbook(file_path, read_only=True, data_only=True)
            out_pages = []
            for idx, sheet in enumerate(wb.worksheets, start=1):
                lines = [", ".join(str(c or "") for c in row) for row in sheet.iter_rows(values_only=True, max_row=200)]
                out_pages.append({"pageNumber": idx, "text": "\n".join(lines), "confidence": 0.99, "needsOcr": False, "boxCount": len(lines), "inferenceMs": 5, "engine": "native-xlsx"})
            return out_pages or [{"pageNumber": 1, "text": "", "confidence": 0.8, "needsOcr": False, "boxCount": 0, "inferenceMs": 1, "engine": "native-xlsx"}], "native_xlsx"
        except Exception:
            pass

    # Fallback: plain text / markdown / unknown text
    with open(file_path, "rb") as f:
        decoded = f.read(2 * 1024 * 1024).decode("utf-8", errors="ignore")
    chunks = [c.strip() for c in decoded.split("\f") if c.strip()] or [decoded.strip()]
    pages = [
        {"pageNumber": idx, "text": chunk, "confidence": 0.98, "needsOcr": False, "boxCount": len(chunk.splitlines()), "inferenceMs": 2, "engine": "structured-text"}
        for idx, chunk in enumerate(chunks[:100], start=1)
    ]
    return pages, "structured_text"

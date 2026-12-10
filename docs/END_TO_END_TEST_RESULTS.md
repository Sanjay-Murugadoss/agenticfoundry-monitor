# End-to-End Verification Results

## Backend (`pytest -v`)
- **Result**: `15 passed, 1 warning in 33.68s` (Exit code `0`)
- **Covered**:
  - Health, diagnostics, open-access compatibility, CORS preflight for Render origin
  - PP-OCR image & upload pipeline, presets, parts, maintenance, knowledge, scheduler
  - OCR provider registry & 512 MB low-RAM safety (`ENABLE_RAPIDOCR=false`)
  - Quality gate (`VERIFIED | NEEDS_REVIEW | REJECTED`), document router, durable `OCRJob` / `DocumentRecord` / `UsageCostRecord` / `ExtractedFieldRecord`
  - BM25 RAG chat citations, Global Search (`/api/search`), Documents (`/api/documents`), Operational Reports (`/api/reports/summary`, `/api/reports/export.csv`)
  - Integrations (`/api/integrations`, `/api/ocr/providers`, `/api/vessels`)
  - Webhook-only mode seeding & ingest

## Frontend (`npx tsc --noEmit && npm test && npm run build`)
- **TypeScript**: Exit code `0`
- **Vitest**: `5 passed` (`normalizeApiBaseUrl`, `formatters and themes`)
- **Vite Production Build**: Exit code `0` with route-level `React.lazy` code splitting across all pages (`dist/assets/index-ChziuNPu.css` `23.22 kB`, `Dashboard` `411.05 kB`, `index` `303.36 kB`).

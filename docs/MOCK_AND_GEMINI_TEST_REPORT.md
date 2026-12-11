# AgenticFoundry — Mock Data & Gemini Testing Report

## 1. Environment & Mode Architecture
- **Mode A (`demo_mock`)**: Zero external AI calls, zero Gemini charges. Generates isolated synthetic marine data (`DEMO-` / `[DEMO]` markers) across 5 vessels, 10 equipment types, 100 spare parts, 80 maintenance jobs, 20 ship manuals, and 50 historical executions.
- **Mode B (`live_gemini`)**: Uses `backend/app/services/gemini_service.py` with `GEMINI_API_KEY` (server-side only, never exposed to frontend), `GEMINI_MODEL=gemini-3.5-flash-lite` (configurable), daily budget enforcement (`GEMINI_DAILY_BUDGET_USD=1.00`), concurrency semaphore (`GEMINI_MAX_CONCURRENT_REQUESTS=2`), and prompt caching.

## 2. Automated Test Results (Observed)
- **Backend (`cd backend && .venv/bin/pytest -v`)**: **16 passed, 0 failed** (`35.29s`).
  - `test_testing_mode_demo_data_isolation_and_suites`: Verified mode switching without data loss, 100+ demo parts / 80+ jobs / 20+ docs / 50+ executions generation, isolated demo reset preserving `REAL-KEEP-999`, unconfigured Gemini safety check, budget exhaustion & reset, 6/6 OCR benchmark cases, >=28/30 BM25 RAG evaluation cases, and 6/6 agent & marine workflow checks.
- **Frontend (`cd frontend && npx tsc --noEmit && npm test && npm run build`)**:
  - TypeScript: Exit code `0`.
  - Vitest: **5 passed, 0 failed**.
  - Vite Production Build: Exit code `0` (`TestingCentrePage` code-split into `10.41 kB` chunk).

## 3. Gemini Usage & Limitations Observed
- **Live Gemini Requests**: `0` executed in local test suite because `GEMINI_API_KEY` is not set locally (safety guard verified `connectionStatus: "not_configured"` and skipped live calls).
- **To Enable Live Gemini on Render**: Set `GEMINI_API_KEY`, `GEMINI_ENABLED=true`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_DAILY_BUDGET_USD=1.00` in Render backend environment variables, then open `/testing` and click **Test Gemini Connection**.
- **Deployment Note**: Local commits (`7d441e9` and the testing-centre commit) are ready on `main`; pushing to `origin main` requires authenticating git as `Sanjay-Murugadoss` (currently `Sanjay-Program` returned HTTP 403).

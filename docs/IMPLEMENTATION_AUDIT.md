# Implementation Audit — AgenticFoundry Marine & Workflow Command Platform

## 1. What Currently Works
- **FastAPI Backend (`backend/app/`)**: Health (`/api/health`, `/api/diagnostics`), SSE stream (`/api/stream/events`), Dashboard Metrics (`/api/dashboard/metrics`), Executions CRUD/Compare/CSV (`/api/executions/*`), 6-Agent Marine Pipeline (`/api/pipeline/upload`, `/init`, `/chunk`, `/complete`, `/run`, `/demo-ocr`, `/call`), Parts & Maintenance (`/api/parts`, `/api/maintenance`, `/auto-balance`), Knowledge RAG (`/api/knowledge/chat`, `/pages`), Scheduler (`/api/scheduler`), and Admin routes (`/api/users`, `/api/access`, `/api/activity`, `/api/settings`).
- **Large File Streaming**: 2 MB chunked upload + disk-backed `pypdf` extraction in `asyncio.to_thread()` keeps Render Free Tier (`512 MB RAM`) safe from OOM and event-loop blocking.
- **Frontend (`frontend/src/`)**: 12+ routes in React 18 + TypeScript + Tailwind + Recharts + TanStack Query, 2-row sticky header, Command Palette (`Ctrl+K`), Alerts Drawer, Quick-Start Guide, and multi-theme support.
- **Deployments**: Render Blueprint (`render.yaml`) with PostgreSQL (`agenticfoundry-db`), Python 3.11.11 backend (`agenticfoundry-backend`), and Static SPA (`agenticfoundry-frontend`).

## 2. What Partially Works
- **OCR Provider Architecture**: Currently uses a single monolithic `PPOCREngine` (`ppocr_service.py`) gated by `ENABLE_RAPIDOCR`. It lacks a clean provider registry (`base.py`, `provider_registry.py`, `native_pdf_provider.py`, `rapidocr_provider.py`, `paddleocr_provider.py`, `paddleocr_vl_provider.py`, `mistral_provider.py`, `document_router.py`, `quality_evaluator.py`) and DOCX/XLSX native parsers (`python-docx`, `openpyxl`).
- **Durable Job Queue & Checkpointing**: Large uploads use in-process `asyncio.create_task` without a persistent DB job/page-checkpoint table (`ocr_jobs` / `document_pages`), meaning a container restart mid-job would lose in-flight progress.
- **RAG Retrieval**: Currently uses basic keyword term-count matching over `knowledge_chunks` without BM25 scoring, verification-status filtering, or structured citations with relevance scores.
- **Cost & Usage Monitoring**: Tracks `estimated_cost_usd` on `executions` and `model_pricing`, but lacks a dedicated `usage_cost_records` ledger separating estimated vs confirmed billed costs and OCR API vs LLM token costs.

## 3. What Is Missing
- **Production Auth Enforcement Option**: Currently all `/api/*` routes default to `Fleet Operator` (`admin`) when unauthenticated for zero-friction demo use; needs a configurable `REQUIRE_AUTH` mode (`false` for demo, `true` for strict JWT RBAC) plus rate limiting and `/api/integrations` adapter status endpoints.
- **Dedicated Integrations Endpoint (`/api/integrations`)**: Connector health/validation for Google Drive, SharePoint, Box, S3, Azure Blob, GCS, Mistral OCR, OpenAI-compatible LLM, and Ticketing (Built-in, ServiceNow, Jira SM, Freshdesk, Zoho).
- **Reusable Component Library (`frontend/src/components/`)**: Missing standardized `MetricCard`, `StatusBadge`, `DataTable`, `FilterBar`, `SearchInput`, `EmptyState`, `SkeletonLoader`, `ConfirmationDialog`, `ConfidenceIndicator`, `ChartCard`, and `IntegrationStatusCard`.
- **Dashboard 12-KPI & Multi-Chart Coverage**: Dashboard currently shows 4 KPIs and 2 charts; needs full live DB-backed KPIs (Documents, Pages, Quality Fallout, Pending Reviews, P95 Latency) and expanded Recharts visualizations.

## 4. Technical Debt & Security Findings
- **Security**: `View as` role switcher (`X-Act-As-User`) is convenient for demo mode, but must be disabled when `REQUIRE_AUTH=true` in production. Previously shared n8n webhook secrets must never be committed to Git.
- **Memory Constraints (512 MB Render Free Tier)**: Loading `RapidOCR` ONNX or `PP-OCRv6 Medium` / `PaddleOCR-VL` in the primary 512 MB web process causes OOM (`502`). Heavy OCR providers must run either via Mistral OCR cloud adapter or a separate worker profile.
- **Migration Risks**: Adding new tables (`vessels`, `documents`, `ocr_jobs`, `integrations`, `usage_cost_records`) and columns must be additive (`CREATE TABLE IF NOT EXISTS` / `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`) so existing Render PostgreSQL data is never dropped.

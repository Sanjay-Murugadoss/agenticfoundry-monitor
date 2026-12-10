# AgenticFoundry — Information Architecture

## Primary Navigation Areas
1. **Overview (`/`)**: Fleet health, attention items, core KPIs, vessel readiness, charts, recent activity.
2. **Fleet (`/fleet`)**: Vessel registry (IMO, type, flag, readiness), vessel-filtered parts, maintenance, and documents.
3. **Maintenance (`/maintenance`, alias `/marine`)**: My Tasks, All Tasks, Critical, Completed, Spare Parts inventory, workload balancing.
4. **Documents (`/documents`, `/run`)**: Manual library, upload studio, chunked large-file ingestion, OCR status, 1-click demo.
5. **Knowledge (`/knowledge`)**: Marine RAG chat with page citations and indexed page browser.
6. **Workflows (`/workflows`, `/executions`, `/executions/:id`, `/compare`, `/pipeline`, `/review`)**: 6-agent orchestration, execution history, waterfall, comparison, fallout review.
7. **Reports (`/reports`)**: Operational, OCR, cost, and workload reports with CSV export.
8. **Administration (`/admin`, `/users`, `/access`, `/activity`, `/settings`)**: Users, workflow access, 7-day audit log, OCR providers, integrations, diagnostics.

## Mobile Bottom Navigation (`<768px`)
1. **Home** (`/`)
2. **Fleet** (`/fleet`)
3. **Tasks** (`/maintenance`)
4. **Docs** (`/documents`)
5. **More** (opens mobile drawer with Knowledge, Workflows, Fallout Review, Reports, Admin, Theme, Role View)

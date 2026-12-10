# AgenticFoundry — Key User Journeys

1. **Upload & Process a Ship Manual (A & B)**:
   - User opens `/run` or `/documents` -> selects file (PDF, image, DOCX, XLSX, CSV) -> selects vessel -> clicks **Run PP-OCR Extraction** -> backend chunks large files (`init`/`chunk`/`complete`) -> tracks `OCRJob` progress -> routes through 6-Agent pipeline -> lands on extracted parts, jobs, and knowledge chunks.
   - *Recovery*: Timeout/size errors show clear retry or chunked upload guidance; never leaves a silent hang.
2. **Find & Verify a Spare Part (C & D)**:
   - User searches via Global Search (`Ctrl/Cmd+K`) or `/marine` -> filters by vessel/criticality -> views part number, equipment system, manual page, and verification badge.
3. **Review Failed / Low-Confidence Extraction (E)**:
   - User opens `/review` -> sees prioritized low-confidence items -> edits part/job inline if needed -> clicks **Approve & Publish** or **Reject & Re-run**.
4. **Assign & Complete Maintenance Jobs (F, G, H, J)**:
   - Operations Manager opens `/maintenance` -> clicks **Auto-Balance Workload** or reassigns engineer -> Engineer opens **My Tasks** on phone -> taps **Start** / **Mark Complete**.
5. **Ask a Question About a Ship Manual (I)**:
   - User opens `/knowledge` -> selects vessel -> asks question -> BM25 hybrid search returns cited `[Manual · Page X]` excerpts -> clicking citation opens full page text.
6. **Diagnose Failed OCR / Export Report (L & N)**:
   - Admin opens `/reports` or `/settings` -> downloads CSV operational report or `agenticfoundry-diagnostics.json`.

# Architecture

- **Frontend (`frontend/`)**: React 18, TypeScript, Vite, Tailwind CSS, Recharts, TanStack Query, React Router v6.
- **Backend (`backend/`)**: Python 3.11, FastAPI, SQLAlchemy 2.0, `psycopg[binary]` (PostgreSQL) + SQLite fallback, `httpx`, `PyJWT`, PBKDF2-HMAC-SHA256.
- **Real-time**: Server-Sent Events (`/api/stream/events`) backed by an in-process `asyncio.Queue` pub/sub bus.
- **n8n Integration (`n8n/`)**: `smart-support-desk-workflow.json` and `token-summary-code-node.js`.

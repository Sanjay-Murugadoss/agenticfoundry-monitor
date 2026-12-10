# AgenticFoundry Monitor

Production-ready n8n observability, execution intelligence, cost-forecasting, and workflow-operations command center.

## Quick Start (Local Docker Compose)

1. Copy `.env.example` to `.env` and set `N8N_API_KEY` and `N8N_WEBHOOK_SECRET`.
2. Run:
   ```bash
   docker compose up --build
   ```
3. Open `http://localhost:5173` and sign in with `admin@example.com` / `admin123`.

## Render One-Click Deployment

Push this repository to GitHub and deploy via **Render Blueprint** (`render.yaml`). Provide `N8N_API_KEY` and `N8N_WEBHOOK_SECRET` when prompted.

# Runbook

## 1. Create an n8n API Key
In n8n Cloud: **Settings → n8n API → Create an API key**. Paste it into `N8N_API_KEY` (or **Settings → n8n & General** in the UI).

## 2. Configure Webhook Header Auth
Import `n8n/smart-support-desk-workflow.json` into n8n Cloud and set Header Auth `X-Webhook-Secret` to match `N8N_WEBHOOK_SECRET`.

## 3. Troubleshooting
Open **Settings → System Diagnostics** as an admin to check database latency, n8n reachability, and download a sanitized diagnostics bundle.

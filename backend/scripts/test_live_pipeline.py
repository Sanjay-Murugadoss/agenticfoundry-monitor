import os
import sys
import time
import httpx

N8N_WEBHOOK_URL = os.getenv(
    "N8N_TICKET_WEBHOOK_URL",
    "https://sanjayagenticfoundry.app.n8n.cloud/webhook/smart-support-ticket",
)
N8N_WEBHOOK_SECRET = os.getenv("N8N_WEBHOOK_SECRET", "")
WORKFLOW_ID = os.getenv("WORKFLOW_ID", "ijcMebTqkAFHkzd9")
BACKEND_URL = os.getenv("BACKEND_URL", "https://agenticfoundry-backend.onrender.com").rstrip("/")
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@example.com")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "admin123")


def timed_request(client: httpx.Client, method: str, url: str, **kwargs):
    t0 = time.perf_counter()
    resp = client.request(method, url, **kwargs)
    ms = round((time.perf_counter() - t0) * 1000, 1)
    return resp, ms


def main() -> int:
    if not N8N_WEBHOOK_SECRET:
        print("ERROR: Set N8N_WEBHOOK_SECRET environment variable before running.")
        return 1

    results: list[tuple[str, int, float, str]] = []
    passed = 0
    failed = 0

    def record(name: str, ok: bool, status: int, ms: float, detail: str):
        nonlocal passed, failed
        tag = "PASS" if ok else "FAIL"
        if ok:
            passed += 1
        else:
            failed += 1
        results.append((f"[{tag}] {name}", status, ms, detail))

    with httpx.Client(timeout=60.0) as client:
        # Step 1.1: Security Check (401)
        r, ms = timed_request(
            client,
            "POST",
            N8N_WEBHOOK_URL,
            headers={"X-Webhook-Secret": "wrong-secret"},
            json={"test": True},
        )
        body = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        record("n8n 401 Security Check", r.status_code == 401 and body.get("success") is False, r.status_code, ms, str(body.get("message", "")))

        # Step 1.2: Validation Check (400)
        r, ms = timed_request(
            client,
            "POST",
            N8N_WEBHOOK_URL,
            headers={"X-Webhook-Secret": N8N_WEBHOOK_SECRET},
            json={"customerName": "Test"},
        )
        body = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        record("n8n 400 Validation Check", r.status_code == 400 and bool(body.get("validationErrors")), r.status_code, ms, f"errors={body.get('validationErrors')}")

        # Step 1.3: Health Check (200)
        r, ms = timed_request(
            client,
            "POST",
            N8N_WEBHOOK_URL,
            headers={"X-Webhook-Secret": N8N_WEBHOOK_SECRET},
            json={"test": True, "requestId": "smoke-health-001"},
        )
        body = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        ok = r.status_code == 200 and body.get("success") is True and body.get("test") is True and body.get("execution", {}).get("status") == "SUCCESS"
        record("n8n 200 Health Check", ok, r.status_code, ms, f"exec={body.get('execution', {}).get('status')}")

        # Step 1.4: Live Ticket Classification (200)
        r, ms = timed_request(
            client,
            "POST",
            N8N_WEBHOOK_URL,
            headers={"X-Webhook-Secret": N8N_WEBHOOK_SECRET},
            json={
                "requestId": "smoke-ticket-001",
                "customerName": "Sanjay Murugadoss",
                "email": "sanjay@example.com",
                "subject": "Duplicate payment charged twice",
                "message": "My payment failed twice and I was charged twice on my card. Urgent!",
                "category": "billing",
            },
        )
        body = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        tok_total = body.get("tokenUsage", {}).get("total", 0)
        ok = (
            r.status_code == 200
            and body.get("success") is True
            and body.get("category") == "BILLING"
            and body.get("priority") == "HIGH"
            and body.get("assignedTeam") == "Billing Support"
            and tok_total > 0
            and str(body.get("ticketNumber", "")).startswith("TKT-")
        )
        record(
            "n8n 200 Ticket Classify",
            ok,
            r.status_code,
            ms,
            f"cat={body.get('category')} prio={body.get('priority')} tok={tok_total} tkt={body.get('ticketNumber')}",
        )

        # Step 2.1: Backend Health
        r, ms = timed_request(client, "GET", f"{BACKEND_URL}/api/health")
        body = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        n8n_conn = body.get("n8nConnected", body.get("n8n", {}).get("connected"))
        record("Backend /api/health", r.status_code == 200 and body.get("database") == "connected" and n8n_conn is True, r.status_code, ms, f"mode={body.get('mode')} db={body.get('database')} n8n={n8n_conn}")

        # Step 2.2: Admin Login
        r, ms = timed_request(
            client,
            "POST",
            f"{BACKEND_URL}/api/auth/login",
            json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
        )
        body = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        jwt = body.get("access_token") or body.get("token") or ""
        record("Backend /api/auth/login", r.status_code == 200 and bool(jwt), r.status_code, ms, f"user={body.get('user', {}).get('email')}")

        auth_headers = {"Authorization": f"Bearer {jwt}"} if jwt else {}

        # Step 2.3: Trigger Live Run via Backend
        r, ms = timed_request(
            client,
            "POST",
            f"{BACKEND_URL}/api/workflows/run",
            headers=auth_headers,
            json={
                "workflow_id": WORKFLOW_ID,
                "mode": "ticket",
                "payload": {
                    "requestId": "e2e-tech-001",
                    "customerName": "Sanjay Murugadoss",
                    "email": "sanjay@example.com",
                    "subject": "API timeout error 500",
                    "message": "Production login API is returning 500 timeout errors",
                },
            },
        )
        body = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        out = body.get("output", {})
        record(
            "Backend /api/workflows/run",
            r.status_code == 200 and out.get("category") == "TECHNICAL",
            r.status_code,
            ms,
            f"execId={body.get('executionId')} cat={out.get('category')} tok={out.get('tokenUsage', {}).get('total')}",
        )

        # Step 2.4a: Executions List
        r, ms = timed_request(client, "GET", f"{BACKEND_URL}/api/executions", headers=auth_headers)
        body = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        total_ex = body.get("total", 0)
        record("Backend /api/executions", r.status_code == 200 and total_ex >= 1, r.status_code, ms, f"persisted_total={total_ex}")

        # Step 2.4b: Dashboard Metrics
        r, ms = timed_request(client, "GET", f"{BACKEND_URL}/api/dashboard/metrics?range=7d", headers=auth_headers)
        body = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        kpis = body.get("kpis", {})
        ex_val = kpis.get("executions", {}).get("value", 0)
        tok_val = kpis.get("tokensUsed", {}).get("value", 0)
        record("Backend /api/dashboard/metrics", r.status_code == 200 and ex_val >= 1 and tok_val > 0, r.status_code, ms, f"execs={ex_val} tokens={tok_val}")

    print("\n" + "=" * 95)
    print(f"{'CHECK':<38} | {'HTTP':<4} | {'LATENCY':<9} | {'DETAILS'}")
    print("-" * 95)
    for name, status, ms, detail in results:
        print(f"{name:<38} | {status:<4} | {ms:>6.1f} ms | {detail}")
    print("=" * 95)
    print(f"SUMMARY: {passed} passed, {failed} failed")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())

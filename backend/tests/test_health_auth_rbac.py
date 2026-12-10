from tests.conftest import login_token


def test_health_and_diagnostics(client):
    h = client.get("/api/health")
    assert h.status_code == 200
    assert h.json()["database"] == "connected"

    # Zero-auth open access works without Authorization header
    diag = client.get("/api/diagnostics")
    assert diag.status_code == 200
    assert diag.json()["database"]["status"] == "connected"
    assert "api_key" not in str(diag.json()).lower()


def test_open_access_endpoints_and_login_compat(client):
    # Open access on operational endpoints without token
    for path in ("/api/dashboard/metrics", "/api/executions", "/api/settings", "/api/activity", "/api/users"):
        assert client.get(path).status_code == 200

    # Login endpoint still works for compatibility
    token = login_token(client)
    assert token


def test_cors_preflight_render_origin(client):
    resp = client.options(
        "/api/auth/login",
        headers={
            "Origin": "https://agenticfoundry-frontend.onrender.com",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type,Authorization",
        },
    )
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == "*"

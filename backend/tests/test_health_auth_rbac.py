from tests.conftest import login_token


def test_health_and_diagnostics(client):
    h = client.get("/api/health")
    assert h.status_code == 200
    assert h.json()["database"] == "connected"

    token = login_token(client)
    diag = client.get("/api/diagnostics", headers={"Authorization": f"Bearer {token}"})
    assert diag.status_code == 200
    assert diag.json()["database"]["status"] == "connected"
    assert "api_key" not in str(diag.json()).lower()


def test_login_and_rbac(client):
    bad = client.post("/api/auth/login", json={"email": "admin@example.com", "password": "wrong"})
    assert bad.status_code == 401

    admin_t = login_token(client)
    admin_h = {"Authorization": f"Bearer {admin_t}"}

    u = client.post(
        "/api/users",
        json={"name": "Bob", "email": "bob@example.com", "password": "secret123", "role": "user"},
        headers=admin_h,
    )
    assert u.status_code == 201

    bob_t = login_token(client, "bob@example.com", "secret123")
    bob_h = {"Authorization": f"Bearer {bob_t}"}

    for path in ("/api/users", "/api/settings", "/api/activity", "/api/diagnostics"):
        assert client.get(path, headers=bob_h).status_code == 403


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
    assert resp.headers.get("access-control-allow-origin") == "https://agenticfoundry-frontend.onrender.com"

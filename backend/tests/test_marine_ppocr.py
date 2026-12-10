import io
from PIL import Image, ImageDraw


def test_ppocr_image_and_upload_pipeline(client):
    # Create an in-memory PNG manual image
    img = Image.new("RGB", (400, 120), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.text((20, 40), "P/N CP-9901-X CRITICAL Qty 2", fill=(0, 0, 0))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)

    up = client.post(
        "/api/pipeline/upload",
        files={"file": ("cargo_pump_scan.png", buf, "image/png")},
        data={"vessel_name": "MV Horizon", "ticketing_target": "ServiceNow"},
    )
    assert up.status_code == 200
    data = up.json()
    assert data["ok"] is True
    assert data["partsCount"] >= 1
    assert data["jobsCount"] >= 1


def test_preset_run_parts_maintenance_knowledge_and_scheduler(client):
    # Preset run
    run_resp = client.post("/api/pipeline/run", json={"preset": "cargo-pump"})
    assert run_resp.status_code == 200
    assert run_resp.json()["partsCount"] >= 2

    # Parts & CSV export & inline update
    parts = client.get("/api/parts").json()
    assert len(parts) >= 3
    pid = parts[0]["id"]
    p_upd = client.patch(f"/api/parts/{pid}", json={"criticality": "CRITICAL", "review_status": "approved"})
    assert p_upd.status_code == 200
    assert p_upd.json()["review_status"] == "approved"

    csv_resp = client.get("/api/parts/export.csv")
    assert csv_resp.status_code == 200
    assert "Part Number" in csv_resp.text

    # Role filtering via X-Act-As-User header
    priya_m = client.get("/api/dashboard/metrics?range=7d", headers={"X-Act-As-User": "Priya"})
    assert priya_m.status_code == 200

    # Maintenance & update
    jobs = client.get("/api/maintenance").json()
    assert len(jobs) >= 2
    jid = jobs[0]["id"]
    upd = client.patch(f"/api/maintenance/{jid}", json={"status": "Completed"})
    assert upd.status_code == 200

    # Knowledge RAG chat with citations
    chat = client.post("/api/knowledge/chat", json={"question": "Cargo Pump Mechanical Seal Kit"})
    assert chat.status_code == 200
    assert len(chat.json()["citations"]) >= 1

    # Automated scheduler trigger
    sched = client.post("/api/scheduler/trigger-now")
    assert sched.status_code == 200
    assert sched.json()["ok"] is True

    # 1-Click Live PP-OCR Demo endpoint
    demo = client.post("/api/pipeline/demo-ocr", json={"vessel_name": "MV Pacific Horizon"})
    assert demo.status_code == 200
    assert demo.json()["ok"] is True
    assert demo.json()["partsCount"] >= 1

    # Maintenance workload auto-balancer
    bal = client.post("/api/maintenance/auto-balance")
    assert bal.status_code == 200
    assert bal.json()["ok"] is True
    assert sum(bal.json()["workloads"].values()) >= 1

    # Dashboard metrics includes vessels readiness strip
    m = client.get("/api/dashboard/metrics?range=7d").json()
    assert len(m["vessels"]) == 3

    # External /api/pipeline/call endpoint
    ext = client.post("/api/pipeline/call", json={"vesselName": "MV Coral Star", "text": "Replace Valve P/N V-99 (Qty 1, HIGH) Monthly."})
    assert ext.status_code == 200
    assert ext.json()["ok"] is True

    # Scheduler GET/POST & Admin routes
    assert client.get("/api/scheduler").status_code == 200
    assert client.post("/api/scheduler", json={"enabled": True, "interval_min": 30}).status_code == 200
    assert client.get("/api/users").status_code == 200
    assert client.get("/api/access/wf-cargo-pump").status_code == 200
    assert client.put("/api/access/wf-cargo-pump", json={"user_ids": [2, 3]}).status_code == 200
    assert client.get("/api/activity").status_code == 200
    assert client.patch("/api/settings", json={"ticketing_target": "Jira SM"}).status_code == 200

    # Chunked upload flow (init -> chunk -> complete)
    init_r = client.post("/api/pipeline/upload/init", json={"filename": "large_manual.txt", "vessel_name": "MV Coral Star"})
    assert init_r.status_code == 200
    uid = init_r.json()["uploadId"]
    c1 = client.post("/api/pipeline/upload/chunk", data={"upload_id": uid}, files={"chunk": ("c1", b"P/N CHUNK-101 CRITICAL Qty 2\n", "application/octet-stream")})
    assert c1.status_code == 200
    c2 = client.post("/api/pipeline/upload/chunk", data={"upload_id": uid}, files={"chunk": ("c2", b"Inspect Monthly\n", "application/octet-stream")})
    assert c2.status_code == 200
    comp = client.post("/api/pipeline/upload/complete", json={"upload_id": uid, "filename": "large_manual.txt", "vessel_name": "MV Coral Star"})
    assert comp.status_code == 200
    assert comp.json()["ok"] is True
    assert comp.json()["partsCount"] >= 1

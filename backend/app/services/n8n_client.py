from typing import Any, Optional
import httpx
from app.config import is_api_key_configured


class N8NClient:
    def __init__(self, base_url: str, api_key: str, webhook_url: str = "", webhook_secret: str = ""):
        self.base_url = (base_url or "").strip().rstrip("/")
        self.api_key = (api_key or "").strip() if is_api_key_configured(api_key) else ""
        self.webhook_url = (webhook_url or "").strip()
        self.webhook_secret = (webhook_secret or "").strip()

    def _headers(self) -> dict[str, str]:
        headers = {"Accept": "application/json"}
        if self.api_key:
            headers["X-N8N-API-KEY"] = self.api_key
        return headers

    async def check_webhook_health(self) -> tuple[bool, Optional[int], str]:
        if not self.webhook_url:
            return False, None, "Webhook URL not configured"
        headers = {"Content-Type": "application/json", "Accept": "application/json"}
        if self.webhook_secret:
            headers["X-Webhook-Secret"] = self.webhook_secret
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.post(
                    self.webhook_url,
                    json={"test": True, "requestId": "health-check"},
                    headers=headers,
                )
                ok = 200 <= resp.status_code < 300
                if ok:
                    try:
                        body = resp.json()
                        if isinstance(body, dict) and body.get("success") is False:
                            ok = False
                    except Exception:
                        pass
                return ok, resp.status_code, "ok" if ok else f"HTTP {resp.status_code}"
        except Exception as exc:
            return False, None, str(exc)

    async def check_health(self) -> dict[str, Any]:
        if not self.api_key:
            ok, status_code, msg = await self.check_webhook_health()
            return {
                "reachable": ok,
                "mode": "webhook_only",
                "webhookStatus": status_code,
                "message": msg,
            }

        if not self.base_url:
            return {
                "reachable": False,
                "mode": "rest_api",
                "webhookStatus": None,
                "message": "n8n base URL not configured",
            }
        async with httpx.AsyncClient(timeout=10.0) as client:
            try:
                resp = await client.get(
                    f"{self.base_url}/api/v1/workflows",
                    params={"limit": 1},
                    headers=self._headers(),
                )
                if resp.status_code == 200:
                    return {"reachable": True, "mode": "rest_api", "webhookStatus": None, "message": "ok"}
                return {"reachable": False, "mode": "rest_api", "webhookStatus": None, "message": f"HTTP {resp.status_code}"}
            except Exception as exc:
                return {"reachable": False, "mode": "rest_api", "webhookStatus": None, "message": str(exc)}

    async def list_workflows(self) -> list[dict[str, Any]]:
        if not self.base_url or not self.api_key:
            return []
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.get(f"{self.base_url}/api/v1/workflows", headers=self._headers())
            resp.raise_for_status()
            payload = resp.json()
            if isinstance(payload, dict) and "data" in payload:
                return payload["data"]
            if isinstance(payload, list):
                return payload
            return []

    async def list_executions(
        self,
        workflow_id: Optional[str] = None,
        status: Optional[str] = None,
        limit: int = 50,
        cursor: Optional[str] = None,
    ) -> dict[str, Any]:
        if not self.base_url or not self.api_key:
            return {"data": [], "nextCursor": None}
        params: dict[str, Any] = {"limit": limit}
        if workflow_id:
            params["workflowId"] = workflow_id
        if status:
            params["status"] = status
        if cursor:
            params["cursor"] = cursor
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.get(
                f"{self.base_url}/api/v1/executions",
                params=params,
                headers=self._headers(),
            )
            resp.raise_for_status()
            return resp.json()

    async def get_execution(self, execution_id: str, include_data: bool = True) -> dict[str, Any]:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.get(
                f"{self.base_url}/api/v1/executions/{execution_id}",
                params={"includeData": "true" if include_data else "false"},
                headers=self._headers(),
            )
            resp.raise_for_status()
            return resp.json()

    async def retry_execution(self, execution_id: str) -> dict[str, Any]:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                f"{self.base_url}/api/v1/executions/{execution_id}/retry",
                headers=self._headers(),
            )
            resp.raise_for_status()
            return resp.json()

    async def trigger_webhook(self, payload: dict[str, Any], webhook_url: Optional[str] = None) -> dict[str, Any]:
        target = (webhook_url or self.webhook_url).strip()
        if not target:
            raise ValueError("Webhook URL is not configured")
        headers = {"Content-Type": "application/json", "Accept": "application/json"}
        if self.webhook_secret:
            headers["X-Webhook-Secret"] = self.webhook_secret
        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(target, json=payload, headers=headers)
            resp.raise_for_status()
            try:
                return resp.json()
            except Exception:
                return {"raw": resp.text, "status_code": resp.status_code}

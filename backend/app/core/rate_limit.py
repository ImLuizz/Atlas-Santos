"""Cotas por processo. A identidade de rede vem da assinatura da Vercel."""

import logging
from collections import OrderedDict
from math import ceil
from time import monotonic

from app.core.config import settings
from app.core.security import hash_token
from fastapi import HTTPException, Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

logger = logging.getLogger(__name__)
MESSAGE = "Muitas solicitações. Aguarde um momento e tente novamente."


class Windows:
    """Contadores de um minuto, com memória limitada e expiração por antiguidade."""

    def __init__(self):
        self.entries = OrderedDict()

    def retry_after(self, key, maximum):
        now = monotonic()
        while self.entries and next(iter(self.entries.values()))[0] <= now:
            self.entries.popitem(last=False)
        if key not in self.entries:
            if len(self.entries) >= 20000:
                self.entries.popitem(last=False)
            self.entries[key] = [now + 60, 0]
        window = self.entries[key]
        window[1] += 1
        if window[1] > maximum:
            if window[1] == maximum + 1:
                logger.warning("Limite de solicitações atingido (%s)", key[0])
            return ceil(window[0] - now)
        return 0


def limit_login(request: Request, email: str):
    if not hasattr(request.state, "windows"):
        return
    wait = request.state.windows.retry_after(
        ("account", request.state.atlas_client, hash_token(email)),
        settings.LOGIN_ACCOUNT_PER_MINUTE,
    )
    if wait:
        raise HTTPException(429, MESSAGE, headers={"Retry-After": str(wait)})


class RateLimit:
    def __init__(self, app: ASGIApp):
        self.app = app
        self.windows = Windows()

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] == "http":
            request = Request(scope)
            client = getattr(request.state, "atlas_client", None)
            if client:
                path = scope["path"].rstrip("/")
                checks = [("api", settings.REQUESTS_PER_MINUTE)]
                if path == "/api/v1/auth/login":
                    checks.append(("login", settings.LOGINS_PER_MINUTE))
                    request.state.windows = self.windows
                if path == "/api/v1/health/monitor":
                    checks.append(("monitor", 12))
                for group, cap in checks:
                    wait = self.windows.retry_after((group, client), cap)
                    if wait:
                        return await JSONResponse(
                            {"detail": MESSAGE},
                            status_code=429,
                            headers={"Retry-After": str(wait)},
                        )(scope, receive, send)
        await self.app(scope, receive, send)

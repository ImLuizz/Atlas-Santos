"""Autenticação da Vercel antes do parser de corpo e das regras de usuário."""

import hashlib
import hmac
import re
import time
from uuid import uuid4

from app.core.config import settings
from app.db.audit import AuditLog
from app.db.session import async_session_factory
from sqlalchemy.exc import IntegrityError
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

UPLOAD_PATH = "/api/v1/photos"
TICKET_SECONDS = 90


def key_bytes():
    secret = settings.ATLAS_GATEWAY_KEY
    key = secret.get_secret_value().strip() if secret else ""
    return key.encode() if len(key) >= 32 else None


def verification_keys() -> tuple[bytes, ...]:
    """Somente a chave atual emite bilhetes. A anterior tem prazo absoluto."""
    current = key_bytes()
    if current is None:
        return ()
    previous = settings.ATLAS_GATEWAY_PREVIOUS_KEY
    deadline = settings.ATLAS_GATEWAY_PREVIOUS_UNTIL
    if previous and deadline and time.time() < deadline.timestamp():
        old = previous.get_secret_value().strip()
        if len(old) >= 32:
            return current, old.encode()
    return (current,)


def signature(key, *parts):
    return hmac.new(key, "\n".join(parts).encode(), hashlib.sha256).hexdigest()


def trusted_proxy(request, key):
    headers = request.headers
    client = headers.get("x-atlas-client", "")
    stamp = headers.get("x-atlas-time", "")
    supplied = headers.get("x-atlas-signature", "")
    if not (
        key
        and re.fullmatch("[a-f0-9]{32}", client)
        and re.fullmatch("[0-9]{10}", stamp)
        and abs(time.time() - int(stamp)) <= 60
        and re.fullmatch("[a-f0-9]{64}", supplied)
    ):
        return False
    expected = signature(
        key,
        "proxy",
        stamp,
        request.method,
        request.scope["path"],
        client,
        request.cookies.get("atlas_session", ""),
    )
    return hmac.compare_digest(supplied, expected)


def upload_ticket(session: str):
    key = key_bytes()
    if not key:
        return None
    nonce = uuid4().hex
    stamp = str(int(time.time()))
    proof = signature(key, "upload", stamp, nonce, session)
    return f"{stamp}.{nonce}.{proof}"


async def claim_upload(request, keys):
    session = request.cookies.get("atlas_session")
    ticket = request.headers.get("x-atlas-upload", "")
    match = re.fullmatch(r"([0-9]{10})\.([a-f0-9]{32})\.([a-f0-9]{64})", ticket)
    if not (keys and session and match):
        return False
    stamp, nonce, supplied = match.groups()
    if not 0 <= time.time() - int(stamp) <= TICKET_SECONDS:
        return False
    if not any(
        hmac.compare_digest(supplied, signature(key, "upload", stamp, nonce, session))
        for key in keys
    ):
        return False
    # A chave primária impede reutilização inclusive entre réplicas simultâneas.
    try:
        async with async_session_factory.begin() as db:
            db.add(
                AuditLog(
                    id=nonce,
                    action="upload_ticket_used",
                    entity_type="upload",
                    entity_id=nonce,
                )
            )
    except IntegrityError:
        return False
    return True


class Gateway:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http" or settings.ENVIRONMENT in {"development", "test"}:
            return await self.app(scope, receive, send)
        path = scope["path"]
        if path == "/health" or path in {"/docs", "/redoc", "/openapi.json"}:
            return await self.app(scope, receive, send)
        req = Request(scope)
        # O upload grande passa direto pela reescrita da Vercel. Valide a
        # origem antes de consumir o bilhete ou receber o corpo multipart.
        if req.method not in {"GET", "HEAD", "OPTIONS"}:
            origin = req.headers.get("origin")
            site = req.headers.get("sec-fetch-site")
            if (
                req.headers.get("x-atlas-request") != "1"
                or (site is not None and site != "same-origin")
                or (origin is not None and origin not in settings.CORS_ORIGINS)
            ):
                return await JSONResponse(
                    {"detail": "Origem da solicitação inválida."}, status_code=403
                )(scope, receive, send)
        keys = verification_keys()
        proxy = any(trusted_proxy(req, key) for key in keys)
        upload = (
            path == UPLOAD_PATH
            and req.method == "POST"
            and req.headers.get("content-type", "")
            .lower()
            .startswith("multipart/form-data")
        )
        if upload:
            allowed = await claim_upload(req, keys)
        else:
            allowed = proxy
        if not allowed and (
            settings.ATLAS_ENFORCE_GATEWAY
            or path.endswith("/upload-ticket")
            or path.endswith("/health/monitor")
        ):
            return await JSONResponse(
                {"detail": "Solicitação não autorizada."},
                status_code=403,
                headers={"Cache-Control": "private, no-store"},
            )(scope, receive, send)
        if proxy:
            req.state.atlas_client = req.headers["x-atlas-client"]
        await self.app(scope, receive, send)

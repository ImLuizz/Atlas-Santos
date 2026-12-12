import asyncio

from app.core.config import settings
from starlette.datastructures import Headers
from starlette.formparsers import MultiPartException
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send


class UploadLimits:
    """Limita o corpo e a memória antes de o parser multipart abrir arquivos."""

    def __init__(self, app: ASGIApp):
        self.app = app
        self.slots = asyncio.Semaphore(settings.MAX_CONCURRENT_UPLOADS)
        # Margem para limites multipart, legenda, reflexão e demais campos.
        self.maximum = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024 + 64 * 1024

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if (
            scope["type"] != "http"
            or scope["method"] != "POST"
            or scope["path"].rstrip("/") != "/api/v1/photos"
        ):
            return await self.app(scope, receive, send)
        oversized = JSONResponse({"detail": "Arquivo excede o limite permitido."}, 413)
        length = Headers(scope=scope).get("content-length", "0")
        if not length.isdecimal() or len(length) > 16 or int(length) > self.maximum:
            return await oversized(scope, receive, send)
        received = 0
        deadline = asyncio.get_running_loop().time() + 60
        failure = None

        async def bounded_receive():
            nonlocal received, failure
            try:
                async with asyncio.timeout_at(deadline):
                    message = await receive()
            except TimeoutError:
                failure = JSONResponse({"detail": "Tempo de envio excedido."}, 408)
                raise MultiPartException("Tempo de envio excedido.") from None
            received += len(message.get("body", b""))
            if received > self.maximum:
                failure = oversized
                # O parser fecha os arquivos temporários ao tratar MultiPartException.
                raise MultiPartException("Arquivo excede o limite permitido.")
            return message

        async def bounded_send(message):
            if failure is not None:
                if message["type"] == "http.response.start":
                    await failure(scope, receive, send)
                return
            await send(message)

        try:
            await asyncio.wait_for(self.slots.acquire(), timeout=5)
        except TimeoutError:
            return await JSONResponse(
                {"detail": "Aguarde alguns segundos e envie a foto novamente."},
                429,
                headers={"Retry-After": "5"},
            )(scope, receive, send)
        try:
            await self.app(scope, bounded_receive, bounded_send)
        finally:
            self.slots.release()

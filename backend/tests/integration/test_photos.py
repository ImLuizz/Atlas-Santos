from io import BytesIO

from app.core.config import settings
from app.modules.auth.seed import seed_accounts
from httpx import AsyncClient
from PIL import Image
from PIL.TiffImagePlugin import IFDRational


async def test_submission_curation_and_removal(
    async_client: AsyncClient, db_session, monkeypatch
):
    await seed_accounts(db_session)
    monkeypatch.setattr(settings, "COOKIE_SECURE", False)
    async_client.headers["X-Atlas-Request"] = "1"
    photos = "/api/v1/photos"
    login = "/api/v1/auth/login"
    student = {"email": "ana@atlas.test", "password": "Santos2026!"}
    captain = {"email": "marina@atlas.test", "password": "Santos2026!"}
    assert (await async_client.post(login, json=student)).status_code == 200

    image = BytesIO()
    exif = Image.Exif()
    exif[0x8825] = {
        1: "S",
        2: tuple(IFDRational(value) for value in (23, 58, 0)),
        3: "W",
        4: tuple(IFDRational(value) for value in (46, 20, 0)),
    }
    Image.new("RGB", (8, 8)).save(image, format="JPEG", exif=exif)
    submitted = await async_client.post(
        photos,
        data={"location_authorized": "true"},
        files={"file": ("orla.jpg", image.getvalue(), "image/jpeg")},
    )
    assert submitted.status_code == 200
    assert submitted.json()["status"] == "pending"
    photo_id = submitted.json()["id"]
    from app.integrations.storage.provider import photo_storage

    photo_storage.cache_clear()
    reopened = await async_client.get(f"{photos}/{photo_id}/image")
    assert reopened.status_code == 200
    assert Image.open(BytesIO(reopened.content)).size == (8, 8)
    assert (await async_client.get(photos)).json() == []
    mine = (await async_client.get(f"{photos}/mine")).json()
    assert [photo["id"] for photo in mine] == [photo_id]

    assert (await async_client.post(login, json=captain)).status_code == 200
    assert (await async_client.get(f"{photos}/mine")).json() == []
    queue = await async_client.get(f"{photos}/curation/queue")
    assert [photo["id"] for photo in queue.json()] == [photo_id]
    import httpx
    from pydantic import SecretStr

    def respond(request):
        import json

        payload = json.loads(request.content)
        image_part = payload["contents"][0]["parts"][0]["inlineData"]
        assert image_part["mimeType"] == "image/jpeg"
        assert request.headers["x-goog-api-key"] == "local-only"
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {"parts": [{"text": "Vista da orla."}]},
                        "finishReason": "STOP",
                    }
                ]
            },
        )

    with monkeypatch.context() as mock:
        mock.setattr(settings, "GEMINI_API_KEY", SecretStr("local-only"))
        mock.setattr(
            httpx,
            "AsyncClient",
            lambda **kw: AsyncClient(transport=httpx.MockTransport(respond), **kw),
        )
        proposal = await async_client.post(f"/api/v1/ai/photos/{photo_id}/descriptions")
        assert proposal.status_code == 200
        assert proposal.json()[0]["text"] == "Vista da orla."
    review_path = f"/api/v1/ai/photos/{photo_id}/review"
    assert (
        await async_client.post(review_path, json={"text": "Vista da orla."})
    ).status_code == 200
    approved = await async_client.post(f"{photos}/{photo_id}/approve")
    assert approved.json()["status"] == "approved"
    assert approved.json()["latitude"] == -(23 + 58 / 60)
    assert approved.json()["longitude"] == -(46 + 20 / 60)
    assert [photo["id"] for photo in (await async_client.get(photos)).json()] == [
        photo_id
    ]

    assert (await async_client.post(login, json=student)).status_code == 200
    assert (
        await async_client.post(review_path, json={"text": "Outra descrição"})
    ).status_code == 403
    assert (await async_client.get(f"{photos}/{photo_id}")).json()[
        "ai_description"
    ] == "Vista da orla."
    edited = await async_client.patch(f"{photos}/{photo_id}", json={"caption": "Orla"})
    assert edited.json()["status"] == "pending"
    assert (await async_client.delete(f"{photos}/{photo_id}")).status_code == 200
    assert (await async_client.get(f"{photos}/mine")).json() == []
    assert (await async_client.get(f"{photos}/{photo_id}/image")).status_code == 404

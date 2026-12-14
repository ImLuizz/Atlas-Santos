from datetime import UTC, datetime
from io import BytesIO
from uuid import uuid4

from app.core.config import settings
from app.modules.auth.seed import seed_accounts
from app.modules.photos.exif import exif_capture_time
from app.modules.photos.models import Photo
from app.modules.photos.repair_capture_times import repair
from httpx import AsyncClient
from PIL import Image
from PIL.TiffImagePlugin import IFDRational
from sqlalchemy.ext.asyncio import async_sessionmaker


async def test_photo_text_on_upload_and_edit(async_client, db_session, monkeypatch):
    await seed_accounts(db_session)
    monkeypatch.setattr(settings, "COOKIE_SECURE", False)
    async_client.headers["X-Atlas-Request"] = "1"
    login = await async_client.post(
        "/api/v1/auth/login",
        json={"email": "ana@atlas.test", "password": "Santos2026!"},
    )
    assert login.status_code == 200
    image = BytesIO()
    Image.new("RGB", (8, 8)).save(image, format="JPEG")
    files = {"file": ("orla.jpg", image.getvalue(), "image/jpeg")}
    path = "/api/v1/photos"
    rejected = await async_client.post(
        path, files=files, data={"caption": "orla\x00mar"}
    )
    assert rejected.status_code == 422
    assert (await async_client.get(path + "/mine")).json() == []
    caption = "Mar & céu <3 🌅"
    accepted = await async_client.post(
        path, files=files, data={"caption": caption, "reflection": "a\r\nb"}
    )
    assert accepted.status_code == 200
    assert accepted.json()["caption"] == caption
    assert accepted.json()["reflection"] == "a\nb"
    detail = path + "/" + accepted.json()["id"]
    rejected = await async_client.patch(detail, json={"reflection": "a\x1bb"})
    assert rejected.status_code == 422
    assert (await async_client.get(detail)).json()["reflection"] == "a\nb"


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
    identical_location = await async_client.patch(
        f"{photos}/{photo_id}",
        json={
            "location_authorized": True,
            "latitude": approved.json()["latitude"],
            "longitude": approved.json()["longitude"],
        },
    )
    assert identical_location.json()["status"] == "approved"
    edited = await async_client.patch(f"{photos}/{photo_id}", json={"caption": "Orla"})
    assert edited.json()["status"] == "pending"
    assert (await async_client.delete(f"{photos}/{photo_id}")).status_code == 200
    assert (await async_client.get(f"{photos}/mine")).json() == []
    assert (await async_client.get(f"{photos}/{photo_id}/image")).status_code == 404


async def test_manual_coordinates_work_with_incomplete_exif(
    async_client, db_session, monkeypatch
):
    await seed_accounts(db_session)
    monkeypatch.setattr(settings, "COOKIE_SECURE", False)
    async_client.headers["X-Atlas-Request"] = "1"
    login = await async_client.post(
        "/api/v1/auth/login",
        json={"email": "marina@atlas.test", "password": "Santos2026!"},
    )
    assert login.status_code == 200
    exif = Image.Exif()
    exif[0x8825] = {
        1: "S",
        2: (IFDRational(23), IFDRational(58)),
        3: "W",
        4: (IFDRational(46), IFDRational(20), IFDRational(0)),
    }
    exif[0x8769] = {36867: "2026:10:05 12:00:00"}
    image = BytesIO()
    Image.new("RGB", (8, 8)).save(image, "JPEG", exif=exif)
    response = await async_client.post(
        "/api/v1/photos",
        data={
            "location_authorized": "true",
            "latitude": "-23.96",
            "longitude": "-46.33",
        },
        files={"file": ("orla.jpg", image.getvalue(), "image/jpeg")},
    )
    assert response.status_code == 200
    assert response.json()["latitude"] == -23.96
    assert response.json()["longitude"] == -46.33
    assert response.json()["captured_at"].startswith("2026-10-05T15:00:00")
    uploaded = await db_session.get(Photo, response.json()["id"])
    legacy = datetime(2026, 10, 5, 12, tzinfo=UTC)
    uploaded.captured_at = legacy
    uploaded.exif_private = {}
    await db_session.commit()
    monkeypatch.setattr(
        "app.modules.photos.repair_capture_times.async_session_factory",
        async_sessionmaker(db_session.bind, expire_on_commit=False),
    )
    await repair(apply=False)
    await db_session.refresh(uploaded)
    assert uploaded.captured_at.hour == 12
    await repair(apply=True)
    await repair(apply=True)
    await db_session.refresh(uploaded)
    assert uploaded.captured_at.hour == 15
    assert uploaded.exif_private["capture_source"] == "exif"
    exif[0x8769] = {36867: "2026:10:05 12:00:00", 36881: "-04:00"}
    image = BytesIO()
    Image.new("RGB", (8, 8)).save(image, "JPEG", exif=exif)
    with Image.open(image) as original:
        assert (
            exif_capture_time(original.getexif()).isoformat()
            == "2026-10-05T16:00:00+00:00"
        )


async def test_retrying_a_batch_upload_returns_the_same_photo(
    async_client, db_session, monkeypatch
):
    await seed_accounts(db_session)
    monkeypatch.setattr(settings, "COOKIE_SECURE", False)
    async_client.headers["X-Atlas-Request"] = "1"
    login = await async_client.post(
        "/api/v1/auth/login",
        json={"email": "ana@atlas.test", "password": "Santos2026!"},
    )
    assert login.status_code == 200
    image = BytesIO()
    Image.new("RGB", (8, 8)).save(image, "JPEG")
    upload_id = str(uuid4())
    registered = []
    for _ in range(2):
        response = await async_client.post(
            "/api/v1/photos",
            data={"upload_id": upload_id},
            files={"file": ("orla.jpg", image.getvalue(), "image/jpeg")},
        )
        assert response.status_code == 200
        registered.append(response.json()["id"])
    mine = await async_client.get("/api/v1/photos/mine")
    assert registered == [mine.json()[0]["id"]] * 2
    assert len(mine.json()) == 1


async def test_student_upload_limit_is_individual_and_preserves_existing_photos(
    async_client, db_session, monkeypatch
):
    from app.modules.auth.models import User
    from sqlalchemy import select

    await seed_accounts(db_session)
    monkeypatch.setattr(settings, "COOKIE_SECURE", False)
    async_client.headers["X-Atlas-Request"] = "1"
    student = await db_session.scalar(
        select(User).where(User.email == "ana@atlas.test")
    )
    student.photo_quota = 20  # A stale stored value must not bypass the student cap.
    await db_session.commit()
    login = "/api/v1/auth/login"
    photos = "/api/v1/photos"
    await async_client.post(
        login, json={"email": student.email, "password": "Santos2026!"}
    )
    image = BytesIO()
    Image.new("RGB", (8, 8)).save(image, "JPEG")

    async def upload():
        return await async_client.post(
            photos, files={"file": ("orla.jpg", image.getvalue(), "image/jpeg")}
        )

    for _ in range(10):
        assert (await upload()).status_code == 200
    assert (await upload()).status_code == 409
    assert len((await async_client.get(f"{photos}/mine")).json()) == 10
    await async_client.post(
        login, json={"email": "marina@atlas.test", "password": "Santos2026!"}
    )
    assert (await upload()).status_code == 200

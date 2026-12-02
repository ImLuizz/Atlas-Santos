from io import BytesIO

from app.core.config import settings
from app.modules.auth.seed import seed_accounts
from PIL import Image


async def test_approved_route_is_invalidated_after_withdrawal(
    async_client, db_session, monkeypatch
):
    await seed_accounts(db_session)
    monkeypatch.setattr(settings, "COOKIE_SECURE", False)
    client = async_client
    client.headers["X-Atlas-Request"] = "1"

    async def login(name):
        response = await client.post(
            "/api/v1/auth/login",
            json={"email": name + "@atlas.test", "password": "Santos2026!"},
        )
        assert response.status_code == 200
        return response.json()

    user = await login("ana")
    image = BytesIO()
    Image.new("RGB", (8, 8)).save(image, format="JPEG")
    ids = []
    positions = [[-46.33, -23.93], [-46.34, -23.94]]
    for i, (lng, lat) in enumerate(positions):
        response = await client.post(
            "/api/v1/photos",
            files={"file": ("test.jpg", image.getvalue(), "image/jpeg")},
            data={
                "longitude": lng,
                "latitude": lat,
                "location_authorized": "true",
                "travel_day": 1,
                "captured_at": f"2026-10-05T0{8+i}:00:00Z",
            },
        )
        assert response.status_code == 200
        ids.append(response.json()["id"])
    params = {"team_id": user["team"]["id"], "travel_day": 1}
    payload = {
        "source_ids": ids,
        "stops": [
            {"photo_id": i, "position": p} for i, p in zip(ids, positions, strict=True)
        ],
        "paths": [positions],
        "provider": "local-fallback",
    }
    assert (
        await client.post("/api/v1/routes/revisions", params=params, json=payload)
    ).status_code == 403
    await login("marina")
    for i in ids:
        assert (await client.post(f"/api/v1/photos/{i}/approve")).status_code == 200
    assert (
        await client.post("/api/v1/routes/revisions", params=params, json=payload)
    ).status_code == 200
    assert (await client.get("/api/v1/routes", params=params)).json()[0]["approved"]
    geo = "/api/v1/exports/geojson"
    assert len((await client.get(geo, params=params)).json()["features"]) == 3
    await login("admin")
    assert (
        await client.post(
            f"/api/v1/photos/{ids[0]}/withdraw", json={"reason": "Privacidade"}
        )
    ).status_code == 200
    assert (await client.get("/api/v1/routes", params=params)).json() == []
    features = (await client.get(geo, params=params)).json()["features"]
    assert [f["properties"]["id"] for f in features] == [ids[1]]
    assert [
        p["id"] for p in (await client.get("/api/v1/photos", params=params)).json()
    ] == [ids[1]]
    await login("marina")
    assert (
        await client.post("/api/v1/routes/revisions", params=params, json=payload)
    ).status_code == 409

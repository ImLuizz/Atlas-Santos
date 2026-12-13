from io import BytesIO

from app.core.config import settings
from app.modules.auth.seed import seed_accounts
from app.modules.routes.jobs import extend_revision
from app.modules.routes.service import HOTEL_POSITION
from PIL import Image


async def test_hotel_preserves_previous_manual_route():
    positions = [[-46.33, -23.93], [-46.34, -23.94]]
    stops = [
        {"photo_id": str(i), "position": point, "split_after": False}
        for i, point in enumerate(positions)
    ]
    geometry, distance, provider = await extend_revision(
        {
            "provider": "local-fallback",
            "geometry": {"stops": stops, "paths": [positions]},
        },
        return_to_hotel=True,
    )
    assert geometry["paths"] == [
        [list(HOTEL_POSITION), *positions, list(HOTEL_POSITION)]
    ]
    assert geometry["stops"][1:-1] == stops
    assert distance > 0 and provider == "local-fallback"
    adjusted, _, _ = await extend_revision(
        {"provider": provider, "geometry": {**geometry, "hotel_loop": True}},
        return_to_hotel=False,
    )
    assert adjusted["paths"] == [[list(HOTEL_POSITION), *positions]]
    assert adjusted["stops"][1:] == stops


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
            {"photo_id": None, "position": HOTEL_POSITION},
            *(
                {"photo_id": i, "position": p}
                for i, p in zip(ids, positions, strict=True)
            ),
            {"photo_id": None, "position": HOTEL_POSITION},
        ],
        "paths": [[HOTEL_POSITION, *positions, HOTEL_POSITION]],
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
    route = (await client.get("/api/v1/routes", params=params)).json()[0]
    assert route["source_ids"] == [ids[1]]
    assert route["routing_status"] == "pending" and not route["approved"]
    features = (await client.get(geo, params=params)).json()["features"]
    assert [f["properties"]["id"] for f in features] == [ids[1]]
    assert [
        p["id"] for p in (await client.get("/api/v1/photos", params=params)).json()
    ] == [ids[1]]
    await login("marina")
    assert (
        await client.post("/api/v1/routes/revisions", params=params, json=payload)
    ).status_code == 409

    await login("ana")
    revoked = await client.patch(
        f"/api/v1/photos/{ids[1]}", json={"location_authorized": False}
    )
    assert revoked.status_code == 200
    await login("marina")
    assert (await client.post(f"/api/v1/photos/{ids[1]}/approve")).status_code == 200
    gallery = await client.get("/api/v1/photos", params=params)
    assert gallery.headers["cache-control"] == "private, no-store"
    assert gallery.json()[0]["latitude"] is None
    assert gallery.json()[0]["longitude"] is None
    assert (await client.get("/api/v1/routes", params=params)).json() == []
    assert (await client.get(geo, params=params)).json()["features"] == []
    png = await client.get("/api/v1/exports/png", params=params)
    assert png.headers["cache-control"] == "private, no-store"
    with Image.open(BytesIO(png.content)) as atlas:
        assert not any(color == (220, 38, 38) for _, color in atlas.getcolors(4096))


async def test_worker_recalculates_and_discards_obsolete_responses(
    async_client, db_session, monkeypatch
):
    from app.integrations.routing.base import RouteReconstructionResult
    from app.modules.routes import jobs
    from app.worker.dispatcher import JobDispatcher
    from sqlalchemy.ext.asyncio import async_sessionmaker

    sessions = async_sessionmaker(db_session.bind, expire_on_commit=False)
    monkeypatch.setattr("app.worker.dispatcher.async_session_factory", sessions)
    monkeypatch.setattr(jobs, "async_session_factory", sessions)
    queue = JobDispatcher()
    queue.register_handler("pedestrian-route", jobs.reconstruct)
    await seed_accounts(db_session)
    monkeypatch.setattr(settings, "COOKIE_SECURE", False)
    client = async_client
    client.headers["X-Atlas-Request"] = "1"
    login = await client.post(
        "/api/v1/auth/login",
        json={"email": "marina@atlas.test", "password": "Santos2026!"},
    )
    params = {"team_id": login.json()["team"]["id"], "travel_day": 1}
    image = BytesIO()
    Image.new("RGB", (8, 8)).save(image, format="JPEG")
    ids = []
    for i in range(3):
        response = await client.post(
            "/api/v1/photos",
            files={"file": ("route.jpg", image.getvalue(), "image/jpeg")},
            data={
                "latitude": -23.93,
                "longitude": -46.33 - i / 100,
                "location_authorized": "true",
                "travel_day": 1,
                "captured_at": f"2026-10-05T10:0{i}:00Z",
            },
        )
        assert response.status_code == 200
        ids.append(response.json()["id"])

    async def current():
        return (await client.get("/api/v1/routes", params=params)).json()[0]

    async def rebuild():
        return (await client.post("/api/v1/routes/rebuild", params=params)).json()[
            "rebuilt"
        ]

    calls = []

    async def walking(self, points):
        calls.append(points)
        if len(calls) == 1:
            # Remove the middle photo while the provider is still answering.
            assert (await client.delete("/api/v1/photos/" + ids[1])).status_code == 200
        coords = [[lng, lat] for lat, lng in points]
        coords.insert(1, [-46.335, -23.931])
        return RouteReconstructionResult(
            geometry_geojson={"type": "LineString", "coordinates": coords},
            estimated_distance_meters=900,
            provider_name="mapbox/walking",
        )

    monkeypatch.setattr(jobs.MapboxWalking, "calculate_pedestrian_path", walking)
    assert (await current())["routing_status"] == "pending"
    assert await rebuild() == 0
    for _ in range(3):
        assert await queue.fetch_and_process_next()
        if calls:
            break
    route = await current()
    assert (
        route["source_ids"] == [ids[0], ids[2]] and not route["geometry"]["coordinates"]
    )
    while await queue.fetch_and_process_next():
        pass
    route = await current()
    assert len(calls) == 2 and len(calls[0]) == 5 and len(calls[1]) == 4
    assert calls[1][0] == calls[1][-1] == HOTEL_POSITION[::-1]
    assert route["hotel_loop"]
    assert route["routing_status"] == "ready" and not route["approved"]
    assert route["estimated_distance_meters"] == 900
    features = (await client.get("/api/v1/exports/geojson", params=params)).json()[
        "features"
    ]
    assert features[-1]["geometry"] == route["geometry"]
    assert route["geometry"]["coordinates"][1] == [-46.335, -23.931]
    assert await rebuild() == 0
    assert not await queue.fetch_and_process_next()

    # A coordinate correction invalidates the published geometry immediately.
    changed = await client.patch("/api/v1/photos/" + ids[2], json={"longitude": -46.36})
    assert changed.status_code == 200
    assert (await current())["routing_status"] == "pending"

    async def unavailable(self, points):
        raise ValueError("NoRoute")

    monkeypatch.setattr(jobs.MapboxWalking, "calculate_pedestrian_path", unavailable)
    for _ in range(3):
        assert await queue.fetch_and_process_next()
    route = await current()
    assert (
        route["routing_status"] == "unavailable"
        and not route["geometry"]["coordinates"]
    )
    assert await rebuild() == 1
    assert await rebuild() == 0
    monkeypatch.setattr(jobs.MapboxWalking, "calculate_pedestrian_path", walking)
    assert await queue.fetch_and_process_next()
    assert (await current())["source_positions"][-1][0] == -46.36
    assert (await current())["routing_status"] == "ready"

    moved = await client.patch("/api/v1/photos/" + ids[2], json={"travel_day": 7})
    assert moved.status_code == 200
    assert await queue.fetch_and_process_next()
    assert await queue.fetch_and_process_next()
    assert not await queue.fetch_and_process_next()
    first_day, last_day = (
        await client.get("/api/v1/routes", params={"team_id": params["team_id"]})
    ).json()
    assert first_day["source_ids"] == [ids[0]] and first_day["hotel_loop"]
    assert first_day["geometry"]["coordinates"][0] == list(HOTEL_POSITION)
    assert first_day["geometry"]["coordinates"][-1] == list(HOTEL_POSITION)
    assert last_day["source_ids"] == [ids[2]] and not last_day["hotel_loop"]
    assert last_day["hotel_departure"]
    assert last_day["geometry"]["coordinates"][0] == list(HOTEL_POSITION)
    assert last_day["geometry"]["coordinates"][-1] == [-46.36, -23.93]

    stop = {"photo_id": ids[2], "position": [-46.36, -23.93]}
    hotel = {"photo_id": None, "position": HOTEL_POSITION}
    revision = {
        "source_ids": [ids[2]],
        "stops": [hotel, stop],
        "paths": [[HOTEL_POSITION, stop["position"]]],
        "provider": "local-fallback",
    }
    last_day_params = {**params, "travel_day": 7}
    assert (
        await client.post(
            "/api/v1/routes/revisions",
            params=last_day_params,
            json={
                **revision,
                "stops": [hotel, stop, hotel],
                "paths": [[HOTEL_POSITION, stop["position"], HOTEL_POSITION]],
            },
        )
    ).status_code == 422
    assert (
        await client.post(
            "/api/v1/routes/revisions", params=last_day_params, json=revision
        )
    ).status_code == 200
    assert (await client.post("/api/v1/routes/rebuild", params=last_day_params)).json()[
        "rebuilt"
    ] == 0


def test_consecutive_nearby_photographs_share_one_waypoint_without_losing_returns():
    from app.modules.routes.service import consecutive_stops

    a = (-46.33, -23.95)
    nearby = (-46.33003, -23.95003)
    b = (-46.35, -23.96)
    rows = [(str(i), *point, None) for i, point in enumerate([a] * 55 + [nearby, b, a])]
    assert consecutive_stops(rows) == [a, b, a]


async def test_rebuild_preserves_stale_manual_route(db_session):
    from uuid import uuid4

    from app.modules.auth.models import User
    from app.modules.photos.models import Photo, PhotoStatus
    from app.modules.routes.models import Route
    from app.modules.routes.service import schedule_missing_days
    from sqlalchemy import select

    await seed_accounts(db_session)
    user = await db_session.scalar(
        select(User).where(User.email == "marina@atlas.test")
    )
    photo = Photo(
        id=str(uuid4()),
        team_id=user.team_id,
        owner_id=user.id,
        original_key="original.jpg",
        derived_key="derived.jpg",
        status=PhotoStatus.APPROVED,
        travel_day=1,
        location_authorized=True,
        longitude=-46.33,
        latitude=-23.95,
    )
    geometry = {"paths": [[list(HOTEL_POSITION), [-46.34, -23.95]]], "sources": []}
    route = Route(
        id=str(uuid4()),
        team_id=user.team_id,
        travel_day=1,
        geometry=geometry,
        provider_name="local-fallback",
    )
    db_session.add_all([photo, route])
    await db_session.flush()
    assert await schedule_missing_days(db_session, user.team_id, 1) == 0
    assert await db_session.get(Route, route.id) is route
    assert route.geometry == geometry

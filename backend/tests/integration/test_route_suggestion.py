from unittest.mock import patch

import httpx
from app.core.config import settings
from app.modules.auth.seed import seed_accounts
from pydantic import SecretStr


async def test_suggestion_requires_session_and_respects_limits(
    async_client, db_session, monkeypatch
):
    await seed_accounts(db_session)
    monkeypatch.setattr(settings, "COOKIE_SECURE", False)
    monkeypatch.setattr(settings, "MAPBOX_ACCESS_TOKEN", SecretStr("test"))
    monkeypatch.setattr(settings, "MAPBOX_DIRECTIONS_DAILY_LIMIT", 1)
    async_client.headers["X-Atlas-Request"] = "1"
    path = "/api/v1/routes/suggestion"
    points = [[-46.33, -23.97], [-46.34, -23.95]]
    data = {"profile": "driving", "positions": points}
    assert (await async_client.post(path, json=data)).status_code == 401
    await async_client.post(
        "/api/v1/auth/login",
        json={"email": "ana@atlas.test", "password": "Santos2026!"},
    )
    excess = {**data, "positions": points * 13}
    assert (await async_client.post(path, json=excess)).status_code == 422
    calls = []

    def respond(request):
        calls.append(request.url.path)
        return httpx.Response(
            200,
            json={
                "code": "Ok",
                "routes": [
                    {
                        "geometry": {"type": "LineString", "coordinates": points},
                        "distance": 230,
                    }
                ],
            },
        )

    client = httpx.AsyncClient(transport=httpx.MockTransport(respond))
    with patch(
        "app.integrations.routing.mapbox.httpx.AsyncClient", return_value=client
    ):
        response = await async_client.post(path, json=data)
    assert response.json() == {"coordinates": points, "distance": 230}
    assert "/driving/-46.330000,-23.970000;" in calls[0]
    assert (await async_client.post(path, json=data)).status_code == 429

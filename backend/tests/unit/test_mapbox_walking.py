from unittest.mock import patch

import httpx
import pytest
from app.core.config import settings
from app.integrations.routing.mapbox import MapboxWalking
from pydantic import SecretStr


async def test_walking_chunks_large_days_without_duplicating_the_join(monkeypatch):
    calls = []

    def directions(request):
        assert "/mapbox/walking/" in request.url.path
        assert request.url.params["geometries"] == "geojson"
        points = [
            list(map(float, pair.split(",")))
            for pair in request.url.path.split("/")[-1].split(";")
        ]
        calls.append(points)
        return httpx.Response(
            200,
            json={
                "code": "Ok",
                "routes": [
                    {
                        "distance": 100,
                        "geometry": {"type": "LineString", "coordinates": points},
                    }
                ],
            },
        )

    client = httpx.AsyncClient(transport=httpx.MockTransport(directions))
    points = [(-23.95, -46.3 + i / 1000) for i in range(27)]
    monkeypatch.setattr(settings, "MAPBOX_ACCESS_TOKEN", SecretStr("test-token"))
    with patch(
        "app.integrations.routing.mapbox.httpx.AsyncClient", return_value=client
    ):
        route = await MapboxWalking().calculate_pedestrian_path([points[0], *points])
    assert [len(chunk) for chunk in calls] == [25, 3]
    assert calls[0][-1] == calls[1][0]
    assert len(route.geometry_geojson["coordinates"]) == 27
    assert route.estimated_distance_meters == 200


async def test_no_route_does_not_create_a_straight_line(monkeypatch):
    monkeypatch.setattr(settings, "MAPBOX_ACCESS_TOKEN", SecretStr("test-token"))
    transport = httpx.MockTransport(
        lambda _: httpx.Response(200, json={"code": "NoRoute", "routes": []})
    )
    client = httpx.AsyncClient(transport=transport)
    with (
        patch("app.integrations.routing.mapbox.httpx.AsyncClient", return_value=client),
        pytest.raises(ValueError, match="indisponível"),
    ):
        await MapboxWalking().calculate_pedestrian_path(
            [(-23.9, -46.3), (-23.91, -46.31)]
        )

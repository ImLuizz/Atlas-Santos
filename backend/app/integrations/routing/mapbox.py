from itertools import groupby
from math import isfinite
from typing import Literal

import httpx
from app.core.config import settings
from app.integrations.routing.base import (
    PedestrianRoutingAdapter,
    RouteReconstructionResult,
)
from app.integrations.usage import reserve_call


class MapboxWalking(PedestrianRoutingAdapter):
    async def calculate_pedestrian_path(
        self, waypoints: list[tuple[float, float]]
    ) -> RouteReconstructionResult:
        return await self.directions(waypoints, "walking")

    async def directions(
        self,
        waypoints: list[tuple[float, float]],
        profile: Literal["walking", "driving"],
    ) -> RouteReconstructionResult:
        waypoints = [point for point, _ in groupby(waypoints)]
        if not waypoints:
            raise ValueError("Nenhuma coordenada para reconstrução.")
        if len(waypoints) == 1:
            lat, lng = waypoints[0]
            return RouteReconstructionResult(
                geometry_geojson={
                    "type": "LineString",
                    "coordinates": [[lng, lat], [lng, lat]],
                },
                estimated_distance_meters=0,
                provider_name=f"mapbox/{profile}",
            )
        token = settings.MAPBOX_ACCESS_TOKEN
        if not token or not token.get_secret_value():
            raise RuntimeError("Configure MAPBOX_ACCESS_TOKEN no worker.")
        path = []
        distance = 0.0
        params = {
            "geometries": "geojson",
            "overview": "full",
            "access_token": token.get_secret_value(),
        }
        async with httpx.AsyncClient(timeout=12) as client:
            for start in range(0, len(waypoints) - 1, 24):
                coords = ";".join(
                    f"{lng:.6f},{lat:.6f}" for lat, lng in waypoints[start : start + 25]
                )
                await reserve_call("directions")
                response = await client.get(
                    f"https://api.mapbox.com/directions/v5/mapbox/{profile}/{coords}",
                    params=params,
                )
                response.raise_for_status()
                data = response.json()
                if data.get("code") != "Ok" or not data.get("routes"):
                    raise ValueError("Percurso pedestre indisponível.")
                route = data["routes"][0]
                points = route["geometry"]["coordinates"]
                if (
                    route["geometry"]["type"] != "LineString"
                    or len(points) < 2
                    or not all(
                        len(p) == 2 and -180 <= p[0] <= 180 and -90 <= p[1] <= 90
                        for p in points
                    )
                    or not isfinite(route["distance"])
                    or route["distance"] < 0
                ):
                    raise ValueError("Geometria pedestre inválida.")
                if path and path[-1] != points[0]:
                    raise ValueError("Trechos pedestres desconectados.")
                path.extend(points[1:] if path else points)
                distance += route["distance"]
        return RouteReconstructionResult(
            geometry_geojson={"type": "LineString", "coordinates": path},
            estimated_distance_meters=distance,
            provider_name=f"mapbox/{profile}",
        )

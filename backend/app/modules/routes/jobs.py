from app.db.session import async_session_factory
from app.integrations.routing.mapbox import MapboxWalking
from app.modules.routes.models import Route
from app.modules.routes.service import (
    HOTEL_POSITION,
    eligible_photos,
    route_distance,
    sources,
)
from sqlalchemy import update


async def extend_revision(previous):
    older = previous["geometry"]
    provider = previous["provider"]
    paths = [list(path) for path in older["paths"]]
    hotel = list(HOTEL_POSITION)
    anchor = {"photo_id": None, "position": hotel, "split_after": False}
    if provider == "mapbox/walking":
        walking = MapboxWalking()
        start = await walking.calculate_pedestrian_path(
            [hotel[::-1], paths[0][0][::-1]]
        )
        finish = await walking.calculate_pedestrian_path(
            [paths[-1][-1][::-1], hotel[::-1]]
        )
        paths[0][:0] = start.geometry_geojson["coordinates"]
        paths[-1].extend(finish.geometry_geojson["coordinates"])
    else:
        paths[0].insert(0, hotel)
        paths[-1].append(hotel)
    return (
        {
            "automatic": False,
            "stops": [anchor, *older["stops"], anchor],
            "paths": paths,
        },
        route_distance(paths),
        provider,
    )


async def reconstruct(job):
    # The route ID identifies the exact revision for which the request was queued.
    async with async_session_factory() as db:
        route = await db.get(Route, job.id)
        if (
            route is None
            or not route.geometry.get("automatic")
            or route.geometry.get("paths")
        ):
            return
        expected = route.geometry["sources"]
        previous = route.geometry.get("previous_revision")
        if expected != sources(
            await eligible_photos(db, route.team_id, route.travel_day)
        ):
            return
    if previous:
        geometry, distance, provider = await extend_revision(previous)
    else:
        lng, lat = HOTEL_POSITION
        hotel = (lat, lng)
        points = [hotel, *((lat, lng) for _, lng, lat, _ in expected), hotel]
        result = await MapboxWalking().calculate_pedestrian_path(points)
        geometry = {
            "automatic": True,
            "paths": [result.geometry_geojson["coordinates"]],
        }
        distance, provider = result.estimated_distance_meters, result.provider_name
    async with async_session_factory.begin() as db:
        # A photo change or a captain's approval replaces the ID, even mid-request.
        await db.execute(
            update(Route)
            .where(Route.id == job.id)
            .values(
                geometry={**geometry, "hotel_loop": True, "sources": expected},
                estimated_distance_meters=distance,
                provider_name=provider,
            )
        )

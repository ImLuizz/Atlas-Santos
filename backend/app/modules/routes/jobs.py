from app.db.session import async_session_factory
from app.integrations.routing.mapbox import MapboxWalking
from app.modules.routes.models import Route
from app.modules.routes.service import eligible_photos, sources
from sqlalchemy import update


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
        if expected != sources(
            await eligible_photos(db, route.team_id, route.travel_day)
        ):
            return
    result = await MapboxWalking().calculate_pedestrian_path(
        [(lat, lng) for _, lng, lat, _ in expected]
    )
    async with async_session_factory.begin() as db:
        # A photo change or a captain's approval replaces the ID, even mid-request.
        await db.execute(
            update(Route)
            .where(Route.id == job.id)
            .values(
                geometry={
                    "automatic": True,
                    "sources": expected,
                    "paths": [result.geometry_geojson["coordinates"]],
                },
                estimated_distance_meters=result.estimated_distance_meters,
                provider_name=result.provider_name,
            )
        )

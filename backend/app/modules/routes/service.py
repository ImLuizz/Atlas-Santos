from collections import defaultdict
from math import cos, hypot, radians

from app.modules.photos.models import Photo, PhotoStatus
from app.modules.routes.models import Route
from app.modules.teams.models import Team
from pydantic import BaseModel
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession


class RouteResponse(BaseModel):
    team_id: str
    travel_day: int
    geometry: dict
    provider_name: str
    estimated_distance_meters: float
    source_ids: list[str]
    source_positions: list[tuple[float, float]]
    approved: bool
    stops: list[dict]


def route_distance(paths):
    return sum(
        111_195 * hypot(b[1] - a[1], (b[0] - a[0]) * cos(radians((a[1] + b[1]) / 2)))
        for path in paths
        for a, b in zip(path, path[1:], strict=False)
    )


async def eligible_photos(db, team_id, travel_day):
    query = select(Photo).where(
        Photo.status == PhotoStatus.APPROVED,
        Photo.location_authorized.is_(True),
        Photo.latitude.is_not(None),
        Photo.longitude.is_not(None),
        Photo.travel_day.is_not(None),
    )
    if team_id:
        query = query.where(Photo.team_id == team_id)
    if travel_day:
        query = query.where(Photo.travel_day == travel_day)
    return (
        await db.scalars(query.order_by(Photo.captured_at.asc().nullslast(), Photo.id))
    ).all()


def sources(photos):
    return [
        [
            p.id,
            p.longitude,
            p.latitude,
            p.captured_at.isoformat() if p.captured_at else None,
        ]
        for p in photos
    ]


async def current_routes(db: AsyncSession, team_id=None, travel_day=None):
    stored = select(Route)
    if team_id:
        stored = stored.where(Route.team_id == team_id)
    if travel_day:
        stored = stored.where(Route.travel_day == travel_day)
    versions = {
        (r.team_id, r.travel_day): r
        for r in await db.scalars(stored.order_by(Route.updated_at, Route.id))
    }
    groups = defaultdict(list)
    for photo in await eligible_photos(db, team_id, travel_day):
        groups[(photo.team_id, photo.travel_day)].append(photo)
    result = []
    for (team, day), photos in sorted(groups.items()):
        if len(photos) < 2:
            continue
        route = versions.get((team, day))
        approved = route is not None and route.geometry.get("sources") == sources(
            photos
        )
        paths = (
            route.geometry["paths"]
            if approved
            else [[[p.longitude, p.latitude] for p in photos]]
        )
        geometry = (
            {"type": "LineString", "coordinates": paths[0]}
            if len(paths) == 1
            else {"type": "MultiLineString", "coordinates": paths}
        )
        result.append(
            RouteResponse(
                team_id=team,
                travel_day=day,
                geometry=geometry,
                provider_name=route.provider_name if approved else "local-fallback",
                approved=approved,
                stops=route.geometry["stops"] if approved else [],
                source_ids=[p.id for p in photos],
                source_positions=[(p.longitude, p.latitude) for p in photos],
                estimated_distance_meters=route_distance(paths),
            )
        )
    return result


def route_point(photo):
    if (
        photo.status == PhotoStatus.APPROVED
        and photo.location_authorized
        and photo.longitude is not None
        and photo.latitude is not None
        and photo.travel_day
    ):
        return (
            photo.team_id,
            photo.travel_day,
            photo.longitude,
            photo.latitude,
            photo.captured_at,
        )
    return None


async def invalidate_changed_day(db, before, photo):
    after = route_point(photo)
    if before == after:
        return
    for team, day in sorted({point[:2] for point in (before, after) if point}):
        await db.scalar(select(Team.id).where(Team.id == team).with_for_update())
        await db.execute(
            delete(Route).where(Route.team_id == team, Route.travel_day == day)
        )

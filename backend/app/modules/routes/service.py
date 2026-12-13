from collections import defaultdict
from math import cos, hypot, radians
from uuid import uuid4

from app.modules.photos.models import Photo, PhotoStatus
from app.modules.photos.visibility import mapped_photos
from app.modules.routes.models import Route
from app.modules.teams.models import Team
from app.worker.models import JobRecord, JobStatus
from pydantic import BaseModel
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

# Hotel Atlântico, Gonzaga. OpenStreetMap way 234472637.
HOTEL_POSITION = (-46.3332962, -23.9689478)
RETURN_TRIP_DAY = 7  # 11 de outubro


class RouteResponse(BaseModel):
    team_id: str
    travel_day: int
    geometry: dict
    provider_name: str
    estimated_distance_meters: float
    source_ids: list[str]
    source_positions: list[tuple[float, float]]
    routing_status: str
    approved: bool
    stops: list[dict]
    hotel_departure: bool = False
    hotel_loop: bool = False


def meters_between(a, b):
    return 111_195 * hypot(b[1] - a[1], (b[0] - a[0]) * cos(radians((a[1] + b[1]) / 2)))


def route_distance(paths):
    return sum(
        meters_between(a, b)
        for path in paths
        for a, b in zip(path, path[1:], strict=False)
    )


def consecutive_stops(source_rows, radius=45):
    # Preserve chronology and later returns; nearby consecutive photos share one
    # waypoint, while the route revision still tracks every underlying photo.
    result = []
    for _, lng, lat, _ in source_rows:
        point = (lng, lat)
        if not result or meters_between(result[-1], point) > radius:
            result.append(point)
    return result


async def eligible_photos(db, team_id, travel_day):
    query = mapped_photos(team_id, travel_day).where(Photo.travel_day.is_not(None))
    return (
        await db.scalars(
            query.order_by(
                Photo.captured_at.asc().nullslast(), Photo.id
            ).execution_options(populate_existing=True)
        )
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
        route = versions.get((team, day))
        valid = route is not None and route.geometry.get("sources") == sources(photos)
        if valid and day == RETURN_TRIP_DAY and route.geometry.get("hotel_loop"):
            valid = False
        paths = route.geometry.get("paths", []) if valid else []
        approved = bool(paths) and not route.geometry.get("automatic", False)
        status = "ready" if paths else "pending"
        if valid and not paths:
            job = await db.get(JobRecord, route.id)
            if job and job.status == JobStatus.FAILED:
                status = "unavailable"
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
                provider_name=route.provider_name if paths else "pending",
                routing_status=status,
                approved=approved,
                hotel_departure=bool(
                    paths
                    and (
                        route.geometry.get("hotel_departure")
                        or route.geometry.get("hotel_loop")
                    )
                ),
                hotel_loop=bool(paths and route.geometry.get("hotel_loop")),
                stops=route.geometry["stops"] if approved else [],
                source_ids=[p.id for p in photos],
                source_positions=[(p.longitude, p.latitude) for p in photos],
                estimated_distance_meters=route.estimated_distance_meters
                if paths
                else 0,
            )
        )
    return result


def route_point(photo):
    if (
        photo.status == PhotoStatus.APPROVED
        and photo.removed_at is None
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


async def invalidate_changed_day(db, before, photo, *, preserve_approved=False):
    after = route_point(photo)
    if before == after:
        return
    for team, day in sorted({point[:2] for point in (before, after) if point}):
        await db.scalar(select(Team.id).where(Team.id == team).with_for_update())
        await db.flush()
        photos = await eligible_photos(db, team, day)
        if preserve_approved:
            route = await db.scalar(
                select(Route)
                .where(Route.team_id == team, Route.travel_day == day)
                .order_by(Route.updated_at.desc(), Route.id.desc())
                .limit(1)
            )
            if (
                route
                and route.geometry.get("paths")
                and not route.geometry.get("automatic")
            ):
                actual = sources(photos)
                previous = route.geometry.get("sources", [])
                if sorted(point[:3] for point in actual) == sorted(
                    point[:3] for point in previous
                ):
                    route.geometry = {**route.geometry, "sources": actual}
                    continue
        await schedule_day(db, team, day, photos)


async def schedule_day(db, team, day, photos, previous=None):
    # The caller holds the team lock until the photo change and job commit together.
    await db.execute(
        delete(Route).where(Route.team_id == team, Route.travel_day == day)
    )
    if not photos:
        return
    generation = str(uuid4())
    geometry = {"automatic": True, "sources": sources(photos)}
    if previous:
        geometry["previous_revision"] = previous
    db.add(
        Route(
            id=generation,
            team_id=team,
            travel_day=day,
            provider_name="mapbox/walking",
            geometry=geometry,
        )
    )
    db.add(
        JobRecord(
            id=generation,
            job_type="pedestrian-route",
            payload={"team_id": team, "travel_day": day},
        )
    )


async def schedule_missing_days(db, team_id=None, travel_day=None):
    days = sorted(
        {
            (p.team_id, p.travel_day)
            for p in await eligible_photos(db, team_id, travel_day)
        }
    )
    scheduled = 0
    for team, day in days:
        await db.scalar(select(Team.id).where(Team.id == team).with_for_update())
        photos = await eligible_photos(db, team, day)
        if not photos:
            continue
        route = await db.scalar(
            select(Route)
            .where(Route.team_id == team, Route.travel_day == day)
            .order_by(Route.updated_at.desc(), Route.id.desc())
            .limit(1)
        )
        previous = None
        compatible = route and route.geometry.get("sources") == sources(photos)
        if (
            route
            and not compatible
            and route.geometry.get("paths")
            and not route.geometry.get("automatic")
        ):
            # Preserve the captain's work after an out-of-band import. Do not
            # publish stale geometry or replace it with an automatic approval.
            continue
        if compatible:
            if route.geometry.get("paths"):
                loop = route.geometry.get("hotel_loop")
                if (day != RETURN_TRIP_DAY and loop) or (
                    day == RETURN_TRIP_DAY
                    and route.geometry.get("hotel_departure")
                    and not loop
                ):
                    continue
                if not route.geometry.get("automatic"):
                    previous = {
                        "geometry": route.geometry,
                        "provider": route.provider_name,
                    }
            job = await db.get(JobRecord, route.id)
            if job and job.status in (JobStatus.QUEUED, JobStatus.PROCESSING):
                continue
            previous = previous or route.geometry.get("previous_revision")
        await schedule_day(db, team, day, photos, previous)
        scheduled += 1
    return scheduled

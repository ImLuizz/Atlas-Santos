from typing import Annotated, Literal

import httpx
from app.db.session import get_db
from app.integrations.routing.mapbox import MapboxWalking
from app.integrations.usage import DailyLimitReached
from app.modules.auth.dependencies import get_current_user, require_team_captain
from app.modules.auth.models import User
from app.modules.routes.models import Route
from app.modules.routes.service import (
    HOTEL_POSITION,
    RETURN_TRIP_DAY,
    RouteResponse,
    current_routes,
    eligible_photos,
    route_distance,
    schedule_missing_days,
    sources,
)
from app.modules.teams.models import Team
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter()
Position = tuple[
    Annotated[float, Field(ge=-180, le=180)], Annotated[float, Field(ge=-90, le=90)]
]


class Suggestion(BaseModel):
    positions: list[Position] = Field(min_length=2, max_length=25)
    profile: Literal["walking", "driving"]


@router.post("/suggestion")
async def suggest_route(
    payload: Suggestion,
    _user: User = Depends(get_current_user),
):
    try:
        result = await MapboxWalking().directions(
            [(lat, lon) for lon, lat in payload.positions], payload.profile
        )
    except DailyLimitReached:
        raise HTTPException(429, "Limite diário de trajetos atingido.") from None
    except (httpx.HTTPError, ValueError, RuntimeError, KeyError, IndexError, TypeError):
        raise HTTPException(
            503, "Não foi possível calcular o trajeto pelas ruas."
        ) from None
    return {
        "coordinates": result.geometry_geojson["coordinates"],
        "distance": result.estimated_distance_meters,
    }


class Stop(BaseModel):
    photo_id: str | None
    position: Position
    split_after: bool = False


class Revision(BaseModel):
    stops: list[Stop] = Field(min_length=2, max_length=4000)
    paths: list[Annotated[list[Position], Field(min_length=2, max_length=20000)]] = (
        Field(min_length=1, max_length=200)
    )
    source_ids: list[str]
    provider: Literal["mapbox/walking", "local-fallback"]


@router.post("/revisions")
async def approve(
    payload: Revision,
    team_id: str,
    travel_day: int = Query(ge=1, le=7),
    db: AsyncSession = Depends(get_db),
    _captain: User = Depends(require_team_captain),
):
    await db.scalar(select(Team.id).where(Team.id == team_id).with_for_update())
    photos = await eligible_photos(db, team_id, travel_day)
    positions = {p.id: (p.longitude, p.latitude) for p in photos}
    recorded = [s for s in payload.stops if s.photo_id is not None]
    if (
        not photos
        or payload.source_ids != [p.id for p in photos]
        or len(recorded) != len(photos)
        or {s.photo_id for s in recorded} != set(positions)
        or any(s.position != positions.get(s.photo_id) for s in recorded)
    ):
        raise HTTPException(409, "Os registros do dia mudaram. Atualize o percurso.")
    segments = [[]]
    for stop in payload.stops:
        segments[-1].append(stop.position)
        if stop.split_after:
            segments.append([])
    segments = [part for part in segments if len(part) > 1]
    start, finish = payload.stops[0], payload.stops[-1]
    return_to_hotel = travel_day != RETURN_TRIP_DAY
    if (
        start.photo_id is not None
        or start.position != HOTEL_POSITION
        or start.split_after
    ):
        raise HTTPException(422, "O percurso deve começar no Hotel Atlântico.")
    hotel_finish = finish.photo_id is None and finish.position == HOTEL_POSITION
    if return_to_hotel and (not hotel_finish or payload.stops[-2].split_after):
        raise HTTPException(422, "O percurso deve terminar no Hotel Atlântico.")
    if not return_to_hotel and hotel_finish:
        raise HTTPException(422, "O percurso do dia 11 não inclui retorno ao hotel.")
    if len(segments) != len(payload.paths) or (
        payload.provider == "local-fallback" and segments != payload.paths
    ):
        raise HTTPException(422, "Trechos incompatíveis com as paradas.")
    await db.execute(
        delete(Route).where(Route.team_id == team_id, Route.travel_day == travel_day)
    )
    db.add(
        Route(
            team_id=team_id,
            travel_day=travel_day,
            provider_name=payload.provider,
            estimated_distance_meters=route_distance(payload.paths),
            geometry={
                "hotel_departure": True,
                "hotel_loop": return_to_hotel,
                "sources": sources(photos),
                "paths": payload.paths,
                "stops": [s.model_dump() for s in payload.stops],
            },
        )
    )
    await db.commit()
    return {"ok": True}


@router.get("", response_model=list[RouteResponse])
async def list_routes(
    team_id: str | None = None,
    travel_day: int | None = Query(default=None, ge=1, le=7),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    return await current_routes(db, team_id, travel_day)


@router.post("/rebuild")
async def rebuild(
    team_id: str,
    travel_day: int | None = Query(default=None, ge=1, le=7),
    db: AsyncSession = Depends(get_db),
    _captain: User = Depends(require_team_captain),
):
    count = await schedule_missing_days(db, team_id, travel_day)
    await db.commit()
    return {"ok": True, "rebuilt": count}

import json
from functools import partial

from app.core.config import settings
from app.modules.auth.models import User
from app.modules.auth.seed import seed_accounts
from app.modules.photos.models import Photo, PhotoStatus
from app.modules.reflections.models import TripConclusion
from httpx import AsyncClient, MockTransport, Response
from pydantic import SecretStr
from sqlalchemy import select


async def test_only_reviewed_text_is_readable_during_a_new_revision(
    async_client, db_session, monkeypatch
):
    await seed_accounts(db_session)
    monkeypatch.setattr(settings, "COOKIE_SECURE", False)
    client = async_client
    client.headers["X-Atlas-Request"] = "1"
    path = "/api/v1/ai/conclusion"
    assert (await client.get(path)).status_code == 401

    async def login(account):
        response = await client.post(
            "/api/v1/auth/login",
            json={"email": account + "@atlas.test", "password": "Santos2026!"},
        )
        assert response.status_code == 200

    conclusion = TripConclusion(draft_text="Material reservado à revisão.")
    db_session.add(conclusion)
    await db_session.commit()
    await login("ana")
    assert (await client.get(path)).json() == {
        "status": "unavailable",
        "final_text": None,
    }
    approved = {"final_text": "Os relatos das equipes aproximam a cidade e o mar."}
    assert (await client.get(path + "/draft")).status_code == 403
    assert (await client.post(path + "/draft")).status_code == 403
    assert (await client.post(path + "/review", json=approved)).status_code == 403
    await login("caio")
    assert (await client.get(path + "/draft")).json() == {
        "draft_text": "Material reservado à revisão."
    }
    assert (
        await client.post(path + "/review", json={"final_text": " " * 25})
    ).status_code == 422
    assert (await client.post(path + "/review", json=approved)).status_code == 200
    conclusion.draft_text = "Nova revisão ainda reservada."
    conclusion.status = "draft"
    await db_session.commit()
    await login("marina")
    assert (await client.get(path)).json() == {
        "status": "approved",
        "id": conclusion.id,
        **approved,
    }


async def test_gemini_receives_approved_captions_and_reflections(
    async_client, db_session, monkeypatch
):
    await seed_accounts(db_session)
    monkeypatch.setattr(settings, "COOKIE_SECURE", False)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", SecretStr("gemini-test"))
    async_client.headers["X-Atlas-Request"] = "1"
    user = await db_session.scalar(select(User).where(User.email == "caio@atlas.test"))
    path = "/api/v1/ai/conclusion"
    calls = []
    draft = "As equipes observaram a relação entre a orla e a vida cotidiana."

    def mock_gemini(request):
        calls.append(json.loads(request.content))
        return Response(
            200,
            json={
                "candidates": [
                    {"finishReason": "STOP", "content": {"parts": [{"text": draft}]}}
                ]
            },
        )

    monkeypatch.setattr(
        "app.modules.reflections.ai.httpx.AsyncClient",
        partial(AsyncClient, transport=MockTransport(mock_gemini)),
    )
    assert (
        await async_client.post(
            "/api/v1/auth/login",
            json={"email": "caio@atlas.test", "password": "Santos2026!"},
        )
    ).status_code == 200
    assert (await async_client.post(path + "/draft")).json()["status"] == "insufficient"
    assert not calls
    for n in range(5):
        db_session.add(
            Photo(
                owner_id=user.id,
                team_id=user.team_id,
                status=PhotoStatus.PENDING if n == 4 else PhotoStatus.APPROVED,
                original_key=f"original-{n}",
                derived_key=f"derived-{n}",
                caption=f"Legenda {n}",
                reflection=f"Observação {n}" if n != 3 else None,
            )
        )
    await db_session.commit()
    response = await async_client.post(path + "/draft")
    assert response.status_code == 200
    assert response.json()["draft_text"] == draft
    assert len(calls) == 1
    records = json.loads(calls[0]["contents"][0]["parts"][0]["text"])
    assert sorted(records, key=lambda record: record["legenda"]) == [
        {
            "dia_da_viagem": None,
            "legenda": f"Legenda {n}",
            "reflexao": f"Observação {n}",
        }
        for n in range(3)
    ] + [{"dia_da_viagem": None, "legenda": "Legenda 3"}]
    assert (await async_client.get(path + "/draft")).json() == {"draft_text": draft}
    assert (await async_client.get(path)).json()["status"] == "unavailable"

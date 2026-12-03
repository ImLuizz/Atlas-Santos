from app.core.config import settings
from app.modules.auth.seed import seed_accounts
from app.modules.reflections.models import TripConclusion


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
    assert (await client.post(path + "/review", json=approved)).status_code == 403
    await login("admin")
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

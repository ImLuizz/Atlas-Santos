from datetime import UTC, datetime

import pytest
from app.core.config import settings
from app.integrations.usage import DailyLimitReached, calls_today, reserve_call
from app.modules.reflections.ai import clean_context, gemini_text
from fastapi import HTTPException
from pydantic import SecretStr


async def test_shared_budget(db_session, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_DAILY_LIMIT", 1)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", SecretStr("test"))
    await reserve_call("gemini")
    with pytest.raises(HTTPException) as error:
        await gemini_text({}, "indisponível")
    assert error.value.status_code == 429
    await reserve_call("directions")
    monkeypatch.setattr(settings, "MAPBOX_DIRECTIONS_DAILY_LIMIT", 1)
    with pytest.raises(DailyLimitReached):
        await reserve_call("directions")
    assert await calls_today(db_session, "gemini", datetime.now(UTC)) == 1


def test_clean_context():
    text = (
        "Porto de Santos @aluno nome@exemplo.test (16) 98888-0000 "
        "https://example.org/nomes 123.456.789-01 e -23.93878, -46.3241"
    )
    cleaned = clean_context(text, 500)
    assert cleaned.startswith("Porto de Santos")
    assert not any(c.isdigit() for c in cleaned)
    assert "@" not in cleaned and "example" not in cleaned
    assert clean_context("a" * 300, 200) == "a" * 200

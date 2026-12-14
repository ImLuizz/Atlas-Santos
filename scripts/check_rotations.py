"""O workflow recebe somente datas de troca, nunca os valores das chaves."""

import json
import os
from datetime import UTC, date, datetime

SERVICES = ("gateway", "gemini", "mapbox_web", "mapbox_worker", "storage", "postgres")


def check(raw: str, today: date) -> int:
    try:
        dates = json.loads(raw or "{}")
    except ValueError:
        dates = None
    if not isinstance(dates, dict):
        print("::error::Confira o formato JSON da variável ATLAS_ROTATIONS.")
        return 1
    failed = False
    for name in SERVICES:
        try:
            days = (today - date.fromisoformat(dates[name])).days
        except (TypeError, KeyError, ValueError):
            print(f"::error::{name} sem data válida de rotação. Confira o provedor.")
            failed = True
            continue
        if days < 0 or days >= 90:
            print(f"::error::{name} com rotação vencida ou data futura.")
            failed = True
        elif days >= 76:
            print(f"::warning::{name} requer troca em até {90 - days} dia(s).")
        else:
            print(f"{name} em dia.")
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(check(os.getenv("ATLAS_ROTATIONS", ""), datetime.now(UTC).date()))

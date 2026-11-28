"""Pure calendar, recurrence and execution rules, mirrored by the offline client."""

from datetime import date, datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo


def boundaries(start: str, week: int = 1) -> dict:
    if not 1 <= week <= 12:
        raise ValueError("Week must be 1..12")
    first = date.fromisoformat(start)
    week_start = first + timedelta(days=(week - 1) * 7)
    return {
        "end": (first + timedelta(days=83)).isoformat(),
        "week_start": week_start.isoformat(),
        "week_end": (week_start + timedelta(days=6)).isoformat(),
    }


def local_date(instant: str, timezone: str) -> str:
    value = datetime.fromisoformat(instant.replace("Z", "+00:00"))
    if value.tzinfo is None:
        raise ValueError("UTC offset required")
    return value.astimezone(ZoneInfo(timezone)).date().isoformat()


def recurrence(start: str, week: int, versions: list[dict]) -> list[dict]:
    """Version changes take effect at cycle-week boundaries; weekdays are ISO 1..7."""
    bounds = boundaries(start, week)
    eligible = [v for v in versions if v["effective_week"] <= week]
    if not eligible:
        return []
    version = max(eligible, key=lambda v: v["effective_week"])
    if not version.get("enabled", True):
        return []
    first_day = max(bounds["week_start"], version.get("start_date") or bounds["week_start"])
    last_day = min(bounds["week_end"], version.get("end_date") or bounds["week_end"])
    if first_day > last_day:
        return []
    base = f"{version['habit_id']}:{version['version']}:{week}"
    if version["kind"] == "quota":
        return [
            {"key": f"{base}:slot:{i}", "date": None, "slot": i}
            for i in range(1, version["quota"] + 1)
        ]
    first = date.fromisoformat(bounds["week_start"])
    result = []
    for offset in range(7):
        day = first + timedelta(days=offset)
        if first_day <= day.isoformat() <= last_day and (
            version["kind"] == "daily" or day.isoweekday() in version["weekdays"]
        ):
            result.append(
                {"key": f"{base}:day:{day.isoformat()}", "date": day.isoformat(), "slot": 0}
            )
    return result


def completion(value: str, target: str, status: str = "recorded") -> str:
    if status in {"skipped", "missed", "pending"}:
        return status
    return "completed" if Decimal(value) >= Decimal(target) else "partial"


def score(occurrences: list[dict], logs: list[dict]) -> dict:
    planned = {o["id"]: o for o in occurrences}
    events = {}
    for log in logs:
        key = log["id"]
        if key not in events or log["revision"] > events[key]["revision"]:
            events[key] = log
    latest = {}
    for log in events.values():
        key = log.get("occurrence_id")
        if key in planned and (key not in latest or log["revision"] > latest[key]["revision"]):
            latest[key] = log
    completed = sum(
        completion(log["value"], planned[key]["target"], log["status"]) == "completed"
        for key, log in latest.items()
    )
    total = len(planned)
    return {
        "completed": completed,
        "total": total,
        "percent": 100 * completed / total if total else None,
        "state": "scored" if total else "not_scored",
        "target": 85,
    }


def elapsed(start: str, today: str) -> dict:
    days = (date.fromisoformat(today) - date.fromisoformat(start)).days
    return {
        "elapsed_days": min(84, max(0, days)),
        "day": days + 1 if 0 <= days < 84 else None,
        "week": days // 7 + 1 if 0 <= days < 84 else None,
    }


def evaluate(case: dict):
    functions = {
        "boundaries": boundaries,
        "local_date": local_date,
        "recurrence": recurrence,
        "completion": completion,
        "score": score,
        "elapsed": elapsed,
    }
    return functions[case["operation"]](**case["input"])

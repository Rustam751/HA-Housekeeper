"""What a sensor used per month, day and hour, and what a repair changes about it. Pure functions.

A counter's consumption in a period is the difference of its cumulated ``sum`` at both ends, the
same number the Energy dashboard shows. For a measurement the lowest and the highest value count.
Periods follow the time zone of Home Assistant.
"""

from __future__ import annotations

from datetime import datetime, timedelta, tzinfo
from typing import Any

HOUR = 3600
LEVELS = ("year", "month", "day")
EFFECT_MONTHS = 3  # months shown for a repair that touches many of them, the largest change first


def _next_month(day: datetime) -> datetime:
    return day.replace(year=day.year + day.month // 12, month=day.month % 12 + 1)


def period(ts: float, level: str, tz: tzinfo) -> tuple[float, float]:
    """Start and end of the local year, month or day that holds ``ts``."""
    day = datetime.fromtimestamp(ts, tz).replace(hour=0, minute=0, second=0, microsecond=0, fold=0)
    if level == "year":
        start = day.replace(month=1, day=1)
        end = start.replace(year=start.year + 1)
    elif level == "month":
        start = day.replace(day=1)
        end = _next_month(start)
    else:
        start, end = day, day + timedelta(days=1)
    return start.timestamp(), end.timestamp()


def slots(ts: float, level: str, tz: tzinfo) -> list[tuple[float, float]]:
    """The months of a year, the days of a month or the hours of a day (23 or 25 at a clock change)."""
    start, end = period(ts, level, tz)
    below = {"year": "month", "month": "day"}.get(level)
    result = []
    at = start
    while at < end:
        stop = period(at, below, tz)[1] if below else at + HOUR
        result.append((at, stop))
        at = stop
    return result


def rewritten(rows: list[dict[str, Any]], block: dict[str, Any]) -> list[dict[str, Any]]:
    """The rows of one table as a repair leaves them (``tails`` first, then the rewritten rows)."""
    new = {
        row["id"]: dict(zip(block["cols"], row["new"], strict=True))
        for row in block.get("rows", [])
    }
    result = []
    for row in rows:
        item = dict(row)
        if item.get("sum") is not None:
            item["sum"] -= sum(
                t["offset"] for t in block.get("tails", []) if row["ts"] >= t["from"]
            )
        item.update(new.get(row["id"], {}))
        result.append(item)
    return result


def used(rows: list[dict[str, Any]], start: float, end: float) -> float | None:
    """Consumption between two times; None without a row in between. Nothing before counts as 0."""
    before: float = 0.0
    last: float | None = None
    for row in rows:
        if row.get("sum") is None:
            continue
        if row["ts"] < start:
            before = row["sum"]
        elif row["ts"] < end:
            last = row["sum"]
        else:
            break
    return None if last is None else last - before


def extremes(rows: list[dict[str, Any]], start: float, end: float) -> list[float] | None:
    """The lowest and the highest value of a measurement between two times."""
    inside = [r for r in rows if start <= r["ts"] < end and r.get("mean") is not None]
    if not inside:
        return None
    lows = [r["min"] if r.get("min") is not None else r["mean"] for r in inside]
    highs = [r["max"] if r.get("max") is not None else r["mean"] for r in inside]
    return [min(lows), max(highs)]


def _differs(a: float | None, b: float | None) -> bool:
    if a is None or b is None:
        return a is not b
    return abs(a - b) > max(1e-6, 1e-6 * max(abs(a), abs(b)))


def _entry(name: str, start: float, end: float, before: Any, after: Any) -> dict[str, Any]:
    return {"period": name, "start": start, "end": end, "before": before, "after": after}


def counter_effect(
    rows: list[dict[str, Any]], after: list[dict[str, Any]], tz: tzinfo, hours: bool = True
) -> list[dict[str, Any]]:
    """The consumption that changes: the hours themselves, their months and their years.

    ``rows`` and ``after`` are the same hourly rows before and after the repair, in order. ``hours``
    is off when several findings are repaired at once: the hours in between would mean nothing.
    """
    touched: list[float] = []
    old = new = 0.0
    for a, b in zip(rows, after, strict=True):
        if a.get("sum") is None or b.get("sum") is None:
            continue
        if _differs(a["sum"] - old, b["sum"] - new):
            touched.append(a["ts"])
        old, new = a["sum"], b["sum"]
    if not touched:
        return []

    def entries(name: str) -> list[dict[str, Any]]:
        found = []
        for start, end in sorted({period(ts, name, tz) for ts in touched}):
            was, now = used(rows, start, end), used(after, start, end)
            if _differs(was, now):
                found.append(_entry(name, start, end, was, now))
        return found

    months = sorted(entries("month"), key=lambda e: -abs(e["before"] - e["after"]))[:EFFECT_MONTHS]
    first, last = touched[0], touched[-1] + HOUR
    span = [_entry("range", first, last, used(rows, first, last), used(after, first, last))]
    return [
        *(span if hours else []),
        *sorted(months, key=lambda e: e["start"]),
        *entries("year")[:EFFECT_MONTHS],
    ]


def measurement_effect(
    rows: list[dict[str, Any]],
    after: list[dict[str, Any]],
    start: float,
    end: float,
    tz: tzinfo,
) -> list[dict[str, Any]]:
    """The highest and lowest value of the days a repair touches, where it changes."""
    first, last = period(start, "day", tz)[0], period(end, "day", tz)[1]
    was, now = extremes(rows, first, last), extremes(after, first, last)
    if was is None or now is None:
        return []
    return [
        _entry(name, first, last, was[i], now[i])
        for i, name in ((1, "max"), (0, "min"))
        if _differs(was[i], now[i])
    ]


def impact(entry: dict[str, Any] | None) -> float:
    """How much of the shown value is wrong, from 0 to 1, so findings of any unit can be compared."""
    if not entry or entry["before"] is None or entry["after"] is None:
        return 0.0
    top = max(abs(entry["before"]), abs(entry["after"]))
    return min(1.0, abs(entry["before"] - entry["after"]) / top) if top else 0.0

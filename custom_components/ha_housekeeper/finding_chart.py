"""The chart beside an open finding: when it was down, how its runs went, or how its battery drained.

Only for the finding somebody looks at, and only for the entities that belong to it. The runs come from
Housekeeper's own daily numbers, the rest is read from the recorder. Without data there is no chart.
"""

from __future__ import annotations

import time
from datetime import UTC, date, datetime, timedelta
from typing import Any, Final

from homeassistant.core import HomeAssistant

from . import battery_trend
from .meter import recorder_ready
from .reliability import DAY, query_runs
from .run_health import WINDOW_DAYS
from .runs import ERROR, RUNS, run_key

OUTAGE_KINDS: Final = frozenset(
    {
        "config_entry.not_loaded",
        "config_entry.reauth",
        "device.down",
        "entity.state_unavailable",
    }
)
RUN_KINDS: Final = ("run_failing", "never_ok")
MEMBER_LIMIT: Final = 50  # entities of a device or an integration that are looked at
OUTAGE_DAYS: Final = 7
NONE: Final[dict[str, Any]] = {"kind": "none"}

Span = tuple[float, float]


def chart_kind(finding: dict[str, Any]) -> str:
    """Which chart a finding gets: ``battery``, ``outage``, ``runs`` or ``none``."""
    if (finding.get("battery_hint") or {}).get("entity_id"):
        return "battery"
    if finding["rule_id"] in OUTAGE_KINDS:
        return "outage"
    return "runs" if finding["rule_id"].partition(".")[2] in RUN_KINDS else "none"


def common_spans(members: list[list[Span]]) -> list[Span]:
    """The time in which every member was down at once."""
    if not members:
        return []
    common = sorted(members[0])
    for spans in members[1:]:
        common = [
            (max(a, c), min(b, d))
            for a, b in common
            for c, d in sorted(spans)
            if max(a, c) < min(b, d)
        ]
    return common


def _joined(spans: list[Span]) -> list[Span]:
    """Spans that touch or overlap as one."""
    result: list[Span] = []
    for start, end in sorted(spans):
        if result and start <= result[-1][1]:
            result[-1] = (result[-1][0], max(result[-1][1], end))
        else:
            result.append((start, end))
    return result


def down_spans(runs: dict[str, Any], members: list[str], since: float | None) -> list[Span]:
    """When all ``members`` that reported were unavailable together.

    An entity that is down writes nothing, so a window without any row is one long outage, from its start or
    from when the finding came up.
    """
    start, end = runs["start"], runs["end"]
    seen = [entity_id for entity_id in members if entity_id in runs["seen"]]
    if not seen:
        begin = max(start, since if since is not None else start)
        return [(begin, end)] if begin < end else []
    return common_spans([_joined(runs["intervals"].get(entity_id, [])) for entity_id in seen])


def run_days(
    items: dict[str, dict[str, Any]], key: str, today: date, changed: str | None
) -> list[dict[str, Any]]:
    """The runs of the last seven days; those before the last change of the automation were not judged."""
    days = (items.get(key) or {}).get("days") or {}
    result = []
    for back in range(WINDOW_DAYS - 1, -1, -1):
        day = (today - timedelta(days=back)).isoformat()
        counts = days.get(day, {}).get("c") if not changed or day > changed else None
        result.append(
            {
                "day": day,
                "runs": counts[RUNS] if counts else 0,
                "errors": counts[ERROR] if counts else 0,
            }
        )
    return result


def _members(finding: dict[str, Any], objects: list[dict[str, Any]]) -> list[str]:
    """The entities whose outage is the outage of the finding."""
    kind, object_id = finding["rule_id"].partition(".")[0], finding["object_id"]
    if kind == "entity":
        return [object_id]
    field = "device_id" if kind == "device" else "config_entry_id"
    return sorted(
        o["object_id"]
        for o in objects
        if o["object_type"] == "entity"
        and o.get(field) == object_id
        and o.get("status") != "disabled"
    )[:MEMBER_LIMIT]


async def async_finding_chart(
    hass: HomeAssistant, scanner: Any, snapshot: dict[str, Any], finding_key: str
) -> dict[str, Any]:
    """The data of the chart for one finding of the last scan."""
    finding = next((f for f in snapshot["findings"] if f.get("key") == finding_key), None)
    kind = chart_kind(finding) if finding else "none"
    if finding is None or kind == "none":
        return NONE
    if kind == "runs":
        item = next(
            (
                o
                for o in snapshot["objects"]
                if o["object_id"] == finding["object_id"]
                and o["object_type"] in ("automation", "script")
            ),
            None,
        )
        if item is None:
            return NONE
        changed = (scanner.config_changes.changed_days() or {}).get(finding["object_id"])
        days = run_days(scanner.runs.items, run_key(item), datetime.now(UTC).date(), changed)
        return {"kind": "runs", "days": days} if any(d["runs"] for d in days) else NONE
    if not recorder_ready(hass):
        return NONE
    from homeassistant.components.recorder import get_instance

    recorder, now = get_instance(hass), time.time()
    if kind == "battery":
        entity_id = finding["battery_hint"]["entity_id"]
        series = await recorder.async_add_executor_job(
            battery_trend.read_series,
            hass,
            [entity_id],
            now - battery_trend.WINDOW_DAYS * DAY,
            now,
        )
        if len(series.get(entity_id, [])) > 1:
            return {
                "kind": "battery",
                "points": series[entity_id],
                "limit": scanner.low_battery_percent,
            }
        if finding["rule_id"] not in OUTAGE_KINDS:
            return NONE
    members = _members(finding, snapshot["objects"])
    if not members:
        return NONE
    runs = await recorder.async_add_executor_job(
        query_runs, hass, now - OUTAGE_DAYS * DAY, now, None, members
    )
    since = finding.get("first_detected_at")
    spans = down_spans(runs, members, datetime.fromisoformat(since).timestamp() if since else None)
    if not spans:
        return NONE
    return {"kind": "outage", "start": runs["start"], "end": runs["end"], "spans": spans}

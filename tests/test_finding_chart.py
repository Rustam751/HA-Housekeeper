"""The chart of an open finding: which one it gets, and what it shows without data."""

from __future__ import annotations

from datetime import date, timedelta
from types import SimpleNamespace

import pytest

pytest.importorskip("homeassistant")

from homeassistant.util import dt as dt_util  # noqa: E402
from pytest_homeassistant_custom_component.components.recorder.common import (  # noqa: E402
    async_wait_recording_done,
)

from custom_components.ha_housekeeper.finding_chart import (  # noqa: E402
    async_finding_chart,
    chart_kind,
    common_spans,
    down_spans,
    run_days,
)


def test_kind_of_chart() -> None:
    def kind(rule_id: str, **extra) -> str:
        return chart_kind({"rule_id": rule_id, **extra})

    for rule in ("config_entry.not_loaded", "device.down", "entity.state_unavailable"):
        assert kind(rule) == "outage"
    assert kind("device.down", battery_hint={"level": 8, "entity_id": "sensor.b"}) == "battery"
    assert kind("device.down", battery_hint={"level": None, "low": True}) == "outage"
    assert kind("automation.run_failing") == kind("script.never_ok") == "runs"
    assert kind("automation.missing_entity") == "none"


def test_common_spans() -> None:
    assert common_spans([[(0, 10), (20, 30)], [(5, 25)]]) == [(5, 10), (20, 25)]
    assert common_spans([]) == []


def test_down_for_the_whole_window() -> None:
    nothing = {"start": 100.0, "end": 200.0, "seen": {}, "intervals": {}, "blank": {}}

    def spans(runs=nothing, members=None, before=None, since=50.0, **extra):
        return down_spans(runs, members or {"sensor.a": True}, before or {}, since, **extra)

    assert spans() == [(100.0, 200.0)]
    # Without any row, only the time since the finding came up is known to be down.
    assert spans(since=150.0) == [(150.0, 200.0)]
    # A restart writes a new row in the middle of a long outage: it was down before that, too.
    late = {**nothing, "seen": {"sensor.a": 160.0}, "intervals": {"sensor.a": [(160.0, 200.0)]}}
    assert spans(late) == [(100.0, 200.0)]
    # An outage from before the window that ended in it.
    back = {**nothing, "seen": {"sensor.a": 130.0}}
    assert spans(back, before={"sensor.a": "unavailable"}) == [(100.0, 130.0)]
    assert spans(back, before={"sensor.a": "on"}) == []


def test_a_healthy_entity_without_rows_was_never_down() -> None:
    nothing = {"start": 100.0, "end": 200.0, "seen": {}, "intervals": {}, "blank": {}}
    assert down_spans(nothing, {"sensor.a": False}, {}, 50.0) == []
    assert down_spans(nothing, {"sensor.a": True, "sensor.b": False}, {}, 50.0) == []
    # A device that reports "unknown" is down as well; an entity finding asks for "unavailable" only.
    blank = {**nothing, "seen": {"sensor.a": 150.0}, "blank": {"sensor.a": [(150.0, 200.0)]}}
    known = {"sensor.a": "on"}
    assert down_spans(blank, {"sensor.a": True}, known, None, blank=True) == [(150.0, 200.0)]
    assert down_spans(blank, {"sensor.a": True}, known, None) == []


def test_runs_name_seven_days_and_only_those_that_were_judged() -> None:
    items = {
        "automation.x": {
            "days": {"2026-12-25": {"c": [5, 1, 0, 4]}, "2026-12-20": {"c": [3, 3, 0, 0]}}
        }
    }
    days = run_days(items, "automation.x", date(2026, 12, 26), None)
    assert len(days) == 7 and days[-1]["day"] == "2026-12-26"
    assert days[-2] == {"day": "2026-12-25", "runs": 5, "errors": 4} and days[0]["runs"] == 3
    # After a change of the automation, the days before it belong to the old version.
    assert run_days(items, "automation.x", date(2026, 12, 26), "2026-12-20")[0]["runs"] == 0


async def test_unknown_finding_and_missing_recorder(hass) -> None:
    finding = {"key": "k", "rule_id": "device.down", "object_id": "d", "first_detected_at": None}
    snapshot = {"meta": {}, "objects": [], "findings": [finding]}
    scanner = SimpleNamespace(runs=SimpleNamespace(items={}), low_battery_percent=20)
    assert await async_finding_chart(hass, scanner, snapshot, "other") == {"kind": "none"}
    assert await async_finding_chart(hass, scanner, snapshot, "k") == {"kind": "none"}


async def test_the_outage_of_a_device_comes_from_the_recorder(recorder_mock, hass, freezer) -> None:
    now = dt_util.utcnow()
    for hours, state in ((48, "1"), (25, "unavailable"), (24, "2")):
        freezer.move_to(now - timedelta(hours=hours))
        for name in ("sensor.a", "sensor.b"):
            hass.states.async_set(name, state)
        hass.states.async_set("button.c", "unknown", {"at": hours})
        hass.states.async_set("sensor.other", f"{state} up")
    freezer.move_to(now)
    await async_wait_recording_done(hass)
    objects = [
        {"object_type": "entity", "object_id": o, "device_id": "d", "status": "active"}
        for o in ("sensor.a", "sensor.b")
    ]
    # A button that was never pressed says nothing about its device.
    button = {"object_id": "button.c", "state": "unknown"}
    objects.append({**objects[0], **button})
    finding = {"key": "k", "rule_id": "device.down", "object_id": "d", "first_detected_at": None}
    scanner = SimpleNamespace(low_battery_percent=20)
    snapshot = {"meta": {}, "objects": objects, "findings": [finding]}
    chart = await async_finding_chart(hass, scanner, snapshot, "k")
    assert chart["kind"] == "outage"
    assert [round((end - start) / 60) for start, end in chart["spans"]] == [60]

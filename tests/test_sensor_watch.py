"""The weekly check for sensor errors: when it runs, what is new, and what a repair does to its result."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import patch

import pytest

pytest.importorskip("pytest_homeassistant_custom_component")

from custom_components.ha_housekeeper import sensor_watch  # noqa: E402
from custom_components.ha_housekeeper.sensor_watch import SensorWatch  # noqa: E402

T = 1788220800.0


def finding(at: float) -> dict:
    return {"type": "jump", "bad_first": at, "impact": 0.9}


@pytest.fixture
def scans(monkeypatch):
    """The recorder's side: which sensors exist, what is wrong with them, what was read."""
    state = SimpleNamespace(ids=[f"sensor.s{i}" for i in range(25)], errors={}, read=[], hook=None)

    def scan(_hass, ids, _days, _span):
        state.read.append(ids)
        if state.hook:
            state.hook(ids)
        items = [
            {"statistic_id": i, "unit": "m³", "kind": "counter", "findings": state.errors[i]}
            for i in ids
            if i in state.errors
        ]
        return {"items": items, "checked": len(ids), "cycles": []}

    monkeypatch.setattr(sensor_watch.counter_repair, "all_ids_blocking", lambda _hass: state.ids)
    monkeypatch.setattr(sensor_watch.counter_repair, "scan_blocking", scan)
    monkeypatch.setattr(sensor_watch, "REST_MAX", 0)
    return state


def make(hass) -> SensorWatch:
    return SensorWatch(hass, SimpleNamespace(cleanup=SimpleNamespace(running=False)))


async def finish(watch: SensorWatch) -> None:
    assert watch._task is not None
    await watch._task


async def test_the_weekly_check_reads_in_portions_and_names_only_what_is_new(
    recorder_mock, hass, scans
) -> None:
    watch, now = make(hass), datetime.now(UTC)
    scans.errors = {"sensor.s3": [finding(T)], "sensor.s12": [finding(T)]}
    await watch.async_tick(now)
    await finish(watch)
    assert [len(ids) for ids in scans.read] == [10, 10, 5]
    seen = watch.public()
    assert (seen["new"], seen["new_names"], seen["running"]) == (
        2,
        ["sensor.s3", "sensor.s12"],
        None,
    )
    assert seen["last"]["checked"] == 25

    watch.mark_seen()
    await watch.async_tick(now + timedelta(days=6))
    assert not watch.running and watch.public()["new"] == 0
    # The next week: the known error moved a little when its 5-minute rows went, another one is new.
    scans.errors["sensor.s3"] = [finding(T + 1800), finding(T + 86400)]
    await watch.async_tick(now + timedelta(days=8))
    await finish(watch)
    assert watch.public()["new"] == 1

    watch.set_enabled(False)
    assert not watch.due(now + timedelta(days=30))


async def test_it_waits_while_something_is_changed_and_keeps_the_old_result_when_stopped(
    recorder_mock, hass, scans
) -> None:
    watch, now = make(hass), datetime.now(UTC)
    watch.scanner.cleanup.running = True
    await watch.async_tick(now)
    assert watch._task is None and scans.read == []
    watch.scanner.cleanup.running = False
    assert watch.start() and not watch.start()
    watch.stop()
    assert watch.public()["running"] is None and watch.last is None
    assert not watch.due(now + timedelta(hours=1))  # a cancelled one does not come back at once
    watch._retry_at = None
    # A failure is told, and the weekly run does not try again every hour.
    with patch.object(sensor_watch.counter_repair, "all_ids_blocking", side_effect=ValueError):
        watch.start()
        await finish(watch)
    assert watch.public()["error"] == "ValueError"
    assert not watch.due(now + timedelta(hours=2)) and watch.due(now + timedelta(days=2))


async def test_a_repair_takes_the_sensor_out_and_has_it_read_again(
    recorder_mock, hass, scans
) -> None:
    watch, now = make(hass), datetime.now(UTC)
    scans.errors = {"sensor.s3": [finding(T), finding(T + 90000)], "sensor.s4": [finding(T)]}
    # Repaired while the run was at a later portion: the run must not bring the old error back.
    scans.hook = lambda ids: (
        "sensor.s20" in ids
        and hass.loop.call_soon_threadsafe(
            lambda: (
                scans.errors.pop("sensor.s4", None),
                watch.forget("sensor.s4"),
                watch.take_one("sensor.s4", []),  # the panel checks it at once
            )
        )
    )
    watch.start()
    await finish(watch)
    scans.hook = None
    assert [i["statistic_id"] for i in watch.last["items"]] == ["sensor.s3"]
    watch.mark_seen()
    scans.errors["sensor.s3"].pop()
    watch.forget("sensor.s3")
    assert watch.last["items"] == [] and watch.recheck == {"sensor.s3"}
    await watch.async_tick(now)
    await finish(watch)
    assert len(watch.last["items"][0]["findings"]) == 1 and not watch.recheck
    assert watch.public()["new"] == 0  # the one that is left was shown before
    # "No error" hides what was found, also after a new check; a later error still counts.
    watch.ignore("sensor.s3")
    assert watch.public()["last"]["items"] == [] and watch.public()["hidden"][0]["count"] == 1
    scans.errors["sensor.s3"].append(finding(T + 900000))
    watch.start()
    await finish(watch)
    assert [f["bad_first"] for f in watch.public()["last"]["items"][0]["findings"]] == [T + 900000]
    scans.errors["sensor.s3"].pop()
    watch.start()
    await finish(watch)
    watch.unignore("sensor.s3")
    assert watch.public()["hidden"] == [] and len(watch.public()["last"]["items"]) == 1
    watch.mark_seen()
    watch.renamed("sensor.s3", "sensor.new")
    assert watch.last["items"][0]["statistic_id"] == "sensor.new" and watch.public()["new"] == 0


async def test_a_sensor_without_a_state_keeps_its_name_and_names_its_successor(hass) -> None:
    from homeassistant.helpers import device_registry as dr
    from homeassistant.helpers import entity_registry as er
    from pytest_homeassistant_custom_component.common import MockConfigEntry

    from custom_components.ha_housekeeper.entity_about import about

    entries: dict = {}

    def add(platform: str, unique_id: str, name: str, **more):
        entry = entries.setdefault(platform, MockConfigEntry(domain=platform))
        if entry.entry_id not in hass.config_entries.async_entry_ids():
            entry.add_to_hass(hass)
        device = dr.async_get(hass).async_get_or_create(
            config_entry_id=entry.entry_id, identifiers={(platform, "1")}, name=name
        )
        return er.async_get(hass).async_get_or_create(
            "sensor", platform, unique_id, config_entry=entry, device_id=device.id,
            original_name="Temperature", has_entity_name=True, **more,
        )  # fmt: skip

    old = add(
        "meter_cloud",
        "B0E9FE85986F_temperature",
        "Meter",
        disabled_by=er.RegistryEntryDisabler.CONFIG_ENTRY,
    )
    new = add("meter_ble", "b0e9fe85986f-temperature", "Meter living room")
    hass.states.async_set(new.entity_id, "21")

    def facts(entity_id: str) -> tuple:
        found = about(hass, entity_id)
        return found["name"], found["status"], found["runs_as"]

    registry = er.async_get(hass)
    assert facts(old.entity_id) == ("Meter Temperature", "disabled", new.entity_id)
    assert facts(new.entity_id)[1:] == ("active", None)
    # A placeholder of what an integration no longer provides is no successor.
    hass.states.async_set(new.entity_id, "unavailable", {"restored": True})
    assert facts(old.entity_id)[2] is None
    hass.states.async_set(new.entity_id, "21")
    # Deleted: its given name is left, and another entity of its old device does not hide the successor.
    add("meter_cloud", "B0E9FE85986F_humidity", "Meter")
    registry.async_update_entity(old.entity_id, name="Mine")
    registry.async_remove(old.entity_id)
    assert facts(old.entity_id) == ("Mine", "gone", new.entity_id)
    assert facts("tibber:energy") == (None, None, None)

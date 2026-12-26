"""The message to the phone about safety: each outage once, a chain as one, and nothing that only switches."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

pytest.importorskip("homeassistant")
pytest.importorskip("pytest_homeassistant_custom_component")

from homeassistant.core import HomeAssistant  # noqa: E402
from pytest_homeassistant_custom_component.common import flush_store  # noqa: E402

from custom_components.ha_housekeeper.safety_notify import SafetyNotify, async_send  # noqa: E402

NOW = datetime(2026, 12, 26, tzinfo=UTC)
SMOKE, LOCK = "entity:binary_sensor.smoke", "entity:lock.door"
PHONES = ["notify.mobile_app_a", "notify.mobile_app_gone"]


def finding(rule: str, object_id: str, **fields) -> dict:
    return {
        "key": f"{rule}|{object_id}|",
        "rule_id": rule,
        "object_id": object_id,
        "urgency": "now",
        "reach": "safety",
        **fields,
    }


def house(*findings: dict, causes: tuple = (), names: dict | None = None) -> dict:
    down = {f["object_id"] for f in findings}
    objects = [
        {
            "object_type": kind,
            "object_id": object_id,
            "name": (names or {}).get(object_id, object_id),
            "status": "unavailable" if object_id in down else "active",
        }
        for kind, _, object_id in (
            key.partition(":")
            for key in (SMOKE, LOCK, "config_entry:zha", "automation:automation.water")
        )
    ]
    return {"meta": {}, "objects": objects, "findings": list(findings), "causes": list(causes)}


def outage(key: str, rule: str = "entity.state_unavailable", **fields) -> dict:
    return finding(rule, key.partition(":")[2], **fields)


def watching(hass: HomeAssistant, *existing: dict) -> SafetyNotify:
    store = SafetyNotify(hass)
    store.set(True, PHONES, house(*existing))
    return store


async def test_a_new_outage_is_told_once_and_its_return_too(
    hass: HomeAssistant, hass_storage
) -> None:
    off = SafetyNotify(hass)
    assert off.observe(house(outage(SMOKE)), NOW) is None
    store = watching(hass, outage(LOCK))
    assert store.observe(house(outage(LOCK)), NOW) is None, "there before it was switched on"
    change = store.observe(house(outage(LOCK), outage(SMOKE)), NOW)
    assert (change.new, change.back, change.open) == ([SMOKE], [], [LOCK])
    assert store.observe(house(outage(LOCK), outage(SMOKE)), NOW) is None
    await flush_store(store._store)
    again = SafetyNotify(hass)
    await again.async_load()
    assert again.phones == PHONES
    assert again.observe(house(outage(LOCK), outage(SMOKE)), NOW) is None
    change = again.observe(house(), NOW)
    assert (change.new, change.back, change.open) == ([], [SMOKE], []), (
        "nobody was told about the lock"
    )


async def test_a_chain_is_one_message_and_repeats_nothing(hass: HomeAssistant) -> None:
    store = watching(hass)
    assert store.observe(house(outage(LOCK)), NOW).new == [LOCK]
    entry = finding("config_entry.not_loaded", "zha")
    lock, smoke = outage(LOCK, cause_id="c"), outage(SMOKE, cause_id="c")
    cause = {
        "id": "c",
        "finding_key": entry["key"],
        "follower_keys": [lock["key"], smoke["key"]],
        "child_ids": [],
    }
    change = store.observe(house({**entry, "cause_id": "c"}, lock, smoke, causes=(cause,)), NOW)
    assert (change.new, change.open) == ([SMOKE], [LOCK])
    assert change.heads[SMOKE] == entry["key"]


async def test_what_changes_its_kind_or_is_hidden_stays_silent(hass: HomeAssistant) -> None:
    store = watching(hass)
    assert store.observe(house(outage(SMOKE)), NOW).new == [SMOKE]
    for later in (
        outage(SMOKE, "entity.state_unknown", urgency="soon"),
        outage(SMOKE, "entity.not_provided", watching=True),
        outage(SMOKE, "entity.not_provided"),
    ):
        assert store.observe(house(later), NOW) is None
    change = store.observe(house(outage(SMOKE, ignored=True)), NOW)
    assert (change.new, change.back, change.open) == ([], [], [])


async def test_an_automation_counts_when_it_watches_not_when_it_switches(
    hass: HomeAssistant,
) -> None:
    water = "automation.water"
    store = watching(hass)
    switches = finding(
        "automation.run_failing", water, impact_facts=[{"fact": "controls_critical"}]
    )
    assert store.observe(house(switches), NOW) is None
    blocked = finding(
        "automation.blocked", water, guards_safety=True, needs=["binary_sensor.smoke"]
    )
    assert store.observe(house(outage(SMOKE), blocked), NOW).new == [SMOKE]
    rejected = finding("automation.rejected", water, reach="active", guards_safety=True)
    assert store.observe(house(outage(SMOKE), rejected), NOW).new == [f"automation:{water}"]


async def test_what_comes_and_goes_waits_four_hours(hass: HomeAssistant) -> None:
    store = watching(hass)
    assert store.observe(house(outage(SMOKE)), NOW)
    assert store.observe(house(), NOW).back == [SMOKE]
    assert store.observe(house(outage(SMOKE)), NOW + timedelta(hours=1)) is None
    assert store.observe(house(outage(SMOKE)), NOW + timedelta(hours=4)).new == [SMOKE]


async def test_every_phone_and_home_assistant_get_it(hass: HomeAssistant) -> None:
    hass.config.language = "de"
    calls = []

    async def send(call) -> None:
        calls.append(call.data)

    hass.services.async_register("notify", "mobile_app_a", send)
    snapshot = house(outage(SMOKE), names={"binary_sensor.smoke": "Tür [EG](x)\nB"})
    change = watching(hass).observe(snapshot, NOW)
    assert await async_send(hass, change, snapshot, PHONES) == ["notify.mobile_app_gone"]
    (call,) = calls
    assert call["message"] == "Tür [EG](x) B ist ausgefallen."
    assert call["data"]["tag"] == "ha_housekeeper_safety"
    assert call["data"]["url"] == call["data"]["clickAction"]
    assert call["data"]["url"].endswith("finding=entity.state_unavailable%7Cbinary_sensor.smoke%7C")
    (note,) = hass.data["persistent_notification"].values()
    assert "Tür \\[EG\\]\\(x\\) B" in note["message"]

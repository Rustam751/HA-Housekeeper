"""The message to the phone about safety: each outage once, a chain as one, and nothing that only switches."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

pytest.importorskip("homeassistant")
pytest.importorskip("pytest_homeassistant_custom_component")

from homeassistant.core import HomeAssistant  # noqa: E402
from pytest_homeassistant_custom_component.common import flush_store  # noqa: E402

from custom_components.ha_housekeeper.safety_notify import (  # noqa: E402
    SafetyNotify,
    async_send,
    compose,
)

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
    return finding(rule, key.partition(":")[2], **{"classification": "unavailable", **fields})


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
    assert (change.new, change.back, change.open) == ([], [LOCK, SMOKE], [])
    unnamed = watching(hass, outage(LOCK))
    assert unnamed.observe(house(), NOW) is None, "nobody was told about the lock"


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


async def test_a_scan_without_the_finding_ends_nothing_while_the_thing_is_still_down(
    hass: HomeAssistant,
) -> None:
    """Right after a restart what is not provided has no finding yet, and a scan can miss a source."""
    store = watching(hass)
    broken = finding("automation.rejected", "automation.water", guards_safety=True)
    assert len(store.observe(house(outage(SMOKE), broken), NOW).new) == 2
    quiet = house(broken)
    quiet["objects"][0]["status"] = "orphaned"
    assert store.observe(quiet, NOW) is None
    assert (
        store.observe(house(outage(SMOKE)), NOW, unread=lambda key: key.startswith("automation:"))
        is None
    )
    assert store.observe(house(outage(SMOKE), broken), NOW + timedelta(hours=5)) is None
    assert store.observe(house(broken), NOW).back == [SMOKE]


async def test_a_device_is_back_only_when_an_entity_of_it_is(hass: HomeAssistant) -> None:
    """A device counts as active as long as it has entities, whatever they report."""
    store = watching(hass)
    down = house(outage("device:d", "device.down"))
    part = {
        "object_type": "entity",
        "object_id": "lock.d",
        "device_id": "d",
        "status": "unavailable",
    }
    down["objects"] += [{"object_type": "device", "object_id": "d", "status": "active"}, part]
    assert store.observe(down, NOW).new == ["device:d"]
    assert store.observe({**down, "findings": []}, NOW) is None
    part["status"] = "active"
    assert store.observe({**down, "findings": []}, NOW).back == ["device:d"]


async def test_a_watching_automation_is_told_when_its_cause_is_no_safety_matter(
    hass: HomeAssistant,
) -> None:
    speaker = finding("device.down", "speaker", reach="active", cause_id="c")
    water = finding("automation.blocked", "automation.water", guards_safety=True, cause_id="c")
    cause = {
        "id": "c",
        "finding_key": speaker["key"],
        "follower_keys": [water["key"]],
        "child_ids": [],
    }
    change = watching(hass).observe(house(speaker, water, causes=(cause,)), NOW)
    assert change.new == ["automation:automation.water"]


async def test_putting_one_aside_does_not_say_that_it_works_again(hass: HomeAssistant) -> None:
    store = watching(hass)
    assert store.observe(house(outage(SMOKE), outage(LOCK)), NOW)
    snapshot = house(outage(SMOKE), outage(LOCK, ignored=True))
    change = store.observe(snapshot, NOW)
    assert compose(hass, change, snapshot)[0] == "Something safety-related is down"


async def test_only_phones_are_loaded_and_a_missing_action_is_named(
    hass: HomeAssistant, hass_storage
) -> None:
    hass_storage["ha_housekeeper.safety_notify"] = {
        "version": 1,
        "data": {"enabled": True, "phones": ["light.turn_on", *PHONES]},
    }
    store = SafetyNotify(hass)
    await store.async_load()
    assert store.phones == PHONES
    snapshot = house(finding("automation.missing_service", "automation.water", guards_safety=True))
    message = compose(hass, store.observe(snapshot, NOW), snapshot)[1]
    assert message == "automation.water: automation calls an action that does not exist."


def thing(kind: str, object_id: str, status: str, **fields) -> dict:
    return {"object_type": kind, "object_id": object_id, "status": status, **fields}


@pytest.mark.parametrize(
    "later",
    [
        [thing("app", "x", "stopped")],
        [thing("device", "x", "empty")],
        [
            thing("device", "x", "active"),
            thing("entity", "lock.x", "disabled", device_id="x"),
        ],
    ],
)
async def test_what_is_no_outage_any_more_does_not_stay_open(hass: HomeAssistant, later) -> None:
    kind = later[0]["object_type"]
    rule = "app.stopped_in_use" if kind == "app" else "device.down"
    store = watching(hass)
    assert store.observe(house(finding(rule, "x")), NOW).new == [f"{kind}:x"]
    change = store.observe({**house(), "objects": later}, NOW)
    assert (change.back, change.open) == ([], [])


async def test_a_source_that_was_not_read_holds_only_its_own_things(hass: HomeAssistant) -> None:
    store = watching(hass)
    broken = finding("automation.rejected", "automation.water", guards_safety=True)
    entry = finding("config_entry.not_loaded", "zha")
    assert store.observe(house(entry, broken, outage(SMOKE)), NOW)
    change = store.observe(
        house(outage(SMOKE, ignored=True)), NOW, unread=lambda key: key.startswith("automation:")
    )
    assert (change.back, change.open) == (["config_entry:zha"], ["automation:automation.water"])


async def test_a_blocked_automation_works_again_only_with_what_it_waits_for(
    hass: HomeAssistant,
) -> None:
    blocked = finding(
        "automation.blocked", "automation.water", guards_safety=True, needs=["lock.door"]
    )
    store = watching(hass)
    assert store.observe(house(blocked), NOW).new
    unknown = house()
    unknown["objects"][1]["status"] = "unknown"
    assert store.observe(unknown, NOW) is None
    assert store.observe(house(), NOW).back == ["automation:automation.water"]


async def test_a_button_is_no_sign_of_life_and_a_lost_label_is_not_back(
    hass: HomeAssistant,
) -> None:
    store = watching(hass)
    down = house(finding("device.down", "d"), outage(LOCK))
    down["objects"] += [
        thing("device", "d", "active"),
        thing("entity", "button.d", "active", device_id="d", state="unknown"),
        thing("entity", "lock.d", "unavailable", device_id="d"),
    ]
    assert len(store.observe(down, NOW).new) == 2
    plain = outage(LOCK, reach="active")
    change = store.observe({**down, "findings": [plain]}, NOW)
    assert (change.back, change.open) == ([], ["device:d"])


async def test_a_nested_chain_is_named_by_its_safety_cause_in_any_order(
    hass: HomeAssistant,
) -> None:
    lock = outage(LOCK, cause_id="low")
    device = finding("device.down", "d", cause_id="low")
    hub = finding("config_entry.not_loaded", "zha", reach="active", cause_id="top")
    causes = (
        {"id": "top", "finding_key": hub["key"], "follower_keys": [], "child_ids": ["low"]},
        {
            "id": "low",
            "parent_id": "top",
            "finding_key": device["key"],
            "follower_keys": [lock["key"]],
            "child_ids": [],
        },
    )
    change = watching(hass).observe(house(lock, device, hub, causes=causes), NOW)
    assert (change.new, change.heads[LOCK]) == ([LOCK], device["key"])


@pytest.mark.parametrize("rule", ["blocked", "dead_actions", "dead_condition"])
async def test_an_automation_works_again_only_when_that_is_sure(hass: HomeAssistant, rule) -> None:
    broken = finding(
        f"automation.{rule}",
        "automation.water",
        guards_safety=True,
        needs=["binary_sensor.smoke", "lock.door"],
    )
    key = "automation:automation.water"

    def later(smoke: str, lock: str, *findings: dict) -> dict:
        snapshot = {**house(), "findings": list(findings)}
        snapshot["objects"][0]["status"], snapshot["objects"][1]["status"] = smoke, lock
        return snapshot

    def told() -> SafetyNotify:
        store = watching(hass)
        assert store.observe(house(broken), NOW).new == [key]
        return store

    store = told()
    assert store.observe(later("unavailable", "unavailable"), NOW) is None, "not raised yet"
    assert store.observe(later("unavailable", "active"), NOW).back == [key], "one is enough"
    # Its findings are there and that of the automation is not: it was changed and does without them.
    dead = [outage(k, classification="unavailable", reach="none") for k in (SMOKE, LOCK)]
    assert told().observe(later("unavailable", "unavailable", *dead), NOW).back == [key]
    aside = [{**f, "ignored": True} for f in dead]
    assert told().observe(later("unavailable", "unavailable", *aside), NOW).back == [key]
    waiting = [outage(k, "entity.state_unknown", classification="unknown") for k in (SMOKE, LOCK)]
    for snapshot in (later("unknown", "unknown", *waiting), later("disabled", "disabled")):
        change = told().observe(snapshot, NOW)
        assert key not in change.back + change.open, "over, but nobody knows that it works"
    store = told()
    store.renamed("lock.door", "lock.front")
    moved = later("disabled", "disabled")
    moved["objects"].append(thing("entity", "lock.front", "unavailable"))
    assert store.observe(moved, NOW) is None


async def test_what_an_older_version_noted_is_not_said_to_work_again(
    hass: HomeAssistant, hass_storage
) -> None:
    store = watching(hass)
    store.observe(house(finding("automation.blocked", "automation.water", guards_safety=True)), NOW)
    del store.items["automation:automation.water"]["known"]
    await flush_store(store._store)
    again = SafetyNotify(hass)
    await again.async_load()
    change = again.observe(house(), NOW)
    assert (change.back, change.open) == ([], [])


async def test_out_again_within_the_pause_stands_under_still_open(hass: HomeAssistant) -> None:
    store = watching(hass)
    hour = timedelta(hours=1)
    store.observe(house(outage(LOCK)), NOW)
    assert store.observe(house(), NOW + hour).back == [LOCK]
    assert store.observe(house(outage(LOCK)), NOW + 2 * hour) is None
    assert store.observe(house(), NOW + 2 * hour) is None, "it was not told, so neither is its end"
    assert store.observe(house(outage(LOCK)), NOW + 2 * hour) is None
    change = store.observe(house(outage(LOCK), outage(SMOKE)), NOW + 3 * hour)
    assert (change.new, change.open) == ([SMOKE], [LOCK])
    assert store.observe(house(outage(SMOKE)), NOW + 3 * hour).back == [LOCK], "now it was named"
    store = watching(hass)
    store.observe(house(outage(LOCK)), NOW)
    store.observe(house(), NOW + hour)
    store.observe(house(outage(LOCK)), NOW + 2 * hour)
    assert store.observe(house(outage(LOCK)), NOW + 4 * hour).new == [LOCK], "told after the pause"


async def test_put_aside_without_its_label_and_a_device_that_says_nothing_end_quietly(
    hass: HomeAssistant,
) -> None:
    store = watching(hass)
    store.observe(house(outage(LOCK)), NOW)
    change = store.observe(house(outage(LOCK, reach="active", ignored=True)), NOW)
    assert (change.back, change.open) == ([], [])
    store.observe(house(finding("device.down", "d")), NOW)
    silent = house()
    silent["objects"] += [
        thing("device", "d", "active"),
        thing("entity", "button.d", "active", device_id="d", state="unknown"),
        thing("entity", "event.d", "orphaned", device_id="d"),
    ]
    assert store.observe(silent, NOW) is None, "right after a restart it is not judged yet"
    silent["findings"] = [finding("entity.not_provided", "event.d", reach="none")]
    change = store.observe(silent, NOW)
    assert (change.back, change.open) == ([], [])


async def test_a_restart_does_not_close_an_integration_or_an_app(hass: HomeAssistant) -> None:
    hub = finding("config_entry.not_loaded", "zha")
    app = finding("app.stopped_in_use", "z2m", affected_object="zha")
    down = house(hub, app)
    down["objects"] += [
        thing("app", "z2m", "stopped"),
        thing("entity", "lock.zha", "unavailable", config_entry_id="zha"),
    ]
    store = watching(hass)
    assert len(store.observe(down, NOW).new) == 2
    # The outage of the lock is not raised yet, so nothing says that the hub matters for safety.
    early = {**down, "findings": [{**hub, "reach": "none"}]}
    assert store.observe(early, NOW) is None
    # The hub runs again: then nobody misses the app any more, stopped or not.
    runs = {**house(), "objects": [*house()["objects"], thing("app", "z2m", "stopped")]}
    change = store.observe(runs, NOW)
    assert (change.back, change.open) == (["config_entry:zha"], [])


async def test_what_a_message_named_as_open_is_told_when_it_is_back(hass: HomeAssistant) -> None:
    store = watching(hass, outage(LOCK))
    assert store.observe(house(outage(LOCK), outage(SMOKE)), NOW).open == [LOCK]
    assert store.existing == 1
    assert store.observe(house(outage(SMOKE)), NOW).back == [LOCK]
    # Out again too soon to be told, but named when something else was put aside.
    assert store.observe(house(outage(LOCK), outage(SMOKE)), NOW) is None
    change = store.observe(house(outage(LOCK), outage(SMOKE, ignored=True)), NOW)
    assert (change.new, change.back, change.open) == ([], [], [LOCK])
    assert store.observe(house(), NOW).back == [LOCK]


async def test_what_was_there_before_is_not_told_after_the_pause(hass: HomeAssistant) -> None:
    store = watching(hass, outage(LOCK))
    later = datetime.now(UTC) + timedelta(hours=5)
    assert store.observe(house(outage(LOCK)), later) is None

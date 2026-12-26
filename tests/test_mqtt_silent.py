"""MQTT devices that send nothing any more: what counts as a sign of life, and when it is a finding."""

from __future__ import annotations

import time
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest

pytest.importorskip("homeassistant")

from custom_components.ha_housekeeper.mqtt_silent import (  # noqa: E402
    Heard,
    MqttSilentStore,
    down_devices,
    read_mqtt,
    settle_silent,
)

NOW = datetime(2026, 12, 14, 12, tzinfo=UTC)
DAY = timedelta(days=1)


def _info(topics, announced="homeassistant/sensor/x/config"):
    """``topics``: per topic the messages as (seconds ago, retain)."""
    clock = time.monotonic()
    return {
        "discovery_data": {"discovery_topic": announced} if announced else {},
        "subscriptions": {
            topic: {"messages": [SimpleNamespace(timestamp=clock - s, retain=r) for s, r in msgs]}
            for topic, msgs in topics.items()
        },
    }


def test_only_live_messages_on_a_topic_of_its_own_count():
    bridge = {"bridge/state": [(5, False)]}
    infos = {
        "sensor.alive": _info({"a": [(60, False), (10, True)], **bridge}),
        "sensor.ghost": _info({"b": [(10, True)], **bridge}),
        "sensor.shared": _info(bridge),
        "sensor.yaml": _info({"c": [(10, False)]}, announced=None),
        "button.only": _info({}),
    }
    entities = [{"object_id": i, "device_id": i.partition(".")[2]} for i in infos]
    client = SimpleNamespace(connected=True)
    hass = SimpleNamespace(data={"mqtt": SimpleNamespace(client=client, debug_info_entities=infos)})
    heard = read_mqtt(hass, entities, NOW)
    assert heard is not None and set(heard) == {"alive", "ghost"}
    assert heard["ghost"].last is None
    assert round((NOW - heard["alive"].last).total_seconds()) == 60
    client.connected = False
    assert read_mqtt(hass, entities, NOW) is None
    # Another shape than expected, or no MQTT at all: nothing to say, no error.
    hass.data["mqtt"] = SimpleNamespace(client=SimpleNamespace(connected=True))
    assert read_mqtt(hass, entities, NOW) is None
    assert read_mqtt(SimpleNamespace(data={}), entities, NOW) is None


def _store() -> MqttSilentStore:
    store = MqttSilentStore.__new__(MqttSilentStore)
    store.items, store.heartbeat, store._resumed = {}, None, False
    store._save = lambda: None  # type: ignore[method-assign]
    return store


def _found(store, heard, now, down=frozenset(), days=30):
    devices = [{"object_id": "d", "status": "active"}]
    store.annotate(heard, devices, now, days)
    return store.findings(devices, set(down), now)


def test_a_silent_device_is_found_after_its_limit():
    store, silent = _store(), {"d": Heard(None, ("t",))}
    store.observe(silent, {"d"}, NOW, NOW)
    assert _found(store, silent, NOW + 29 * DAY) == []
    late = NOW + 31 * DAY
    (finding,) = _found(store, silent, late)
    assert finding["rule_id"] == "device.mqtt_silent"
    assert finding["evidence"][0]["idle_days"] == 31
    assert finding["evidence"][0]["last_message"] is None
    assert _found(store, silent, late, down={"d"}) == []  # that outage has its own finding
    assert _found(store, silent, late, days=0) == []  # switched off
    # Ten days without the broker do not count.
    store.heartbeat = (NOW + 5 * DAY).isoformat()
    store.observe(None, {"d"}, NOW + 15 * DAY, NOW)
    assert _found(store, silent, late) == []
    # It comes back: from now on it gets twice its longest pause.
    back = NOW + 35 * DAY
    store.observe({"d": Heard(back, ("t",))}, {"d"}, back, NOW)
    assert store.items["d"]["pause"][0] == 25
    assert _found(store, silent, back + 40 * DAY) == []
    assert len(_found(store, silent, back + 51 * DAY)) == 1
    store.observe({}, set(), back, NOW)
    assert store.items == {}  # the device was deleted


def test_time_without_home_assistant_does_not_count():
    store, silent = _store(), {"d": Heard(None, ("t",))}
    store.observe(silent, {"d"}, NOW, NOW)
    again = _store()
    again.items, again.heartbeat = store.items, store.heartbeat
    again.observe(silent, {"d"}, NOW + 20 * DAY, NOW + 20 * DAY)
    assert _found(again, silent, NOW + 40 * DAY) == []
    assert len(_found(again, silent, NOW + 51 * DAY)) == 1


def test_an_important_device_is_silent_after_two_days():
    store, silent = _store(), {"d": Heard(None, ("t",))}
    store.observe(silent, {"d"}, NOW, NOW)
    device = {"object_id": "d", "status": "active"}

    def found(age, limit=7, important=True):
        names = frozenset({"d"}) if important else frozenset()
        store.annotate(silent, [device], NOW + age * DAY, limit, names)
        return bool(store.findings([device], set(), NOW + age * DAY))

    assert not found(1) and found(3)
    assert not found(3, important=False) and found(8, important=False)
    # A learned pause counts twice, but never beyond the limit of the others.
    for pause, days in ((3, 6), (25, 7)):
        store.items["d"]["pause"] = [pause, NOW.isoformat()]
        found(1)
        assert device["mqtt"]["limit_days"] == days
    assert found(1, limit=1) and device["mqtt"]["limit_days"] == 1
    assert not found(400, limit=0)


def test_a_silent_device_is_only_left_out_while_its_outage_is_shown():
    entities = [{"object_id": "sensor.a", "device_id": "d"}]
    silent = {"rule_id": "device.mqtt_silent", "object_id": "d", "key": "silent"}
    stale = {"rule_id": "entity.stale", "object_id": "sensor.a", "key": "stale"}
    outage = {"rule_id": "entity.state_unknown", "object_id": "sensor.a", "key": "out"}
    carriers = {"d": frozenset({"sensor.a"})}
    for ignored, kept, left in (
        (False, ["stale", "out"], {"silent"}),
        (True, ["silent", "out"], set()),
    ):
        found = [silent, stale, {**outage, "ignored": ignored}]
        result, out = settle_silent(found, entities, carriers, NOW, 24)
        assert ([f["key"] for f in result], out) == (kept, left)
    # Unknown after a restart, as often: let off for a day, so it says less than the silence, and so does its device.
    fresh = {**outage, "pattern_kept": True, "first_detected_at": (NOW - DAY / 12).isoformat()}
    down = {"rule_id": "device.down", "object_id": "d", "key": "down"}
    assert (
        settle_silent([silent, fresh], entities, carriers, NOW, 24)[1],
        down_devices([fresh, down], entities, NOW, 24),
    ) == (set(), set())

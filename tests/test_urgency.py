"""The urgency comes from what hangs on a finding; the length of an outage only decides how long Housekeeper waits."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

pytest.importorskip("homeassistant")

from custom_components.ha_housekeeper.causes import apply_causes  # noqa: E402
from custom_components.ha_housekeeper.impact import apply_impact  # noqa: E402
from custom_components.ha_housekeeper.urgency import apply_urgency  # noqa: E402

NOW = datetime(2026, 12, 5, 12, tzinfo=UTC)
LEVELS = (15, 4, 24, 168)


def _ago(hours: float) -> str:
    return (NOW - timedelta(hours=hours)).isoformat()


def _down(object_id: str, hours: float, rule: str = "entity.state_unavailable", **extra) -> dict:
    return {
        "rule_id": rule,
        "object_id": object_id,
        "classification": "unavailable",
        "first_detected_at": _ago(hours),
        "outage_level": "high",
        **extra,
    }


def _run(objects: list[dict], edges: list[dict], findings: list[dict]) -> list[dict]:
    apply_impact(objects, edges, findings)
    apply_urgency(objects, findings, NOW, LEVELS)
    return findings


def _entity(object_id: str, **extra) -> dict:
    return {"object_type": "entity", "object_id": object_id, "status": "unavailable", **extra}


def _uses(source: str, target: str) -> dict:
    return {"source": source, "target": f"entity:{target}", "relation": "TRIGGERS_ON"}


AUTO = {"object_type": "automation", "object_id": "automation.x", "status": "active"}


def test_age_alone_makes_nothing_urgent_and_use_does() -> None:
    unused, used, shown = _run(
        [_entity("sensor.a"), _entity("switch.b"), _entity("light.c"), AUTO],
        [_uses("automation:automation.x", "switch.b"), _uses("dashboard:d", "light.c")],
        [_down("sensor.a", 400), _down("switch.b", 2), _down("light.c", 30)],
    )
    assert (unused["urgency"], unused["watching"], unused["long_off"]) == ("whenever", False, True)
    assert (used["urgency"], used["watching"]) == ("now", True), "active use waits 4 hours"
    assert used["watch_until"] == _ago(-2)
    assert (shown["urgency"], shown["watching"]) == ("soon", False)


def test_an_outage_counts_by_what_it_feeds() -> None:
    def helper(entry_id: str, domain: str, output: str, source: str) -> tuple[dict, list[dict]]:
        key = f"config_entry:{entry_id}"
        entry = {"object_type": "config_entry", "object_id": entry_id, "domain": domain}
        return {**entry, "status": "active"}, [
            {"source": key, "target": f"entity:{output}", "relation": "PROVIDES"},
            {"source": key, "target": f"entity:{source}", "relation": "REFERENCES"},
        ]

    made = [
        helper("h", "template", "binary_sensor.made", "sensor.used"),
        helper("l", "switch_as_x", "lock.door", "switch.relay"),
        helper("p", "derivative", "sensor.power", "sensor.meter"),
    ]
    live = ("binary_sensor.made", "lock.door", "sensor.power", "light.all", "light.other")
    objects = [
        *(_entity(x) for x in ("sensor.used", "switch.relay", "sensor.meter", "light.one")),
        *(_entity(x, status="active", state="on") for x in live),
        *(entry for entry, _ in made),
        AUTO,
    ]
    edges = [
        *(edge for _, both in made for edge in both),
        _uses("automation:automation.x", "binary_sensor.made"),
        _uses("automation:automation.x", "light.all"),
        {"source": "entity:light.all", "target": "entity:light.one", "relation": "INCLUDES"},
        {"source": "entity:light.all", "target": "entity:light.other", "relation": "INCLUDES"},
        {"source": "dashboard:energy", "target": "entity:sensor.power", "relation": "SHOWS"},
    ]
    sources = ("sensor.used", "switch.relay", "light.one", "sensor.meter")
    found = _run(objects, edges, [_down(x, 30) for x in sources])
    assert [(f["urgency"], f["reach"]) for f in found] == [
        ("now", "active"),
        ("now", "safety"),
        ("soon", "visible"),
        ("soon", "visible"),
    ]
    used, relay = _run(objects, edges, [_down(x, 0.3) for x in sources[:2]])
    assert (used["watching"], used["watch_until"]) == (True, _ago(0.3 - 4))
    assert (relay["watching"], relay["urgency"]) == (False, "now")


def test_safety_is_never_watched_and_a_guess_never_calls_now() -> None:
    lock, stale = _run(
        [_entity("lock.door"), _entity("sensor.soil"), AUTO],
        [_uses("automation:automation.x", "sensor.soil")],
        [_down("lock.door", 0.3), _down("sensor.soil", 80, rule="entity.stale")],
    )
    assert (lock["urgency"], lock["watching"]) == ("now", False)
    assert stale["urgency"] == "soon"


def test_a_switched_off_automation_never_calls_now() -> None:
    def judged(status: str) -> str:
        finding = {
            "rule_id": "automation.missing_entity",
            "object_id": "automation.x",
            "classification": "broken_reference",
            "affected_object": "lock.back",
        }
        return _run([{**AUTO, "status": status}], [], [finding])[0]["urgency"]

    assert judged("disabled") == "soon"
    assert judged("active") == "now"


def test_an_outage_above_reaches_as_far_as_what_hangs_on_it() -> None:
    objects = [_entity("switch.a", device_id="d1", config_entry_id="e1"), AUTO]
    findings = _run(
        objects,
        [_uses("automation:automation.x", "switch.a")],
        [
            _down("switch.a", 30),
            _down("d1", 30, rule="device.down"),
            _down("e1", 30, rule="config_entry.not_loaded"),
            {"rule_id": "app.stopped_in_use", "object_id": "mqtt", "affected_object": "e1"},
        ],
    )
    assert [f["urgency"] for f in findings] == ["now", "now", "now", "now"]
    # A lock that is gone but needed hangs on the device as well, or the device would be advised a note.
    lock = _entity("lock.door", device_id="d1", status="orphaned", reason="not_provided")
    gone = [
        _down("lock.door", 400, rule="entity.not_provided"),
        _down("d1", 400, rule="device.down"),
    ]
    down = _run([lock], [], gone)[1]
    assert (down["reach"], down["urgency"]) == ("safety", "soon")


def test_an_integration_is_at_least_soon_and_a_device_is_not() -> None:
    entry, device = _run(
        [],
        [],
        [_down("e1", 30, rule="config_entry.not_loaded"), _down("d1", 30, rule="device.down")],
    )
    assert (entry["urgency"], device["urgency"]) == ("soon", "whenever")


def test_a_watched_cause_keeps_the_urgency_of_what_hangs_on_it() -> None:
    from custom_components.ha_housekeeper.causes import apply_causes

    objects = [
        {"object_type": "device", "object_id": "d1", "name": "Hub"},
        {
            "object_type": "entity",
            "object_id": "switch.a",
            "device_id": "d1",
            "status": "unavailable",
        },
        {"object_type": "automation", "object_id": "automation.x", "status": "active"},
    ]
    down = {"key": "d", "rule_id": "device.down", "object_id": "d1", "classification": "problem"}
    entity = {"key": "e", "rule_id": "entity.state_unavailable", "object_id": "switch.a"}
    dead = {"key": "x", "rule_id": "automation.dead_actions", "object_id": "automation.x"}
    down.update(urgency="whenever", watching=True)
    entity.update(classification="unavailable", urgency="now", watching=False)
    dead.update(
        classification="problem",
        urgency="whenever",
        watching=False,
        evidence=[{"entities": ["switch.a"], "total": 1}],
    )
    causes = apply_causes(objects, [], [down, entity, dead])
    assert [c["urgency"] for c in causes if c["kind"] == "device_down"] == ["now"]


def test_a_hint_or_a_waiting_finding_is_no_news() -> None:
    from custom_components.ha_housekeeper.urgency import quiet

    assert quiet({"rule_id": "config_entry.missing_attribute"})
    assert quiet({"rule_id": "entity.state_unavailable", "waiting": True})
    assert not quiet({"rule_id": "entity.state_unavailable"})


def test_the_sensors_count_a_chain_once_at_its_cause() -> None:
    from custom_components.ha_housekeeper.sensor import compute_values

    def finding(key: str, **extra: object) -> dict:
        base = {"key": key, "rule_id": "entity.state_unavailable", "classification": "unavailable"}
        return {**base, "urgency": "now", "watching": False, **extra}

    cause = {"id": "device_down:d", "finding_key": "own", "watching": False}
    snapshot = {
        "meta": {"scanned_at": NOW.isoformat(), "preliminary": False},
        "causes": [cause],
        "findings": [
            finding("own", rule_id="device.down"),
            finding("follow", cause_id="device_down:d"),
        ],
    }
    assert compute_values(snapshot)["look_now"] == 1
    cause["watching"] = True
    assert compute_values(snapshot)["look_now"] == 2, (
        "while the cause is watched, its follow-up stands alone"
    )


def test_an_entity_a_voice_assistant_may_use_counts_as_seen() -> None:
    (light,) = _run(
        [_entity("light.hall", exposed_to=["cloud.alexa"])], [], [_down("light.hall", 30)]
    )
    assert light["urgency"] == "soon" and {"fact": "voice", "n": 1} in light["impact_facts"]


def test_a_sensor_in_the_settings_of_an_integration_is_soon() -> None:
    def judged(status: str, location: str = "options/temperature_sensor") -> tuple[str, list]:
        entry = {"object_type": "config_entry", "object_id": "e1", "domain": "versatile_thermostat"}
        edge = {"source": "config_entry:e1", "target": "entity:sensor.room", "location": location}
        (found,) = _run(
            [_entity("sensor.room"), {**entry, "status": status}],
            [{**edge, "relation": "REFERENCES"}],
            [_down("sensor.room", 30)],
        )
        return found["urgency"], found["impact_facts"]

    urgency, facts = judged("active")
    assert urgency == "soon" and {"fact": "in_integration", "id": "config_entry:e1"} in facts
    assert judged("disabled")[0] == "whenever"
    for left_out in ("exclude_entities", "ignored_entities", "Blacklist"):
        assert judged("active", f"options/{left_out}/0")[0] == "whenever", left_out


def test_a_silent_device_with_a_low_last_battery_gets_a_hint() -> None:
    from custom_components.ha_housekeeper.battery_hint import apply_battery_hints

    battery = _entity("sensor.door_battery", device_id="d1", device_class="battery")
    objects = [battery, _entity("binary_sensor.door", device_id="d1")]
    down = _down("d1", 30, rule="device.down")
    kept = {"sensor.door_battery": (8.0, "2026-12-01T10:00:00+00:00")}
    apply_battery_hints(objects, [down], kept.get, 20)
    assert down["battery_hint"] == {
        "level": 8,
        "at": "2026-12-01T10:00:00+00:00",
        "entity_id": "sensor.door_battery",
    }
    kept["sensor.door_battery"] = (60.0, "2026-12-01T10:00:00+00:00")
    apply_battery_hints(objects, [down], kept.get, 20)
    assert "battery_hint" not in down


def test_a_silent_device_whose_battery_low_flag_was_on_gets_a_hint() -> None:
    from custom_components.ha_housekeeper.battery_hint import apply_battery_hints

    flag = _entity("binary_sensor.door_battery", device_id="d1", device_class="battery")
    down = _down("d1", 30, rule="device.down")
    kept: dict = {"binary_sensor.door_battery": (True, "2026-12-01T10:00:00+00:00")}
    apply_battery_hints([flag], [down], kept.get, 20)
    assert down["battery_hint"] == {"level": None, "low": True, "at": "2026-12-01T10:00:00+00:00"}
    kept["binary_sensor.door_battery"] = (False, "2026-12-01T10:00:00+00:00")
    apply_battery_hints([flag], [down], kept.get, 20)
    assert "battery_hint" not in down
    word = _entity("sensor.door_battery", device_id="d1", device_class="battery")
    apply_battery_hints([flag, {**word, "status": "active", "state": "Low"}], [down], kept.get, 20)
    assert down["battery_hint"] == {"level": None, "low": True, "at": None}


def test_a_device_people_switch_off_waits_a_day_and_is_asked_about_in_stage_2() -> None:
    from custom_components.ha_housekeeper.first_cleanup import stage_keys

    objects = [
        {"object_type": "config_entry", "object_id": "e1", "domain": "philips_js"},
        {"object_type": "device", "object_id": "tv", "config_entry_ids": ["e1"]},
        _entity("switch.tv", device_id="tv", config_entry_id="e1"),
        AUTO,
    ]
    edges = [_uses("automation:automation.x", "switch.tv")]
    fresh, entity = _run(
        objects, edges, [_down("tv", 10, rule="device.down"), _down("switch.tv", 10)]
    )
    assert (fresh["switch_off"], fresh["watching"]) == (True, True), "a day, not 4 hours"
    assert entity["switch_off"], "an entity goes by its device"
    day, _ = _run(
        objects, edges, [_down("tv", 30, rule="device.down", key="d"), _down("switch.tv", 30)]
    )
    assert (day["urgency"], day["watching"]) == ("soon", False)
    assert stage_keys({"findings": [day]})[3] == ["d"], "in use: among those to look at"
    unused, _ = _run(
        objects, [], [_down("tv", 30, rule="device.down", key="d"), _down("switch.tv", 30)]
    )
    assert stage_keys({"findings": [unused]})[2] == ["d"]
    objects[1]["config_entry_ids"] = ["e1", "e2"]
    objects.append({"object_type": "config_entry", "object_id": "e2", "domain": "shelly"})
    (plug,) = _run(objects, [], [_down("tv", 30, rule="device.down")])
    assert "switch_off" not in plug, "a router entry on another integration's device does not count"
    objects[0]["domain"], objects[1]["config_entry_ids"] = "fritz", ["e1"]
    objects.append(_entity("device_tracker.tv", device_id="tv", config_entry_id="e1"))
    (seen,) = _run(objects, [], [_down("tv", 30, rule="device.down")])
    objects[1]["name"] = "fritz.repeater"
    (meshed,) = _run(objects, [], [_down("tv", 30, rule="device.down")])
    assert "switch_off" not in meshed, "a repeater behind the router has no firmware entity"
    del objects[1]["name"]
    objects.append(_entity("update.tv", device_id="tv", config_entry_id="e1"))
    (repeater,) = _run(objects, [], [_down("tv", 30, rule="device.down")])
    assert seen["switch_off"] and "switch_off" not in repeater, "a repeater is meant to run"


def test_what_came_back_after_restarts_is_watched_longer_but_never_what_is_safety() -> None:
    learned = {"returns": 2, "longest": 40 * 3600, "last": 3600}
    gone, back, lock = _run(
        [_entity("sensor.gone"), _entity("sensor.back"), _entity("lock.door")],
        [],
        [
            _down("sensor.gone", 30, rule="entity.not_provided"),
            _down("sensor.back", 30, rule="entity.not_provided", after_start=learned),
            _down("lock.door", 1, rule="entity.not_provided", after_start=learned),
        ],
    )
    assert not gone["watching"], "not provided is watched a day"
    assert back["watching"] and back["waits_longer"] and back["watch_until"] == _ago(-50)
    assert lock["watch_until"] == _ago(1 - 4) and "waits_longer" not in lock, "the short grace only"


def test_a_gone_entity_in_the_settings_of_a_running_entry_counts_by_use_of_what_it_provides() -> (
    None
):
    def entry(status: str) -> dict:
        return {"object_type": "config_entry", "object_id": "e1", "status": status}

    def missing(**evidence) -> dict:
        return {
            "rule_id": "config_entry.missing_entity",
            "object_id": "e1",
            "classification": "broken_reference",
            "affected_object": "sensor.gone",
            "evidence": [{"kind": "missing_reference", **evidence}],
        }

    provides = {"source": "config_entry:e1", "target": "entity:sensor.own", "relation": "PROVIDES"}
    objects = [entry("active"), _entity("sensor.own"), AUTO]
    used = [provides, _uses("automation:automation.x", "sensor.own")]
    helper, settings, unused = (
        _run(objects, used, [missing()])[0],
        _run(objects, used, [missing(integration_settings=True)])[0],
        _run(objects, [provides], [missing()])[0],
    )
    assert (helper["urgency"], settings["urgency"], unused["urgency"]) == (
        "now",
        "soon",
        "whenever",
    )
    off = _run([entry("problem"), _entity("sensor.own"), AUTO], used, [missing()])[0]
    assert off["urgency"] == "whenever", "an entry that is not loaded has no use"


def test_what_is_missing_on_a_dashboard_is_seen_and_a_critical_target_stays_now() -> None:
    def broken(rule: str, target: str) -> dict:
        return {
            "rule_id": rule,
            "object_id": "d",
            "classification": "broken_reference",
            "affected_object": target,
            "evidence": [{"kind": "missing_reference"}],
        }

    dash = {"object_type": "dashboard", "object_id": "d", "status": "active"}
    card, service, lock = _run(
        [dash],
        [],
        [
            broken("dashboard.missing_entity", "sensor.gone"),
            broken("dashboard.missing_service", "light.turn_on"),
            broken("dashboard.missing_entity", "lock.gone"),
        ],
    )
    assert (card["urgency"], service["urgency"], lock["urgency"]) == ("soon", "soon", "now")


def test_a_rejected_automation_calls_now_and_is_never_watched() -> None:
    rejected = {**AUTO, "status": "unavailable"}

    def judged(rule: str, edges: list[dict], **extra) -> dict:
        finding = {
            "rule_id": rule,
            "object_id": "automation.x",
            "classification": "problem",
            "first_detected_at": _ago(1 / 6),
            **extra,
        }
        other = {**AUTO, "object_id": "automation.y"}
        return _run([rejected, other, _entity("lock.back")], edges, [finding])[0]

    plain = judged("automation.rejected", [])
    assert (plain["urgency"], plain["watching"], plain["reach"]) == ("now", False, "active")
    controls = {"source": "automation:automation.x", "target": "entity:lock.back"}
    lock = judged("automation.rejected", [{**controls, "relation": "TARGETS"}])
    assert (lock["urgency"], lock["reach"]) == ("now", "safety")
    assert judged("automation.missing_blueprint", [])["urgency"] == "now"
    # Who calls it points at its entity, not at the automation object.
    called = judged(
        "automation.rejected",
        [
            _uses("automation:automation.y", "automation.x"),
            _uses("dashboard:d", "automation.x"),
        ],
    )
    facts = {f["fact"] for f in called["impact_facts"]}
    assert {"used_by_active", "on_dashboards"} <= facts


def test_what_is_still_needed_is_no_leftover() -> None:
    def judged(
        object_id: str, *, used: bool, hours: float = 72, rule: str = "not_provided", **extra
    ):
        finding = {
            "key": f"entity.{rule}|{object_id}|",
            "rule_id": f"entity.{rule}",
            "object_id": object_id,
            "classification": "unavailable" if rule == "not_provided" else "orphaned",
            "first_detected_at": _ago(hours),
        }
        objects = [AUTO, _entity(object_id, **extra)]
        edges = [_uses("automation:automation.x", object_id)] if used else []
        _run(objects, edges, [finding])
        rated = (finding["topic"], finding["urgency"])
        apply_causes(objects, edges, [finding])
        assert (finding["topic"], finding["urgency"]) == rated
        apply_urgency(objects, [finding], NOW, LEVELS)
        assert (finding["topic"], finding["urgency"]) == rated
        return finding

    def rated(finding: dict) -> tuple[str, str]:
        return finding["topic"], finding["urgency"]

    twin = {"duplicate_of": "lock.door_2"}
    assert rated(judged("sensor.a", used=True)) == ("down", "now")
    assert rated(judged("sensor.a", used=True, rule="device_missing")) == ("down", "now")
    assert rated(judged("lock.door", used=False, **twin)) == ("unneeded", "whenever")
    assert rated(judged("lock.door", used=False)) == ("down", "soon")
    plain = judged("sensor.a", used=False)
    assert rated(plain) == ("unneeded", "whenever")
    assert "still_needed" not in plain

    # A short grace after a restart: some integrations add an entity only with its first message.
    active = judged("sensor.a", used=True, hours=2)
    assert (active["watching"], active["watch_until"]) == (True, _ago(2 - 24))
    smoke = judged("binary_sensor.smoke", used=False, hours=2, device_class="smoke")
    assert (smoke["watching"], smoke["watch_until"]) == (True, _ago(2 - 4))
    assert not judged("binary_sensor.smoke", used=False, device_class="smoke")["watching"]


def test_a_leak_sensor_unknown_after_a_restart_waits_a_day_before_it_calls() -> None:
    def judged(hours: float, rule: str = "entity.state_unknown") -> list[dict]:
        leak = _entity("binary_sensor.leak", device_class="moisture", device_id="d1")
        device = {"object_type": "device", "object_id": "d1", "status": "active"}
        return _run(
            [leak, device],
            [],
            [
                _down("binary_sensor.leak", hours, rule=rule, pattern_kept=True),
                _down("d1", hours, rule="device.down"),
            ],
        )

    for finding in judged(2):  # its device, down with it, waits as well
        assert (finding["reach"], finding["urgency"], finding["watching"]) == (
            "safety",
            "soon",
            False,
        )
    assert [f["urgency"] for f in judged(30)] == ["now", "now"]
    assert [f["urgency"] for f in judged(2, "entity.state_unavailable")] == ["now", "now"]

    def with_neighbour(hours: float, rule: str = "entity.state_unknown", **neighbour) -> list[dict]:
        ids = ("binary_sensor.leak", "sensor.battery")
        objects = [
            _entity(ids[0], device_class="moisture", device_id="d1"),
            _entity(ids[1], device_id="d1", **neighbour),
            {"object_type": "device", "object_id": "d1", "name": "Leak", "status": "active"},
            AUTO,
        ]
        edges = [_uses("automation:automation.x", ids[1])]
        findings = [
            _down(ids[0], hours, rule="entity.state_unknown", pattern_kept=True),
            _down(ids[1], hours, rule=rule),
            _down("d1", hours, rule="device.down"),
        ]
        for finding in findings:
            finding["key"] = f"{finding['rule_id']}|{finding['object_id']}|"
        _run(objects, edges, findings)
        apply_causes(objects, edges, findings)
        return findings

    # The neighbour in use is only watched: nothing below calls yet. Once its wait is over, it does.
    leak, battery, device = with_neighbour(2)
    assert battery["watching"]
    assert (device["reach"], device["urgency"], device["watching"]) == ("safety", "soon", False)
    leak, battery, device = with_neighbour(5)
    assert (leak["urgency"], battery["urgency"], device["urgency"]) == ("soon", "now", "now")
    # A safety sensor that is really gone below calls at once.
    device = with_neighbour(2, "entity.state_unavailable", labels=["housekeeper_critical"])[2]
    assert device["urgency"] == "now"


def test_a_blocked_automation_that_guards_something_is_not_watched() -> None:
    def judged(target: str) -> dict:
        blocked = {
            "rule_id": "automation.blocked",
            "object_id": "automation.x",
            "classification": "problem",
            "first_detected_at": None,
            "needs": ["binary_sensor.motion"],
        }
        controls = {"source": "automation:automation.x", "target": f"entity:{target}"}
        return _run(
            [AUTO, _entity("binary_sensor.motion"), _entity(target, status="active")],
            [
                _uses("automation:automation.x", "binary_sensor.motion"),
                {**controls, "relation": "TARGETS"},
            ],
            [_down("binary_sensor.motion", 0.4), blocked],
        )[1]

    lock = judged("lock.back")
    assert (lock["watching"], lock["urgency"]) == (False, "now")
    lamp = judged("light.hall")
    assert (lamp["watching"], lamp["watch_until"]) == (True, _ago(0.4 - 4))


def test_a_silent_device_counts_by_what_hangs_on_its_entities() -> None:
    from custom_components.ha_housekeeper.urgency import quiet

    device = lambda i: {"object_type": "device", "object_id": i, "status": "active"}  # noqa: E731
    found = _run(
        [
            device("leak"),
            device("used"),
            device("idle"),
            _entity("binary_sensor.leak", device_class="moisture", device_id="leak"),
            _entity("sensor.used", device_id="used"),
            _entity("sensor.idle", device_id="idle"),
            AUTO,
        ],
        [_uses("automation:automation.x", "sensor.used")],
        [
            {
                "rule_id": "device.mqtt_silent",
                "object_id": i,
                "classification": "stale",
                "first_detected_at": _ago(200),
            }
            for i in ("leak", "used", "idle")
        ],
    )
    assert [f["urgency"] for f in found] == ["now", "soon", "whenever"]
    assert [quiet(f) for f in found] == [False, False, True]
    assert not any(f["watching"] for f in found)

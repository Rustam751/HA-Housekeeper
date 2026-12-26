"""What uses an entity through helpers, groups, scenes and persons."""

from __future__ import annotations

import pytest

pytest.importorskip("homeassistant")

from custom_components.ha_housekeeper.impact import apply_impact  # noqa: E402
from custom_components.ha_housekeeper.usage import (  # noqa: E402
    Targets,
    aimed_at,
    call_targets,
    indirect_use,
)


def _entity(object_id, state="on", **extra):
    return {
        "object_type": "entity",
        "object_id": object_id,
        "status": "active",
        "state": state,
    } | extra


def _auto(object_id="automation.a", status="active"):
    return {"object_type": "automation", "object_id": object_id, "status": status}


def _entry(object_id, domain="template"):
    return {
        "object_type": "config_entry",
        "object_id": object_id,
        "domain": domain,
        "status": "active",
    }


def _edge(source, target, relation="REFERENCES"):
    return {"source": source, "target": target, "relation": relation}


def _helper(entry_id, output, *sources):
    return [
        _edge(f"config_entry:{entry_id}", f"entity:{output}", "PROVIDES"),
        *(_edge(f"config_entry:{entry_id}", f"entity:{source}") for source in sources),
    ]


def _used(entity_id, user="automation:automation.a"):
    return _edge(user, f"entity:{entity_id}", "TRIGGERS_ON")


def test_what_a_helper_feeds_counts_for_its_source() -> None:
    objects = [_entity("sensor.source"), _entity("binary_sensor.x"), _entry("h"), _auto()]
    edges = [*_helper("h", "binary_sensor.x", "sensor.source"), _used("binary_sensor.x")]
    use = indirect_use(objects, edges)
    assert use["sensor.source"].full == ("automation:automation.a",)
    assert use["sensor.source"].via == "entity:binary_sensor.x"
    assert "binary_sensor.x" not in use  # it is used directly

    both = indirect_use(objects, [*edges, _used("sensor.source")])
    assert "sensor.source" not in both  # who uses it directly is not listed again

    off = [*objects[:-1], _auto(status="disabled")]
    assert indirect_use(off, edges) == {}

    two = [*objects, _entity("binary_sensor.y"), _entry("i")]
    chain = [
        *_helper("h", "binary_sensor.x", "sensor.source"),
        *_helper("i", "binary_sensor.y", "binary_sensor.x"),
        _used("binary_sensor.y"),
    ]
    use = indirect_use(two, chain)
    assert use["sensor.source"].full == ("automation:automation.a",)
    assert use["sensor.source"].via == "entity:binary_sensor.x"

    lock = [_entity("switch.relay"), _entity("lock.door"), _entry("l", "switch_as_x")]
    use = indirect_use(lock, _helper("l", "lock.door", "switch.relay"))
    assert use["switch.relay"].critical == "lock.door"
    assert use["switch.relay"].via == "entity:lock.door"

    # A lock nobody uses is not the way it is used through.
    both = [*lock, _entity("binary_sensor.x"), _entry("h"), _auto()]
    edges = [
        *_helper("l", "lock.door", "switch.relay"),
        *_helper("h", "binary_sensor.x", "switch.relay"),
        _used("binary_sensor.x"),
    ]
    assert indirect_use(both, edges)["switch.relay"].via == "entity:binary_sensor.x"

    heat = [_entity("sensor.temp"), _entity("climate.room"), _entry("t", "generic_thermostat")]
    use = indirect_use(heat, _helper("t", "climate.room", "sensor.temp"))
    assert use["sensor.temp"].controls == ("config_entry:t",)
    assert use["sensor.temp"].via == "entity:climate.room"

    shown = indirect_use(
        objects[:-1],
        [
            *_helper("h", "binary_sensor.x", "sensor.source"),
            _edge("dashboard:home", "entity:binary_sensor.x", "SHOWS"),
        ],
    )
    assert shown["sensor.source"].boards == ("dashboard:home",)


def test_one_of_several_members_counts_in_part() -> None:
    lamps = [_entity("light.a"), _entity("light.b")]
    members = [_edge("entity:light.all", f"entity:light.{x}", "INCLUDES") for x in "ab"]
    edges = [*members, _used("light.all")]
    use = indirect_use([*lamps, _entity("light.all"), _auto()], edges)
    assert use["light.a"].part == ("automation:automation.a",)
    assert use["light.a"].full == ()
    assert use["light.a"].via == "entity:light.all"

    # A UI group is a helper as well: both ways must give the same answer.
    helper = _helper("g", "light.all", "light.a", "light.b")
    ui = indirect_use(
        [*lamps, _entity("light.all"), _entry("g", "group"), _auto()], [*edges, *helper]
    )
    assert ui == use

    dead = indirect_use([*lamps, _entity("light.all", "unavailable"), _auto()], edges)
    assert dead["light.a"].full == ("automation:automation.a",)
    assert dead["light.a"].part == ()

    one = indirect_use([*lamps, _entity("light.all"), _auto()], [members[0], _used("light.all")])
    assert one["light.a"].full == ("automation:automation.a",)

    board = _edge("dashboard:home", "entity:light.all", "SHOWS")
    assert indirect_use([*lamps, _entity("light.all")], [*members, board]) == {}

    # The weakest link wins: what a group gets only in part stays so through a helper.
    chain = [*members, *_helper("h", "binary_sensor.x", "light.all"), _used("binary_sensor.x")]
    objects = [*lamps, _entity("light.all"), _entity("binary_sensor.x"), _entry("h"), _auto()]
    use = indirect_use(objects, chain)
    assert use["light.a"].part == ("automation:automation.a",)
    assert use["light.a"].full == ()

    # In part is said of the group, not of what is down completely on the way there.
    objects = [_entity(f"sensor.{x}") for x in "abcg"] + [_entry("h"), _auto()]
    edges = [
        *_helper("h", "sensor.b", "sensor.a"),
        *(_edge("entity:sensor.g", f"entity:sensor.{x}", "INCLUDES") for x in "bc"),
        _used("sensor.g"),
    ]
    assert indirect_use(objects, edges)["sensor.a"].via == "entity:sensor.g"

    scene = [
        *(_edge("scene:scene.eve", f"entity:light.{x}", "TARGETS") for x in "ab"),
        _used("scene.eve"),
    ]
    # A scene that was never activated is "unknown"; that says nothing about its members.
    use = indirect_use([*lamps, _entity("scene.eve", "unknown"), _auto()], scene)
    assert use["light.a"].part == ("automation:automation.a",)
    assert use["light.a"].via == "scene:scene.eve"


def test_a_thermostat_misses_one_of_several_sensors_in_part() -> None:
    objects = [_entity(f"sensor.{x}") for x in ("a", "b", "mean")] + [_entity("climate.x")]
    objects += [_entry("m", "min_max"), _entry("t", "generic_thermostat")]
    edges = [
        *_helper("m", "sensor.mean", "sensor.a", "sensor.b"),
        *_helper("t", "climate.x", "sensor.mean"),
    ]
    use = indirect_use(objects, edges)
    assert use["sensor.mean"].controls == ("config_entry:t",)
    assert (use["sensor.a"].part, use["sensor.a"].controls) == (("config_entry:t",), ())
    assert use["sensor.a"].via == "entity:sensor.mean"


def test_a_circle_of_groups_ends() -> None:
    objects = [_entity(x) for x in ("light.a", "light.one", "light.two")] + [_auto()]
    edges = [
        _edge("entity:light.one", "entity:light.two", "INCLUDES"),
        _edge("entity:light.one", "entity:light.a", "INCLUDES"),
        _edge("entity:light.two", "entity:light.one", "INCLUDES"),
        _used("light.one"),
    ]
    use = indirect_use(objects, edges)
    assert use["light.a"].part == ("automation:automation.a",)
    assert use["light.two"].part == ("automation:automation.a",)
    assert "light.one" not in use


def test_an_area_reaches_what_the_action_can_act_on() -> None:
    bath = {"object_type": "area", "object_id": "bad", "floor_id": "og", "labels": []}
    plug = {"object_type": "device", "object_id": "plug", "labels": ["night"]}
    lamps = [_entity(f"light.{x}", area_id="bad") for x in "ab"]
    leak = _entity("binary_sensor.leak", area_id="bad", device_class="moisture")
    others = [
        _entity("light.elsewhere", area_id="hall", device_id="hub"),
        _entity("light.hidden", area_id="bad", hidden_by="user"),
        _entity("light.setting", area_id="bad", entity_category="config"),
        _entity("light.off", "unavailable", area_id="bad") | {"status": "disabled"},
    ]
    hub = {"object_type": "device", "object_id": "hub", "area_id": "bad"}
    world = [bath, plug, hub, *lamps, leak, *others]

    def acts(action="light.turn_on", entities=world, **target):
        auto = _auto() | {"actions": [{"action": action, "target": target}]}
        found = call_targets([auto], Targets.from_objects(entities))
        return {t.entity_id: t.full for t in found}

    assert acts(area_id="bad") == {"light.a": False, "light.b": False}
    assert acts(floor_id="og") == {"light.a": False, "light.b": False}
    assert acts(area_id="bad", entities=[bath, lamps[0], leak]) == {"light.a": True}
    # The generic call switches what can be switched; one that only refreshes uses nothing.
    assert acts("homeassistant.turn_off", area_id="bad") == {"light.a": False, "light.b": False}
    assert acts("homeassistant.update_entity", area_id="bad") == {}
    assert acts(area_id="{{ room }}") == {}
    on_plug = _entity("light.plugged", device_id="plug", area_id="hall")
    assert acts(label_id="night", entities=[*world, on_plug]) == {"light.plugged": True}
    assert acts(device_id="plug", entities=[*world, on_plug]) == {"light.plugged": True}
    # A leftover counts only where nothing else fits; what is merely down is no leftover.
    gone = _entity("light.old", None, device_id="plug", status="orphaned")
    down = on_plug | {"status": "unavailable"}
    assert acts(device_id="plug", entities=[plug, gone, down]) == {"light.plugged": True}
    other = _entity("switch.plug", device_id="plug")
    assert acts(device_id="plug", entities=[plug, gone, other]) == {"light.old": True}
    unnamed = {"device_id": "plug", "domain": "light", "type": "turn_on", "entity_id": "gone-id"}
    motion = {"trigger": "motion.detected", "target": {"device_id": "plug"}}
    seen = [_entity(f"binary_sensor.{x}", device_id="plug", device_class="motion") for x in "ab"]
    seen[0]["status"] = "orphaned"
    auto = _auto() | {"actions": [unnamed], "triggers": [motion]}
    found = call_targets([auto], Targets.from_objects([plug, gone, down, *seen]))
    assert {t.entity_id: t.full for t in found} == {"binary_sensor.b": True, "light.plugged": True}
    # A label on the entity itself reaches a setting too, one on its area does not.
    own = _entity("light.own", labels=["night"], entity_category="config")
    assert acts(label_id="night", entities=[plug, own]) == {"light.own": True}
    marked = bath | {"labels": ["wet"]}
    assert set(acts(label_id="wet", entities=[marked, *lamps, *others])) == {"light.a", "light.b"}

    nested = _auto() | {
        "actions": [
            {"choose": [{"sequence": [{"action": "light.turn_on", "target": {"area_id": "bad"}}]}]},
            {"action": "lock.lock", "target": {"area_id": "bad"}, "enabled": False},
        ],
        "triggers": [{"trigger": "moisture.detected", "target": {"area_id": "bad"}}],
    }
    found = call_targets([nested], Targets.from_objects(world))
    assert [(t.entity_id, t.full, t.place, t.acts) for t in found] == [
        ("binary_sensor.leak", True, "area:bad", False),
        ("light.a", False, "area:bad", True),
        ("light.b", False, "area:bad", True),
    ]
    assert call_targets([nested | {"status": "disabled"}], Targets.from_objects(world)) == []

    # Used like a named entity, also behind a group; who names it is not listed again.
    members = [_edge("entity:light.a", f"entity:light.{x}", "INCLUDES") for x in ("one", "two")]
    inside = [_entity("light.one"), _entity("light.two")]
    use = indirect_use([*world, *inside, nested], [*members, _used("light.b")])
    assert use["light.a"].part == ("automation:automation.a",)
    assert use["light.a"].via == "area:bad"
    assert use["light.one"].part == ("automation:automation.a",)
    assert use["light.one"].via == "entity:light.a"
    assert use["binary_sensor.leak"].full == ("automation:automation.a",)
    assert use["binary_sensor.leak"].via == "area:bad"
    assert "light.b" not in use
    # One member only: the way is partial at the area, not at the group.
    use = indirect_use([*world, inside[0], nested], members[:1])
    assert use["light.one"].via == "area:bad"

    def controls(action, *entities):
        auto = _auto() | {
            "actions": [{"action": action, "target": {"area_id": "bad"}}],
            "triggers": [{"trigger": "smoke.detected", "target": {"area_id": "bad"}}],
        }
        finding = {"rule_id": "automation.missing_entity", "object_id": "automation.a"}
        apply_impact([bath, auto, *entities], [], [finding])
        return [f["n"] for f in finding["impact_facts"] if f["fact"] == "controls_critical"]

    door = _entity("lock.door", area_id="bad")
    smoke = _entity("binary_sensor.smoke", area_id="bad", device_class="smoke")
    assert controls("lock.lock", door, smoke) == [1]
    assert controls("light.turn_on", door, smoke, lamps[0]) == []

    # Only steps, triggers and conditions are switched off, not what a call hands over.
    off = {"action": "light.turn_on", "data": {"area_id": "bad", "enabled": False}}
    assert len(call_targets([_auto() | {"actions": [off]}], Targets.from_objects(world))) == 2

    # The UI stores a device action, trigger and condition with the registry id of the entity.
    ids = {x * 32: f"lock.{x}" for x in "abcd"}
    locks = [_entity(entity_id, device_id="hub") for entity_id in ids.values()]

    def device(x, **extra):
        return {"device_id": "hub", "domain": "lock", "type": "t", "entity_id": x * 32} | extra

    ui = _auto() | {
        "triggers": [device("b", trigger="device")],
        "conditions": [{"condition": "or", "conditions": [device("c", condition="device")]}],
        "actions": [
            device("a"),
            {"wait_for_trigger": [device("d", platform="device")]},
            {"if": [device("c", condition="device")], "then": []},
        ],
    }
    found = aimed_at([hub, *locks, ui], ids)
    assert [(t.entity_id, t.full, t.place, t.acts) for t in found] == [
        ("lock.a", True, "device:hub", True),
        ("lock.b", True, "device:hub", False),
        ("lock.c", True, "device:hub", False),
        ("lock.d", True, "device:hub", False),
    ]
    finding = {"rule_id": "automation.missing_entity", "object_id": "automation.a"}
    apply_impact([hub, *locks, ui], [], [finding], aimed=found)
    assert {"fact": "controls_critical", "n": 1} in finding["impact_facts"]
    # An id nobody knows: the action stands for what it may mean, the rest for nothing.
    found = aimed_at([hub, *locks, ui], {})
    assert [(t.entity_id, t.full, t.acts) for t in found] == [
        (f"lock.{x}", False, True) for x in "abcd"
    ]
    assert aimed_at([hub, *locks, ui | {"actions": []}], {}) == []

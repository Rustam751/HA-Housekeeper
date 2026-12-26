"""What uses an entity through helpers, groups, scenes and persons."""

from __future__ import annotations

import pytest

pytest.importorskip("homeassistant")

from custom_components.ha_housekeeper.usage import indirect_use  # noqa: E402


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

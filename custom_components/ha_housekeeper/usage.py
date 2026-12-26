"""What uses an entity, also through what stands in between: helpers, groups, scenes and persons.

A source of a helper that an automation uses is as needed as the helper; one of several lamps of a
group only in part, the others go on. Only reads the objects and edges of a scan, and adds no edge:
cleanup, deletion locks and "used by" show what they showed before.

What counts as use and as critical lives here too, so that ``impact`` can build on this module.
"""

from __future__ import annotations

from typing import Any, NamedTuple

from .const import CRITICAL_LABEL
from .dashboard_analysis import HELPER_DOMAINS

CRITICAL_DOMAINS = ("lock", "alarm_control_panel", "valve", "siren")
CRITICAL_COVERS = ("garage", "gate")
CRITICAL_CLASSES = ("smoke", "gas", "carbon_monoxide", "moisture", "safety")
USAGE = ("TRIGGERS_ON", "USES_AS_CONDITION", "TARGETS", "REFERENCES", "SHOWS", "INCLUDES")
CONSUMERS = ("automation", "script")
# Helpers that make one value of several alike: the others go on without one of them.
MEMBER_HELPERS = frozenset({"group", "min_max", "bayesian"})
# Helpers that act on their own: no automation has to use what they regulate.
REGULATORS = frozenset({"generic_thermostat", "generic_hygrostat"})
_DEAD_STATES = ("unavailable", "unknown")
_CRITICAL = "critical:"


def _kind_critical(object_id: str, device_class: str | None) -> bool:
    domain = object_id.split(".", 1)[0]
    if domain in CRITICAL_DOMAINS:
        return True
    if domain == "cover":
        return device_class in CRITICAL_COVERS
    return domain == "binary_sensor" and device_class in CRITICAL_CLASSES


def critical_reason(
    item: dict[str, Any], devices: dict[str, dict[str, Any]], areas: dict[str, dict[str, Any]]
) -> str | None:
    """Why an entity counts as critical: ``label``, ``device_label``, ``area_label`` or ``kind``."""
    if CRITICAL_LABEL in (item.get("labels") or []):
        return "label"
    device = devices.get(item.get("device_id") or "")
    if device and CRITICAL_LABEL in (device.get("labels") or []):
        return "device_label"
    area = areas.get(item.get("area_id") or (device or {}).get("area_id") or "")
    if area and CRITICAL_LABEL in (area.get("labels") or []):
        return "area_label"
    if _kind_critical(item["object_id"], item.get("device_class")):
        return "kind"
    return None


def critical_entities(objects: list[dict[str, Any]]) -> dict[str, str]:
    """Every critical entity with why it counts as such (see ``critical_reason``)."""
    devices = {o["object_id"]: o for o in objects if o["object_type"] == "device"}
    areas = {o["object_id"]: o for o in objects if o["object_type"] == "area"}
    return {
        o["object_id"]: reason
        for o in objects
        if o["object_type"] == "entity" and (reason := critical_reason(o, devices, areas))
    }


def _active_users(sources: list[str], by_key: dict[str, dict[str, Any]]) -> list[str]:
    """The automations and scripts among the sources that are on."""
    return [
        s
        for s in sources
        if s.split(":", 1)[0] in CONSUMERS and (by_key.get(s) or {}).get("status") == "active"
    ]


class Use(NamedTuple):
    """What uses an entity only indirectly; who uses it directly is not listed again."""

    full: tuple[str, ...]  # automations and scripts that are on and lose what they use with it
    part: tuple[str, ...]  # those that only lose one of several members
    boards: tuple[str, ...]  # dashboards, over full links only
    controls: tuple[str, ...]  # helpers that regulate with it
    critical: str | None  # the critical entity that lives on it
    # Object key to name for the strongest of these: for ``part`` where the way becomes partial, else the
    # first link; the way to ``critical`` only if there is nothing else.
    via: str | None


class _Items:
    """Who and what can hang on an entity, one bit each: joining thousands of them stays cheap."""

    def __init__(self) -> None:
        self.names: list[str] = []
        self.bits: dict[str, int] = {}
        self.kinds: dict[str, int] = {}  # "automation", "dashboard" ... -> all their bits
        self._decoded: dict[int, tuple[str, ...]] = {}

    def bit(self, name: str) -> int:
        if (found := self.bits.get(name)) is None:
            found = self.bits[name] = 1 << len(self.names)
            self.names.append(name)
            kind = name.split(":", 1)[0]
            self.kinds[kind] = self.kinds.get(kind, 0) | found
        return found

    def of(self, *kinds: str) -> int:
        mask = 0
        for kind in kinds:
            mask |= self.kinds.get(kind, 0)
        return mask

    def decode(self, mask: int) -> tuple[str, ...]:
        """The names behind a mask, sorted; entities of one circle share it."""
        if (found := self._decoded.get(mask)) is None:
            digits = reversed(bin(mask)[2:])
            found = tuple(sorted(n for n, d in zip(self.names, digits, strict=False) if d == "1"))
            self._decoded[mask] = found
        return found


class _Links(NamedTuple):
    """From an entity to the entities that are made of it."""

    into: dict[str, dict[str, bool]]  # made entity -> source -> whether the link is full
    regulated: dict[tuple[str, str], set[str]]  # (source, made entity) -> regulating helpers


def _links(by_key: dict[str, dict[str, Any]], edges: list[dict[str, Any]]) -> _Links:
    provided: dict[str, list[str]] = {}  # helper key -> entities it provides
    read: dict[str, set[str]] = {}  # helper key -> its sources
    members: dict[str, set[str]] = {}  # group, person or scene -> its members
    for edge in edges:
        source, relation = edge.get("source") or "", edge.get("relation")
        kind, _, source_id = source.partition(":")
        target_kind, _, target_id = (edge.get("target") or "").partition(":")
        if target_kind != "entity":
            continue
        if kind == "config_entry":
            if relation == "PROVIDES":
                provided.setdefault(source, []).append(target_id)
            elif relation in USAGE:
                read.setdefault(source, set()).add(target_id)
        elif (
            (kind == "entity" and relation == "INCLUDES")
            or (relation == "REFERENCES" and source.startswith("entity:person."))
            or (kind == "scene" and relation == "TARGETS")
        ):
            members.setdefault(source_id, set()).add(target_id)

    found = _Links({}, {})

    def entity(entity_id: str) -> dict[str, Any]:
        return by_key.get(f"entity:{entity_id}") or {}

    def link(source: str, made: str, full: bool) -> None:
        into = found.into.setdefault(made, {})
        into[source] = full or into.get(source, False)

    for key, sources in read.items():
        helper = by_key.get(key) or {}
        domain = helper.get("domain")
        if domain not in HELPER_DOMAINS or helper.get("status") != "active":
            continue
        for made in provided.get(key, []):
            item = entity(made)
            if item.get("status") == "disabled":  # it gives nothing to anybody
                continue
            full = (
                domain not in MEMBER_HELPERS
                or len(sources) == 1
                or item.get("state") in _DEAD_STATES
            )
            for source in sources:
                link(source, made, full)
                if domain in REGULATORS:
                    found.regulated.setdefault((source, made), set()).add(key)
    for made, sources in members.items():
        item = entity(made)
        if item.get("status") == "disabled":
            continue
        if made.startswith("scene."):  # its state is when it was last used, not how it is
            full = len(sources) == 1
        else:  # a group that is no object (YAML, no ID) may have who knows what besides
            full = bool(item) and (len(sources) == 1 or item.get("state") in _DEAD_STATES)
        for source in sources:
            link(source, made, full)
    return found


def _gate(
    entity_id: str,
    bit: int,
    came: dict[str, list[tuple[int, int, str]]],
    into: dict[str, dict[str, bool]],
    known: dict[tuple[str, int], str],
) -> str:
    """The first link from an entity towards a user that has it only in part which is one of several.

    Each step goes to what had the user before, so it ends; ``known`` spares walking a way twice.
    """
    walked = []
    while (found := known.get((entity_id, bit))) is None:
        walked.append((entity_id, bit))
        made = next(made for _, part, made in came[entity_id] if part & bit)
        if not into[made][entity_id]:
            found = made
            break
        entity_id = made
    known.update(dict.fromkeys(walked, found))
    return found


def indirect_use(objects: list[dict[str, Any]], edges: list[dict[str, Any]]) -> dict[str, Use]:
    """Per entity ID what uses it through helpers, groups, scenes and persons; none, no entry.

    Spreads backwards from the users, only what is new at an entity travels on: the work grows with
    the edges, not with the ways through them, and a circle ends.
    """
    by_key = {f"{o['object_type']}:{o['object_id']}": o for o in objects}
    items = _Items()
    direct: dict[str, int] = {}
    for edge in edges:
        kind, _, entity_id = (edge.get("target") or "").partition(":")
        source = edge.get("source") or ""
        if (
            kind == "entity"
            and edge.get("relation") in USAGE
            and (source.startswith("dashboard:") or _active_users([source], by_key))
        ):
            direct[entity_id] = direct.get(entity_id, 0) | items.bit(source)
    links = _links(by_key, edges)

    held: dict[str, tuple[int, int]] = {}  # entity -> what hangs on it: full, in part
    # What an entity got from the ones made of it, nearest first; for ``via``.
    came: dict[str, list[tuple[int, int, str]]] = {}
    fresh: dict[str, tuple[int, int]] = {}  # what arrived in this wave, handed on in one go

    def add(entity_id: str, full: int, part: int, made: str | None) -> None:
        have_full, have_part = held.get(entity_id, (0, 0))
        full &= ~have_full
        part &= ~(have_part | have_full | full)
        if not full and not part:
            return
        held[entity_id] = (have_full | full, have_part | part)
        if made is not None:
            came.setdefault(entity_id, []).append((full, part, made))
        new_full, new_part = fresh.get(entity_id, (0, 0))
        fresh[entity_id] = (new_full | full, new_part | part)

    for entity_id, users in direct.items():
        add(entity_id, users, 0, None)
    for entity_id in critical_entities(objects):
        if by_key[f"entity:{entity_id}"].get("status") != "disabled":
            add(entity_id, items.bit(_CRITICAL + entity_id), 0, None)
    for (source, made), helpers in links.regulated.items():
        for helper in helpers:
            add(source, items.bit(helper), 0, made)
    while fresh:
        wave, fresh = fresh, {}
        for made, (full, part) in wave.items():
            for source, strong in links.into.get(made, {}).items():
                if strong:
                    add(source, full, part, made)
                else:
                    add(source, 0, full | part, made)

    consumers = items.of(*CONSUMERS)
    dashboards, regulators = items.of("dashboard"), items.of("config_entry")
    criticals = items.of(_CRITICAL.rstrip(":"))
    result: dict[str, Use] = {}
    gates: dict[tuple[str, int], str] = {}
    for entity_id, steps in came.items():
        own = direct.get(entity_id, 0) | items.bits.get(_CRITICAL + entity_id, 0)
        have_full, have_part = held[entity_id]
        full = have_full & ~own
        part = have_part & ~(have_full | own) & consumers
        users, boards = full & consumers, full & dashboards
        controls, critical = full & regulators, full & criticals
        # What to name: the way to what weighs most; who uses it says more than what lives on it.
        best = users or controls or part or boards or critical
        if not best:
            continue
        if best == part:  # "one of several in" is true of the group only, not of what leads to it
            named = _gate(entity_id, best & -best, came, links.into, gates)
        else:
            named = next(made for f, _, made in steps if f & best)
        nearest = next((f & critical for f, _, _ in steps if f & critical), 0)
        result[entity_id] = Use(
            items.decode(users),
            items.decode(part),
            items.decode(boards),
            items.decode(controls),
            items.decode(nearest)[0].removeprefix(_CRITICAL) if nearest else None,
            f"scene:{named}" if named.startswith("scene.") else f"entity:{named}",
        )
    return result

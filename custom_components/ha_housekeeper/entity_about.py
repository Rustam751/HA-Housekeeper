"""What to call an entity that has no state, and whether its device goes on under another ID."""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er

from .moved_entities import MovedEntities


def full_name(hass: HomeAssistant, entity_id: str) -> str | None:
    """The name with that of the device in front, as Home Assistant shows it; None if nobody knows one."""
    if state := hass.states.get(entity_id):
        return state.name
    if (entry := er.async_get(hass).async_get(entity_id)) is None:
        return None
    own = entry.name or entry.original_name
    device = dr.async_get(hass).async_get(entry.device_id) if entry.device_id else None
    place = (device.name_by_user or device.name) if device else None
    if entry.name or not entry.has_entity_name or not place:
        return own or place
    return f"{place} {own}" if own else place


def about(hass: HomeAssistant, entity_id: str) -> dict[str, Any]:
    """The name, and for an entity that is switched off or gone the one that measures the same now."""
    registry = er.async_get(hass)
    entry: Any = registry.async_get(entity_id)
    runs_as = None
    if (entry is not None and entry.disabled_by is not None) or (
        entry is None and hass.states.get(entity_id) is None
    ):
        old = entry or max(
            (e for e in registry.deleted_entities.values() if e.entity_id == entity_id),
            key=lambda e: e.modified_at,
            default=None,
        )
        runs_as = MovedEntities(
            registry.entities.values(), set(hass.states.async_entity_ids())
        ).successor(
            entity_id,
            getattr(old, "unique_id", None),
            getattr(old, "platform", None),
            getattr(entry, "device_id", None),
        )
    return {"name": full_name(hass, entity_id), "runs_as": runs_as}

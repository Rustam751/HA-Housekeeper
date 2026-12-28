"""Space per entity: the ranking over states and attributes, and the keys of one entity."""

from __future__ import annotations

import pytest

pytest.importorskip("homeassistant")
pytest.importorskip("pytest_homeassistant_custom_component")

from homeassistant.core import HomeAssistant  # noqa: E402
from pytest_homeassistant_custom_component.components.recorder.common import (  # noqa: E402
    async_wait_recording_done,
)

from custom_components.ha_housekeeper import entity_space as module  # noqa: E402
from custom_components.ha_housekeeper.queries import ReplyStore  # noqa: E402


async def test_the_entity_with_changing_large_attributes_comes_first_and_names_its_key(
    recorder_mock, hass: HomeAssistant, monkeypatch
) -> None:
    monkeypatch.setattr(module, "PAUSE", 0)
    for i in range(5):
        hass.states.async_set("weather.home", "sunny", {"forecast": [i] * 400, "source": "x" * 50})
        hass.states.async_set("sensor.calm", str(i))
    await async_wait_recording_done(hass)

    store = ReplyStore(hass)
    assert await module.start(hass, store) is True
    await hass.data["ha_housekeeper"]["space_run"].task
    result = module.status(hass, store)["result"]
    assert result["state"] == "done" and result["read_share"] == 1.0
    top = result["entities"][0]
    assert top["entity_id"] == "weather.home" and top["rows"] == 5 and top["variants"] == 5
    assert top["rows_24h"] == 5

    keys = await module.entity_attributes(hass, "weather.home")
    assert keys["total"] == 5 and keys["read"] == 5
    first = keys["keys"][0]
    assert first["key"] == "forecast" and first["driver"] and first["alone"] == 4
    assert not next(k for k in keys["keys"] if k["key"] == "source")["driver"]


def test_a_shared_attribute_row_is_split_and_an_unused_one_stays_loose() -> None:
    run = module.SpaceRun(
        started=0.0,
        tables={},
        estimated=False,
        names={1: "sensor.a", 2: "sensor.b"},
        states_range=None,
        attrs_range=None,
    )
    module.add_attrs(run, {10: 100, 11: 40}, {10: [1, 2]})
    assert run.attrs[1] == [0.5, 50.0, 1.0] and run.attrs[2] == [0.5, 50.0, 1.0]
    assert run.loose_attrs == [1, 40]


def test_a_part_of_the_tables_gets_only_its_part_of_their_size() -> None:
    run = module.SpaceRun(
        started=0.0,
        tables={"states": 1000, "state_attributes": 4000},
        estimated=False,
        names={1: "sensor.a"},
        states_range=(1, 100),
        attrs_range=(1, 100),
    )
    module.add_states(run, [(1, 25, 0, 0)])
    run.cursor = 26  # a quarter of the states is read, nothing of the attributes
    assert module.build(run, 5)["entities"][0]["bytes"] == 250

    module.add_attrs(run, {10: 100}, {10: [1]})
    run.phase, run.cursor = "attrs", 51
    first = module.build(run, 5)["entities"][0]
    assert first["states_bytes"] == 1000 and first["attrs_bytes"] == 2000
    run.phase = "done"
    assert module.build(run, 5)["entities"][0]["bytes"] == 5000


async def test_a_stopped_measurement_is_kept_with_the_size_of_what_was_read(
    hass: HomeAssistant, monkeypatch
) -> None:
    run = module.SpaceRun(
        started=0.0,
        tables={"states": 1000, "state_attributes": 4000},
        estimated=False,
        names={1: "sensor.a"},
        states_range=(1, 2 * module.STATES_STEP),
        attrs_range=(1, 10),
    )

    async def read(hass, run, low, high) -> float:
        module.add_states(run, [(1, high - low, 0, 0)])
        run.stop = True
        return 1.0

    monkeypatch.setattr(module, "PAUSE", 0)
    monkeypatch.setattr(module, "_read_states", read)
    store = ReplyStore(hass)
    await module._measure(hass, run, store)
    kept = store.replies["entity_space"]
    assert kept["state"] == "stopped" and kept["entities"][0]["bytes"] == 500


def test_the_space_of_an_entity_says_whether_it_can_be_left_out(hass: HomeAssistant) -> None:
    ids = [f"sensor.n{i}" for i in range(60)]
    rows = {ids[41]: 100, ids[42]: 99, ids[43]: 100, ids[44]: 100, ids[45]: 100, ids[46]: None}
    kept = [{"entity_id": e, "bytes": 1, "rows_24h": rows.get(e, 5)} for e in ids]
    del kept[46]["rows_24h"]  # measured before this version
    store = ReplyStore(hass)
    store.replies["entity_space"] = {"entities": kept, "computed_at": 1.0}
    snapshot = {
        "objects": [
            {"object_type": "entity", "object_id": e, "has_statistics": e == ids[44]}
            for e in ids
            if e != ids[45]
        ],
        "edges": [
            {
                "source": "automation:automation.a",
                "target": f"entity:{ids[43]}",
                "relation": "TARGETS",
            }
        ],
    }
    shown = module.with_usage(
        module.status(hass, store), snapshot, lambda entity_id: entity_id != ids[41]
    )
    found = {e["entity_id"]: e for e in shown["result"]["entities"]}
    assert [e for e in ids if found[e]["suggest_exclude"]] == [ids[41]]
    assert found[ids[41]]["excluded"] and not found[ids[42]]["excluded"]
    assert found[ids[43]]["used"] == 1 and found[ids[44]]["has_statistics"]
    assert not found[ids[45]]["known"] and found[ids[46]]["rows_24h"] is None
    assert "used" not in store.replies["entity_space"]["entities"][0], "nothing of it is kept"

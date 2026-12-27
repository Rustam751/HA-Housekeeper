"""Battery types, detected replacements and the criteria findings."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace

import pytest
from homeassistant.core import HomeAssistant

from custom_components.ha_housekeeper import battery_trend, battery_voltage
from custom_components.ha_housekeeper.battery_care import (
    BatteryError,
    BatteryStore,
    merged_types,
    noted_types,
)
from custom_components.ha_housekeeper.battery_forecast import battery_forecast, battery_series
from custom_components.ha_housekeeper.battery_trend import DAY, build, detect_replacement
from custom_components.ha_housekeeper.criteria import CriteriaStore

NOW = datetime(2026, 10, 10, 12, 0, tzinfo=UTC)


def _series(*levels: float) -> list[tuple[float, float]]:
    start = NOW - timedelta(days=len(levels) - 1)
    return [((start + timedelta(days=i)).timestamp(), v) for i, v in enumerate(levels)]


async def test_types_and_settled_replacements_are_checked_and_kept(hass: HomeAssistant) -> None:
    store = BatteryStore(hass)
    store.set_type("sensor.flur_battery", " 2× AAA ")
    assert store.types == {"sensor.flur_battery": "2× AAA"}
    store.set_type("sensor.flur_battery", "")
    assert store.types == {}
    for entity_id, value in (("flur", "x"), ("sensor.a", "y" * 31)):
        with pytest.raises(BatteryError):
            store.set_type(entity_id, value)

    found = [{"entity_id": "sensor.a", "day": "2026-10-08"}]
    assert store.open_replacements(found) == found
    store.handle("sensor.a", "2026-10-08", date(2026, 10, 10))
    assert store.open_replacements(found) == []
    assert store.open_replacements([{"entity_id": "sensor.a", "day": "2026-10-09"}])
    with pytest.raises(BatteryError):
        store.handle("sensor.a", "2026-10-11", date(2026, 10, 10))


async def test_own_types_are_remembered_renamed_and_kept_while_used(hass: HomeAssistant) -> None:
    store = BatteryStore(hass)
    store.set_type("sensor.a", "LR44")
    store.set_type("sensor.b", "cr2032")
    assert store.custom_types == ["LR44"]
    store.edit_custom("add", "AAAA")
    store.edit_custom("rename", "LR44", "LR 44")
    assert store.types["sensor.a"] == "LR 44" and store.custom_types == ["AAAA", "LR 44"]
    store.edit_custom("delete", "AAAA")
    for action, name, new in (
        ("delete", "LR 44", ""),
        ("delete", "CR2032", ""),
        ("rename", "LR 44", "9 v"),
    ):
        with pytest.raises(BatteryError):
            store.edit_custom(action, name, new)


async def test_the_class_of_a_battery_in_volts_you_chose_replaces_the_guess(
    hass: HomeAssistant,
) -> None:
    store = BatteryStore(hass)
    store.set_volt_class("sensor.volt", "lithium")
    assert store.volt_classes == {"sensor.volt": "lithium"}
    for entity_id, key in (("volt", "lithium"), ("sensor.volt", "nope")):
        with pytest.raises(BatteryError):
            store.set_volt_class(entity_id, key)
    series = {"sensor.volt": _series(*[3.2 - 0.01 * i for i in range(40)])}
    guess = battery_voltage.build(series, {}, {}, None, 20.0)["rows"][0]
    chosen = battery_voltage.build(series, {}, {}, None, 20.0, {"sensor.volt": "cell15"})["rows"][0]
    assert (guess["type"], guess["limit"], "manual" in guess) == ("coin3", 2.5, False)
    assert (chosen["type"], chosen["limit"], chosen["manual"]) == ("cell15", 1.1, True)
    store.set_volt_class("sensor.volt", "")
    assert store.volt_classes == {}


def test_a_recent_rise_is_a_replacement_and_an_old_one_or_a_small_one_is_not() -> None:
    recent = detect_replacement(_series(30, 28, 9, 100, 99), NOW)
    assert recent == {"day": "2026-10-09", "from": 9, "to": 100}
    assert detect_replacement(_series(30, 28, 27, 31, 30), NOW) is None
    old = detect_replacement(_series(*([50.0] * 5), 10, 100, *([99.0] * 30)), NOW)
    assert old is None and DAY == 86400.0
    built = build({"sensor.a": _series(30, 28, 9, 100, 99)}, {"sensor.a": "A"}, 20, NOW)
    assert built["replaced"][0]["entity_id"] == "sensor.a" and built["replaced"][0]["name"] == "A"


async def test_a_criterion_missed_again_and_again_is_a_finding_of_an_existing_automation(
    hass: HomeAssistant,
) -> None:
    store = CriteriaStore(hass)
    store.items = {"automation.a": [{}], "automation.gone": [{}]}
    today = date(2026, 10, 10)
    store.days = {
        "automation.a": {"2026-10-09": [2, 3], "2026-10-10": [0, 1]},
        "automation.gone": {"2026-10-10": [0, 5]},
    }
    found = store.findings(today, {"automation.a"})
    assert [f["object_id"] for f in found] == ["automation.a"]
    assert found[0]["rule_id"] == "automation.goal_missed"
    assert found[0]["evidence"][0]["missed"] == 4 and found[0]["evidence"][0]["reached"] == 2
    assert store.view("automation.a", today)["days"]["2026-10-09"] == [2, 3]


def test_battery_kinds_are_proposed_from_the_device_and_left_out_of_the_counts() -> None:
    from custom_components.ha_housekeeper.battery_kind import apply_battery_kinds, excluded
    from custom_components.ha_housekeeper.hygiene import battery_level

    def entity(
        object_id: str, device_id: str | None, device_class: str | None, state: str = "50"
    ) -> dict:
        return {
            "object_type": "entity",
            "object_id": object_id,
            "device_id": device_id,
            "device_class": device_class,
            "state": state,
            "status": "active",
            "unit": "%",
        }

    objects = [
        entity("sensor.sensor_battery", "d1", "battery"),
        entity("sensor.sensor_temp", "d1", "temperature"),
        entity("sensor.bank_battery", "d2", "battery"),
        entity("sensor.bank_power", "d2", "power"),
        entity("sensor.bank_energy", "d2", "energy_storage"),
        entity("sensor.car_battery", "d3", "battery"),
        entity("binary_sensor.car_plug", "d3", "plug"),
        entity("sensor.mower_battery", "d4", "battery"),
        entity("lawn_mower.mower", "d4", None),
        entity("sensor.kept_battery", "d2", "battery"),
        entity("number.charge_target", "d3", "battery"),
    ]
    apply_battery_kinds(objects, {"sensor.kept_battery": "keep"})
    by_id = {o["object_id"]: o for o in objects}
    assert "battery_suggest" not in by_id["sensor.sensor_battery"] and not excluded(
        by_id["sensor.sensor_battery"]
    )
    assert by_id["sensor.bank_battery"]["battery_suggest"] == {
        "kind": "storage",
        "signals": ["energy_storage", "power"],
    }
    assert by_id["sensor.car_battery"]["battery_suggest"]["kind"] == "other"
    assert "battery_suggest" not in by_id["number.charge_target"]  # a setting, not a battery
    assert by_id["sensor.mower_battery"]["battery_suggest"] == {
        "kind": "device",
        "signals": ["lawn_mower"],
    }
    assert by_id["sensor.kept_battery"]["battery_kind"] == "keep" and not excluded(
        by_id["sensor.kept_battery"]
    )
    assert excluded(by_id["sensor.bank_battery"]) and battery_level(
        by_id["sensor.bank_battery"]
    ) == (None, False)
    assert battery_level(by_id["sensor.kept_battery"]) == (50.0, False)
    apply_battery_kinds(objects, {"sensor.bank_battery": "storage"})
    assert (
        by_id["sensor.bank_battery"]["battery_kind"] == "storage"
        and "battery_suggest" not in by_id["sensor.bank_battery"]
    )


async def test_battery_kinds_are_checked_and_kept(hass: HomeAssistant) -> None:
    store = BatteryStore(hass)
    store.set_kinds([("sensor.a", "storage"), ("sensor.b", "keep")])
    assert store.kinds == {"sensor.a": "storage", "sensor.b": "keep"}
    store.set_kinds([("sensor.a", "")])
    assert store.kinds == {"sensor.b": "keep"}
    for bad in ([("flur", "storage")], [("sensor.a", "robot")]):
        with pytest.raises(BatteryError):
            store.set_kinds(bad)
    assert store.kinds == {"sensor.b": "keep"}


def test_a_fall_further_away_than_ninety_days_is_not_given_a_number() -> None:
    from custom_components.ha_housekeeper.battery_trend import estimate

    slow = [((NOW - timedelta(days=9 - i)).timestamp(), 100 - 0.3 * i) for i in range(10)]
    assert estimate(slow, 20)["state"] == "far" and estimate(slow, 20)["days_left"] is None
    near = [((NOW - timedelta(days=9 - i)).timestamp(), 100 - 2 * i) for i in range(10)]
    assert estimate(near, 20)["state"] == "falling"


def test_noted_types_come_from_the_battery_notes_sensor_of_the_device() -> None:
    def entity(object_id: str, device: str, **extra: object) -> dict:
        return {"object_type": "entity", "object_id": object_id, "device_id": device, **extra}

    objects = [
        entity("sensor.a_battery", "d1"),
        entity(
            "sensor.a_t", "d1", platform="battery_notes", unique_id="a_battery_type", state="2× AAA"
        ),
        entity("sensor.b_battery", "d2"),
        entity(
            "sensor.b_t",
            "d2",
            platform="battery_notes",
            unique_id="b_battery_type",
            state="unknown",
        ),
    ]
    found = noted_types(objects, ["sensor.a_battery", "sensor.b_battery"])
    assert found == {"sensor.a_battery": "2× AAA"}
    # Setting a type of your own must not drop the noted ones (the panel takes this reply as is).
    own = {"sensor.b_battery": "CR2032"}
    assert merged_types(objects, ["sensor.a_battery", "sensor.b_battery"], own) == {
        "sensor.a_battery": "2× AAA",
        "sensor.b_battery": "CR2032",
    }


def test_battery_notes_entities_never_count_as_a_battery() -> None:
    from custom_components.ha_housekeeper.battery_kind import excluded

    assert excluded({"platform": "battery_notes", "device_class": "battery"})
    assert not excluded({"platform": "zha", "device_class": "battery"})


def test_a_decided_volt_sensor_gets_its_kind_although_its_class_is_voltage() -> None:
    from custom_components.ha_housekeeper.battery_kind import apply_battery_kinds, excluded

    volt = {
        "object_type": "entity",
        "object_id": "sensor.starter_voltage",
        "device_class": "voltage",
    }
    other = {"object_type": "entity", "object_id": "sensor.mains", "device_class": "voltage"}
    apply_battery_kinds([volt, other], {"sensor.starter_voltage": "other"})
    assert excluded(volt) and "battery_kind" not in other


def test_a_named_coin_cell_gets_percent_from_its_curve_and_a_limit_at_the_percent() -> None:
    from custom_components.ha_housekeeper import battery_voltage as bv

    assert bv.curve_for("2× CR2450")[0] == "CR2450" and bv.curve_for("AAA") is None
    curve = bv.CURVES["CR2450"]
    assert bv.percent_at(curve, 3.3) == 100 and bv.percent_at(curve, 2.1) == 0
    assert round(bv.percent_at(curve, 2.83)) == 36 and round(bv.volts_at(curve, 20), 2) == 2.75
    days = [i * 86400.0 for i in range(10)]
    series = {"sensor.a": [(t, 3.0 - 0.01 * i) for i, t in enumerate(days)]}
    row = bv.build(series, {"sensor.a": "A"}, {"sensor.a": 1.0}, {"sensor.a": "CR2450"})["rows"][0]
    assert row["cell"] == "CR2450" and row["limit"] == 2.75 and row["percent"] == 52


def test_a_volt_sensor_whose_kind_was_taken_back_loses_it() -> None:
    from custom_components.ha_housekeeper.battery_kind import apply_battery_kinds

    sensor = {
        "object_type": "entity",
        "object_id": "sensor.cell_voltage",
        "device_class": "voltage",
        "battery_kind": "other",
    }
    apply_battery_kinds([sensor], {"sensor.cell_voltage": "other"})
    assert sensor.get("battery_kind") == "other"
    apply_battery_kinds([sensor], {})  # the choice was taken back
    assert "battery_kind" not in sensor


def test_the_reply_of_a_type_change_keeps_the_noted_types() -> None:
    from types import SimpleNamespace

    from custom_components.ha_housekeeper.ws_care import _battery_types_reply

    objects = [
        {
            "object_type": "entity",
            "object_id": "sensor.a",
            "device_id": "d1",
            "device_class": "battery",
        },
        {
            "object_type": "entity",
            "object_id": "sensor.a_t",
            "device_id": "d1",
            "platform": "battery_notes",
            "unique_id": "a_battery_type",
            "state": "9 V",
        },
    ]
    scanner = SimpleNamespace(
        snapshot={"objects": objects},
        batteries=SimpleNamespace(types={}, custom_types=["LR44"]),
    )
    assert _battery_types_reply(scanner) == {"types": {"sensor.a": "9 V"}, "custom_types": ["LR44"]}  # type: ignore[arg-type]


def _battery(object_id: str, unit: str, **extra: object) -> dict[str, object]:
    return {
        "object_type": "entity",
        "object_id": object_id,
        "name": object_id,
        "device_class": "battery" if unit == "%" else "voltage",
        "unit": unit,
        "status": "active",
        "has_statistics": True,
        **extra,
    }


def _series_scanner(**types: str) -> SimpleNamespace:
    return SimpleNamespace(
        batteries=SimpleNamespace(
            types={f"sensor.{key}": value for key, value in types.items()},
            custom_types=[],
            volt_classes={},
            open_replacements=lambda found: found,
        )
    )


def _reads(monkeypatch: pytest.MonkeyPatch, raw: dict[str, list[tuple[float, float]]]) -> list:
    """The recorder answers with ``raw``; every query is noted."""
    asked: list[list[str]] = []

    def read(_hass: object, ids: list[str], _start: float, _end: float) -> dict[str, object]:
        asked.append(list(ids))
        return {k: v for k, v in raw.items() if k in ids}

    monkeypatch.setattr(battery_trend, "read_series", read)
    instance = SimpleNamespace(async_add_executor_job=lambda job, *args: _done(job(*args)))
    monkeypatch.setattr("homeassistant.components.recorder.get_instance", lambda _hass: instance)
    return asked


async def _done(value: object) -> object:
    return value


async def test_the_types_are_known_without_a_recorder(hass: HomeAssistant) -> None:
    snapshot = {
        "meta": {"recorder_available": False},
        "objects": [_battery("sensor.a", "%", has_statistics=False)],
    }
    found = await battery_forecast(hass, _series_scanner(a="AA"), snapshot)
    assert (found["available"], found["types"], found["custom_types"]) == (
        False,
        {"sensor.a": "AA"},
        [],
    )


async def test_the_series_of_one_battery_uses_what_the_forecast_read(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
) -> None:
    raw = {"sensor.a": _series(*range(60, 50, -1)), "sensor.gone": _series(40, 20)}
    asked = _reads(monkeypatch, raw)
    snapshot = {
        "meta": {"recorder_available": True, "low_battery_percent": 20},
        "objects": [
            _battery("sensor.a", "%"),
            _battery("sensor.gone", "%", status="unavailable"),
        ],
    }
    scanner = _series_scanner()
    await battery_forecast(hass, scanner, snapshot)
    found = await battery_series(hass, scanner, snapshot, "sensor.a")
    assert found == {"kind": "battery", "points": raw["sensor.a"], "limit": 20, "unit": "%"}
    assert asked == [["sensor.a"]]
    # A device that is silent is not in the forecast: it is asked for alone.
    found = await battery_series(hass, scanner, snapshot, "sensor.gone")
    assert found["points"] == raw["sensor.gone"]
    assert asked == [["sensor.a"], ["sensor.gone"]]


async def test_the_series_knows_volts_and_refuses_other_entities(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
) -> None:
    falling = [3000 - 10 * i for i in range(10)]
    raw = {
        "sensor.coin_battery_voltage": _series(*falling),
        "sensor.other_battery_voltage": _series(*falling),
        "sensor.few": _series(50),
    }
    asked = _reads(monkeypatch, raw)
    snapshot = {
        "meta": {"recorder_available": True, "low_battery_percent": 20},
        "objects": [
            _battery("sensor.coin_battery_voltage", "mV"),
            _battery("sensor.other_battery_voltage", "mV"),
            _battery("sensor.few", "%"),
            _battery("sensor.pack", "%", battery_kind="storage"),
            _battery("sensor.temperature", "°C", device_class="temperature"),
        ],
    }
    scanner = _series_scanner(coin_battery_voltage="CR2032")
    coin = await battery_series(hass, scanner, snapshot, "sensor.coin_battery_voltage")
    assert (coin["unit"], coin["limit"]) == ("%", 20)
    assert all(0 <= value <= 100 for _, value in coin["points"])
    other = await battery_series(hass, scanner, snapshot, "sensor.other_battery_voltage")
    assert other["unit"] == "V"
    assert other["points"][0][1] == 3.0
    assert 1 < other["limit"] < 3
    before = len(asked)
    for entity_id in ("sensor.few", "sensor.pack", "sensor.temperature", "sensor.unknown"):
        assert await battery_series(hass, scanner, snapshot, entity_id) == {"kind": "none"}
    assert len(asked) == before


@pytest.mark.parametrize(
    ("volts", "unit", "limit"),
    [
        ([2580.0] * 20 + [3100.0] * 3, "V", 2.5),  # changed three days ago
        ([3000.0, 2990.0, 2980.0], "V", 2.5),  # too few days for a forecast
        ([2000.0 - i for i in range(10)], "V", None),  # fits no type
    ],
)
async def test_the_series_of_volts_does_not_wait_for_a_forecast(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
    volts: list[float],
    unit: str,
    limit: float | None,
) -> None:
    key = "sensor.a_battery_voltage"
    _reads(monkeypatch, {key: _series(*volts)})
    snapshot = {
        "meta": {"recorder_available": True, "low_battery_percent": 20},
        "objects": [_battery(key, "mV")],
    }
    found = await battery_series(hass, _series_scanner(), snapshot, key)
    assert (len(found["points"]), found["unit"], found["limit"]) == (len(volts), unit, limit)


async def test_a_silent_volt_sensor_and_one_that_just_came_back_have_a_series(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
) -> None:
    key, back = "sensor.a_battery_voltage", "sensor.back"
    raw = {key: _series(3000, 2900), back: _series(30, 20)}
    asked = _reads(monkeypatch, raw)
    snapshot = {
        "meta": {"recorder_available": True, "low_battery_percent": 20},
        "objects": [
            _battery("sensor.b", "%"),
            _battery(key, "mV", status="unavailable"),
            _battery(back, "%", status="unavailable"),
        ],
    }
    scanner = _series_scanner()
    await battery_forecast(hass, scanner, snapshot)
    assert len((await battery_series(hass, scanner, snapshot, key))["points"]) == 2
    snapshot["objects"][2]["status"] = "active"  # the kept answer does not have it yet
    assert len((await battery_series(hass, scanner, snapshot, back))["points"]) == 2
    assert asked == [["sensor.b"], [key], [back]]

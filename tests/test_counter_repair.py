"""Counter glitches: finding a wrong reading of a meter and repairing the recorder rows it left."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

pytest.importorskip("homeassistant")

from custom_components.ha_housekeeper.counter_repair import (  # noqa: E402
    REF,
    analyse,
    analyse_cycle,
    build_changes,
    find_runs,
    find_sum_jumps,
    fingerprint,
    measurement_findings,
)

START = datetime(2026, 10, 1, tzinfo=UTC).timestamp()
HOUR = 3600


def ha_sums(states: list[float], increasing: bool = True) -> list[float]:
    """The ``sum`` Home Assistant compiles from these readings (sensor/recorder.py)."""
    total, old, new = 0.0, states[0], states[0]
    result = [0.0]
    for value in states[1:]:
        reset = increasing and value < 0.9 * new
        if reset:
            total += new - old
            new, old = value, 0.0
        else:
            new = value
        result.append(total + new - old)
    return result


def hourly(states: list[float], increasing: bool = True) -> list[dict]:
    sums = ha_sums(states, increasing)
    return [
        {"id": i + 1, "ts": START + i * HOUR - REF["long_term"], "state": s, "sum": m}
        for i, (s, m) in enumerate(zip(states, sums, strict=True))
    ]


def water(dip: tuple[int, int] = (20, 30), low: float = 41.5) -> tuple[list[float], list[float]]:
    clean = [91.5 + 0.01 * i for i in range(48)]
    glitchy = [low if dip[0] <= i < dip[1] else v for i, v in enumerate(clean)]
    return clean, glitchy


def apply(rows: list[dict], block: dict) -> list[dict]:
    """What the recorder holds after the tails and the rewritten rows were written."""
    result = [dict(row) for row in rows]
    for tail in block["tails"]:
        for row in result:
            if row["ts"] >= tail["from"]:
                row["sum"] -= tail["offset"]
    by_id = {row["id"]: row for row in result}
    for change in block["rows"]:
        by_id[change["id"]]["state"], by_id[change["id"]]["sum"] = change["new"]
    return result


def test_a_dip_that_comes_back_is_found_and_a_reset_is_not() -> None:
    clean, glitchy = water()
    (finding,) = analyse([], hourly(glitchy))
    assert finding["low"] == 41.5 and finding["count"] == {"long_term": 10}
    assert finding["lo"] == pytest.approx(clean[19]) and finding["hi"] == pytest.approx(clean[30])
    assert analyse([], hourly(clean)) == []
    # A meter that restarts and keeps counting from low is a real change, not a glitch.
    reset = [100.0 + i for i in range(30)] + [5.0 + i for i in range(30)]
    assert find_runs([(i * HOUR, v) for i, v in enumerate(reset)]) == []
    # Neither is a value that stays wrong longer than the limit.
    assert analyse([], hourly(water((10, 40))[1])) == []
    # A glitch that is still going on has no good value after it yet.
    assert analyse([], hourly(water((40, 48))[1])) == []


def test_a_spike_up_is_found_too() -> None:
    spiked = [10.0 + 0.1 * i for i in range(40)]
    spiked[15:18] = [900.0, 900.0, 900.0]
    (finding,) = analyse([], hourly(spiked, increasing=False))
    assert finding["high"] == 900.0 and finding["count"]["long_term"] == 3


@pytest.mark.parametrize("increasing", [True, False])
def test_the_repaired_hourly_rows_match_a_series_that_never_had_the_glitch(increasing) -> None:
    clean, glitchy = water()
    rows = hourly(glitchy, increasing)
    findings = analyse([], rows)
    changes = build_changes(findings, [], rows, [], "hold")
    fixed = apply(rows, changes["long_term"])
    # Hold the last good value through the glitch; the readings after it are the real ones.
    held = [clean[19] if 20 <= i < 30 else v for i, v in enumerate(clean)]
    expected = ha_sums(held, increasing)
    assert [r["state"] for r in fixed] == pytest.approx(held)
    assert [r["sum"] for r in fixed] == pytest.approx(expected)
    if increasing:  # HA counted the reading at the glitch start as new consumption again
        assert changes["long_term"]["tails"][0]["offset"] == pytest.approx(clean[19])
    else:
        assert changes["long_term"]["tails"] == []


def test_a_glitch_inside_one_hour_only_needs_the_sum_offset() -> None:
    short = []
    for i in range(24 * 12):
        value = 91.5 + 0.001 * i
        if 100 <= i < 106:
            value = 41.5
        short.append(value)
    sums = ha_sums(short)
    short_rows = [
        {"id": i + 1, "ts": START + i * 300, "state": s, "sum": m}
        for i, (s, m) in enumerate(zip(short, sums, strict=True))
    ]
    # The hourly row is the last 5-minute row of its hour: no hour ends inside the glitch.
    long_rows = [
        {
            "id": h + 1,
            "ts": START + h * HOUR,
            "state": short[h * 12 + 11],
            "sum": sums[h * 12 + 11],
        }
        for h in range(24)
    ]
    (finding,) = analyse(short_rows, long_rows)
    assert finding["count"] == {"short_term": 6}
    changes = build_changes([finding], short_rows, long_rows, [], "hold")
    assert changes["counts"]["short_term"] == 6 and changes["counts"]["long_term"] == 0
    assert changes["long_term"]["tails"][0]["offset"] == pytest.approx(
        changes["short_term"]["tails"][0]["offset"]
    )
    fixed = apply(long_rows, changes["long_term"])
    clean_sums = ha_sums([91.5 + 0.001 * i for i in range(24 * 12)])
    assert [r["sum"] for r in fixed] == pytest.approx([clean_sums[h * 12 + 11] for h in range(24)])


def test_raw_states_are_replaced_only_where_they_are_wrong() -> None:
    clean, glitchy = water()
    rows = hourly(glitchy)
    findings = analyse([], rows)
    start = findings[0]["start"]
    states = [
        {"id": 1, "ts": start + 10, "state": "91.7"},
        {"id": 2, "ts": start + HOUR * 5, "state": "41.5"},
        {"id": 3, "ts": start + HOUR * 6, "state": "unavailable"},
        {"id": 4, "ts": start + HOUR * 40, "state": "41.5"},
    ]
    changes = build_changes(findings, [], rows, states, "hold")
    assert [(c["id"], c["old"]) for c in changes["states"]] == [(2, "41.5")]
    assert float(changes["states"][0]["new"]) == pytest.approx(clean[19])


def test_interpolation_follows_the_line_between_the_good_values() -> None:
    _, glitchy = water()
    rows = hourly(glitchy)
    findings = analyse([], rows)
    changes = build_changes(findings, [], rows, [], "interpolate")
    new = [c["new"][0] for c in changes["long_term"]["rows"]]
    assert new == sorted(new) and findings[0]["lo"] < new[0] and new[-1] < findings[0]["hi"]


def test_the_fingerprint_follows_the_data_and_the_mode() -> None:
    _, glitchy = water()
    rows = hourly(glitchy)
    findings = analyse([], rows)
    counts = build_changes(findings, [], rows, [], "hold")["counts"]
    assert fingerprint(findings, counts, "hold") == fingerprint(findings, counts, "hold")
    assert fingerprint(findings, counts, "hold") != fingerprint(findings, counts, "interpolate")
    other = analyse([], hourly(water((20, 31))[1]))
    assert fingerprint(other, counts, "hold") != fingerprint(findings, counts, "hold")


def test_a_table_without_a_good_row_before_is_skipped_not_guessed() -> None:
    _, glitchy = water()
    rows = hourly(glitchy)
    findings = analyse([], rows)
    short = [
        {"id": 1, "ts": findings[0]["bad_first"] + 300, "state": 41.5, "sum": 41.5},
        {"id": 2, "ts": findings[0]["bad_first"] + 600, "state": 41.5, "sum": 41.5},
    ]
    changes = build_changes(findings, short, rows, [], "hold")
    assert changes["short_term"]["rows"] == []
    assert changes["short_term"]["skipped"][0]["reason"] == "no_before"


def test_a_glitch_older_than_the_five_minute_rows_still_moves_their_sums() -> None:
    _, glitchy = water()
    rows = hourly(glitchy)
    findings = analyse([], rows)
    last = findings[0]["bad_last"]
    short = [
        {"id": i + 1, "ts": last + 600 + i * 300, "state": 91.5, "sum": 500.0 + i} for i in range(6)
    ]
    changes = build_changes(findings, short, rows, [], "hold")
    (tail,) = changes["short_term"]["tails"]
    assert tail["offset"] == pytest.approx(changes["long_term"]["tails"][0]["offset"])
    assert tail["from"] == short[0]["ts"] and tail["probe"] == 1
    assert changes["short_term"]["skipped"] == []
    assert changes["counts"]["tail_short_term"] == 6


# ---- with a real recorder --------------------------------------------------------------------

SENSOR = "sensor.water_meter"
BASE = datetime(2026, 10, 1, tzinfo=UTC)


def _seed(hass, clean_states: list[float], glitchy: list[float]) -> None:
    """Blocking: hourly and 5-minute rows plus raw states of a water meter with a glitch."""
    from homeassistant.components.recorder.db_schema import (
        States,
        StatesMeta,
        StatisticsMeta,
        StatisticsShortTerm,
    )
    from homeassistant.components.recorder.util import session_scope
    from sqlalchemy import select

    sums = ha_sums(glitchy)
    with session_scope(hass=hass) as session:
        meta_id = session.execute(
            select(StatisticsMeta.id).where(StatisticsMeta.statistic_id == SENSOR)
        ).scalar_one()
        for i in range(len(glitchy)):
            session.add(
                StatisticsShortTerm(
                    metadata_id=meta_id,
                    start_ts=(BASE + timedelta(hours=i, minutes=55)).timestamp(),
                    state=glitchy[i],
                    sum=sums[i],
                )
            )
        states_meta = StatesMeta(entity_id=SENSOR)
        session.add(states_meta)
        session.flush()
        for i, value in ((18, clean_states[18]), (21, 41.5), (22, 41.5), (24, 41.5), (31, 91.9)):
            session.add(
                States(
                    state=format(value, ".12g"),
                    metadata_id=states_meta.metadata_id,
                    last_updated_ts=(BASE + timedelta(hours=i, minutes=30)).timestamp(),
                    last_changed_ts=(BASE + timedelta(hours=i, minutes=30)).timestamp(),
                )
            )


def _dump(hass) -> dict:
    from homeassistant.components.recorder.db_schema import States, Statistics, StatisticsShortTerm
    from homeassistant.components.recorder.util import session_scope
    from sqlalchemy import select

    with session_scope(hass=hass, read_only=True) as session:
        return {
            "states": [
                r.state for r in session.execute(select(States.state).order_by(States.state_id))
            ],
            "short": [
                (r.state, r.sum)
                for r in session.execute(
                    select(StatisticsShortTerm.state, StatisticsShortTerm.sum).order_by(
                        StatisticsShortTerm.start_ts
                    )
                )
            ],
            "long": [
                (r.state, r.sum)
                for r in session.execute(
                    select(Statistics.state, Statistics.sum).order_by(Statistics.start_ts)
                )
            ],
        }


async def test_the_repair_writes_all_three_tables_verifies_and_can_be_undone(
    recorder_mock, hass
) -> None:
    from unittest.mock import patch

    from homeassistant.components.recorder import get_instance
    from homeassistant.components.recorder.models import StatisticMeanType
    from homeassistant.components.recorder.statistics import async_import_statistics
    from pytest_homeassistant_custom_component.components.recorder.common import (
        async_wait_recording_done,
    )
    from test_cleanup_exec import fake_backup, make_scanner, run

    from custom_components.ha_housekeeper import counter_repair
    from custom_components.ha_housekeeper.cleanup import build_plan

    clean, glitchy = water()
    sums = ha_sums(glitchy)
    async_import_statistics(
        hass,
        {
            "mean_type": StatisticMeanType.NONE,
            "has_sum": True,
            "name": None,
            "source": "recorder",
            "statistic_id": SENSOR,
            "unit_class": "volume",
            "unit_of_measurement": "m³",
        },
        [
            {"start": BASE + timedelta(hours=i), "state": glitchy[i], "sum": sums[i]}
            for i in range(len(glitchy))
        ],
    )
    await async_wait_recording_done(hass)
    instance = get_instance(hass)
    await instance.async_add_executor_job(_seed, hass, clean, glitchy)
    before = await instance.async_add_executor_job(_dump, hass)

    scanner = await make_scanner(hass)
    snapshot = await scanner.async_scan()
    snapshot["meta"]["recorder_available"] = True
    found = await counter_repair.prepare(hass, SENSOR, "hold")
    assert found["error"] is None and found["counts"]["states"] == 3
    assert found["counts"]["long_term"] == 10 and found["counts"]["short_term"] == 10
    plan = build_plan(
        snapshot,
        [{"kind": "repair_counter", "object_id": SENSOR, "mode": "hold"}],
        datetime.now(UTC),
        counter_data={(SENSOR, "hold", None, None, None): found},
    )
    scanner.journal.add(plan)
    action = plan["actions"][0]
    assert action["verdict"] == "review" and action["executable"] is True

    manager, create = fake_backup()
    with patch("homeassistant.components.backup.async_get_manager", return_value=manager):
        await run(scanner, plan, [SENSOR])
        create.assert_awaited_once()  # the database is written: a backup comes first

    assert plan["status"] == "verified", plan["actions"][0].get("result")
    held = [clean[19] if 20 <= i < 30 else v for i, v in enumerate(clean)]
    expected_sums = ha_sums(held)
    after = await instance.async_add_executor_job(_dump, hass)
    assert [s for s, _ in after["long"]] == pytest.approx(held)
    assert [m for _, m in after["long"]] == pytest.approx(expected_sums)
    assert [m for _, m in after["short"]] == pytest.approx(expected_sums)
    assert [float(s) for s in after["states"]] == pytest.approx(
        [clean[18]] + [clean[19]] * 3 + [91.9]
    )
    assert (await counter_repair.prepare(hass, SENSOR, "hold"))["error"] == "nothing_found"

    undo = await scanner.cleanup.undo(plan["plan_id"], None)
    assert undo["results"] == [{"object_id": SENSOR, "outcome": "undone"}]
    assert await instance.async_add_executor_job(_dump, hass) == before

    # The five-minute rows are purged after ten days: undoing a repair then still puts the hourly
    # rows back, and the rows that are gone are no conflict.
    purge_plan = build_plan(
        snapshot,
        [{"kind": "repair_counter", "object_id": SENSOR, "mode": "hold"}],
        datetime.now(UTC),
        counter_data={
            (SENSOR, "hold", None, None, None): await counter_repair.prepare(hass, SENSOR, "hold")
        },
    )
    scanner.journal.add(purge_plan)
    with patch("homeassistant.components.backup.async_get_manager", return_value=manager):
        await run(scanner, purge_plan, [SENSOR])

    def purge_short_term(hass) -> None:
        from homeassistant.components.recorder.db_schema import StatisticsShortTerm
        from homeassistant.components.recorder.util import session_scope
        from sqlalchemy import delete

        with session_scope(hass=hass) as session:
            session.execute(delete(StatisticsShortTerm))

    await instance.async_add_executor_job(purge_short_term, hass)
    undo = await scanner.cleanup.undo(purge_plan["plan_id"], None)
    assert undo["results"] == [{"object_id": SENSOR, "outcome": "undone"}]
    assert (await instance.async_add_executor_job(_dump, hass))["long"] == before["long"]

    # Once someone else changed a row, undoing it would overwrite their change: it is refused.
    again = build_plan(
        snapshot,
        [{"kind": "repair_counter", "object_id": SENSOR, "mode": "interpolate"}],
        datetime.now(UTC),
        counter_data={
            (SENSOR, "interpolate", None, None, None): await counter_repair.prepare(
                hass, SENSOR, "interpolate"
            )
        },
    )
    scanner.journal.add(again)
    with patch("homeassistant.components.backup.async_get_manager", return_value=manager):
        await run(scanner, again, [SENSOR])
    written = again["actions"][0]["result"]["counter"]
    written["tables"]["long_term"]["rows"][0]["new"][1] += 5
    assert (await scanner.cleanup.undo(again["plan_id"], None))["results"][0][
        "outcome"
    ] == "conflict_partial"  # the changed row stays, every other row is put back
    assert len(written["tables"]["long_term"]["rows"]) == 1
    assert (await scanner.cleanup.undo(again["plan_id"], None))["results"][0][
        "outcome"
    ] == "conflict_changed"


def test_a_measurement_range_rebuilds_the_hours_from_the_corrected_five_minute_rows() -> None:
    from custom_components.ha_housekeeper.counter_repair import measurement_changes

    def row(i, ts, mean, low=None, high=None):
        return {"id": i, "ts": ts, "mean": mean, "min": low or mean, "max": high or mean}

    # Two hours: the first has 12 five-minute rows with a spike, the second has none left.
    short = [row(i, START + i * 300, 85.0 if 3 <= i < 6 else 20.0) for i in range(12)]
    long_rows = [row(100, START, 25.0, 20.0, 85.0), row(101, START + HOUR, 90.0, 85.0, 95.0)]
    finding = {
        "bad_first": START + 900,
        "bad_last": START + 1799,
        "bracket": [START + 600, 20.0, START + HOUR + 7200, 24.0],
        "fixed": None,
    }
    changes = measurement_changes(short, long_rows, [], finding, "hold")
    assert [r["id"] for r in changes["short_term"]["rows"]] == [3, 4, 5]
    hour = changes["long_term"]["rows"]
    assert [r["id"] for r in hour] == [100] and hour[0]["new"] == [20.0, 20.0, 20.0]
    assert changes["counts"]["estimated_long_term"] == 0

    # The second hour is partly inside the range and has no 5-minute rows: it is an estimate.
    finding["bad_last"] = START + HOUR + 600
    changes = measurement_changes(short, long_rows, [], finding, "hold")
    assert changes["counts"]["estimated_long_term"] == 1
    assert [r["id"] for r in changes["long_term"]["rows"]] == [100, 101]
    assert changes["long_term"]["rows"][1]["new"] == [20.0, 20.0, 20.0]


async def test_a_picked_counter_range_is_cleaned_in_all_tables_and_undone(
    recorder_mock, hass
) -> None:
    from homeassistant.components.recorder import get_instance
    from homeassistant.components.recorder.models import StatisticMeanType
    from homeassistant.components.recorder.statistics import async_import_statistics
    from pytest_homeassistant_custom_component.components.recorder.common import (
        async_wait_recording_done,
    )

    from custom_components.ha_housekeeper import counter_repair

    clean, glitchy = water()
    sums = ha_sums(glitchy)
    async_import_statistics(
        hass,
        {
            "mean_type": StatisticMeanType.NONE,
            "has_sum": True,
            "name": None,
            "source": "recorder",
            "statistic_id": SENSOR,
            "unit_class": "volume",
            "unit_of_measurement": "m³",
        },
        [
            {"start": BASE + timedelta(hours=i), "state": glitchy[i], "sum": sums[i]}
            for i in range(len(glitchy))
        ],
    )
    await async_wait_recording_done(hass)
    instance = get_instance(hass)
    await instance.async_add_executor_job(_seed, hass, clean, glitchy)
    before = await instance.async_add_executor_job(_dump, hass)

    rng = {
        "from": (BASE + timedelta(hours=19, minutes=58)).timestamp(),
        "to": (BASE + timedelta(hours=29, minutes=58)).timestamp(),
    }
    found = await counter_repair.prepare(hass, SENSOR, "hold", rng=rng)
    assert found["error"] is None and found["kind"] == "counter"
    assert found["counts"]["states"] == 3 and found["counts"]["long_term"] == 10
    assert found["available"]["long_term"] == 11 and found["detail"]["states"]

    # A fixed value must not break the order of the counter.
    low = await counter_repair.prepare(hass, SENSOR, "fixed", rng={**rng, "fixed": 10.0})
    assert low["error"] == "fixed_outside"
    # A range that stops short of any good reading after it is refused, never guessed.
    late = {**rng, "to": (BASE + timedelta(hours=60)).timestamp()}
    assert (await counter_repair.prepare(hass, SENSOR, "hold", rng=late))["error"] == "no_bracket"

    written = await counter_repair.apply(hass, SENSOR, "hold", found["fingerprint"], rng=rng)
    assert not written.get("error"), written
    held = [clean[19] if 20 <= i < 30 else v for i, v in enumerate(clean)]
    after = await instance.async_add_executor_job(_dump, hass)
    assert [s for s, _ in after["long"]] == pytest.approx(held)
    assert [m for _, m in after["long"]] == pytest.approx(ha_sums(held))
    assert [float(s) for s in after["states"]] == pytest.approx(
        [clean[18]] + [clean[18]] * 3 + [91.9]
    )
    assert (await counter_repair.prepare(hass, SENSOR, "hold", rng=rng))["error"] == "nothing_found"

    assert await counter_repair.undo(hass, written) == "undone"
    assert await instance.async_add_executor_job(_dump, hass) == before


def _seed_measurement(hass) -> None:
    """Blocking: five-minute rows with a spike for a measurement that has hourly rows already."""
    from homeassistant.components.recorder.db_schema import StatisticsMeta, StatisticsShortTerm
    from homeassistant.components.recorder.util import session_scope
    from sqlalchemy import select

    with session_scope(hass=hass) as session:
        meta_id = session.execute(
            select(StatisticsMeta.id).where(StatisticsMeta.statistic_id == TEMPERATURE)
        ).scalar_one()
        for i in range(48 * 12):
            value = 85.0 if 120 <= i < 126 else 20.0 + (i % 12) * 0.01
            session.add(
                StatisticsShortTerm(
                    metadata_id=meta_id,
                    start_ts=(BASE + timedelta(minutes=5 * i)).timestamp(),
                    mean=value,
                    min=value,
                    max=value,
                )
            )


def _dump_measurement(hass) -> dict:
    from homeassistant.components.recorder.db_schema import Statistics, StatisticsShortTerm
    from homeassistant.components.recorder.util import session_scope
    from sqlalchemy import select

    with session_scope(hass=hass, read_only=True) as session:
        return {
            "short": [
                (r.mean, r.min, r.max)
                for r in session.execute(
                    select(
                        StatisticsShortTerm.mean, StatisticsShortTerm.min, StatisticsShortTerm.max
                    ).order_by(StatisticsShortTerm.start_ts)
                )
            ],
            "long": [
                (r.mean, r.min, r.max)
                for r in session.execute(
                    select(Statistics.mean, Statistics.min, Statistics.max).order_by(
                        Statistics.start_ts
                    )
                )
            ],
        }


TEMPERATURE = "sensor.boiler_temperature"


async def test_a_picked_measurement_range_is_replaced_and_undone(recorder_mock, hass) -> None:
    from homeassistant.components.recorder import get_instance
    from homeassistant.components.recorder.models import StatisticMeanType
    from homeassistant.components.recorder.statistics import async_import_statistics
    from pytest_homeassistant_custom_component.components.recorder.common import (
        async_wait_recording_done,
    )

    from custom_components.ha_housekeeper import counter_repair

    async_import_statistics(
        hass,
        {
            "mean_type": StatisticMeanType.ARITHMETIC,
            "has_sum": False,
            "name": None,
            "source": "recorder",
            "statistic_id": TEMPERATURE,
            "unit_class": "temperature",
            "unit_of_measurement": "°C",
        },
        [
            {
                "start": BASE + timedelta(hours=i),
                "mean": 85.0 if i == 10 else 20.0,
                "min": 20.0,
                "max": 85.0 if i == 10 else 20.1,
            }
            for i in range(48)
        ],
    )
    await async_wait_recording_done(hass)
    instance = get_instance(hass)
    await instance.async_add_executor_job(_seed_measurement, hass)
    before = await instance.async_add_executor_job(_dump_measurement, hass)

    rng = {
        "from": (BASE + timedelta(hours=10)).timestamp(),
        "to": (BASE + timedelta(hours=10, minutes=29)).timestamp(),
    }
    # The line shows the day as it is and as the repair leaves it, for one period or for several.
    for repair in ({"rng": rng}, {"several": [rng]}):
        shown = await counter_repair.usage(
            hass, TEMPERATURE, "day", rng["from"], near=rng, facts=True, **repair
        )
        assert shown["kind"] == "measurement" and shown["fix"]["error"] is None
        [wrong] = [p for p in shown["line"] if p[2:5] != p[5:]]
        assert wrong[3] == 85.0 and wrong[6] < 21 and wrong[7] < 21
        assert [r[0] for r in shown["near"] if r[1:4] != r[4:]] == [rng["from"]]
        assert shown["facts"]["missing"] == 0 and shown["facts"]["usual"][0] == 20.0
    found = await counter_repair.prepare(hass, TEMPERATURE, "interpolate", rng=rng)
    assert found["error"] is None and found["kind"] == "measurement", found
    assert found["counts"]["short_term"] == 6 and found["counts"]["long_term"] == 1
    assert found["counts"]["estimated_long_term"] == 0

    written = await counter_repair.apply(
        hass, TEMPERATURE, "interpolate", found["fingerprint"], rng=rng
    )
    assert not written.get("error"), written
    after = await instance.async_add_executor_job(_dump_measurement, hass)
    assert max(m for _, _, m in after["short"]) < 21
    assert max(m for _, _, m in after["long"]) < 21
    assert (await counter_repair.prepare(hass, TEMPERATURE, "interpolate", rng=rng))["error"] == (
        "nothing_found"
    )
    assert await counter_repair.undo(hass, written) == "undone"
    assert await instance.async_add_executor_job(_dump_measurement, hass) == before


def test_spikes_are_found_only_far_outside_what_the_sensor_normally_reports() -> None:
    from custom_components.ha_housekeeper.counter_repair import find_spikes, suggest_range

    temp = [(i * 300.0, 20.0 + 0.1 * (i % 7)) for i in range(200)]
    for i in (100, 101, 102):
        temp[i] = (temp[i][0], 85.0)
    runs = find_spikes(temp)
    assert [(r["first"], r["last"], r["count"], r["high"]) for r in runs] == [
        (30000.0, 30600.0, 3, 85.0)
    ]
    finding = {"bad_first": 30000.0, "bad_last": 30600.0, "count": {"short_term": 3}}
    assert suggest_range(finding) == {"from": 29850.0, "to": 30749.0}
    # a power sensor that pulses to its normal maximum, a value that stays high and a constant series
    power = [(i * 300.0, 2000.0 if i % 10 < 3 else 0.0) for i in range(200)]
    assert find_spikes(power) == []
    stays = temp[:100] + [(t, 85.0) for t, _ in temp[100:]]
    assert find_spikes(stays) == []
    assert find_spikes([(i * 300.0, 5.0) for i in range(200)]) == []


async def test_the_scan_finds_a_spike_in_a_measurement(recorder_mock, hass) -> None:
    """A temperature with one wrong reading of 500 °C is a measurement with one finding."""
    from homeassistant.components.recorder import get_instance
    from homeassistant.components.recorder.models import StatisticMeanType
    from homeassistant.components.recorder.statistics import async_import_statistics
    from pytest_homeassistant_custom_component.components.recorder.common import (
        async_wait_recording_done,
    )

    from custom_components.ha_housekeeper import counter_repair

    means = [20 + (i % 3) * 0.5 for i in range(40)]
    means[20] = 500.0
    async_import_statistics(
        hass,
        {
            "mean_type": StatisticMeanType.ARITHMETIC,
            "has_sum": False,
            "name": None,
            "source": "recorder",
            "statistic_id": "sensor.temperature",
            "unit_class": "temperature",
            "unit_of_measurement": "°C",
        },
        [
            {"start": BASE + timedelta(hours=i), "mean": m, "min": m, "max": m}
            for i, m in enumerate(means)
        ],
    )
    await async_wait_recording_done(hass)
    found = await get_instance(hass).async_add_executor_job(
        counter_repair.scan_blocking, hass, None, None, counter_repair.MAX_SPAN
    )
    assert found["checked"] == 1
    (item,) = found["items"]
    assert item["statistic_id"] == "sensor.temperature" and item["kind"] == "measurement"
    assert len(item["findings"]) == 1 and item["unit"] == "°C"


def test_a_counter_that_resets_every_day_has_no_glitches() -> None:
    daily = [h * 0.01 + (0.005 if h == 0 else 0) for _ in range(10) for h in range(24)]
    assert analyse([], hourly(daily)) == []
    on_a_high_level = [1000 + v for v in daily]
    on_a_high_level[30] = 5.0  # one real dip on a high level is still found
    assert len(analyse([], hourly(on_a_high_level, increasing=False))) == 1


async def _import_sums(hass, statistic_id: str, rows: list[dict]) -> None:
    from homeassistant.components.recorder.models import StatisticMeanType
    from homeassistant.components.recorder.statistics import async_import_statistics
    from pytest_homeassistant_custom_component.components.recorder.common import (
        async_wait_recording_done,
    )

    async_import_statistics(
        hass,
        {
            "mean_type": StatisticMeanType.NONE,
            "has_sum": True,
            "name": None,
            "source": "recorder",
            "statistic_id": statistic_id,
            "unit_class": "volume",
            "unit_of_measurement": "m³",
        },
        rows,
    )
    await async_wait_recording_done(hass)


async def test_a_reading_counted_as_consumption_is_found_repaired_and_undone(
    recorder_mock, hass
) -> None:
    """The reading is right all the time, only the sum jumped by the whole reading after a gap."""
    from homeassistant.components.recorder import get_instance

    from custom_components.ha_housekeeper import counter_repair

    states = [80.0 + i * 0.01 for i in range(100)]
    rows = [
        {
            "start": BASE + timedelta(hours=i),
            "state": state,
            "sum": state - 80 + (states[47] if i >= 50 else 0),
        }
        for i, state in enumerate(states)
        if i not in (48, 49)
    ]
    daily = [
        {"start": BASE + timedelta(hours=i), "state": (i % 24) * 0.1, "sum": i * 0.1}
        for i in range(24 * 12)
    ]
    await _import_sums(hass, SENSOR, rows)
    await _import_sums(hass, "sensor.water_today", daily)
    instance = get_instance(hass)

    def scan() -> dict:
        return counter_repair.scan_blocking(hass, None, 365, counter_repair.MAX_SPAN)

    found = await instance.async_add_executor_job(scan)
    assert [i["statistic_id"] for i in found["items"]] == [SENSOR]  # the daily meter is fine
    assert found["cycles"] == ["sensor.water_today"]
    [jump] = found["items"][0]["findings"]
    assert jump["type"] == "jump" and jump["counted"] == pytest.approx(80.5)
    assert jump["right"] == pytest.approx(0.03)

    rng = {**jump["suggest"], "fixed": None}
    at = (BASE + timedelta(hours=50)).timestamp()
    usage = await counter_repair.usage(hass, SENSOR, "day", at, "hold", rng, False)
    assert usage["fix"]["error"] is None and usage["fix"]["reading"] is False
    assert usage["since"]["long_term"] == usage["first"] and set(usage["since"]) == {
        "long_term",
        "short_term",
        "states",
    }
    bad = [s for s in usage["slots"] if s[2] is not None and s[2] > 1]
    assert len(bad) == 1 and bad[0][2] == pytest.approx(80.5) and bad[0][3] < 0.1
    # A fixed value needs one period: together with ``whole`` nothing breaks.
    assert (await counter_repair.usage(hass, SENSOR, "day", at, "fixed", whole=True))["slots"]
    # Every total after the jump is too high until today, and so are both ends of the line.
    span = await counter_repair.usage(hass, SENSOR, "span", at, rng=rng, until=at + 40 * 86400)
    assert len(span["slots"]) >= 2 and span["line"][0][1] == span["line"][0][2]
    assert span["line"][-1][1] - span["line"][-1][2] == pytest.approx(80.47)
    assert span["line"][-1][3] == span["line"][-1][4] == states[-1]

    before = await instance.async_add_executor_job(_dump, hass)
    plan = await counter_repair.prepare(hass, SENSOR, "hold", rng=rng)
    assert plan["effect"][0]["after"] == pytest.approx(0.03)
    written = await counter_repair.apply(hass, SENSOR, "hold", plan["fingerprint"], rng=rng)
    assert not written.get("error"), written
    after = await instance.async_add_executor_job(_dump, hass)
    assert [s for s, _ in after["long"]] == [s for s, _ in before["long"]]
    usage = await counter_repair.usage(hass, SENSOR, "year", at)
    assert sum(s[2] or 0 for s in usage["slots"]) == pytest.approx(states[-1] - 80)
    assert (await instance.async_add_executor_job(scan))["items"] == []
    again = await counter_repair.prepare(hass, SENSOR, "hold", rng=rng)
    assert again["error"] == "nothing_found"

    assert await counter_repair.undo(hass, written) == "undone"
    assert await instance.async_add_executor_job(_dump, hass) == before


def test_one_wild_temperature_is_found_but_a_washing_machine_is_not() -> None:
    def rows(means: list[float], highs: dict[int, float]) -> list[dict]:
        return [
            {"id": i, "ts": i * 3600.0, "mean": m, "min": m, "max": highs.get(i, m)}
            for i, m in enumerate(means)
        ]

    cellar = rows([14 + (i % 24) * 0.1 for i in range(500)], {300: 85.0})
    [found] = measurement_findings([], cellar, "°C")
    assert found["high"] == 85.0
    # A sauna is hot every week, a failing probe says 85 every week.
    sauna = rows(
        [14 + (i % 24) * 0.1 for i in range(1700)], {i: 88.0 + i % 3 for i in range(100, 1700, 160)}
    )
    assert measurement_findings([], sauna, "°C") == []
    probe = rows(
        [14 + (i % 24) * 0.1 for i in range(1700)], dict.fromkeys(range(100, 1700, 160), 85.0)
    )
    assert len(measurement_findings([], probe, "°C")) == 10
    washer = rows([900.0 if i % 90 == 50 else 1 + (i % 5) * 0.1 for i in range(900)], {})
    assert measurement_findings([], washer, "W") == []


def test_small_corrections_do_not_hide_a_jump_and_a_constant_hourly_meter_has_none() -> None:
    states = [1000 + i * 0.1 - (0.15 if i in (50, 90, 130, 170) else 0) for i in range(400)]
    total, rows = 0.0, []
    for i, state in enumerate(states):
        total += state - states[i - 1] if i else 0.0
        total += states[i - 1] if i == 200 else 0.0
        rows.append({"id": i, "ts": i * 3600.0, "state": state, "sum": total})
    assert [j["bad_first"] for j in find_sum_jumps(rows)] == [200 * 3600.0]
    constant = [{"id": i, "ts": i * 3600.0, "state": 1.0, "sum": i + 1.0} for i in range(400)]
    assert find_sum_jumps(constant) == []
    # Home Assistant took the jump back in the next hour: the day and the month are right.
    for row in rows[201:]:
        row["sum"] -= states[199]
    assert find_sum_jumps(rows) == []


def test_numbers_that_go_up_and_down_and_restarts_are_no_errors() -> None:
    # How many remotes there are: Home Assistant lets the sum follow the number down.
    remotes = hourly([3.0 + (i // 12) % 3 for i in range(400)], increasing=False)
    assert analyse_cycle([], remotes, unitless=True)[0] == []
    assert analyse_cycle([], remotes)[0] == []  # "issues" is a unit, yet it goes down too often
    # A counter of a server that is at zero before and after, and one that climbs again by itself.
    assert analyse([], hourly([0.0] * 20 + [67.0] + [0.0] * 20)) == []
    assert analyse([], hourly([50.0 + i for i in range(20)] + [4.0 * i for i in range(30)])) == []


async def test_a_sensor_that_is_opened_is_checked_in_all_it_recorded(recorder_mock, hass) -> None:
    """Four outliers in two years: each year has too few to be normal, and the old ones are marked."""
    from homeassistant.components.recorder import get_instance
    from homeassistant.components.recorder.models import StatisticMeanType
    from homeassistant.components.recorder.statistics import async_import_statistics
    from homeassistant.util import dt as dt_util
    from pytest_homeassistant_custom_component.components.recorder.common import (
        async_wait_recording_done,
    )

    from custom_components.ha_housekeeper import counter_repair

    begin = dt_util.utcnow().replace(minute=0, second=0, microsecond=0) - timedelta(days=700)
    bad = {24 * 50: 0.0, 24 * 100: 0.0, 24 * 300: 0.0, 24 * 500: 46.4}
    async_import_statistics(
        hass,
        {
            "mean_type": StatisticMeanType.ARITHMETIC,
            "has_sum": False,
            "name": None,
            "source": "recorder",
            "statistic_id": TEMPERATURE,
            "unit_class": "temperature",
            "unit_of_measurement": "°C",
        },
        [
            {
                "start": begin + timedelta(hours=i),
                "mean": 24 + i % 24 * 0.1,
                "min": min(24.0, bad.get(i, 24.0)),
                "max": max(26.4, bad.get(i, 26.4)),
            }
            for i in range(24 * 699)
        ],
    )
    await async_wait_recording_done(hass)
    found = await get_instance(hass).async_add_executor_job(
        counter_repair.scan_blocking, hass, [TEMPERATURE], 365, counter_repair.MAX_SPAN, True
    )
    findings = found["items"][0]["findings"]
    assert [f["old"] for f in findings] == [True, True, True, False]
    assert findings[0]["usual"] == [24.0, 26.4]


def test_known_fault_readings_are_found_however_often_they_come() -> None:
    def rows(means: list[float], wrong: dict[int, float]) -> list[dict]:
        return [
            {"id": i, "ts": i * 3600.0, "mean": m, "min": min(m, w), "max": max(m, w)}
            for i, m in enumerate(means)
            for w in (wrong.get(i, m),)
        ]

    room = rows([21 + (i % 24) * 0.1 for i in range(900)], dict.fromkeys((100, 300, 500, 700), 0.0))
    assert len(measurement_findings([], room, "°C")) == 4
    # From winter to summer: 85 °C lies inside three times the range, but it never comes near it.
    outdoor = rows([i / 30 for i in range(900)], {400: 85.0})
    assert [f["high"] for f in measurement_findings([], outdoor, "°C")] == [85.0]
    # Around the freezing point 0 °C is a reading like any other.
    winter = rows([(i % 24) / 2 - 6 for i in range(900)], {})
    assert measurement_findings([], winter, "°C") == []


def test_an_old_and_a_new_glitch_repaired_together_leave_right_five_minute_sums() -> None:
    clean = [100 + 0.001 * i for i in range(20 * 288)]
    glitchy = list(clean)
    for start in (2 * 288 + 3, 18 * 288 + 3):
        glitchy[start : start + 27] = [40.0] * 27
    sums = ha_sums(glitchy)
    short = [
        {"id": i, "ts": START + i * 300, "state": s, "sum": t}
        for i, (s, t) in enumerate(zip(glitchy, sums, strict=True))
    ]
    long = [
        {**short[i + 11], "id": i // 12, "ts": short[i]["ts"]} for i in range(0, len(short), 12)
    ]
    short = short[10 * 288 :]  # the old glitch is only in the hourly rows
    findings = analyse(short, long)
    assert len(findings) == 2
    fixed = apply(short, build_changes(findings, short, long, [], "hold")["short_term"])
    assert all(r["sum"] == pytest.approx(r["state"] - clean[0], abs=1e-6) for r in fixed)


async def test_repairs_of_one_counter_can_be_undone_in_any_order(recorder_mock, hass) -> None:
    """Also with new rows since the preview, after a new entity ID and without the raw values."""
    from homeassistant.components.recorder import get_instance
    from homeassistant.components.recorder.db_schema import Statistics, StatisticsMeta
    from homeassistant.components.recorder.util import session_scope
    from sqlalchemy import select, update

    from custom_components.ha_housekeeper import counter_repair

    states = [80.0 + i * 0.01 for i in range(200)]
    rows, extra = [], 0.0
    for i, state in enumerate(states):
        if i in (50, 120):
            extra += states[i - 3]
        if i not in (48, 49, 118, 119):
            start = BASE + timedelta(hours=i)
            rows.append({"start": start, "state": state, "sum": state - 80 + extra})
    await _import_sums(hass, SENSOR, rows)
    run = get_instance(hass).async_add_executor_job
    found = await run(counter_repair.scan_blocking, hass, [SENSOR], 365, counter_repair.MAX_SPAN)
    ranges = sorted((f["suggest"] for f in found["items"][0]["findings"]), key=lambda r: r["from"])
    assert len(ranges) == 2
    plan = await counter_repair.prepare(hass, SENSOR, "hold", rng=ranges[0])
    later = {"start": BASE + timedelta(hours=200), "state": 82.0, "sum": 2.0 + extra}
    await _import_sums(hass, SENSOR, [later])  # recorded between the preview and the repair

    def sums(new_id: str | None = None) -> list[float]:
        with session_scope(hass=hass) as session:
            if new_id:
                session.execute(update(StatisticsMeta).values(statistic_id=new_id))
            return list(
                session.execute(select(Statistics.sum).order_by(Statistics.start_ts)).scalars()
            )

    before = await run(sums)
    current = SENSOR
    for first in (0, 1):
        done: list[dict] = []
        for rng in ranges:
            plan = (
                plan
                if not done and not first
                else await counter_repair.prepare(hass, current, "hold", rng=rng)
            )
            written = await counter_repair.apply(
                hass, current, "hold", plan["fingerprint"], rng=rng, others=done
            )
            assert not written.get("error"), written
            done.append(written)
        assert (await run(sums))[-1] == pytest.approx(2.0)
        current = "sensor.water_renamed"
        await run(sums, current)
        done[1]["states"] = [{"id": 999999, "old": "1", "new": "2"}]  # purged since
        for index in (first, 1 - first):
            assert await counter_repair.undo(hass, done[index], done) == "undone"
        assert await run(sums) == pytest.approx(before)

"""What the bar counts for the pages of credentials and of persons and accounts."""

import copy
from datetime import UTC, datetime
from types import SimpleNamespace

from custom_components.ha_housekeeper import view_counts as counting
from custom_components.ha_housekeeper.access_state import AccessState
from custom_components.ha_housekeeper.exposure_known import ExposureKnown
from custom_components.ha_housekeeper.view_counts import _credentials, _persons


def _entry(fields, reauth=False, disabled=False):
    return {"fields": [{"set": f} for f in fields], "reauth": reauth, "disabled": disabled}


def test_credentials_count_what_needs_a_look() -> None:
    data = {
        "entries": [
            _entry([True]),  # complete: not counted
            _entry([True, False]),  # an empty field
            _entry([True], reauth=True),  # a login to renew
            _entry([False], disabled=True),  # switched off and empty: nothing is kept
            _entry([True], disabled=True),  # switched off but values are kept
        ],
    }
    assert _credentials(data) == 3


def test_persons_count_what_needs_a_look() -> None:
    data = {
        "persons": [{"flags": ["tracker", "old_phone"]}, {"flags": []}],
        "hidden_views": [{"dashboard": "lovelace", "view": "Kids"}],
        "accounts": [
            {"active": True, "admin": True, "mfa": False},
            {"active": True, "admin": True, "mfa": True},
            {"active": True, "admin": False, "mfa": False},
        ],
        "tokens": [{"old": True, "account_active": True}, {"old": False, "account_active": True}],
    }
    assert _persons(data) == 1 + 1 + 1 + 1
    assert _persons({"persons": [], "hidden_views": [], "accounts": None, "tokens": None}) == 0


async def test_the_scan_counts_what_the_new_pages_ask_for(hass, monkeypatch) -> None:
    now = datetime.now(UTC)
    state = AccessState(hass)
    known = ExposureKnown(hass)

    def entry(key, risk, **extra):
        return {"entry_id": key, "risk": risk, "access": [{"kind": "x"}], "gps": False} | extra

    def finding(name, kind, level):
        return {"id": name, "kind": kind, "level": level, "count": 1, "parts": {"lock.a": ["x"]}}

    def field(key, *values, **extra):
        fields = [{"set": value} for value in values]
        return {"entry_id": key, "fields": fields, "reauth": False, "disabled": False} | extra

    access = {
        "entries": [entry("old", "high"), entry("off", "low", disabled=True)],
        "apps": [{"slug": "ssh", "risk": "high"}],
        "inbound": [{"state": "unsafe"}, {"state": "on"}],
        "webhooks": [
            {"local_only": False, "enabled": True},
            {"local_only": False, "enabled": False},
            {"local_only": True, "enabled": True},
        ],
        "high": 1,
    }
    secrets = {
        "entries": [
            field("fine", True),
            field("gap", False),
            field("bare", False, disabled=True),
            field("kept", True, disabled=True),
        ]
    }
    exposed = {
        "findings": [
            finding("meant", "google_without_pin", "warn"),
            finding("pin", "google_without_pin", "warn"),
            finding("hint", "diagnostic_exposed", "info"),
        ]
    }
    # What was there at the first look is not new; one integration came later, one was meant so.
    state.annotate(copy.deepcopy(access["entries"]), now)
    state.annotate_apps(copy.deepcopy(access["apps"]), now)
    state.annotate_secrets(copy.deepcopy(secrets["entries"]), now)
    access["entries"].append(entry("came", "medium"))
    secrets["entries"].append(field("came", True))
    assert known.set_known(exposed, "meant", True, now)
    before = copy.deepcopy([state._seen, state._known, state._app_seen, state._secret_seen])

    async def read(value):
        return copy.deepcopy(value)

    people = {
        "persons": [{"account_id": "a", "flags": ["tracker"]}, {"account_id": None, "flags": []}],
        "accounts": [
            {"id": "a", "active": True, "admin": True, "mfa": False, "token_count": 1},
            {"id": "b", "active": True, "admin": True, "mfa": False, "token_count": 0},
            {"id": "c", "active": True, "admin": False, "mfa": False, "token_count": 0},
        ],
        "tokens": [{"account_id": "a", "old": True, "account_active": True}],
        "hidden_views": [{"dashboard": "lovelace", "view": "Kids"}],
    }
    monkeypatch.setattr(counting, "access_report", lambda *_: read(access))
    monkeypatch.setattr(counting, "sensitive_fields", lambda *_: read(secrets))
    monkeypatch.setattr(counting, "exposure", lambda *_: copy.deepcopy(exposed))
    monkeypatch.setattr(counting, "runs_report", lambda *_: read({"items": []}))
    scanner = SimpleNamespace(
        access_state=state,
        exposure_known=known,
        ignored=None,
        get_details=lambda *_: {},
        persons_report=lambda _: read(people),
    )
    counts, todo = await counting.view_counts(scanner, hass, {"objects": []})
    # Accesses: the new one, the switched-off one, the unsafe way, the open webhook. Not the old high risk.
    assert todo == {"dataflow": 4, "secrets": 3, "exposure": 1, "persons": 4}
    assert counts["dataflow"] == 3 and counts["secrets"] == 2  # as the classic pages count
    assert [state._seen, state._known, state._app_seen, state._secret_seen] == before
    # A view that cannot be read has no number instead of a wrong one.
    monkeypatch.setattr(counting, "sensitive_fields", None)
    counts, todo = await counting.view_counts(scanner, hass, {"objects": []})
    assert "secrets" not in counts and "secrets" not in todo and todo["dataflow"] == 4

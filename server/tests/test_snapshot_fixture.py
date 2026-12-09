"""The snapshot comparator: strict on JSON types and shape, tolerant only of BLAS-level float noise."""

import json

import pytest

from .conftest import SNAPSHOT_ABS_TOL, SNAPSHOT_REL_TOL, snapshot_mismatch


@pytest.fixture
def snapshot_dir(tmp_path):
    # Overrides conftest's fixture so these tests never touch the real tests/snapshots/.
    return tmp_path / "snapshots"


@pytest.fixture(autouse=True)
def compare_mode(monkeypatch):
    monkeypatch.delenv("UPDATE_SNAPSHOTS", raising=False)


def test_tolerances_are_tight():
    assert (SNAPSHOT_REL_TOL, SNAPSHOT_ABS_TOL) == (1e-9, 1e-12)


def test_identical_documents_match():
    doc = {"a": [1, 2.5, "x", None, True, {"b": []}], "c": {}}
    assert snapshot_mismatch(doc, json.loads(json.dumps(doc))) is None


@pytest.mark.parametrize(
    ("actual", "expected", "message"),
    [
        (True, 1, "<root>: True != 1 (type bool != int)"),
        (1, True, "<root>: 1 != True (type int != bool)"),
        (False, 0, "<root>: False != 0 (type bool != int)"),
        (2, 2.0, "<root>: 2 != 2.0 (type int != float)"),
        (2.0, 2, "<root>: 2.0 != 2 (type float != int)"),
        (None, 0, "<root>: None != 0 (type NoneType != int)"),
        ("1", 1, "<root>: '1' != 1 (type str != int)"),
        ([], {}, "<root>: [] != {} (type list != dict)"),
    ],
)
def test_json_types_must_match_exactly(actual, expected, message):
    assert snapshot_mismatch(actual, expected) == message


@pytest.mark.parametrize(
    ("actual", "expected", "message"),
    [
        (3, 4, "<root>: 3 != 4"),
        (10**15, 10**15 + 1, "<root>: 1000000000000000 != 1000000000000001"),
        ("SPY", "spy", "<root>: 'SPY' != 'spy'"),
        (True, False, "<root>: True != False"),
    ],
)
def test_ints_strings_and_bools_compare_exactly(actual, expected, message):
    assert snapshot_mismatch(actual, expected) == message


@pytest.mark.parametrize(
    ("actual", "expected"),
    [
        # Real values from an earlier pairs-backtest snapshot (log-price cointegration):
        # macOS Accelerate (snapshot) vs OpenBLAS (Linux CI).
        (2.0139749221935266, 2.013974922193526),  # hedgeRatio
        (-0.0004338535273051836, -0.00043385352731068204),  # zHistory[43].z, rel 1.3e-11 (worst)
        (-10.754638367573824, -10.754638367574103),  # cointegrationTestStatistic, abs 2.8e-13 (worst)
        (3.2906446221833876e-18, 3.2906446221782473e-18),  # cointegrationPValue
        (1.0, 1.0 + 1e-11),
        (1.0, 1.0 + 5e-10),  # inside the 1e-9 bound
        (0.0, 1e-14),  # float noise around an exact zero
        (0.0, -5e-13),
    ],
)
def test_cross_platform_float_noise_matches(actual, expected):
    assert snapshot_mismatch(actual, expected) is None
    assert snapshot_mismatch(expected, actual) is None


@pytest.mark.parametrize(
    ("actual", "expected"),
    [
        (1.0, 1.0 + 1e-6),
        (1.0, 1.0 + 2e-9),  # just outside the 1e-9 bound
        (0.0123, 0.0124),
        (0.0, 1e-9),  # the absolute floor only absorbs noise, not real values near zero
        (0.0, 2e-12),
        (-1.0, 1.0),
    ],
)
def test_real_float_changes_fail(actual, expected):
    assert snapshot_mismatch(actual, expected) == f"<root>: {actual!r} != {expected!r}"
    assert snapshot_mismatch(expected, actual) == f"<root>: {expected!r} != {actual!r}"


def test_nan_and_infinity_match_only_themselves():
    nan, inf = float("nan"), float("inf")
    assert snapshot_mismatch(nan, float("nan")) is None
    assert snapshot_mismatch(inf, inf) is None
    assert snapshot_mismatch(-inf, -inf) is None
    assert snapshot_mismatch(nan, 0.0) == "<root>: nan != 0.0"
    assert snapshot_mismatch(0.0, nan) == "<root>: 0.0 != nan"
    assert snapshot_mismatch(inf, -inf) == "<root>: inf != -inf"
    assert snapshot_mismatch(inf, 1e308) == "<root>: inf != 1e+308"


def test_missing_and_extra_keys_fail():
    expected = {"a": 1, "b": 2}
    assert snapshot_mismatch({"a": 1}, expected) == "<root>: missing keys ['b'], unexpected keys []"
    assert snapshot_mismatch({"a": 1, "b": 2, "c": 3}, expected) == (
        "<root>: missing keys [], unexpected keys ['c']"
    )
    assert snapshot_mismatch({"a": 1, "B": 2}, expected) == (
        "<root>: missing keys ['b'], unexpected keys ['B']"
    )


def test_list_length_mismatch_fails():
    assert snapshot_mismatch([1, 2], [1, 2, 3]) == "<root>: length 2 != 3"
    assert snapshot_mismatch({"zHistory": [1, 2, 3]}, {"zHistory": [1, 2]}) == "zHistory: length 3 != 2"


def test_list_order_matters():
    assert snapshot_mismatch(["SPY", "IWM"], ["IWM", "SPY"]) == "[0]: 'SPY' != 'IWM'"


def test_message_gives_the_path_of_the_first_difference():
    trades = [{"pnl": 0.01, "side": "long"} for _ in range(5)]
    expected = {"symbols": {"A": "SPY"}, "trades": trades}
    actual = json.loads(json.dumps(expected))
    actual["trades"][3]["pnl"] = 0.0124
    actual["trades"][4]["side"] = "short"  # later differences are not reported
    assert snapshot_mismatch(actual, expected) == "trades[3].pnl: 0.0124 != 0.01"

    actual = {"symbols": {"A": "SPY"}, "trades": [*trades[:2], {"pnl": 0.01, "side": True}, *trades[3:]]}
    assert snapshot_mismatch(actual, expected) == "trades[2].side: True != 'long' (type bool != str)"

    actual = {"symbols": {"A": "SPY"}, "trades": [*trades[:1], {"pnl": 0.01}, *trades[2:]]}
    assert snapshot_mismatch(actual, expected) == "trades[1]: missing keys ['side'], unexpected keys []"


def test_non_identifier_keys_are_quoted_in_the_path():
    expected = {"income": {"Total Revenue": [1.0, 2.0], "2025-01-01": None}}
    actual = {"income": {"Total Revenue": [1.0, 3.0], "2025-01-01": None}}
    assert snapshot_mismatch(actual, expected) == "income['Total Revenue'][1]: 3.0 != 2.0"
    actual = {"income": {"Total Revenue": [1.0, 2.0], "2025-01-01": 0}}
    assert snapshot_mismatch(actual, expected) == "income['2025-01-01']: 0 != None (type int != NoneType)"


# The fixture end to end, against a throwaway snapshot directory.


def _record(snapshot_dir, name, doc):
    snapshot_dir.mkdir(exist_ok=True)
    (snapshot_dir / f"{name}.json").write_text(json.dumps(doc, indent=2, sort_keys=True) + "\n")


def test_fixture_passes_within_tolerance(snapshot, snapshot_dir):
    _record(snapshot_dir, "doc", {"ratio": 2.013974922193526, "pair": ["SPY", "IWM"], "trades": 3})
    snapshot("doc", {"ratio": 2.0139749221935266, "pair": ("SPY", "IWM"), "trades": 3})


@pytest.mark.parametrize(
    ("data", "where"),
    [
        ({"ratio": 2.0, "cointegrated": 1}, "cointegrated: 1 != True (type int != bool)"),
        ({"ratio": 2.000001, "cointegrated": True}, "ratio: 2.000001 != 2.0"),
        ({"ratio": 2, "cointegrated": True}, "ratio: 2 != 2.0 (type int != float)"),
    ],
)
def test_fixture_fails_with_the_path_of_the_difference(snapshot, snapshot_dir, data, where):
    _record(snapshot_dir, "doc", {"ratio": 2.0, "cointegrated": True})
    with pytest.raises(pytest.fail.Exception) as failure:
        snapshot("doc", data)
    assert str(failure.value) == (
        f"doc.json differs at {where} (actual != snapshot). "
        "If the change is intended, re-record with UPDATE_SNAPSHOTS=1."
    )


def test_fixture_records_a_missing_snapshot_and_fails(snapshot, snapshot_dir):
    with pytest.raises(pytest.fail.Exception, match="doc.json was missing and has been recorded"):
        snapshot("doc", {"b": (1, 2.5), "a": True})
    assert (snapshot_dir / "doc.json").read_text() == ('{\n  "a": true,\n  "b": [\n    1,\n    2.5\n  ]\n}\n')
    snapshot("doc", {"a": True, "b": [1, 2.5]})  # and compares cleanly on the next run


def test_update_snapshots_rewrites_without_failing(snapshot, snapshot_dir, monkeypatch):
    _record(snapshot_dir, "doc", {"old": 1})
    monkeypatch.setenv("UPDATE_SNAPSHOTS", "1")
    snapshot("doc", {"new": 1.5, "flag": False})
    assert (snapshot_dir / "doc.json").read_text() == '{\n  "flag": false,\n  "new": 1.5\n}\n'

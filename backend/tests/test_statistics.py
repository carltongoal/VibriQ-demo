"""Dashboard statistics, which must not depend on how many measurements the API lists."""

from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from app import storage
from app.database import MeasurementRow, ResultRow
from app.schemas import ResultStatus

HOUR = timedelta(hours=1)
WEEK = timedelta(days=7)

Store = Callable[..., None]


@pytest.fixture
def store(database: Engine) -> Store:
    """Store measurements given as (time, frequency)."""

    def add(points: list[tuple[datetime, float]], site: str = "rig", ratio: float = 20.0) -> None:
        with Session(database) as db, db.begin():
            for time, freq in points:
                id_ = uuid4()
                db.add(ResultRow(id=id_, site_id=site, timestamp=time, status="complete"))
                db.flush()
                db.add(
                    MeasurementRow(
                        id=id_,
                        site_id=site,
                        timestamp=time,
                        peak_freq_hz=freq,
                        peak_density=1.0,
                        peak_to_background_db=ratio,
                        sample_rate_hz=100.0,
                        duration_s=30.0,
                    )
                )

    return add


def dashboard(client: TestClient) -> Any:
    return client.get("/api/dashboard").json()


def summary(client: TestClient) -> Any:
    return dashboard(client)["summaries"]["rig"]


def test_hourly_measurements_are_averaged_over_the_whole_week(
    client: TestClient, store: Store
) -> None:
    """The API lists 100 measurements, about four days at this rate. Older ones still count."""
    now = datetime.now(UTC)
    # 100 recent readings at 3.6 Hz, 68 earlier in the week at 3.4 Hz, then an older week at 9 Hz.
    freqs = [3.6] * 100 + [3.4] * 68 + [9.0] * 168
    store([(now - (i + 0.5) * HOUR, freq) for i, freq in enumerate(freqs)])

    result = summary(client)
    assert result["weekCount"] == 168
    assert result["weekMeanFreqHz"] == pytest.approx((100 * 3.6 + 68 * 3.4) / 168)
    assert result["measurementCount"] == 336
    assert len(dashboard(client)["measurements"]["rig"]) == 100


def test_the_trailing_mean_includes_measurements_that_are_not_listed(
    client: TestClient, store: Store
) -> None:
    now = datetime.now(UTC)
    store([(now - (i + 0.5) * HOUR, 3.0 if i < 100 else 4.0) for i in range(300)])
    listed = dashboard(client)["measurements"]["rig"]
    # Readings are an hour apart, so a window that includes both of its ends holds 169 of them.
    assert listed[0]["trailingMeanHz"] == pytest.approx((3.0 + 168 * 4.0) / 169)
    assert listed[-1]["trailingMeanHz"] == pytest.approx((100 * 3.0 + 69 * 4.0) / 169)


def test_other_sites_do_not_affect_the_statistics(client: TestClient, store: Store) -> None:
    now = datetime.now(UTC)
    store([(now - 2 * HOUR, 3.0)])
    store([(now - HOUR, 9.0), (now - 3 * HOUR, 9.0)], site="other")
    result = dashboard(client)
    assert result["summaries"]["rig"]["weekMeanFreqHz"] == 3.0
    assert result["summaries"]["rig"]["measurementCount"] == 1
    assert [m["trailingMeanHz"] for m in result["measurements"]["rig"]] == [3.0]


def test_irregular_measurements_count_equally(client: TestClient, store: Store) -> None:
    """It is a mean of readings, not of time, so a burst weighs more than a lone reading."""
    now = datetime.now(UTC)
    store([(now - timedelta(minutes=i + 1), 3.0) for i in range(3)])
    store([(now - timedelta(days=6), 5.0)])
    assert summary(client)["weekMeanFreqHz"] == pytest.approx(3.5)


def test_a_stale_site_has_no_weekly_mean(client: TestClient, store: Store) -> None:
    last = datetime.now(UTC) - timedelta(days=30)
    store([(last - HOUR, 3.0), (last, 4.0)], ratio=15.0)
    result = summary(client)
    assert (result["weekCount"], result["weekMeanFreqHz"]) == (0, None)
    assert result["weekMeanPeakToBackgroundDb"] is None
    assert result["measurementCount"] == 2
    # The history keeps the mean that applied at the time.
    assert dashboard(client)["measurements"]["rig"][-1]["trailingMeanHz"] == pytest.approx(3.5)


def test_a_missing_period_is_not_filled(client: TestClient, store: Store) -> None:
    now = datetime.now(UTC)
    store([(now - timedelta(days=20), 9.0), (now - HOUR, 3.0)])
    first, second = dashboard(client)["measurements"]["rig"]
    assert (first["trailingMeanHz"], second["trailingMeanHz"]) == (9.0, 3.0)


def test_both_ends_of_the_week_are_included(database: Engine, store: Store) -> None:
    now = datetime(2026, 3, 29, 12, tzinfo=UTC)  # the day the clocks change in the UK
    step = timedelta(microseconds=1)
    store([(now - WEEK - step, 100.0), (now - WEEK, 2.0), (now, 4.0), (now + step, 100.0)])
    with Session(database) as db:
        result = storage._summarise(db, "rig", now)
    assert (result.week_count, result.week_mean_freq_hz) == (2, 3.0)


def test_a_site_without_measurements_is_empty(client: TestClient) -> None:
    assert summary(client) == {
        "measurementCount": 0,
        "firstMeasurementAt": None,
        "weekCount": 0,
        "weekMeanFreqHz": None,
        "weekMeanPeakToBackgroundDb": None,
    }


def test_only_accepted_measurements_of_the_site_count(
    client: TestClient, database: Engine, store: Store
) -> None:
    now = datetime.now(UTC)
    store([(now - HOUR, 3.0)])
    store([(now - HOUR, 9.0)], site="other")
    with Session(database) as db, db.begin():
        for status in (ResultStatus.REJECTED, ResultStatus.FAILED, ResultStatus.PROCESSING):
            db.add(ResultRow(id=uuid4(), site_id="rig", timestamp=now, status=status))
    result = summary(client)
    assert (result["measurementCount"], result["weekMeanFreqHz"]) == (1, 3.0)
    assert "other" not in dashboard(client)["summaries"]


def test_a_busy_site_does_not_hide_the_results_of_another(database: Engine, store: Store) -> None:
    now = datetime.now(UTC)
    store([(now - timedelta(minutes=i), 3.0) for i in range(5)])
    store([(now - timedelta(days=1), 4.0)], site="other")
    with Session(database) as db:
        results = storage.get_recent_results(db, ["rig", "other"], limit=3)
    assert [result.site_id for result in results] == ["rig", "rig", "rig", "other"]

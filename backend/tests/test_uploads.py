"""Uploads followed through the API, analysis and database."""

import gzip
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app import storage
from app.config import Settings
from app.schemas import ResultStatus
from app.spectral import FloatArray, Measurement, Peak, Sampling
from tests.conftest import ClientFactory
from tests.signals import as_jsonl_gz, recording


class FakeScorer:
    def __init__(self, value: float = 0.2, error: Exception | None = None) -> None:
        self.value = value
        self.error = error
        self.peaks: list[Peak] = []

    def score(self, peak: Peak) -> float:
        self.peaks.append(peak)
        if self.error:
            raise self.error
        return self.value


RECORDING_ID = "0f8fad5b-d9cb-469f-a165-70867728950e"


def upload(
    client: TestClient,
    payload: bytes,
    site_id: str = "rig",
    recording_id: str | None = None,
) -> Any:
    return client.post(
        f"/api/sites/{site_id}/recordings",
        files={"file": ("r.jsonl.gz", payload)},
        data={"recording_id": recording_id} if recording_id else {},
    )


def outcome(client: TestClient, samples: FloatArray, site_id: str = "rig") -> Any:
    response = upload(client, as_jsonl_gz(samples), site_id)
    assert response.status_code == 202
    assert response.json()["status"] == "processing"
    return client.get(f"/api/results/{response.json()['id']}").json()


def dashboard(client: TestClient) -> Any:
    return client.get("/api/dashboard").json()


def site_status(client: TestClient, site_id: str = "rig") -> str:
    return next(str(b["status"]) for b in dashboard(client)["sites"] if b["id"] == site_id)


def test_upload_reaches_the_dashboard(client: TestClient) -> None:
    result = outcome(client, recording(3.5))
    assert result["status"] == "complete"
    assert result["peakFreqHz"] == pytest.approx(3.5, abs=0.005)
    assert result["anomalyScore"] is None

    [measurement] = dashboard(client)["measurements"]["rig"]
    assert measurement["id"] == result["id"]
    assert measurement["peakFreqHz"] == result["peakFreqHz"]
    assert measurement["sampleRateHz"] == pytest.approx(100)
    [stat] = client.get("/api/results").json()
    assert stat == result

    age = datetime.now(UTC) - datetime.fromisoformat(measurement["timestamp"])
    assert timedelta(0) <= age < timedelta(minutes=1)


def test_retried_upload_is_measured_once(client: TestClient) -> None:
    payload = as_jsonl_gz(recording(3.5))
    replies = [upload(client, payload, recording_id=RECORDING_ID).json() for _ in range(2)]
    assert [r["id"] for r in replies] == [RECORDING_ID, RECORDING_ID]
    assert [r["status"] for r in replies] == ["processing", "complete"]
    assert len(dashboard(client)["measurements"]["rig"]) == 1


def with_gap(seconds: float) -> FloatArray:
    samples = recording(3.5)
    samples[1500:, 0] += seconds
    return samples


def repeated_timestamp() -> FloatArray:
    samples = recording(3.5)
    samples[1500, 0] = samples[1499, 0]
    return samples


def with_intervals(intervals: FloatArray) -> FloatArray:
    return recording(5.0, t=np.concatenate([[0.0], np.cumsum(intervals)]))


RATE_CHANGE = np.repeat([1 / 80, 1 / 120], [1200, 1800])
# The rate alternates every half second, so every segment has the same average.
RATE_ALTERNATES = np.tile(np.repeat([1 / 80, 1 / 120], [40, 60]), 30)
IRREGULAR = np.random.default_rng(0).uniform(0.002, 0.018, 3000)


@pytest.mark.parametrize(
    ("samples", "reason"),
    [
        (recording(3.5, seconds=10), "lasts 10.0 s"),
        (recording(1.0, rate=5), "rate was 5.0 Hz"),
        (with_gap(0.5), "interrupted for 0.51 s"),
        (with_intervals(RATE_CHANGE), "rate changed by 20"),
        (with_intervals(RATE_ALTERNATES), "unevenly spaced"),
        (with_intervals(IRREGULAR), "rate changed|unevenly spaced"),
        (repeated_timestamp(), "Timestamps must increase"),
        (recording(25.0), "edge of the 0.75 to 25 Hz"),
        (recording(3.5, amplitude=0), "stands out"),
    ],
    ids=[
        "short",
        "slow",
        "gap",
        "rate change",
        "alternating rate",
        "irregular",
        "repeated timestamp",
        "band edge",
        "noise",
    ],
)
def test_unusable_recording_is_rejected_with_a_reason(
    client: TestClient, samples: FloatArray, reason: str
) -> None:
    result = outcome(client, samples)
    assert result["status"] == "rejected"
    assert re.search(reason, result["detail"])
    assert result["peakFreqHz"] is None
    assert dashboard(client)["measurements"]["rig"] == []


def test_ordinary_timing_faults_are_tolerated(client: TestClient) -> None:
    jitter = np.random.default_rng(0).uniform(-0.004, 0.004, 3000)
    jittery = recording(5.0, t=np.arange(3000) / 100 + jitter)
    for samples, freq in [(jittery, 5.0), (with_gap(0.08), 3.5)]:
        result = outcome(client, samples)
        assert result["status"] == "complete"
        assert result["peakFreqHz"] == pytest.approx(freq, abs=0.125)


def test_white_noise_is_not_accepted(client: TestClient) -> None:
    """The peak-to-background limit, at the shortest duration, where noise peaks are highest."""
    statuses = {
        outcome(client, recording(1, amplitude=0, seconds=16.1, seed=s))["status"]
        for s in range(40)
    }
    assert statuses == {"rejected"}


def test_malformed_and_unknown_uploads_store_nothing(client: TestClient) -> None:
    assert upload(client, b"not gzip").status_code == 422
    assert upload(client, gzip.compress(b'{"t": 0}')).status_code == 422
    assert upload(client, as_jsonl_gz(recording(3.5)), "nowhere").status_code == 404
    assert client.get("/api/results").json() == []


def test_upload_limits(make_client: ClientFactory) -> None:
    client = make_client(max_upload_bytes=50_000, max_decompressed_bytes=100_000)
    assert upload(client, np.random.default_rng(0).bytes(70_000)).status_code == 413
    assert upload(client, gzip.compress(b" " * 200_000)).status_code == 413


def test_sample_count_is_limited_before_parsing(make_client: ClientFactory) -> None:
    """A 60 KB file can otherwise expand to 800,000 samples and several hundred MB."""
    client = make_client(max_samples=2000)
    samples = recording(3.5)
    assert upload(client, as_jsonl_gz(samples)).status_code == 413
    assert client.get("/api/results").json() == []


def test_uploads_are_refused_while_too_many_are_waiting(
    make_client: ClientFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.routes.monitoring.process_recording", lambda *_: None)
    client = make_client(max_pending=2)
    payload = as_jsonl_gz(recording(3.5))
    assert [upload(client, payload).status_code for _ in range(3)] == [202, 202, 503]


def test_simultaneous_uploads_cannot_exceed_the_waiting_limit(
    make_client: ClientFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Hold each upload after its check until the others have had time to make theirs."""
    open_result = storage.open_result
    pause = threading.Event()

    def slow_open(*args: Any) -> Any:
        opened = open_result(*args)
        pause.wait(0.05)
        return opened

    monkeypatch.setattr("app.routes.monitoring.process_recording", lambda *_: None)
    monkeypatch.setattr("app.storage.open_result", slow_open)
    client = make_client(max_pending=2)
    payload = as_jsonl_gz(recording(3.5))
    with ThreadPoolExecutor(8) as pool:
        codes = list(pool.map(lambda _: upload(client, payload).status_code, range(8)))
    assert sorted(codes) == [202] * 2 + [503] * 6


def test_simultaneous_retries_share_one_result(client: TestClient) -> None:
    payload = as_jsonl_gz(recording(3.5))

    def send(_: int) -> Any:
        return upload(client, payload, recording_id=RECORDING_ID)

    with ThreadPoolExecutor(8) as pool:
        replies = list(pool.map(send, range(8)))
    assert {(r.status_code, r.json()["id"]) for r in replies} == {(202, RECORDING_ID)}
    assert len(dashboard(client)["measurements"]["rig"]) == 1


@pytest.mark.parametrize("value", [1e200, 1.7e308])
def test_extreme_values_cannot_corrupt_stored_data(client: TestClient, value: float) -> None:
    samples = recording(3.5)
    samples[::2, 1] = value
    assert outcome(client, samples)["status"] in {"rejected", "failed"}
    assert dashboard(client)["measurements"]["rig"] == []


def test_site_is_unassessed_until_an_alert_rule_is_set(client: TestClient) -> None:
    outcome(client, recording(7.0))
    assert site_status(client) == "UNASSESSED"
    assert dashboard(client)["alerts"]["rig"] == []


def test_frequency_alert_uses_the_baseline(make_client: ClientFactory) -> None:
    client = make_client(frequency_alert_ratio=0.5)
    outcome(client, recording(3.5))
    assert site_status(client) == "OK"
    outcome(client, recording(7.0))
    assert site_status(client) == "WARNING"
    [alert] = dashboard(client)["alerts"]["rig"]
    assert alert["message"] == "Peak frequency is +100.0% from the baseline"


def test_score_is_stored_and_compared_with_the_threshold(make_client: ClientFactory) -> None:
    scorer = FakeScorer(0.2)
    client = make_client(scorer, anomaly_threshold=0.5)
    assert outcome(client, recording(3.5))["anomalyScore"] == 0.2
    assert [p.frequency_hz for p in scorer.peaks] == [pytest.approx(3.5, abs=0.01)]
    assert site_status(client) == "OK"

    scorer.value = 0.9
    outcome(client, recording(3.5))
    assert site_status(client) == "WARNING"
    assert dashboard(client)["alerts"]["rig"][0]["type"] == "ml_anomaly"


@pytest.mark.parametrize(
    "scorer", [FakeScorer(error=RuntimeError("boom")), FakeScorer(float("nan"))]
)
def test_scoring_fault_leaves_an_unscored_measurement(
    make_client: ClientFactory, scorer: FakeScorer
) -> None:
    result = outcome(make_client(scorer, anomaly_threshold=0.5), recording(3.5))
    assert result["status"] == "complete"
    assert result["anomalyScore"] is None


def test_server_fault_is_reported_without_internal_detail(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken(*_: object) -> None:
        raise RuntimeError("secret path")

    monkeypatch.setattr("app.processing.clearest_peak", broken)
    result = outcome(client, recording(3.5))
    assert (result["status"], result["detail"]) == ("failed", "Processing failed")


def reopen(database: Engine, result_id: str, age: timedelta) -> None:
    with database.begin() as db:
        db.execute(
            text(
                "UPDATE processing_results SET status = 'processing', timestamp = :time "
                "WHERE id = :id"
            ),
            {"id": result_id, "time": datetime.now(UTC) - age},
        )


def settled_status(client: TestClient, result_id: str) -> str:
    """The status once the check that runs in the background has had time to act."""
    deadline = time.monotonic() + 5
    while True:
        status = str(client.get(f"/api/results/{result_id}").json()["status"])
        if status != "processing" or time.monotonic() > deadline:
            return status
        time.sleep(0.02)


def test_restart_keeps_data_and_closes_interrupted_results(
    make_client: ClientFactory, database: Engine
) -> None:
    first = make_client()
    done, interrupted, recent = (outcome(first, recording(3.5))["id"] for _ in range(3))
    reopen(database, interrupted, timedelta(minutes=3))
    reopen(database, recent, timedelta(seconds=5))
    second = make_client()
    assert settled_status(second, interrupted) == "failed"
    assert second.get(f"/api/results/{done}").json()["status"] == "complete"
    # During a rollout the previous version may still be analysing this one.
    assert second.get(f"/api/results/{recent}").json()["status"] == "processing"


def test_a_reported_outcome_never_changes(client: TestClient, database: Engine) -> None:
    result_id = UUID(outcome(client, recording(3.5))["id"])
    late = Measurement(Sampling(100, 30, 0.01), Peak(9.0, 1.0, 20.0, False))
    with Session(database) as db, db.begin():
        storage.complete_result(db, result_id, late, None, Settings(), 1.0)
        storage.close_result(db, result_id, ResultStatus.FAILED, "Processing failed", 1.0)
    result = client.get(f"/api/results/{result_id}").json()
    assert (result["status"], result["detail"]) == ("complete", None)
    assert result["peakFreqHz"] == pytest.approx(3.5, abs=0.005)


def test_the_check_for_interrupted_results_survives_a_database_fault(
    make_client: ClientFactory, database: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.main.INTERRUPTED_CHECK_S", 0.01)
    close = storage.fail_interrupted_results
    faults = iter([OperationalError("", None, Exception("connection lost"))])

    def fail_once(db: Session, timeout: timedelta) -> None:
        for fault in faults:
            raise fault
        close(db, timeout)

    monkeypatch.setattr(storage, "fail_interrupted_results", fail_once)
    client = make_client()
    interrupted = outcome(client, recording(3.5))["id"]
    reopen(database, interrupted, timedelta(minutes=3))
    assert settled_status(client, interrupted) == "failed"


def test_a_small_change_in_frequency_is_measured(client: TestClient) -> None:
    """2% of a building's frequency is far less than the 0.125 Hz spacing of the spectrum."""
    for freq in (1.47, 1.5, 1.53):
        assert outcome(client, recording(freq))["peakFreqHz"] == pytest.approx(freq, abs=0.005)


def test_a_late_result_does_not_replace_a_newer_status(
    make_client: ClientFactory, database: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.routes.monitoring.process_recording", lambda *_: None)
    client = make_client()
    older, newer = (upload(client, as_jsonl_gz(recording(3.5))).json()["id"] for _ in range(2))
    rule = Settings(frequency_alert_ratio=0.1)
    for id_, freq in [(newer, 3.5), (older, 7.0)]:
        measurement = Measurement(Sampling(100, 30, 0.01), Peak(freq, 1.0, 20.0, False))
        with Session(database) as db, db.begin():
            storage.complete_result(db, UUID(id_), measurement, None, rule, 1.0)
    assert site_status(client) == "OK"
    assert len(dashboard(client)["alerts"]["rig"]) == 1


def test_capture_time_survives_a_delayed_upload(client: TestClient) -> None:
    now = datetime.now(UTC)
    captured = now - timedelta(hours=2)
    files = {"file": ("r.jsonl.gz", as_jsonl_gz(recording(3.5)))}
    response = client.post(
        "/api/sites/rig/recordings", files=files, data={"recorded_at": captured.isoformat()}
    )
    assert response.status_code == 202
    result = response.json()
    assert datetime.fromisoformat(result["timestamp"]) >= now
    assert datetime.fromisoformat(result["recordedAt"]) == captured
    [reading] = dashboard(client)["measurements"]["rig"]
    assert datetime.fromisoformat(reading["timestamp"]) == captured
    for bad in (
        "2025-01-01T12:00:00",
        (now + timedelta(days=1)).isoformat(),
        "1970-01-02T00:00:00Z",
    ):
        response = client.post("/api/sites/rig/recordings", files=files, data={"recorded_at": bad})
        assert response.status_code == 422


@pytest.mark.parametrize("lead", [timedelta(minutes=2), timedelta(minutes=4)])
def test_a_clock_slightly_ahead_does_not_lose_the_recording(
    client: TestClient, lead: timedelta
) -> None:
    response = client.post(
        "/api/sites/rig/recordings",
        files={"file": ("r.jsonl.gz", as_jsonl_gz(recording(3.5)))},
        data={"recorded_at": (datetime.now(UTC) + lead).isoformat()},
    )
    assert response.status_code == 202
    data = dashboard(client)
    assert datetime.fromisoformat(data["measurements"]["rig"][0]["timestamp"]) <= datetime.now(UTC)
    assert data["summaries"]["rig"]["weekCount"] == 1

"""Uploads followed through the API, analysis and database."""

import gzip
import json
import re
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app import storage
from app.config import Settings
from app.spectral import FloatArray, Peak
from tests.conftest import DASHBOARD, UPLOAD, ClientFactory
from tests.signals import as_dicts, as_jsonl_gz, recording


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


RECORDING_ID = "0f8fad5bd9cb469fa16570867728950e"


def upload(
    client: TestClient,
    payload: bytes,
    bridge_id: str = "test-bridge",
    recording_id: str | None = None,
) -> Any:
    return client.post(
        "/upload",
        files={"file": ("r.jsonl.gz", payload)},
        data={"bridge_id": bridge_id} | ({"recording_id": recording_id} if recording_id else {}),
        headers=UPLOAD,
    )


def outcome(client: TestClient, samples: FloatArray, bridge_id: str = "test-bridge") -> Any:
    response = upload(client, as_jsonl_gz(samples), bridge_id)
    assert response.status_code == 202
    assert response.json()["status"] == "processing"
    return client.get(f"/results/{response.json()['id']}", headers=UPLOAD).json()


def dashboard(client: TestClient) -> Any:
    return client.get("/dashboard", headers=DASHBOARD).json()


def bridge_status(client: TestClient, bridge_id: str = "test-bridge") -> str:
    return next(str(b["status"]) for b in dashboard(client)["bridges"] if b["id"] == bridge_id)


def test_upload_reaches_the_dashboard(client: TestClient) -> None:
    result = outcome(client, recording(3.5))
    assert result["status"] == "complete"
    assert result["peakFreqHz"] == pytest.approx(3.5)
    assert result["anomalyScore"] is None

    [trip] = dashboard(client)["trips"]["test-bridge"]
    assert trip["id"] == result["id"]
    assert trip["peakFreqHz"] == result["peakFreqHz"]
    assert trip["sampleRateHz"] == pytest.approx(100)
    [stat] = client.get("/dashboard/stats", headers=DASHBOARD).json()
    assert stat == result

    age = datetime.now(UTC) - datetime.fromisoformat(trip["timestamp"])
    assert timedelta(0) <= age < timedelta(minutes=1)


def test_both_upload_routes_give_the_same_measurement(client: TestClient) -> None:
    samples = recording(6.0)
    background = outcome(client, samples)
    direct = client.post(
        "/analyze_trip",
        params={"bridge_id": "test-bridge"},
        files={"file": ("r.json", json.dumps(as_dicts(samples)))},
        headers=UPLOAD,
    ).json()
    for field in ("status", "peakFreqHz", "snrDb"):
        assert direct[field] == background[field]


def test_retried_upload_is_measured_once(client: TestClient) -> None:
    recording_id = "0f8fad5bd9cb469fa16570867728950e"
    replies = [
        client.post(
            "/upload",
            files={"file": ("r.jsonl.gz", as_jsonl_gz(recording(3.5)))},
            data={"bridge_id": "test-bridge", "recording_id": recording_id},
            headers=UPLOAD,
        ).json()
        for _ in range(2)
    ]
    assert [r["id"] for r in replies] == [recording_id, recording_id]
    assert [r["status"] for r in replies] == ["processing", "complete"]
    assert len(dashboard(client)["trips"]["test-bridge"]) == 1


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
    assert dashboard(client)["trips"]["test-bridge"] == []


def test_ordinary_timing_faults_are_tolerated(client: TestClient) -> None:
    jitter = np.random.default_rng(0).uniform(-0.004, 0.004, 3000)
    jittery = recording(5.0, t=np.arange(3000) / 100 + jitter)
    for samples, freq in [(jittery, 5.0), (with_gap(0.08), 3.5)]:
        result = outcome(client, samples)
        assert result["status"] == "complete"
        assert result["peakFreqHz"] == pytest.approx(freq, abs=0.125)


def test_white_noise_is_not_accepted(client: TestClient) -> None:
    """The demonstration SNR limit, at the shortest duration, where noise peaks are highest."""
    statuses = {
        outcome(client, recording(1, amplitude=0, seconds=16.1, seed=s))["status"]
        for s in range(40)
    }
    assert statuses == {"rejected"}


def test_malformed_and_unknown_uploads_store_nothing(client: TestClient) -> None:
    assert upload(client, b"not gzip").status_code == 422
    assert upload(client, gzip.compress(b'{"t": 0}')).status_code == 422
    assert upload(client, as_jsonl_gz(recording(3.5)), "nowhere").status_code == 404
    assert client.get("/dashboard/stats", headers=DASHBOARD).json() == []


def test_upload_limits(make_client: ClientFactory) -> None:
    client = make_client(max_upload_bytes=50_000, max_decompressed_bytes=100_000)
    assert upload(client, np.random.default_rng(0).bytes(70_000)).status_code == 413
    assert upload(client, gzip.compress(b" " * 200_000)).status_code == 413


def test_sample_count_is_limited_before_parsing(make_client: ClientFactory) -> None:
    """A 60 KB file can otherwise expand to 800,000 samples and several hundred MB."""
    client = make_client(max_samples=2000)
    samples = recording(3.5)
    assert upload(client, as_jsonl_gz(samples)).status_code == 413
    direct = client.post(
        "/analyze_trip",
        params={"bridge_id": "test-bridge"},
        files={"file": ("r.json", json.dumps(as_dicts(samples)))},
        headers=UPLOAD,
    )
    assert direct.status_code == 413
    assert client.get("/dashboard/stats", headers=DASHBOARD).json() == []


def test_uploads_are_refused_while_too_many_are_waiting(
    make_client: ClientFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.main.process_recording", lambda *_: None)
    client = make_client(max_pending=2)
    payload = as_jsonl_gz(recording(3.5))
    assert [upload(client, payload).status_code for _ in range(3)] == [202, 202, 503]


def test_simultaneous_uploads_cannot_exceed_the_waiting_limit(
    make_client: ClientFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Hold each count until the others have had time to make theirs."""
    count = storage.count_processing
    pause = threading.Event()

    def slow_count(db: Session) -> int:
        waiting = count(db)
        pause.wait(0.05)
        return waiting

    monkeypatch.setattr("app.main.process_recording", lambda *_: None)
    monkeypatch.setattr("app.storage.count_processing", slow_count)
    client = make_client(max_pending=2)
    payload = as_jsonl_gz(recording(3.5))
    with ThreadPoolExecutor(8) as pool:
        codes = list(pool.map(lambda _: upload(client, payload).status_code, range(8)))
    assert sorted(codes) == [202] * 2 + [503] * 6


def test_simultaneous_retries_share_one_result(client: TestClient) -> None:
    recording_id = "0f8fad5bd9cb469fa16570867728950e"
    payload = as_jsonl_gz(recording(3.5))

    def send(_: int) -> Any:
        return client.post(
            "/upload",
            files={"file": ("r.jsonl.gz", payload)},
            data={"bridge_id": "test-bridge", "recording_id": recording_id},
            headers=UPLOAD,
        )

    with ThreadPoolExecutor(8) as pool:
        replies = list(pool.map(send, range(8)))
    assert {(r.status_code, r.json()["id"]) for r in replies} == {(202, recording_id)}
    assert len(dashboard(client)["trips"]["test-bridge"]) == 1


@pytest.mark.parametrize("value", [1e200, 1.7e308])
def test_extreme_values_cannot_corrupt_stored_data(client: TestClient, value: float) -> None:
    samples = recording(3.5)
    samples[::2, 1] = value
    assert outcome(client, samples)["status"] in {"rejected", "failed"}
    assert dashboard(client)["trips"]["test-bridge"] == []


@pytest.mark.parametrize(
    ("path", "headers", "status"),
    [
        ("/dashboard", {}, 401),
        ("/dashboard", UPLOAD, 401),
        ("/dashboard/stats", UPLOAD, 401),
        ("/dashboard/stats", DASHBOARD, 200),
        ("/results/unknown", {}, 401),
        ("/results/unknown", UPLOAD, 404),
        ("/healthz", {}, 200),
    ],
)
def test_access_by_key(client: TestClient, path: str, headers: dict[str, str], status: int) -> None:
    assert client.get(path, headers=headers).status_code == status


def test_dashboard_key_cannot_upload(client: TestClient) -> None:
    files = {"file": ("r", as_jsonl_gz(recording(3.5)))}
    response = client.post(
        "/upload", files=files, data={"bridge_id": "test-bridge"}, headers=DASHBOARD
    )
    assert response.status_code == 401


def test_keys_must_differ_and_are_not_printed() -> None:
    with pytest.raises(ValidationError, match="must be different") as same:
        Settings(upload_key="one-key-for-everything", dashboard_key="one-key-for-everything")
    with pytest.raises(ValidationError, match="at least 16") as short:
        Settings(upload_key="short-key", dashboard_key="dashboard-key-for-tests")
    assert "one-key" not in str(same.value)
    assert "short-key" not in str(short.value)


def test_keys_are_required(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("VIBRIQ_UPLOAD_KEY", raising=False)
    monkeypatch.delenv("VIBRIQ_DASHBOARD_KEY", raising=False)
    with pytest.raises(ValidationError, match="upload_key"):
        Settings()


def test_site_is_unassessed_until_an_alert_rule_is_set(client: TestClient) -> None:
    outcome(client, recording(7.0))
    assert bridge_status(client) == "UNASSESSED"
    assert dashboard(client)["alerts"]["test-bridge"] == []


def test_frequency_alert_uses_the_baseline(make_client: ClientFactory) -> None:
    client = make_client(frequency_alert_ratio=0.5)
    outcome(client, recording(3.5))
    assert bridge_status(client) == "OK"
    outcome(client, recording(7.0))
    assert bridge_status(client) == "WARNING"
    [alert] = dashboard(client)["alerts"]["test-bridge"]
    assert alert["message"] == "Peak frequency is +100.0% from the baseline"

    outcome(client, recording(7.0), "demo-building")
    assert bridge_status(client, "demo-building") == "UNASSESSED"


def test_score_is_stored_and_compared_with_the_threshold(make_client: ClientFactory) -> None:
    scorer = FakeScorer(0.2)
    client = make_client(scorer, anomaly_threshold=0.5)
    assert outcome(client, recording(3.5))["anomalyScore"] == 0.2
    assert [p.frequency_hz for p in scorer.peaks] == [3.5]
    assert bridge_status(client) == "OK"

    scorer.value = 0.9
    outcome(client, recording(3.5))
    assert bridge_status(client) == "WARNING"
    assert dashboard(client)["alerts"]["test-bridge"][0]["type"] == "ml_anomaly"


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

    monkeypatch.setattr("app.processing.dominant_peak", broken)
    result = outcome(client, recording(3.5))
    assert (result["status"], result["detail"]) == ("failed", "Processing failed")


def test_restart_keeps_data_and_closes_interrupted_results(
    make_client: ClientFactory, tmp_path: Path
) -> None:
    first = make_client()
    done, interrupted = (outcome(first, recording(3.5))["id"] for _ in range(2))
    engine = create_engine(f"sqlite:///{(tmp_path / 'test.db').as_posix()}")
    with engine.begin() as db:
        db.execute(
            text("UPDATE processing_results SET status = 'processing' WHERE id = :id"),
            {"id": interrupted},
        )
    engine.dispose()
    second = make_client()
    assert second.get(f"/results/{done}", headers=UPLOAD).json()["status"] == "complete"
    assert second.get(f"/results/{interrupted}", headers=UPLOAD).json()["status"] == "failed"


def test_oldest_results_are_dropped_but_measurements_are_kept(make_client: ClientFactory) -> None:
    client = make_client(max_stored_results=3)
    ids = [outcome(client, recording(3.5))["id"] for _ in range(5)]
    stats = client.get("/dashboard/stats", headers=DASHBOARD).json()
    assert [r["id"] for r in stats] == ids[:1:-1]
    assert len(dashboard(client)["trips"]["test-bridge"]) == 5


def test_retry_after_the_result_was_dropped_is_not_measured_again(
    make_client: ClientFactory,
) -> None:
    client = make_client(max_stored_results=2)
    payload = as_jsonl_gz(recording(3.5))
    upload(client, payload, recording_id=RECORDING_ID)
    for _ in range(2):
        outcome(client, recording(6.0))
    stats = client.get("/dashboard/stats", headers=DASHBOARD).json()
    assert RECORDING_ID not in [r["id"] for r in stats]

    retry = upload(client, payload, recording_id=RECORDING_ID).json()
    assert (retry["status"], retry["peakFreqHz"]) == ("complete", 3.5)
    assert client.get(f"/results/{RECORDING_ID}", headers=UPLOAD).json() == retry
    trips = dashboard(client)["trips"]["test-bridge"]
    assert [t["id"] for t in trips].count(RECORDING_ID) == 1
    assert len(trips) == 3


def test_unfinished_results_are_not_dropped(
    make_client: ClientFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.main.process_recording", lambda *_: None)
    client = make_client(max_stored_results=1)
    ids = [upload(client, as_jsonl_gz(recording(3.5))).json()["id"] for _ in range(3)]
    for id_ in ids:
        assert client.get(f"/results/{id_}", headers=UPLOAD).json()["status"] == "processing"

"""Turns a decoded recording into a stored measurement."""

import logging
import math
import time
from uuid import UUID

from sqlalchemy.orm import Session, sessionmaker

from app import storage
from app.config import Settings
from app.ml_engine import AnomalyScorer
from app.schemas import ResultStatus
from app.spectral import (
    FloatArray,
    Measurement,
    UnusableRecordingError,
    clearest_peak,
    measure_consistency,
    measure_sampling,
)

logger = logging.getLogger(__name__)


def analyse_recording(samples: FloatArray, settings: Settings) -> Measurement:
    """Find the clearest spectral peak in an (n, 4) array of t, ax, ay, az.

    Raises UnusableRecordingError, with a reason to show the user, if the recording
    does not meet the configured quality limits.
    """
    sampling = measure_sampling(samples[:, 0])
    if sampling.duration_s < settings.min_duration_s:
        raise UnusableRecordingError(
            f"Recording lasts {sampling.duration_s:.1f} s; "
            f"at least {settings.min_duration_s:g} s is needed"
        )
    if sampling.rate_hz < settings.min_rate_hz:
        raise UnusableRecordingError(
            f"Sampling rate was {sampling.rate_hz:.1f} Hz; "
            f"at least {settings.min_rate_hz:g} Hz is needed"
        )
    if sampling.largest_gap_s > settings.max_gap_s:
        raise UnusableRecordingError(
            f"Recording was interrupted for {sampling.largest_gap_s:.2f} s"
        )

    consistency = measure_consistency(samples[:, 0], sampling.rate_hz, settings.segment_s)
    if consistency.rate_deviation > settings.max_rate_deviation:
        raise UnusableRecordingError(
            f"Sampling rate changed by {consistency.rate_deviation:.1%} during the recording"
        )
    if consistency.jitter_s > settings.max_jitter_s:
        raise UnusableRecordingError(
            f"Samples were unevenly spaced, by {consistency.jitter_s * 1000:.1f} ms on average"
        )

    # Phone accelerometers have limited anti-alias filtering, so the search stops at 80%
    # of the Nyquist frequency.
    high_hz = min(settings.band_high_hz, 0.4 * sampling.rate_hz)
    peak = clearest_peak(
        samples[:, 1:], sampling.rate_hz, settings.segment_s, settings.band_low_hz, high_hz
    )
    if peak.at_band_edge:
        raise UnusableRecordingError(
            f"Strongest response is at the edge of the {settings.band_low_hz:g} to "
            f"{high_hz:g} Hz search band"
        )
    if peak.peak_to_background_db < settings.min_peak_to_background_db:
        raise UnusableRecordingError("No frequency stands out from the background vibration")
    return Measurement(sampling, peak)


def process_recording(
    result_id: UUID,
    samples: FloatArray,
    sessions: sessionmaker[Session],
    settings: Settings,
    scorer: AnomalyScorer | None,
) -> None:
    """Analyse a recording and store the outcome against an existing result."""
    start = time.perf_counter()

    def elapsed_ms() -> float:
        return (time.perf_counter() - start) * 1000

    try:
        measurement = analyse_recording(samples, settings)
        score = _score(measurement, scorer)
        with sessions.begin() as db:
            storage.complete_result(db, result_id, measurement, score, settings, elapsed_ms())
    except UnusableRecordingError as e:
        with sessions.begin() as db:
            storage.close_result(db, result_id, ResultStatus.REJECTED, str(e), elapsed_ms())
    except Exception:
        logger.exception("Processing failed for result %s", result_id)
        with sessions.begin() as db:
            storage.close_result(
                db, result_id, ResultStatus.FAILED, "Processing failed", elapsed_ms()
            )


def _score(measurement: Measurement, scorer: AnomalyScorer | None) -> float | None:
    """Score a measurement. A scoring fault must not discard a valid measurement."""
    if scorer is None:
        return None
    try:
        score = scorer.score(measurement.peak)
    except Exception:
        logger.exception("Scoring failed")
        return None
    return score if math.isfinite(score) else None

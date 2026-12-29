"""Evaluate the frequency estimator against signals with known frequencies.

Two questions are asked: how close are the frequencies it reports, and does it refuse the
recordings it should not trust? Exits with an error if either gets worse than its limit.

Run from backend: python -m scripts.evaluate_estimator
"""

import sys
from collections.abc import Callable

import numpy as np

from app.config import Settings
from app.processing import analyse_recording
from app.spectral import FloatArray, UnusableRecordingError
from tests.signals import recording

TRIALS = 100
MAX_ERROR = 0.03
"""Largest acceptable error in any accepted recording, as a fraction of the true frequency."""
MIN_ACCEPTED = 0.95
"""Smallest acceptable share of clear recordings that are accepted."""

NOISE = 0.01
CLEAR = (0.05, 0.005)
WEAK = 0.002
"""Close to the acceptance limit. These may be refused, but must not be reported wrongly."""
BANDS = ((1.0, 2.0), (2.0, 5.0), (5.0, 15.0))


def uneven(seed: int) -> FloatArray:
    """Samples that run early and late by up to 10 ms, at a constant average rate."""
    t = np.arange(3000) / 100.0
    return recording(3.0, t=t + 0.01 * np.sin(2 * np.pi * t + seed), seed=seed)


def interrupted(seed: int) -> FloatArray:
    """A recording that stops for two seconds halfway through."""
    t = np.arange(3000) / 100.0
    t[1500:] += 2.0
    return recording(3.0, t=t, seed=seed)


def rate_change(seed: int) -> FloatArray:
    """A sensor that slows from 100 to 80 Hz halfway through."""
    t = np.cumsum(np.r_[np.full(1500, 1 / 100), np.full(1500, 1 / 80)])
    return recording(3.0, t=t, seed=seed)


# The strongest peak in pure noise can fall anywhere, including the edge of the band.
NOISE_REASONS = ("No frequency stands out", "Strongest response is at the edge")

UNUSABLE: dict[str, tuple[Callable[[int], FloatArray], str | tuple[str, ...]]] = {
    "too short": (lambda seed: recording(3.0, seconds=5, seed=seed), "Recording lasts"),
    "sampled too slowly": (lambda seed: recording(3.0, rate=20, seed=seed), "Sampling rate was"),
    "interrupted": (interrupted, "Recording was interrupted"),
    "rate changed": (rate_change, "Sampling rate changed"),
    "uneven spacing": (uneven, "Samples were unevenly spaced"),
    "noise only": (lambda seed: recording(3.0, amplitude=0, seed=seed), NOISE_REASONS),
}


def evaluate_accuracy(settings: Settings) -> bool:
    print(f"Accuracy: {TRIALS} recordings per row, noise {NOISE} m/s² on each axis\n")
    print(f"{'Frequency':<12}{'Amplitude':<14}{'Accepted':<11}{'Median error':<15}Largest error")
    passed = True
    for low, high in BANDS:
        for amplitude in (*CLEAR, WEAK):
            errors = []
            for seed in range(TRIALS):
                freq = float(np.random.default_rng([seed, 1]).uniform(low, high))
                samples = recording(freq, amplitude=amplitude, noise=NOISE, seed=seed)
                try:
                    peak = analyse_recording(samples, settings).peak
                except UnusableRecordingError:
                    continue
                errors.append(abs(peak.frequency_hz - freq) / freq)
            accepted = len(errors) / TRIALS
            median, largest = (np.median(errors), max(errors)) if errors else (0.0, 0.0)
            print(
                f"{f'{low:g}-{high:g} Hz':<12}{f'{amplitude:g} m/s²':<14}{accepted:<11.0%}"
                + (f"{median:<15.2%}{largest:.2%}" if errors else "-")
            )
            passed &= largest <= MAX_ERROR
            passed &= amplitude == WEAK or accepted >= MIN_ACCEPTED
    return passed


def evaluate_rejection(settings: Settings) -> bool:
    print(f"\nRejection: {TRIALS} unusable recordings per row\n")
    print(f"{'Fault':<21}{'Rejected':<11}For the right reason")
    passed = True
    for fault, (make, reason) in UNUSABLE.items():
        messages = []
        for seed in range(TRIALS):
            try:
                analyse_recording(make(seed), settings)
            except UnusableRecordingError as e:
                messages.append(str(e))
        correct = sum(message.startswith(reason) for message in messages)
        print(f"{fault:<21}{len(messages) / TRIALS:<11.0%}{correct / TRIALS:.0%}")
        passed &= correct == TRIALS
    return passed


def report_alerts(settings: Settings) -> None:
    """Report decisions either side of the demo limit without changing acceptance criteria."""
    baseline = 1.492
    limit = 0.01
    print(f"\nAlert sensitivity at {baseline} Hz, tolerance ±{limit:.0%}")
    print("True shift | Accepted | False alerts | Missed alerts | Median error | Worst error")
    for shift in (-0.012, -0.008, 0.0, 0.008, 0.012):
        freq = baseline * (1 + shift)
        expected = abs(shift) > limit
        errors: list[float] = []
        false_alerts = missed = 0
        for seed in range(TRIALS):
            samples = recording(freq, amplitude=CLEAR[1], noise=NOISE, seed=seed)
            try:
                measured = analyse_recording(samples, settings).peak.frequency_hz
            except UnusableRecordingError:
                continue
            errors.append(abs(measured / freq - 1))
            flagged = abs(measured / baseline - 1) > limit
            if flagged and not expected:
                false_alerts += 1
            elif expected and not flagged:
                missed += 1
        summary = f"{np.median(errors):.2%} | {max(errors):.2%}" if errors else "— | —"
        print(f"{shift:+.1%} | {len(errors)}/{TRIALS} | {false_alerts} | {missed} | {summary}")


def main() -> int:
    settings = Settings(database_url="postgresql://unused")
    results = [evaluate_accuracy(settings), evaluate_rejection(settings)]
    report_alerts(settings)
    print("\nPassed" if all(results) else "\nFailed")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())

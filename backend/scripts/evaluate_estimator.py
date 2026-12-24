"""Evaluate the frequency estimator on synthetic recordings with known answers.

This checks that the implementation behaves as its mathematics predicts. It cannot show how
accurate a phone is on a real structure, which needs a reference sensor.

Expected answers come from how each recording was made, never from the estimator. The recordings
are seeded, so two runs differ only if the code does. Exits with an error if a check fails.

Run from backend: python -m scripts.evaluate_estimator
"""

import sys
from collections.abc import Callable
from dataclasses import dataclass

import numpy as np

from app.config import Settings
from app.processing import analyse_recording
from app.spectral import FloatArray, UnusableRecordingError
from tests.signals import mixture, recording

TRIALS = 100
X, Y = (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)
T = np.arange(3000) / 100.0  # 30 s at 100 Hz

MAX_ERROR_HZ = 0.02
"""Largest error allowed in any accepted recording of one steady tone.

Spectral bins are 0.125 Hz apart, so choosing the nearest one can be wrong by 0.0625 Hz.
Staying within a third of that shows that interpolation between bins is working.
"""
MIN_SHARE = 0.95
"""Share of recordings that must behave as expected. Refusing everything therefore fails."""
MIN_FOR_STATISTICS = 20
"""Errors are not summarised for fewer accepted recordings than this."""

NOISE = 0.01
CLEAR = (0.05, 0.005)
WEAK = 0.002
"""Near the acceptance limit. These may be refused, but not reported wrongly."""
BANDS = ((1.0, 2.0), (2.0, 5.0), (5.0, 15.0))

SETTINGS = Settings(database_url="postgresql://unused")
failures: list[str] = []


def estimate(samples: FloatArray) -> float | str:
    """Return the frequency, or the reason for refusing the recording."""
    try:
        return analyse_recording(samples, SETTINGS).peak.frequency_hz
    except UnusableRecordingError as e:
        return str(e)


def report_failures(name: str, unexpected: dict[int, float | str], share: float) -> None:
    """Record enough to reproduce a failure: the case, some seeds and what they returned."""
    if share < MIN_SHARE:
        examples = "; ".join(f"seed {seed}: {got}" for seed, got in list(unexpected.items())[:3])
        failures.append(f"{name}: {share:.0%} as expected, {MIN_SHARE:.0%} needed. {examples}")


def evaluate_accuracy() -> None:
    print(f"ACCURACY  one steady tone, noise {NOISE} m/s² on each axis\n")
    print(f"{'Frequency':<12}{'Amplitude':<14}{'Accepted':<11}{'Median error':<15}Largest error")
    for low, high in BANDS:
        for amplitude in (*CLEAR, WEAK):
            name = f"{f'{low:g}-{high:g} Hz':<12}{f'{amplitude:g} m/s²':<14}"
            errors, refused = [], {}
            for seed in range(TRIALS):
                freq = float(np.random.default_rng([seed, 1]).uniform(low, high))
                got = estimate(recording(freq, amplitude=amplitude, noise=NOISE, seed=seed))
                if isinstance(got, str):
                    refused[seed] = got
                    continue
                errors.append(abs(got - freq) / freq)
                if abs(got - freq) > MAX_ERROR_HZ:
                    failures.append(f"{name}: seed {seed} gave {got:.4f} Hz for {freq:.4f} Hz")
            if amplitude != WEAK:
                report_failures(name, dict(refused), len(errors) / TRIALS)
            summary = (
                f"{np.median(errors):<15.2%}{max(errors):.2%}"
                if len(errors) >= MIN_FOR_STATISTICS
                else "too few to summarise"
            )
            print(f"{name}{f'{len(errors)}/{TRIALS}':<11}{summary}")


@dataclass(frozen=True)
class Refusal:
    name: str
    make: Callable[[int], FloatArray]
    reason: str | tuple[str, ...]


def with_times(t: FloatArray) -> Callable[[int], FloatArray]:
    return lambda seed: recording(3.0, t=t, seed=seed)


AT_EDGE = "Strongest response is at the edge"
NOTHING = "No frequency stands out"
REFUSALS = [
    Refusal("lasts 5 s", lambda seed: recording(3.0, seconds=5, seed=seed), "Recording lasts"),
    Refusal("sampled at 20 Hz", lambda s: recording(3.0, rate=20, seed=s), "Sampling rate was"),
    Refusal("stops for 2 s", with_times(T + 2.0 * (T >= 15)), "Recording was interrupted"),
    Refusal(
        "slows from 100 to 80 Hz",
        with_times(np.cumsum(np.repeat([1 / 100, 1 / 80], 1500))),
        "Sampling rate changed",
    ),
    Refusal(
        "10 ms early and late",
        with_times(T + 0.01 * np.sin(2 * np.pi * T)),
        "Samples were unevenly spaced",
    ),
    # The highest peak in pure noise can fall anywhere, including the edge of the band.
    Refusal("noise only", lambda s: recording(3.0, amplitude=0, seed=s), (NOTHING, AT_EDGE)),
    Refusal("tone at 0.75 Hz, the lower limit", lambda s: recording(0.75, seed=s), AT_EDGE),
    Refusal("tone at 25 Hz, the upper limit", lambda s: recording(25.0, seed=s), AT_EDGE),
    Refusal("tone at 35 Hz, above the band", lambda s: recording(35, seed=s), (NOTHING, AT_EDGE)),
]


def evaluate_refusals() -> None:
    print("\nREFUSAL  recordings that cannot support an estimate\n")
    print(f"{'Recording':<36}{'Refused':<11}For the right reason")
    for case in REFUSALS:
        results = {seed: estimate(case.make(seed)) for seed in range(TRIALS)}
        refused = sum(isinstance(got, str) for got in results.values())
        wrong = {
            seed: got
            for seed, got in results.items()
            if not (isinstance(got, str) and got.startswith(case.reason))
        }
        correct = TRIALS - len(wrong)
        print(f"{case.name:<36}{f'{refused}/{TRIALS}':<11}{correct}/{TRIALS}")
        report_failures(case.name, wrong, correct / TRIALS)


@dataclass(frozen=True)
class Behaviour:
    name: str
    make: Callable[[int], FloatArray]
    low_hz: float
    high_hz: float
    may_refuse: bool = False  # refusing is also correct, but a wrong frequency is not


def near(
    name: str, make: Callable[[int], FloatArray], freq: float, *, may_refuse: bool = False
) -> Behaviour:
    return Behaviour(name, make, freq - MAX_ERROR_HZ, freq + MAX_ERROR_HZ, may_refuse)


def drifting(seed: int) -> FloatArray:
    """A tone that rises steadily from 3.0 to 3.1 Hz."""
    samples = mixture(T, [], NOISE, seed)
    samples[:, 1] += 0.05 * np.sin(2 * np.pi * (3.0 * T + 0.1 * T**2 / (2 * T[-1])))
    return samples


def rotated(seed: int, first: int = 0) -> FloatArray:
    """The phone at a random orientation from sample `first` onwards, gravity included."""
    samples = recording(3.0, seed=seed)
    basis, _ = np.linalg.qr(np.random.default_rng([seed, 2]).normal(size=(3, 3)))
    samples[first:, 1:] = samples[first:, 1:] @ basis
    return samples


def with_readings_missing(share: float) -> Callable[[int], FloatArray]:
    def make(seed: int) -> FloatArray:
        keep = np.random.default_rng([seed, 3]).random(len(T)) > share
        return recording(3.0, t=T[keep], seed=seed)

    return make


def with_jitter(seed: int) -> FloatArray:
    jitter = np.random.default_rng([seed, 4]).normal(0, 0.001, len(T))
    return recording(3.0, t=T + np.clip(jitter, -0.004, 0.004), seed=seed)


BEHAVIOURS = [
    near(
        "3 Hz on x, stronger 7 Hz on y, equal noise",
        lambda s: mixture(T, [(3.0, 0.02, X), (7.0, 0.05, Y)], NOISE, s),
        7.0,
    ),
    # The rule prefers the clearest peak, so here the weaker vibration is reported.
    near(
        "3 Hz on x, stronger 7 Hz on y, y noisier",
        lambda s: mixture(T, [(3.0, 0.02, X), (7.0, 0.05, Y)], (0.002, 0.05, 0.01), s),
        3.0,
    ),
    near(
        "3 Hz with weaker 3.5 and 9 Hz, same axis",
        lambda s: mixture(T, [(3.0, 0.05, X), (3.5, 0.04, X), (9.0, 0.03, X)], NOISE, s),
        3.0,
    ),
    # Closer than the 0.125 Hz between bins, so they appear as one peak.
    Behaviour(
        "3.00 and 3.05 Hz, not separable",
        lambda s: mixture(T, [(3.0, 0.05, X), (3.05, 0.05, X)], NOISE, s),
        3.0 - MAX_ERROR_HZ,
        3.05 + MAX_ERROR_HZ,
    ),
    Behaviour("drift from 3.0 to 3.1 Hz", drifting, 3.0, 3.1),
    near("3 Hz, phone at a random orientation", rotated, 3.0),
    near("3 Hz, sampled at 87 Hz", lambda s: recording(3.0, rate=87.0, seed=s), 3.0),
    near("3 Hz, 0.1% of readings missing", with_readings_missing(0.001), 3.0),
    near("3 Hz, 1% of readings missing", with_readings_missing(0.01), 3.0, may_refuse=True),
    # Turning the phone moves gravity between the axes, which hides the vibration.
    near("3 Hz, phone turned halfway", lambda s: rotated(s, 1500), 3.0, may_refuse=True),
    near("3 Hz, 1 ms timing jitter", with_jitter, 3.0),
    # Limitation: sampling at 100 Hz cannot tell 97 Hz from 3 Hz, and nothing reveals it.
    near("LIMIT 97 Hz vibration, reported as 3 Hz", lambda s: recording(97.0, seed=s), 3.0),
]


def evaluate_behaviour() -> None:
    print("\nBEHAVIOUR  what is reported when a recording is not one steady tone\n")
    print(f"{'Recording':<46}{'Expected, Hz':<15}{'As expected':<14}Refused")
    for case in BEHAVIOURS:
        results = {seed: estimate(case.make(seed)) for seed in range(TRIALS)}
        wrong = {
            seed: got
            for seed, got in results.items()
            if (
                not case.may_refuse
                if isinstance(got, str)
                else not case.low_hz <= got <= case.high_hz
            )
        }
        refused = sum(isinstance(got, str) for got in results.values())
        correct = TRIALS - len(wrong)
        expected = f"{case.low_hz:.2f}-{case.high_hz:.2f}"
        print(f"{case.name:<46}{expected:<15}{f'{correct}/{TRIALS}':<14}{refused}/{TRIALS}")
        report_failures(case.name, wrong, correct / TRIALS)


def main() -> int:
    evaluate_accuracy()
    evaluate_refusals()
    evaluate_behaviour()
    print("\nPassed" if not failures else "\nFailed")
    for failure in failures:
        print(f"  {failure}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

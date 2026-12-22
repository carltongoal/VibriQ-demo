"""Numerical behaviour of the frequency estimate, checked against known signals."""

import numpy as np
import pytest

from app.spectral import (
    Consistency,
    FloatArray,
    Peak,
    clearest_peak,
    find_peak,
    measure_consistency,
    measure_sampling,
    welch_psd,
)
from tests.signals import HORIZONTAL, VERTICAL, mixture, recording

SEGMENT_S = 8.0


def estimate(samples: FloatArray) -> Peak:
    rate = measure_sampling(samples[:, 0]).rate_hz
    return clearest_peak(samples[:, 1:], rate, SEGMENT_S, 0.75, 25)


@pytest.mark.parametrize("rate", [50, 60, 100, 200])
def test_rate_from_millisecond_timestamps(rate: int) -> None:
    t = np.round(np.arange(rate * 30) / rate, 3)
    assert measure_sampling(t).rate_hz == pytest.approx(rate, rel=1e-4)


@pytest.mark.parametrize(
    "t", [[0, 1], [0, 1, 0.5, 2], [1, 1, 1, 1], [0, 1, 1, 2], [0, 1, np.nan, 3]]
)
def test_bad_timestamps_raise(t: list[float]) -> None:
    with pytest.raises(ValueError, match=r"[Tt]imestamps"):
        measure_sampling(np.array(t, dtype=float))


def test_gap_is_measured() -> None:
    t = np.arange(3000) / 100
    t[1500:] += 0.4
    assert measure_sampling(t).largest_gap_s == pytest.approx(0.41)


@pytest.mark.parametrize("rate", [50, 100, 200])
@pytest.mark.parametrize("freq", [2.0, 6.5, 12.0])
def test_frequency_does_not_depend_on_rate(rate: int, freq: float) -> None:
    peak = estimate(recording(freq, rate=rate))
    assert peak.frequency_hz == pytest.approx(freq, abs=0.01)


def test_psd_integrates_to_signal_variance() -> None:
    """Parseval: the scaling is a true density."""
    noise = np.random.default_rng(0).normal(0, 0.3, 60_000)
    freqs, psd = welch_psd(noise, 100.0, SEGMENT_S)
    assert psd.sum() * (freqs[1] - freqs[0]) == pytest.approx(0.09, rel=0.03)


@pytest.mark.parametrize("direction", [HORIZONTAL, (0.0, 1.0, 0.0), VERTICAL, (0.6, 0.5, 0.62)])
def test_vibration_is_found_in_any_direction(direction: tuple[float, float, float]) -> None:
    peak = estimate(recording(4.0, direction=direction))
    assert peak.frequency_hz == pytest.approx(4.0, abs=0.005)
    assert peak.peak_to_background_db > 20


def test_the_clearest_peak_is_reported_even_if_another_axis_vibrates_more() -> None:
    t = np.arange(3000) / 100.0
    tones = [(3.0, 0.02, HORIZONTAL), (7.0, 0.05, (0.0, 1.0, 0.0))]
    assert estimate(mixture(t, tones, noise=0.01)).frequency_hz == pytest.approx(7.0, abs=0.01)

    noisy_y = mixture(t, tones, noise=(0.002, 0.05, 0.01))
    peak = estimate(noisy_y)
    assert peak.frequency_hz == pytest.approx(3.0, abs=0.01)
    _, psd = welch_psd(noisy_y[:, 1:], 100, SEGMENT_S)
    assert psd[:, 1].max() > 2 * peak.density  # y holds the larger vibration


def test_vibration_above_the_nyquist_frequency_is_reported_as_its_alias() -> None:
    """A limit of sampling: 97 Hz and 3 Hz give the same samples at 100 Hz."""
    assert estimate(recording(97.0)).frequency_hz == pytest.approx(3.0, abs=0.01)


def test_magnitude_would_double_a_horizontal_frequency() -> None:
    """Why the axes are analysed separately: |g + a| contains a_perpendicular^2 / 2g."""
    samples = recording(4.0, direction=HORIZONTAL, amplitude=0.5, noise=0.0005)
    magnitude = np.linalg.norm(samples[:, 1:], axis=1)
    peak = find_peak(*welch_psd(magnitude, 100.0, SEGMENT_S), 0.75, 25)
    assert peak.frequency_hz == pytest.approx(8.0, abs=0.005)
    assert estimate(samples).frequency_hz == pytest.approx(4.0, abs=0.005)


def test_peak_to_background_is_a_power_ratio() -> None:
    f = np.arange(0, 30, 0.125)
    p = np.ones_like(f)
    p[80] = 100.0
    assert find_peak(f, p, 0.75, 25).peak_to_background_db == pytest.approx(20.0)


def test_peak_to_background_rises_6_db_when_amplitude_doubles() -> None:
    quiet = estimate(recording(5.0, amplitude=0.05))
    loud = estimate(recording(5.0, amplitude=0.10))
    assert loud.peak_to_background_db - quiet.peak_to_background_db == pytest.approx(6.0, abs=0.5)


def test_peak_outside_band_is_marked() -> None:
    f, p = welch_psd(recording(10.2)[:, 1], 100.0, SEGMENT_S)
    assert find_peak(f, p, 0.75, 10).at_band_edge
    wide = find_peak(f, p, 0.75, 25)
    assert not wide.at_band_edge
    assert wide.frequency_hz == pytest.approx(10.2, abs=0.01)


def changing_rate(*parts: tuple[float, float]) -> FloatArray:
    """Timestamps for consecutive (rate, seconds) parts."""
    intervals = np.concatenate([np.full(round(rate * s), 1 / rate) for rate, s in parts])
    return np.concatenate([[0.0], np.cumsum(intervals)])


def consistency(t: FloatArray) -> Consistency:
    return measure_consistency(t, measure_sampling(t).rate_hz, SEGMENT_S)


@pytest.mark.parametrize("rate", [50, 60, 100, 200, 400])
def test_rounded_timestamps_are_consistent(rate: int) -> None:
    result = consistency(np.round(np.arange(rate * 30) / rate, 3))
    assert result.rate_deviation < 1e-3
    assert result.jitter_s < 5e-4


def test_rate_change_is_hidden_by_the_average_but_not_by_segments() -> None:
    t = changing_rate((80, 15), (120, 15))
    assert measure_sampling(t).rate_hz == pytest.approx(100, rel=1e-3)
    assert estimate(recording(5.0, t=t)).frequency_hz == pytest.approx(4.17, abs=0.01)
    assert consistency(t).rate_deviation == pytest.approx(0.2, abs=0.01)


def test_jitter_is_the_rms_timing_error() -> None:
    t = np.arange(3000) / 100 + np.random.default_rng(0).normal(0, 0.001, 3000)
    result = consistency(t)
    assert result.jitter_s == pytest.approx(0.001, rel=0.1)
    assert result.rate_deviation < 1e-3


def test_one_short_gap_does_not_count_as_jitter() -> None:
    t = np.arange(3000) / 100
    t[1500:] += 0.08
    assert consistency(t).jitter_s < 1e-3
    assert consistency(t).rate_deviation < 0.02


def test_frequency_is_resolved_between_the_bins_of_the_spectrum() -> None:
    """The bins are 0.125 Hz apart, so the nearest one can be 0.06 Hz from the true value."""
    for seed, freq in enumerate(np.linspace(1.4, 1.6, 9)):
        peak = estimate(recording(float(freq), seed=seed))
        assert peak.frequency_hz == pytest.approx(freq, abs=0.005)

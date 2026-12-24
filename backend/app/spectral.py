"""Frequency estimation for the public VibriQ implementation.

Uses standard spectral estimation, independently of the proprietary analysis pipeline.

The result is the clearest spectral peak: the one that stands furthest above the background of
its own axis. It is not always the largest vibration, and it is not necessarily a natural
frequency of the structure, since machinery and footfall also produce peaks.
"""

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray
from scipy import signal

FloatArray = NDArray[np.float64]


class UnusableRecordingError(ValueError):
    """The recording is well formed but cannot support a frequency estimate."""


@dataclass(frozen=True)
class Sampling:
    rate_hz: float
    duration_s: float
    largest_gap_s: float


@dataclass(frozen=True)
class Consistency:
    """How far the timestamps depart from the even spacing that a Fourier transform assumes."""

    rate_deviation: float  # largest difference between a segment's rate and the overall rate
    jitter_s: float  # RMS timing error within a typical segment


@dataclass(frozen=True)
class Peak:
    frequency_hz: float
    density: float  # PSD at the peak, (m/s²)²/Hz
    peak_to_background_db: float  # defined in find_peak
    at_band_edge: bool


@dataclass(frozen=True)
class Measurement:
    sampling: Sampling
    peak: Peak


def measure_sampling(t: FloatArray) -> Sampling:
    """Measure the achieved sampling rate from timestamps in seconds.

    Phone timestamps are often rounded to a millisecond. At 60 Hz that makes the
    median interval 17 ms and the inferred rate 2% low, whereas the mean interval
    over the whole recording has an error of at most 1 ms in the total duration.
    """
    if len(t) < 4 or not np.all(np.isfinite(t)):
        raise UnusableRecordingError("Need at least 4 finite timestamps")
    dt = np.diff(t)
    if np.any(dt <= 0):
        raise UnusableRecordingError("Timestamps must increase")
    duration = float(t[-1] - t[0])
    return Sampling((len(t) - 1) / duration, duration, float(dt.max()))


def measure_consistency(t: FloatArray, rate_hz: float, segment_s: float) -> Consistency:
    """Compare the timestamps with even spacing, in the segments that welch_psd uses.

    The spectrum is computed from sample numbers, not from times, so a segment sampled
    2% faster than the average has its frequencies reported 2% low. The average rate alone
    hides this: 80 Hz followed by 120 Hz averages 100 Hz.

    A straight line fitted to each segment's timestamps gives its rate, and the scatter
    about the line gives its jitter. The median jitter is used because Welch's method
    averages the segments, so one short gap does little harm but uneven timing throughout
    the recording does.
    """
    n = _segment_length(len(t), rate_hz, segment_s)
    index = np.arange(n) - (n - 1) / 2
    deviations, jitters = [], []
    for start in range(0, len(t) - n + 1, n - n // 2):
        segment = t[start : start + n] - t[start : start + n].mean()
        interval = (index @ segment) / (index @ index)
        deviations.append(abs(1 / (interval * rate_hz) - 1))
        jitters.append(np.std(segment - interval * index))
    return Consistency(float(max(deviations)), float(np.median(jitters)))


def _segment_length(samples: int, rate_hz: float, segment_s: float) -> int:
    return min(samples, round(segment_s * rate_hz))


def welch_psd(x: FloatArray, rate_hz: float, segment_s: float) -> tuple[FloatArray, FloatArray]:
    """One-sided Welch PSD along the first axis, with Hann windows and 50% overlap.

    Frequency resolution is 1 / segment_s.
    """
    n = _segment_length(len(x), rate_hz, segment_s)
    freqs, psd = signal.welch(
        x, fs=rate_hz, window="hann", nperseg=n, noverlap=n // 2, detrend="constant", axis=0
    )
    return freqs, psd


def find_peak(freqs: FloatArray, psd: FloatArray, low_hz: float, high_hz: float) -> Peak:
    """Find the highest peak of one axis in a band and its peak-to-background ratio in dB.

    The ratio is peak PSD over the median PSD of the rest of the band. Bins within
    the Hann main lobe of the peak are left out of the background. Any other peaks count as
    background, so this is not a signal-to-noise ratio.

    A maximum in the first or last bin is flagged, because the true peak may lie
    outside the range that was searched.
    """
    band = np.flatnonzero((freqs >= low_hz) & (freqs <= high_hz))
    if len(band) < 8:
        raise UnusableRecordingError("Search band contains too few frequency bins")
    k = band[np.argmax(psd[band])]
    background = float(np.median(psd[band[np.abs(band - k) > 2]]))
    ratio_db = 10.0 * np.log10(psd[k] / background) if background > 0 else 0.0
    at_band_edge = bool(k in (band[0], band[-1]))
    offset = 0.0 if at_band_edge else _peak_offset(psd[k - 1 : k + 2])
    frequency = freqs[k] + offset * (freqs[1] - freqs[0])
    return Peak(float(frequency), float(psd[k]), float(ratio_db), at_band_edge)


def _peak_offset(around: FloatArray) -> float:
    """Return where the peak lies between bins, as a fraction of a bin from the middle one.

    Fits a parabola to the logarithm of the three bins around the maximum. A Hann main lobe is
    close to a parabola on that scale, so this resolves changes much smaller than one bin,
    which at the default 0.125 Hz is 8% of a 1.5 Hz building frequency.
    """
    if np.any(around <= 0):
        return 0.0
    left, middle, right = np.log(around)
    curvature = left - 2 * middle + right
    return float(0.5 * (left - right) / curvature) if curvature < 0 else 0.0


def clearest_peak(
    acceleration: FloatArray, rate_hz: float, segment_s: float, low_hz: float, high_hz: float
) -> Peak:
    """Analyse x, y and z separately and return the peak with the highest ratio to its background.

    A weak vibration on a quiet axis can therefore be chosen over a stronger one on a noisy
    axis. Comparing densities instead would favour whichever axis is noisiest.

    Gravity is constant on each axis and is removed with the mean. The magnitude |a| is
    not used, because gravity g dominates it: |g + a| is approximately
    g + a_parallel + a_perpendicular^2 / 2g, so horizontal vibration nearly disappears and
    returns at twice its frequency.
    """
    freqs, psd = welch_psd(acceleration, rate_hz, segment_s)
    peaks = [find_peak(freqs, axis, low_hz, high_hz) for axis in psd.T]
    return max(peaks, key=lambda peak: peak.peak_to_background_db)

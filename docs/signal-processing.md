# Signal processing

How the backend turns a recording into a frequency. The code is in [spectral.py](../backend/app/spectral.py) and [processing.py](../backend/app/processing.py).

It uses standard methods with round-number limits. VibriQ's proprietary methods are maintained separately.

## Method

1. **Measure the sampling rate** from the recorded timestamps: the number of intervals divided by the total duration.
2. **Check the recording** for duration, rate, gaps and even sampling. A recording that fails is rejected with a reason.
3. **Estimate the power spectral density** of each axis with Welch's method: 8 s Hann windows, 50% overlap, mean removed from each segment.
4. **Find the strongest frequency** on each axis between 0.75 Hz and 25 Hz, or 80% of the Nyquist frequency if that is lower.
5. **Refine it** by fitting a parabola to the logarithm of the power in the three bins around the maximum.
6. **Compare it with the background:** `10 log10(peak / median of the rest of the band)`, leaving out the bins within the Hann main lobe.
7. **Report the axis with the clearest peak,** which is the one furthest above its own background. It is rejected if it is in the first or last bin, since the true peak may lie outside the band, or if it stands out by less than 10 dB.

## What the reported frequency means

It is the frequency of the clearest peak. Two other quantities are easily confused with it:

- **The largest vibration.** A weak vibration on a quiet axis can stand further above its background than a strong one on a noisy axis. The weak one is then reported.
- **A natural frequency of the structure.** Machinery and footfall also produce peaks, and the clearest peak may belong to any mode.

The peak-to-background ratio is not a signal-to-noise ratio either. The background is the median of the band, which includes any other vibration.

## Why interpolate the peak?

An 8 s window gives bins 0.125 Hz apart, which is 8% of a 1.5 Hz building frequency. Choosing the nearest bin would hide a change of 2%. A Hann window's main lobe is close to a parabola on a logarithmic scale, so three bins are enough to locate its centre. For noise-free tones between 1.3 Hz and 1.7 Hz, the largest error falls from 0.06 Hz to about 0.005 Hz. Noise adds to this in practice.

## Why check that sampling was even?

Welch's method works from sample numbers and assumes equal spacing in time. If part of a recording was sampled faster than the average, its frequencies are reported too low, by the same proportion. The average rate does not reveal this. A 5 Hz tone sampled at 80 Hz for 15 s and then at 120 Hz for 15 s averages 100 Hz, yet gives a clear peak near 4.17 Hz.

A straight line is fitted to the timestamps in each 8 s segment. Its slope gives that segment's rate, and the scatter about it gives the timing jitter. A recording is rejected if any segment's rate differs too much from the average, or if the jitter in a typical segment is too large. Timestamps that repeat or go backwards are rejected outright.

## Why not the magnitude of the acceleration?

It is a common shortcut, but a phone at rest also measures gravity. With gravity **g** and a small vibration **a**:

```
|g + a| ≈ g + a∥ + a⊥² / 2g
```

Horizontal vibration, a⊥, is squared, which makes it very small and doubles its frequency. Analysing each axis separately avoids this. The tests show it with a 4 Hz horizontal tone, which the magnitude reports as 8 Hz.

## Acceptance limits

| Limit | Value |
|---|---|
| Duration | At least 16 s |
| Sampling rate | At least 50 Hz |
| Longest gap | 0.1 s |
| Rate difference between any 8 s segment and the whole recording | 2% |
| RMS timing jitter in the median segment | 5 ms |
| Peak above background | At least 10 dB |

All are settings in [config.py](../backend/app/config.py), chosen using synthetic signals.

## Known limits

The [evaluation](../backend/scripts/evaluate_estimator.py) covers each of these with synthetic recordings.

| Situation | Result |
|---|---|
| Two vibrations closer than about 0.125 Hz | Reported as one frequency between them |
| Frequency drifts during the recording | One frequency within the range it covered |
| Phone turned during the recording | Usually refused, because gravity moves between the axes. The frequency was correct in every accepted recording. |
| Readings missing at random | 0.1% makes no difference, and 1% is usually refused as uneven sampling |
| Vibration above half the sampling rate | Reported at a false, lower frequency. At 100 Hz, 97 Hz appears as 3 Hz, and nothing in the samples shows it. |

The last one cannot be detected in software. Many phone sensors filter out high frequencies before sampling, but this has not been checked for any particular phone.

# Signal processing

How the backend turns a recording into a frequency. The code is in [spectral.py](../backend/app/spectral.py) and [processing.py](../backend/app/processing.py).

This demonstration uses standard textbook methods with round-number limits. VibriQ's proprietary methods are not included.

## Method

1. **Measure the sampling rate** from the recorded timestamps: the number of intervals divided by the total duration.
2. **Check the recording** for duration, rate, gaps and even sampling. A recording that fails is rejected with a reason.
3. **Estimate the power spectral density** of each axis with Welch's method: 8 s Hann windows, 50% overlap, mean removed from each segment.
4. **Find the strongest frequency** on each axis between 0.75 Hz and 25 Hz, or 80% of the Nyquist frequency if that is lower.
5. **Compare it with the background:** `10 log10(peak / median of the rest of the band)`, leaving out the bins within the Hann main lobe.
6. **Report the axis with the clearest peak.** It is rejected if it is in the first or last bin, since the true peak may lie outside the band, or if it stands out by less than 10 dB.

## Why check that sampling was even?

Welch's method works from sample numbers and assumes equal spacing in time. If part of a recording was sampled faster than the average, its frequencies are reported too low, by the same proportion. The average rate does not reveal this. A 5 Hz tone sampled at 80 Hz for 15 s and then at 120 Hz for 15 s averages 100 Hz, yet gives a clear peak at 4.12 Hz.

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

All are settings in [config.py](../backend/app/config.py), chosen for this demonstration using synthetic signals. The README covers the [limitations](../README.md#limitations) of the results.

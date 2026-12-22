# Signal processing

How the public backend turns a recording into a frequency, and what the result cannot tell you. The code is in [spectral.py](../backend/app/spectral.py) and [processing.py](../backend/app/processing.py).

This is a demonstration that uses standard textbook methods and round-number limits. It does not describe the private application's methods.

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

## Demonstration limits

| Limit | Value |
|---|---|
| Duration | At least 16 s |
| Sampling rate | At least 50 Hz |
| Longest gap | 0.1 s |
| Rate difference between any 8 s segment and the whole recording | 2% |
| RMS timing jitter in the median segment | 5 ms |
| Peak above background | At least 10 dB |

All are settings in [config.py](../backend/app/config.py). They have been checked only against synthetic tones and white noise.

## Limitations

- **A small rate change is still accepted.** A drift within the 2% limit can shift the reported frequency by a similar proportion, which exceeds one frequency bin above about 6 Hz.
- **A spectral peak is not a confirmed natural frequency.** Machinery, footfall and the resonance of whatever the phone rests on also produce peaks. Identifying a structural mode needs repeated measurements, several positions or a reference instrument.
- **Only synthetic signals have been tested.** Real sensor noise is not white, so the 10 dB limit does not give a field false-acceptance rate.
- **The peak-to-background ratio depends on how the phone is placed.** Vibration that falls between two axes is split across them.
- **Resolution is 0.125 Hz.** At 5 Hz one bin is 2.5%. Smaller shifts cannot be resolved from one recording.
- **Phone sensors may be too noisy** for the ambient vibration of a stiff building. No comparison with a reference accelerometer has been made.
- **Vibration above the Nyquist frequency can alias into the band.** The app has no control over the phone's own filtering.
- **Temperature and occupancy also shift natural frequencies.** VibriQ does not record or correct for either.

"""Synthetic recordings with known content."""

import gzip
import json

import numpy as np

from app.spectral import FloatArray

GRAVITY = 9.81
HORIZONTAL = (1.0, 0.0, 0.0)
VERTICAL = (0.0, 0.0, 1.0)


def mixture(
    t: FloatArray,
    tones: list[tuple[float, float, tuple[float, float, float]]],
    noise: float | tuple[float, float, float] = 0.01,
    seed: int = 0,
) -> FloatArray:
    """An (n, 4) recording of a phone lying flat: gravity on z, plus tones and white noise.

    Each tone is (frequency, amplitude, direction). Noise is a standard deviation, for all axes
    or for each one.
    """
    motion = np.zeros((len(t), 3))
    for freq, amplitude, direction in tones:
        motion += np.outer(amplitude * np.sin(2 * np.pi * freq * t), direction)
    motion[:, 2] += GRAVITY
    motion += np.random.default_rng(seed).normal(0, noise, motion.shape)
    return np.column_stack([t, motion])


def recording(
    freq: float,
    *,
    direction: tuple[float, float, float] = HORIZONTAL,
    amplitude: float = 0.05,
    noise: float = 0.01,
    rate: float = 100.0,
    seconds: float = 30.0,
    t: FloatArray | None = None,
    seed: int = 0,
) -> FloatArray:
    """A recording of one tone."""
    if t is None:
        t = np.arange(int(rate * seconds)) / rate
    return mixture(t, [(freq, amplitude, direction)], noise, seed)


def as_dicts(samples: FloatArray) -> list[dict[str, float]]:
    return [dict(zip(("t", "ax", "ay", "az"), row, strict=True)) for row in samples.tolist()]


def as_jsonl_gz(samples: FloatArray) -> bytes:
    return gzip.compress("\n".join(json.dumps(s) for s in as_dicts(samples)).encode())

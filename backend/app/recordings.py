"""Decoding of uploaded recordings.

Every sample must be valid. Dropping bad lines would shorten the apparent sampling
interval and shift the estimated frequencies without any sign of a problem.
"""

import gzip
import io
import zlib

import numpy as np
from pydantic import TypeAdapter, ValidationError

from app.models import Sample
from app.spectral import FloatArray

_samples = TypeAdapter(list[Sample])


class MalformedRecordingError(ValueError):
    """The upload is not a readable recording."""


class RecordingTooLargeError(ValueError):
    """The upload expands, or holds more samples, than the configured limit."""


def decode_jsonl_gz(payload: bytes, max_bytes: int, max_samples: int) -> FloatArray:
    """Decode gzipped JSON lines into an (n, 4) array of t, ax, ay, az."""
    try:
        with gzip.GzipFile(fileobj=io.BytesIO(payload)) as f:
            data = f.read(max_bytes + 1)
    except (OSError, EOFError, zlib.error) as e:
        raise MalformedRecordingError("File is not valid gzip") from e
    if len(data) > max_bytes:
        raise RecordingTooLargeError("Decompressed recording is too large")
    # Repeated short lines compress by a factor of 400, so the count is checked before
    # any line is parsed. Values go straight into the array to avoid holding an object
    # for every sample.
    if not data:
        raise MalformedRecordingError("Recording is empty")
    _check_count(data.count(b"\n"), max_samples)
    lines = data.removesuffix(b"\n").split(b"\n")
    samples = np.empty((len(lines), 4))
    for i, line in enumerate(lines):
        try:
            samples[i] = _values(Sample.model_validate_json(line))
        except ValidationError as e:
            raise MalformedRecordingError(f"Line {i + 1} is not a valid sample") from e
    return samples


def decode_json(payload: bytes, max_samples: int) -> FloatArray:
    """Decode a JSON array of samples into an (n, 4) array of t, ax, ay, az."""
    _check_count(payload.count(b"{"), max_samples)
    try:
        samples = _samples.validate_json(payload)
    except ValidationError as e:
        raise MalformedRecordingError("File is not a JSON array of valid samples") from e
    if not samples:
        raise MalformedRecordingError("Recording is empty")
    return np.array([_values(s) for s in samples])


def _check_count(count: int, max_samples: int) -> None:
    if count > max_samples:
        raise RecordingTooLargeError(f"Recording has more than {max_samples} samples")


def _values(sample: Sample) -> tuple[float, float, float, float]:
    return sample.t, sample.ax, sample.ay, sample.az

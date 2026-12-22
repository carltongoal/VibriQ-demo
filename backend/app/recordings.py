"""Decoding of uploaded recordings.

Every sample must be valid. Dropping bad lines would shorten the apparent sampling
interval and shift the estimated frequencies without any sign of a problem.
"""

import gzip
import io
import zlib

import numpy as np
from pydantic import ValidationError

from app.schemas import Sample
from app.spectral import FloatArray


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
    if data.count(b"\n") > max_samples:
        raise RecordingTooLargeError(f"Recording has more than {max_samples} samples")
    lines = data.removesuffix(b"\n").split(b"\n")
    samples = np.empty((len(lines), 4))
    for i, line in enumerate(lines):
        try:
            samples[i] = _values(Sample.model_validate_json(line))
        except ValidationError as e:
            raise MalformedRecordingError(f"Line {i + 1} is not a valid sample") from e
    return samples


def _values(sample: Sample) -> tuple[float, float, float, float]:
    return sample.t, sample.ax, sample.ay, sample.az

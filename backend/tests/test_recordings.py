import gzip
import json

import numpy as np
import pytest

from app.recordings import (
    MalformedRecordingError,
    RecordingTooLargeError,
    decode_json,
    decode_jsonl_gz,
)
from tests.signals import as_dicts, as_jsonl_gz, recording

GOOD = '{"t": 0.0, "ax": 0.1, "ay": 0.2, "az": 9.8}'


def test_both_formats_decode_to_the_same_array() -> None:
    samples = recording(4.0, seconds=1)
    np.testing.assert_array_equal(decode_jsonl_gz(as_jsonl_gz(samples), 10**6, 100), samples)
    np.testing.assert_array_equal(decode_json(json.dumps(as_dicts(samples)).encode(), 100), samples)


@pytest.mark.parametrize(
    "bad",
    [
        '{"t": 0.01, "ax": 0.1, "ay": 0.2}',
        '{"t": 0.01, "ax": NaN, "ay": 0.2, "az": 9.8}',
        '{"t": 0.01, "ax": "0.1", "ay": 0.2, "az": 9.8}',
        '{"t": 0.01, "ax": 0.1',
        "",
        "not json",
    ],
)
def test_one_bad_line_rejects_the_recording(bad: str) -> None:
    payload = gzip.compress("\n".join([GOOD, bad, GOOD]).encode())
    with pytest.raises(MalformedRecordingError, match="Line 2"):
        decode_jsonl_gz(payload, 10**6, 100)


@pytest.mark.parametrize("payload", [b"", b"not gzip", as_jsonl_gz(recording(4.0))[:-20]])
def test_invalid_or_truncated_gzip_is_malformed(payload: bytes) -> None:
    with pytest.raises(MalformedRecordingError):
        decode_jsonl_gz(payload, 10**7, 10**4)


def test_decompression_stops_at_the_limit() -> None:
    bomb = gzip.compress(b" " * 50_000_000)
    assert len(bomb) < 100_000
    with pytest.raises(RecordingTooLargeError):
        decode_jsonl_gz(bomb, 1_000_000, 100)

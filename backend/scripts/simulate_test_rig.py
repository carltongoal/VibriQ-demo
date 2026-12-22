"""Sign in to a running backend, upload a synthetic recording and print the result.

The password is read from VIBRIQ_PASSWORD or asked for.

Example: python scripts/simulate_test_rig.py --freq 3.5
"""

import argparse
import getpass
import gzip
import json
import os
import sys
import time

import httpx2
import numpy as np

RATE_HZ = 100.0
DURATION_S = 30.0
GRAVITY = 9.81


def synthetic_recording(freq_hz: float, amplitude: float, noise: float, seed: int) -> bytes:
    """Return gzipped JSON lines: a tone on x and gravity on z."""
    rng = np.random.default_rng(seed)
    t = np.arange(int(RATE_HZ * DURATION_S)) / RATE_HZ
    axes = rng.normal(0.0, noise, (len(t), 3))
    axes[:, 0] += amplitude * np.sin(2 * np.pi * freq_hz * t)
    axes[:, 2] += GRAVITY
    lines = (
        json.dumps(dict(zip(("t", "ax", "ay", "az"), (ti, *row), strict=True)))
        for ti, row in zip(t.round(3).tolist(), axes.round(5).tolist(), strict=True)
    )
    return gzip.compress("\n".join(lines).encode())


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://localhost:8000")
    parser.add_argument("--site", default="test-rig")
    parser.add_argument("--email", default="demo@example.com")
    parser.add_argument("--freq", type=float, default=3.5, help="tone in Hz")
    parser.add_argument("--amplitude", type=float, default=0.1, help="m/s², 0 for noise only")
    parser.add_argument("--noise", type=float, default=0.05, help="standard deviation in m/s²")
    parser.add_argument("--seed", type=int, default=0)
    args = parser.parse_args()

    password = os.environ.get("VIBRIQ_PASSWORD") or getpass.getpass(f"Password for {args.email}: ")
    payload = synthetic_recording(args.freq, args.amplitude, args.noise, args.seed)
    with httpx2.Client(base_url=args.url, timeout=30) as client:
        credentials = {"email": args.email, "password": password}
        response = client.post("/api/auth/token", json=credentials)
        if response.is_error:
            sys.exit(f"Sign-in failed: {response.json()['detail']}")
        client.headers["Authorization"] = f"Bearer {response.json()['token']}"

        response = client.post(
            f"/api/sites/{args.site}/recordings",
            files={"file": ("recording.jsonl.gz", payload, "application/gzip")},
        )
        result = response.raise_for_status().json()
        deadline = time.monotonic() + 30
        while result["status"] == "processing" and time.monotonic() < deadline:
            time.sleep(0.25)
            result = client.get(f"/api/results/{result['id']}").raise_for_status().json()
        client.delete("/api/auth/session").raise_for_status()
    print(json.dumps(result, indent=2))
    return 0 if result["status"] == "complete" else 1


if __name__ == "__main__":
    sys.exit(main())

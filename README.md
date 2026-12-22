# VibriQ

VibriQ is a full-stack prototype for vibration monitoring. A Flutter app records a structure's vibration with a phone's accelerometer, a FastAPI backend estimates the dominant frequency, and a React dashboard tracks the results for each site.

A structure's natural frequencies depend on its stiffness and mass, so a lasting shift can point to a change in its condition.

| Dashboard, showing synthetic recordings | Mobile app |
|---|---|
| <img src="docs/images/dashboard.jpg" alt="Dashboard detail page with a peak frequency trend" width="620"> | <img src="docs/images/mobile.png" alt="Mobile app during a recording, rendered by a Flutter test" width="200"> |

## Scope

This repository is a deliberately scoped technical demonstration by the owner of this repository. It shows the complete path from sensor to dashboard: mobile capture, API design, numerical analysis, data storage, a web interface, containers and CI.

VibriQ's proprietary functionality has been intentionally withheld. The signal processing published here is a standard textbook method, and the anomaly scoring interface is generic and has no model.

## Architecture

![System architecture](docs/architecture.svg)

1. The Flutter app records three axes for 30 seconds and uploads them as gzipped JSON lines.
2. The FastAPI backend validates every sample, responds with 202 and analyses the recording in the background.
3. The analysis either produces a frequency or rejects the recording with a reason. The app polls for that outcome.
4. SQLAlchemy stores the result, and the React dashboard displays it through a small Express server that holds the API key.

| Folder | Contents |
|---|---|
| [backend/](backend) | Python 3.13, FastAPI, NumPy, SciPy, SQLAlchemy with SQLite, optional PyTorch |
| [dashboard/](dashboard) | React, strict TypeScript, Vite, Tailwind, Recharts, Express |
| [mobile/](mobile) | Flutter app and [build guide](mobile/README.md) |
| [infra/cloud-run/](infra/cloud-run) | Example Cloud Run deployment with Workload Identity Federation |
| [docs/](docs) | [Signal processing](docs/signal-processing.md) and [development history](docs/development-history.md) |

## Engineering decisions

**Sampling rate is measured, not assumed.** Phones treat the requested rate as a hint. The backend works out the rate from the sensor's own timestamps and checks that it stayed steady, because an error in the rate shifts every frequency by the same proportion.

**Each axis is analysed separately.** The magnitude of the acceleration vector is a common shortcut, but gravity dominates it, which hides horizontal vibration and doubles its frequency. The [signal processing notes](docs/signal-processing.md) explain why.

**Unusable recordings are rejected, not repaired.** Short, interrupted, unevenly sampled or noisy recordings are refused with a reason that both interfaces display.

**Missing information stays visible.** A site is "unassessed" until an alert rule is configured, and a measurement without a model is "unscored". Neither is shown as healthy.

**Keys have separate roles.** The mobile app's key can upload but cannot read the dashboard. The dashboard's key stays on the server and never reaches the browser.

**Retries are idempotent.** The app sends a random id with each recording, so an upload repeated after a timeout is measured once.

**Uploads are bounded.** The backend limits the compressed size, the decompressed size, the number of samples and the number of recordings waiting.

**Model loading is restricted.** The PyTorch interface builds a model from installed Python code and loads its weights in weights-only mode, which accepts tensors and a short list of other types. Weights should still come from a trusted source.

## Getting started

Copy `.env.example` to `.env` and set both keys. The file includes a command that generates them.

### With Docker

```
docker compose up --build
```

The dashboard is at http://localhost:8080 and the API documentation at http://localhost:8000/docs.

### Without Docker

This needs [uv](https://docs.astral.sh/uv/) and Node.js 24.2 or later. Start the backend:

```
cd backend
uv sync
uv run --env-file ../.env uvicorn --factory app.main:create_app
```

In a second terminal, start the dashboard, then open http://localhost:3000:

```
cd dashboard
npm ci
npm run dev
```

### Send a synthetic recording

With the backend running:

```
cd backend
uv run --env-file ../.env scripts/simulate_test_rig.py --freq 3.5
```

The result should show a `peakFreqHz` of 3.5. Add `--amplitude 0` to send noise alone, which is rejected.

## Tests

| Component | Commands |
|---|---|
| Backend | `uv run ruff check .`, `uv run mypy`, `uv run pytest` |
| Dashboard | `npm run lint`, `npm test`, `npm run build` |
| Mobile | `flutter analyze`, `flutter test` |

The backend tests compare estimates with known signals and follow uploads through the API and database. The model tests need `uv sync --extra ml` and are skipped without it.

[CI](.github/workflows/ci.yml) runs these checks, builds both images, sends a recording through the running containers, and scans for secrets and known vulnerabilities.

## Limitations

- **Validation:** the system has been tested with synthetic signals and simulated sensor events, not on a physical phone or against a reference accelerometer. The Cloud Run example has not been deployed.
- **Interpretation:** a spectral peak is not a confirmed natural frequency. Machinery, footfall and the surface under the phone also produce peaks, and temperature and occupancy can shift a real one.
- **Resolution:** frequencies are resolved to 0.125 Hz, and a drift in sampling rate of up to 2% is accepted.
- **Access:** the dashboard has no user login, there is no rate limiting per client, and a key in a mobile app can be extracted. A public deployment would need user sign-in and rate limiting.
- **Scale:** SQLite and in-process background work limit the backend to one instance.

## Authorship

VibriQ was conceived, directed and developed by the owner of this repository. It began in August 2025 as SpanSense and became VibriQ that December. Cursor, an AI-assisted editor, was used during the original development, and Claude assisted with reviewing, correcting, refactoring and testing this public version. See the [development history](docs/development-history.md).

## Licence

Copyright © 2025-2026 the author of VibriQ. All rights reserved. The code is published for review only. See [LICENSE](LICENSE).

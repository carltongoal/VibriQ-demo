# VibriQ

A full-stack technical demonstration: a Flutter app records vibration with a phone's accelerometer, a FastAPI backend estimates its dominant frequency, and a React dashboard tracks the results for each site.

A structure's natural frequencies depend on its stiffness and mass, so a lasting shift can point to a change in condition. That makes vibration a useful subject for an end-to-end system: unreliable sensors, numerical analysis, untrusted uploads and results that must not overstate what was measured.

The signal processing here is a standard textbook method, and the scoring interface is generic. VibriQ's own analysis methods are private and are not described or included.

The project is a prototype. It has been tested on synthetic signals only, and no result has been compared with a reference accelerometer.

| Dashboard, showing synthetic recordings | Mobile app |
|---|---|
| <img src="docs/images/dashboard.jpg" alt="Dashboard detail page with a peak frequency trend" width="620"> | <img src="docs/images/mobile.png" alt="Mobile app during a recording, rendered by a Flutter test" width="200"> |

## Architecture

![System architecture](docs/architecture.svg)

1. The Flutter app records three axes for 30 seconds and uploads them as gzipped JSON lines.
2. The FastAPI backend validates every sample, responds with 202 and analyses the recording in the background.
3. The analysis either produces a frequency or rejects the recording with a reason. The app polls for that outcome.
4. SQLAlchemy stores the result, and the React dashboard displays it through a small Express server that holds the API key.

| Folder | Contents | Status |
|---|---|---|
| [backend/](backend) | Python 3.13, FastAPI, NumPy, SciPy, SQLAlchemy with SQLite | Tested |
| [dashboard/](dashboard) | React, strict TypeScript, Vite, Tailwind, Recharts, Express | Tested |
| [mobile/](mobile) | Flutter app and [build guide](mobile/README.md) | Tested with simulated sensor events, not yet on a phone |
| [compose.yaml](compose.yaml) | Backend and dashboard containers | Tested locally, not yet in CI |
| [infra/cloud-run/](infra/cloud-run) | Cloud Run deployment with Workload Identity Federation | Example, inactive |

## Engineering decisions

**Sampling rate is measured, not assumed.** Phones treat the requested rate as a hint. Assuming 100 Hz when the phone delivers 50 Hz doubles every frequency, so the backend uses the sensor's own timestamps. It also checks that the rate stayed steady, because a recording made at 80 Hz and then 120 Hz averages a normal-looking 100 Hz but gives the wrong frequency.

**Each axis is analysed separately.** The magnitude of the acceleration vector is a common shortcut, but gravity dominates it, which hides horizontal vibration and doubles its frequency. The [method and its limits](docs/signal-processing.md) are documented.

**Unusable recordings are rejected, not repaired.** Dropping bad samples shifts the estimated frequency without warning. Short, interrupted, unevenly sampled or noisy recordings are refused with a reason that both interfaces display.

**Missing information stays visible.** A site is "unassessed" until an alert rule is configured, and a measurement without a model is "unscored". Neither is shown as healthy.

**The upload and dashboard keys are separate.** Anyone can extract a key from a mobile app, so the app's key can upload but cannot read the dashboard. The backend does not start if the two are the same.

**Retries are safe.** The app sends a random id with each recording, so an upload repeated after a timeout is measured once, even if its processing record has since been removed to save space.

**Uploads are treated as hostile.** The upload key can be extracted from the app, so the backend limits the compressed size, the decompressed size, the number of samples and the number of recordings waiting. Every value must be a finite number.

**Model loading is restricted.** The PyTorch scoring interface builds a model from installed Python code and loads its weights in PyTorch's weights-only mode, which accepts tensors and a short list of other types. This reduces the risk of a weights file running code but does not remove it, so weights must still come from a trusted source. A test confirms that a disallowed object is refused.

## Running it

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

The backend tests compare the estimates with known signals and follow uploads through the real API and database. The model tests need `uv sync --extra ml` and are skipped without it. [CI](.github/workflows/ci.yml) runs every check, builds both images, sends a recording through the running containers and scans for secrets and known vulnerabilities.

## Limitations

- **A spectral peak is not a confirmed natural frequency.** Machinery, footfall and the surface under the phone also produce peaks.
- **Frequency resolution is 0.125 Hz**, which is 2.5% at 5 Hz.
- **The dashboard has no user login.** Compose exposes it on localhost only, and the Cloud Run example relies on platform access control.
- **There is no rate limiting per client.** A public deployment needs it at the network edge.
- **SQLite and in-process background work limit the backend to one instance.** The [deployment notes](infra/cloud-run/README.md) cover what would need to change.

The [signal processing notes](docs/signal-processing.md#limitations) cover the measurement limits in more detail.

## History and authorship

I started this project in August 2025 as SpanSense and developed it into VibriQ that December. I used Cursor, an AI-assisted editor, during the original development. In December 2026 I prepared this public version, with assistance from Claude in reviewing, correcting, refactoring and testing the code. The [development history](docs/development-history.md) gives the dates.

## Licence

All rights reserved. The code is published for review only. See [LICENSE](LICENSE).

# VibriQ

VibriQ is a full-stack system for vibration monitoring. A Flutter app records a structure's vibration with a phone's accelerometer, a FastAPI backend estimates the dominant frequency, and a React dashboard tracks the results for each site.

A structure's natural frequencies depend on its stiffness and mass, so a lasting shift can point to a change in its condition.

<img src="docs/images/dashboard.jpg" alt="VibriQ dashboard" width="100%">

*The dashboard set up for the Nancy Rothwell Building at the University of Manchester, with simulated readings.*

## Scope

This repository contains a selected implementation of VibriQ's full-stack architecture, including mobile data acquisition, backend processing, persistent storage, authentication and dashboard visualisation. Proprietary analytical methods, trained models and commercial datasets are maintained separately. The signal processing here uses standard methods, and the PyTorch interface is generic.

## Architecture

![System architecture](docs/architecture.svg)

1. The Flutter app records three axes for 30 seconds and uploads them as gzipped JSON lines.
2. The FastAPI backend checks the user's permission for the site, validates every sample, responds with 202 and analyses the recording in the background.
3. The analysis either produces a frequency or rejects the recording with a reason. The app polls for that outcome.
4. PostgreSQL stores the result, and the React dashboard shows it to the users who have access to the site.

| Folder | Contents |
|---|---|
| [backend/](backend) | Python 3.13, FastAPI, NumPy, SciPy, SQLAlchemy, Alembic, PostgreSQL 18, optional PyTorch |
| [dashboard/](dashboard) | React, strict TypeScript, Vite, hand-built SVG charts, Express |
| [mobile/](mobile) | Flutter app for Android and iOS, and its [build guide](mobile/README.md) |
| [infra/cloud-run/](infra/cloud-run) | Example deployment to Cloud Run and Cloud SQL with Workload Identity Federation |
| [docs/](docs) | [Signal processing](docs/signal-processing.md) and [development history](docs/development-history.md) |

<img src="docs/images/mobile.png" alt="VibriQ mobile app: signing in and recording" width="420">

## Engineering decisions

**Sessions can be revoked.** Signing in issues a random token, and the database keeps only its hash. Signing out therefore takes effect at once, which a self-contained token such as a JWT would not allow. Passwords are hashed with Argon2id, and repeated sign-in attempts are limited for each account.

**Each client stores its session in the safest place it has.** The app keeps its token in the Android Keystore or iOS Keychain. The browser gets a cookie that scripts cannot read, with a separate CSRF token for requests that change something. Neither client contains a key.

**Permissions belong to sites.** Users see only the sites they are members of, and only operators can upload. A site that a user cannot see gives the same response as one that does not exist.

**Sampling rate is measured, not assumed.** Phones treat the requested rate as a hint. The backend works out the rate from the sensor's own timestamps and checks that it stayed steady, because an error in the rate shifts every frequency by the same proportion.

**Each axis is analysed separately.** The magnitude of the acceleration vector is a common shortcut, but gravity dominates it, which hides horizontal vibration and doubles its frequency. The [signal processing notes](docs/signal-processing.md) explain why.

**Unusable recordings are rejected, not repaired.** Short, interrupted, unevenly sampled or noisy recordings are refused with a reason that both interfaces display.

**Retries are idempotent.** The app sends a random id with each recording, so an upload repeated after a timeout is measured once. A unique constraint enforces this even when two copies arrive together.

**Uploads are bounded.** The backend limits the compressed size, the decompressed size, the number of samples and the number of recordings waiting.

## Getting started

Copy `.env.example` to `.env` and set the database password. The file includes a command that generates one.

### With Docker

```
docker compose up --build --detach --wait
docker compose exec backend python -m app.manage demo
```

The second command creates two example sites and the account `demo@example.com`, and asks you to choose its password. Sign in at http://localhost:8080. The API documentation is at http://localhost:8000/docs.

The dashboard also has a demo that needs no account.

### Without Docker

This needs [uv](https://docs.astral.sh/uv/) and Node.js 24.2 or later. PostgreSQL still runs in a container:

```
docker compose up --detach --wait db
cd backend
uv sync
uv run --env-file ../.env alembic upgrade head
uv run --env-file ../.env python -m app.manage demo
uv run --env-file ../.env uvicorn --factory app.main:create_app
```

In a second terminal, start the dashboard, then open http://localhost:3000:

```
cd dashboard
npm ci
npm run dev
```

### Send a synthetic recording

With the backend running, sign in as the demo user and upload a 3.5 Hz signal:

```
cd backend
uv run scripts/simulate_test_rig.py --freq 3.5
```

The result should show a `peakFreqHz` of about 3.5. Add `--amplitude 0` to send noise alone, which is rejected.

### Manage accounts

There is no public registration. `python -m app.manage --help` lists the commands that create users and sites and grant access.

## Tests

| Component | Commands |
|---|---|
| Backend | `uv run ruff check .`, `uv run mypy`, `uv run pytest` |
| Dashboard | `npm run lint`, `npm test`, `npm run build` |
| Mobile | `flutter analyze`, `flutter test` |

The backend tests run on PostgreSQL. Set `VIBRIQ_TEST_DATABASE_URL` to a server where the role may create databases, such as the one that Compose starts. The tests apply the migrations to a temporary database and remove it afterwards. The model tests and type checks need `uv sync --extra ml`.

[CI](.github/workflows/ci.yml) runs these checks, builds the Android app and both images, follows a recording from sign-in to the dashboard, restarts the containers to confirm that the data persists, and scans for secrets and known vulnerabilities.

## Deployment

The [Cloud Run example](infra/cloud-run) covers Cloud SQL, database migrations, Secret Manager and a separate identity for each service.

## Authorship

VibriQ was conceived, directed and developed by the owner of this repository. Cursor and Claude were used as AI-assisted development tools. See the [development history](docs/development-history.md).

## Licence

Copyright © 2025-2026 the author of VibriQ. All rights reserved. The code is published for review only. See [LICENSE](LICENSE).

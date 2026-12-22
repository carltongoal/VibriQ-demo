# VibriQ

VibriQ measures how structures vibrate, using the accelerometer in a phone. A Flutter app records the vibration, a FastAPI backend estimates the frequency of the clearest vibration, and a React dashboard shows engineers how it changes over time.

| Dashboard | Mobile app |
|---|---|
| <img src="docs/images/dashboard.jpg" alt="VibriQ dashboard" width="520"> | <img src="docs/images/mobile.png" alt="VibriQ mobile app: signing in and recording" width="231"> |

*The dashboard's demo: a fictional building with simulated readings.*

## What is public

This repository is a working version of VibriQ that runs from recording to dashboard. The analytical methods, trained models and monitoring data of the private project are kept separately.

| Component | Public implementation | Effect of what is withheld |
|---|---|---|
| Mobile acquisition | Working Flutter app that records and uploads | Uses the public acquisition settings |
| Signal processing | Standard spectral estimation with Welch's method | Results may differ from the private analysis |
| Recording validation | [Documented limits](docs/signal-processing.md#acceptance-limits) chosen for this version | A recording may be accepted here and refused there, or the reverse |
| Machine learning | Typed scoring interface with an optional PyTorch adapter | No score is produced until a compatible model is supplied |
| Monitoring alerts | Example rules that are off until a threshold is set | Private assessment criteria are excluded |
| Dashboard | Working monitoring interface | Shows the output of the public pipeline |
| Data | Simulated examples and recordings that users make | No monitoring data is supplied |
| Infrastructure | Docker Compose and a reference Cloud Run deployment | Private deployment settings are excluded |

## The engineering problem

A structure's natural frequencies depend on its stiffness and mass. If a frequency drifts and stays there, one of the two has probably changed, so tracking it can prompt an inspection before anything is visible.

The changes that matter are small, often a few per cent, and temperature, occupancy and wind cause changes of a similar size. One measurement therefore says little, and engineers need many comparable ones. Permanent sensors provide them but are costly to install. A phone is cheap and already on site, but it was not designed as a measuring instrument, and its errors can look like real changes in the structure.

| Problem | How VibriQ addresses it |
|---|---|
| A phone does not sample at the rate requested, and an error in the rate shifts every frequency by the same proportion | Measures the rate from the sensor's own timestamps and checks that it stayed steady |
| Gravity dominates the total acceleration, which hides horizontal vibration and doubles its frequency | Analyses each axis separately |
| An 8-second window separates frequencies by 0.125 Hz, which is 8% of a 1.5 Hz building frequency | Interpolates the spectral peak, so that changes of a few per cent can be measured |
| A wrong number is worse than no number | Rejects short, interrupted, uneven or noisy recordings and gives the reason |
| Engineers need to check a result before they rely on it | Shows the measured rate, the duration and how far the peak stands above the background for each reading, next to the baseline and 7-day mean |
| "No alert" is easily read as "safe" | States that a status describes the readings and not the structure's condition, and marks a site as unassessed when no rule was applied |
| Connections on site are unreliable | Retries uploads without measuring a recording twice |

### Checking the estimates

An evaluation runs the estimator on 2,900 synthetic recordings with known answers. It measures how close the frequencies are, whether unusable recordings are refused for the right reason, and what is reported when a recording is not one steady tone.

| Synthetic recordings, 1 to 2 Hz | Accepted | Median error | Largest error |
|---|---|---|---|
| Clear signal, 0.05 m/s² | 100 of 100 | 0.08% | 0.18% |
| Faint signal, 0.005 m/s² | 100 of 100 | 0.15% | 1.03% |
| Near the noise limit, 0.002 m/s² | 2 of 100 | Too few to summarise | Too few to summarise |

The noise is 0.01 m/s² on each axis. All 900 unusable recordings, such as those with an interruption or a changing sampling rate, were refused for the right reason. CI repeats the evaluation on every change.

These figures show that the code behaves as its mathematics predicts. The accuracy of a phone on a real structure has not been measured, and would need a reference sensor. The [signal processing notes](docs/signal-processing.md) explain the method and its limits.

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
| [AGENTS.md](AGENTS.md) | Rules and checks for coding agents, with a [skill](.claude/skills/evaluate-estimator/SKILL.md) for evaluating changes to the analysis |
| [docs/](docs) | [Signal processing](docs/signal-processing.md) and [development history](docs/development-history.md) |

## Engineering decisions

**Sessions can be revoked.** Signing in issues a random token, and the database keeps only its hash. Signing out therefore takes effect at once, which a self-contained token such as a JWT would not allow. Passwords are hashed with Argon2id, and repeated sign-in attempts are limited for each account.

**Each client stores its session in the safest place it has.** The app keeps its token in the Android Keystore or iOS Keychain. The browser gets a cookie that scripts cannot read, with a separate CSRF token for requests that change something. Neither client contains a key.

**Permissions belong to sites.** Users see only the sites they are members of, and only operators can upload. A site that a user cannot see gives the same response as one that does not exist.

**Retries are idempotent.** The app sends a random id with each recording, so an upload repeated after a timeout is measured once. A unique constraint enforces this even when two copies arrive together.

**Statistics come from the database.** The dashboard lists the latest 100 readings of a site, but its counts and 7-day means cover every stored reading. A week is the 168 hours up to the request, so the figures do not depend on the viewer's time zone.

**Analysis runs in the backend process.** It takes milliseconds, so a queue and a separate worker would add more to operate than they would solve. The cost is that a recording being analysed when the process stops is lost. It is marked as failed within a few minutes and the app asks for another. This design runs one backend instance.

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

### Local application development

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
| Backend | `uv run ruff check .`, `uv run mypy`, `uv run pytest`, `uv run python -m scripts.evaluate_estimator` |
| Dashboard | `npm run lint`, `npm test`, `npm run build`, and `npm run test:e2e` against a running stack |
| Mobile | `flutter analyze`, `flutter test` |

The backend tests run on PostgreSQL. Set `VIBRIQ_TEST_DATABASE_URL` to a server where the role may create databases, such as the one that Compose starts. The tests apply the migrations to a temporary database and remove it afterwards. The model tests and type checks need `uv sync --extra ml`.

The browser tests sign in as the demo user, whose password they read from `VIBRIQ_PASSWORD`. They expect one 3.5 Hz recording and a site which that user cannot see, as [CI](.github/workflows/ci.yml) sets up. Install their browser with `npx playwright install chromium`.

CI runs these checks, builds the Android app and both images, follows a recording from sign-in to the dashboard, recreates the containers to confirm that the data persists, and scans for secrets and known vulnerabilities.

## Deployment

The [Cloud Run example](infra/cloud-run) covers Cloud SQL, database migrations, Secret Manager and a separate identity for each service.

## Authorship

VibriQ was conceived, directed and developed by the owner of this repository. Cursor and Claude were used as AI-assisted development tools. See the [development history](docs/development-history.md).

## Licence

Copyright © 2025-2026 the author of VibriQ. All rights reserved. The code is published for review only. See [LICENSE](LICENSE).

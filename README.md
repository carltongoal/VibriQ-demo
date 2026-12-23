# VibriQ

VibriQ automates vibration monitoring from phone accelerometer recordings. It checks the signal quality, estimates the dominant frequency and flags changes from a site's baseline for engineering review. The dashboard shows how each reading compares with the previous week.

**[Explore the monitoring workflow](#automated-monitoring-and-machine-learning)** · **[ML integration](#machine-learning-integration)** · **[Check the estimator](#checking-the-estimates)**

| Dashboard | Mobile app |
|---|---|
| <img src="docs/images/dashboard.jpg" alt="VibriQ dashboard" width="520"> | <img src="docs/images/mobile.png" alt="VibriQ mobile app: signing in and recording" width="231"> |

*The dashboard set up for the Nancy Rothwell Building at the University of Manchester, with simulated readings. The screenshot predates the interactive 1% alert example.*

## Automated monitoring and machine learning

An engineer records 30 seconds of vibration in the Flutter app. From there, the FastAPI backend handles quality checks, frequency estimation and any configured alerts. The React dashboard refreshes every five seconds. A rejected recording carries a reason so the engineer can decide whether to repeat it.

- **Baseline alerts.** Open **View demo** and select a frequency alert to inspect the reading on the chart. The simulated site flags changes greater than 1% in either direction. This is an illustrative rule. Live sites need a baseline and a configured `VIBRIQ_FREQUENCY_ALERT_RATIO` to use it.
- **Trend analysis.** The graph and summary use the mean of all accepted readings in the seven days ending at each point, including readings outside the 100 shown. New phone uploads carry the first sensor timestamp in UTC. The upload log uses server receipt time, which also serves as the fallback for older clients.

### Machine learning integration

VibriQ separates **frequency tracking** from **anomaly scoring**. The dashboard demo uses a fixed baseline rule. An optional PyTorch integration lets a deployment score unusual combinations of peak frequency and signal-to-noise ratio (SNR). This repository includes the integration and its tests. Model definitions, trained weights and training data are excluded.

| Stage | What happens |
|---|---|
| [Quality checks](backend/app/processing.py) | A recording must pass the sampling and signal checks before it can be scored. |
| [Scoring interface](backend/app/ml_engine.py) | The backend passes peak frequency in Hz and SNR in dB to an external model in inference mode. It expects one finite score per accepted recording. |
| [Alert logic](backend/app/storage.py) | A score above the configured threshold creates an anomaly alert. A separate rule compares the frequency with the site baseline. |
| [Dashboard](dashboard/src/components/SiteView.tsx) | Engineers can inspect the reading behind an alert. A missing or invalid score appears as unscored, so the measured frequency remains available. |

A deployment supplies a trusted model factory and weights through `VIBRIQ_MODEL_FACTORY` and `VIBRIQ_MODEL_WEIGHTS`. Set `VIBRIQ_ANOMALY_THRESHOLD` to enable score-based alerts. One scorer serves the deployment and receives one reading at a time. The seven-day trend is calculated separately.

The [integration tests](backend/tests/test_uploads.py) use controlled scores to check alert thresholds and failure handling. They establish how the software handles a score. Assessing a model's accuracy would require independent validation on representative recordings.

## The engineering problem

A structure's natural frequencies depend on its stiffness and mass. A persistent shift in a measured peak can prompt investigation. Footfall or machinery can also dominate the signal, so a peak alone cannot establish a natural frequency or diagnose damage.

The changes that matter are small, often a few per cent, and temperature, occupancy and wind cause changes of a similar size. One measurement therefore says little, and engineers need many comparable ones. Permanent sensors provide them but are costly to install. A phone is cheap and already on site, but it was not designed as a measuring instrument, and its errors can look like real changes in the structure.

| Problem | How VibriQ addresses it |
|---|---|
| A phone does not sample at the rate requested, and an error in the rate shifts every frequency by the same proportion | Measures the rate from the sensor's own timestamps and checks that it stayed steady |
| Gravity dominates the total acceleration, which hides horizontal vibration and doubles its frequency | Analyses each axis separately |
| An 8-second window separates frequencies by 0.125 Hz, which is 8% of a 1.5 Hz building frequency | Interpolates the spectral peak, so that changes of a few per cent can be measured |
| A wrong number is worse than no number | Rejects short, interrupted, uneven or noisy recordings and gives the reason |
| Engineers need to check a result before they rely on it | Shows the measured rate, duration and signal-to-noise ratio of each reading, next to the baseline and 7-day mean |
| "No alert" is easily read as "safe" | States that a status describes the readings and not the structure's condition, and marks a site as unassessed when no rule was applied |
| Connections on site are unreliable | Retries uploads without measuring a recording twice |

### Checking the estimates

An evaluation runs the estimator on 1,500 synthetic recordings with known answers. It measures how close the frequencies are, and whether unusable recordings are refused for the right reason.

| Synthetic recordings, 1 to 2 Hz | Accepted | Median error | Largest error |
|---|---|---|---|
| Clear signal, 0.05 m/s² | 100% | 0.08% | 0.18% |
| Faint signal, 0.005 m/s² | 100% | 0.15% | 1.03% |
| Near the noise limit, 0.002 m/s² | 2% | 0.13% | 0.22% |

The noise is 0.01 m/s² on each axis. All 600 recordings with a fault, such as an interruption or a changing sampling rate, were refused for the right reason. CI repeats the evaluation on every change. The [signal processing notes](docs/signal-processing.md) explain the method and its limits.

## Scope

This portfolio version includes the mobile app, backend, database and dashboard. It uses standard signal processing and synthetic examples. The evaluation measures estimator performance on known signals. Accuracy on a physical structure would require comparison with an independent reference instrument.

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
| Backend | `uv run ruff check .`, `uv run mypy`, `uv run pytest`, `uv run python -m scripts.evaluate_estimator` |
| Dashboard | `npm run lint`, `npm test`, `npm run build` |
| Mobile | `flutter analyze`, `flutter test` |

The backend tests run on PostgreSQL. Set `VIBRIQ_TEST_DATABASE_URL` to a server where the role may create databases, such as the one that Compose starts. The tests apply the migrations to a temporary database and remove it afterwards. The scoring interface tests and type checks need `uv sync --extra ml`.

[CI](.github/workflows/ci.yml) runs these checks, builds the Android app and both images, follows a recording from sign-in to the dashboard, restarts the containers to confirm that the data persists, and scans for secrets and known vulnerabilities.

## Deployment

The [Cloud Run example](infra/cloud-run) covers Cloud SQL, database migrations, Secret Manager and a separate identity for each service.

## Authorship

I started VibriQ while studying civil engineering at the University of Manchester. I wanted to find out how much an engineer could learn about vibration using a phone already on site.

I used Cursor, Claude and Codex to assist development. The [agent instructions](AGENTS.md) specify which engineering claims to avoid and the [evaluation workflow](.claude/skills/evaluate-estimator/SKILL.md) checks changes against known signals and faulty recordings. See the [development history](docs/development-history.md).

## Licence

Copyright © 2025-2026 the author of VibriQ. All rights reserved. The code is published for review only. See [LICENSE](LICENSE).

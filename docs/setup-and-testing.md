# Setup and testing

Run the commands from the repository root unless a step changes directory. See the [mobile build guide](../mobile/README.md) to record with a phone.

## Getting started

Copy `.env.example` to `.env` and set the database password. The file includes a command that generates one.

### With Docker

```
docker compose up --build --detach --wait
docker compose exec backend python -m app.manage demo
```

The second command creates two example sites and the account `demo@example.com`, and asks you to choose its password. Sign in at http://localhost:8080. The API documentation is at http://localhost:8000/docs.

For simulated readings, open http://localhost:8080 and select **View demo** without signing in.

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

Run each command from its component directory.

| Component | Commands |
|---|---|
| Backend | `uv run ruff check .`, `uv run mypy`, `uv run pytest`, `uv run python -m scripts.evaluate_estimator` |
| Dashboard | `npm run lint`, `npm test`, `npm run build`, and `npm run test:e2e` against a running stack |
| Mobile | `flutter analyze`, `flutter test` |

The backend tests run on PostgreSQL. Set `VIBRIQ_TEST_DATABASE_URL` to a server where the role may create databases, such as the one that Compose starts. The tests apply the migrations to a temporary database and remove it afterwards. The scoring interface tests and type checks need `uv sync --extra ml`.

The browser tests sign in as the demo user, whose password they read from `VIBRIQ_PASSWORD`. They expect one 3.5 Hz recording and a site which that user cannot see, as CI sets up. Install their browser with `npx playwright install chromium`.

[CI](../.github/workflows/ci.yml) runs these checks, builds the Android app and both images, follows a recording from sign-in to the dashboard, recreates the containers to confirm that the data persists, and scans for secrets and known vulnerabilities.

## Deployment

The [Cloud Run example](../infra/cloud-run/README.md) covers Cloud SQL, database migrations, Secret Manager and a separate identity for each service.

## Optional anomaly scoring

A deployment supplies a trusted model factory and weights through `VIBRIQ_MODEL_FACTORY` and `VIBRIQ_MODEL_WEIGHTS`. Set `VIBRIQ_ANOMALY_THRESHOLD` to enable score-based alerts. One scorer serves the deployment and receives one reading at a time. The seven-day trend is calculated separately.

The [integration tests](../backend/tests/test_uploads.py) use controlled scores to check alert thresholds and failure handling. They establish how the software handles a score. Assessing a model's accuracy would require independent validation on representative recordings.

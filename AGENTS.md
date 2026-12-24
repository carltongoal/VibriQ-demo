# Working on VibriQ

VibriQ estimates how a structure vibrates from phone recordings. An engineer may act on the numbers, so a refused recording is better than a wrong frequency.

## Layout

- `backend/`: FastAPI, NumPy and SciPy, with SQLAlchemy on PostgreSQL. The analysis is in `app/spectral.py` and its limits are in `app/config.py`.
- `dashboard/`: React and TypeScript, served by Express.
- `mobile/`: Flutter app that records and uploads.
- `docs/signal-processing.md`: the method and the reasons for it. Read it before changing the analysis.

## Checks

Run the checks for each part you change, from its directory.

| Part | Commands |
|---|---|
| Backend | `uv run ruff format --check .`, `uv run ruff check .`, `uv run mypy`, `uv run pytest` |
| Analysis | `uv run python -m scripts.evaluate_estimator` from `backend` |
| Dashboard | `npm run format:check`, `npm run lint`, `npm test`, `npm run build` |
| Mobile | `flutter analyze`, `flutter test` |
| Whole stack | `npm run test:e2e` from `dashboard`, against a running Compose stack |

Backend tests need PostgreSQL and `VIBRIQ_TEST_DATABASE_URL`. Type checks need `uv sync --extra ml`. The [setup guide](docs/setup-and-testing.md#tests) explains both.

## Engineering rules

- Take the sampling rate from the timestamps. Never assume the rate that was requested.
- Analyse each axis separately. The magnitude of the acceleration doubles horizontal frequencies.
- Reject a recording that fails a check, and give a reason the user can act on. Do not repair it silently.
- Do not loosen a limit to make a recording or a test pass. Show with the evaluation why the limit is wrong.
- Give every quantity a unit, in its name or its label.

## Claims to avoid

- The reported frequency belongs to the clearest peak. That is not always the largest vibration, and not always a natural frequency.
- The peak-to-background ratio is not a signal-to-noise ratio.
- Demo readings are simulated, and must stay labelled and apart from live data.
- A change in frequency is not proof of damage. Temperature and occupancy also cause changes.
- The absence of an alert does not mean that a structure is safe.
- Synthetic results show that the method works on known signals, not how accurate a phone is on a real building.

## Ask first

Ask before changing an acceptance limit, a database migration that has been released, or anything that would send recordings to another service. Never commit credentials or real recordings.

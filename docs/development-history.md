# Development history

| Period | Milestone |
|---|---|
| August 2025 | Initial SpanSense mobile and Python prototypes |
| September to November 2025 | Continued mobile application development |
| December 2025 | VibriQ full-stack development |
| December 2026 | Public portfolio implementation, refactoring, testing and updated infrastructure |

## Public implementation

The overall architecture and visual design come from the 2025 project. For this repository, the code was restructured into smaller modules with strict type checking, automated tests, locked dependencies and CI.

Authentication, site permissions and PostgreSQL storage were written for this version. The signal processing uses standard methods, and VibriQ's proprietary methods are maintained separately.

## Automation and AI-assisted development

The portfolio version adds capture-time tracking, rolling seven-day statistics and an [optional PyTorch interface](../backend/app/ml_engine.py) for externally supplied anomaly scoring. The [estimator evaluation](../backend/scripts/evaluate_estimator.py) checks signal processing separately from model scoring.

I used Cursor, Claude and Codex to help develop the app, backend and dashboard. I recorded the engineering constraints in [AGENTS.md](../AGENTS.md) so that a coding agent can see which assumptions matter before changing the analysis. For example, the phone requests a sampling rate, but the estimator must calculate the actual rate from the timestamps.

The [evaluation script](../backend/scripts/evaluate_estimator.py) checks frequency estimates against known inputs and checks why the software rejects unusable signals. The [upload tests](../backend/tests/test_uploads.py) cover practical cases such as delayed recordings, duplicate uploads and interrupted processing. The field comparisons in the README relate to the earlier university project.

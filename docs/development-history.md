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

Cursor, Claude and Codex assisted development. The [engineering rules](../AGENTS.md) and automated tests document what changes must preserve.

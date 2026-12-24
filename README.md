# VibriQ

## The engineering problem

**When a building’s vibration frequency shifts, how can an engineer tell whether the change is real?**

Temperature and occupancy can change how a building vibrates. Uneven sampling by a phone can make the frequency appear to shift even when nothing has changed. Engineers need a series of comparable readings and a way to check the quality of each one.

I started VibriQ at the University of Manchester to explore whether engineers could track those changes with a phone they already carry.

## What VibriQ automates

After an engineer records **30 seconds of vibration** on a phone, VibriQ runs three steps automatically.

1. **Quality checks** identify gaps, uneven sampling and noise. VibriQ explains why it rejects a recording.
2. **Frequency analysis** finds the frequency of the clearest vibration and updates the site's seven-day average.
3. **Baseline comparisons** trigger an alert when a reading exceeds the configured tolerance.

| Dashboard | Mobile app |
|---|---|
| <img src="docs/images/dashboard.jpg" alt="VibriQ dashboard" width="520"> | <img src="docs/images/mobile.png" alt="VibriQ mobile app: signing in and recording" width="231"> |

*Simulated readings for the Nancy Rothwell Building, University of Manchester.*

## Getting started

Follow the [local setup guide](docs/setup-and-testing.md), then select **View demo**. Click an alert to see where the frequency moved more than 1% above or below the baseline. The 1% threshold is illustrative. An alert alone cannot establish structural damage.

## What the demo includes

The Flutter app, FastAPI backend, PostgreSQL database and React dashboard show the complete recording workflow. The demo uses rule-based alerts. An optional [PyTorch interface](backend/app/ml_engine.py) lets an external machine learning model score unusual readings. **Proprietary analysis methods, model code, trained weights and training data remain private.** The [scope](docs/scope-and-decisions.md) lists what is public and how that affects the results.

The [automated evaluation](backend/scripts/evaluate_estimator.py) checks 3,000 synthetic recordings with known answers. For clear signals between 1 and 2 Hz the largest error was 0.18%, and VibriQ rejected all 900 unusable recordings for the expected reasons. Accuracy on real structures still needs independent validation.

[System architecture](docs/architecture.svg) · [Scope and engineering decisions](docs/scope-and-decisions.md) · [Signal processing](docs/signal-processing.md) · [Tests](docs/setup-and-testing.md#tests) · [AI-assisted development](docs/development-history.md) · [Licence](LICENSE)

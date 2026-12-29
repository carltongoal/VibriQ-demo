# VibriQ

**VibriQ uses smartphone accelerometer data to track changes in the dominant frequency of structural vibrations.**

[**Watch the VibriQ demo on YouTube**](https://youtu.be/F7EXTjg_ASI)

I developed VibriQ at the University of Manchester to explore whether engineers could monitor structural vibrations more frequently between specialist surveys.

The app records acceleration along three axes for 30 seconds. VibriQ checks the sampling and signal quality, then estimates the dominant frequency from the clearest spectral peak. The dashboard compares each accepted reading with the site baseline and shows how the frequency changes over time.

[Run the demo locally](#getting-started) · [How the analysis works](docs/signal-processing.md) · [System architecture](docs/architecture.svg)

## Why track frequency changes?

A persistent drop in a structure’s natural frequency can indicate a loss of stiffness caused by damage. Temperature and occupancy can also shift natural frequencies, and machinery can dominate a recording. VibriQ flags changes in the measured peak so engineers can decide when to investigate further.

Floor vibration is particularly important in **data centres, laboratories and precision manufacturing facilities**. In a data centre, for example, vibration from chillers or generators can travel through the structure to sensitive equipment such as high-density disk drives. Checking equipment limits also requires measurements of vibration amplitude across the relevant frequency range.

## Field testing

I took **hundreds of recordings across three structures** and compared the frequencies measured by the phone with readings from piezoelectric accelerometers. In early trials, the difference reached about 10%. After I refined the method, the differences fell below 3% in the later trials.

Those figures describe my original university research. This repository uses a separate implementation based on standard signal processing methods. The dashboard illustrates the workflow with example data.

| Dashboard | Mobile app |
|---|---|
| <img src="docs/images/dashboard.jpg" alt="Dashboard showing frequency trends, a site baseline and alerts" width="520"> | <img src="docs/images/mobile.png" alt="Signing in and recording vibration on a phone" width="231"> |

## Getting started

For the dashboard alone, run `npm ci` and `npm run dev -- --mode demo` in `dashboard/`, then open [localhost:3000](http://localhost:3000). This version runs in the browser without an account or backend. For the full recording workflow, follow the [setup guide](docs/setup-and-testing.md).

1. Select an alert to inspect the reading that triggered it.
2. Compare the peak with the baseline and seven-day mean. Change the demo tolerance to see which readings would be flagged.
3. Inspect an example spectrum at the selected frequency. Enter a predicted frequency from a model to compare it with the peak. You’ll need to check that both represent the same mode.
4. Open the recording log to see why an interrupted capture was excluded from the trend.

The demo starts at ±1% to illustrate how alerts work. This setting is independent of the field comparison above. A frequency alert alone cannot establish structural damage.

## Engineering decisions

| Problem | How VibriQ handles it |
|---|---|
| Phone sensors can sample unevenly | Measure the rate from sensor timestamps and check for gaps and changes in timing. |
| Combining all three axes can double the apparent frequency of horizontal motion | Analyse each axis separately and select the clearest spectral peak. |
| A poor recording can distort the trend | Explain why the recording was rejected and keep it out of the average. |
| Uploads can arrive late or out of order | Use the capture time to place each reading in the history. |

## Inside the repository

The [Flutter app](mobile) records motion. The [FastAPI service](backend/app) processes each recording and stores results in PostgreSQL. The [React dashboard](dashboard) shows the trend, individual measurements and alerts.

The demo uses rule-based alerts. An optional [PyTorch interface](backend/app/ml_engine.py) accepts an external scorer.

### What stays private

**VibriQ’s proprietary analysis methods, machine learning model code, trained weights and training data remain private.**

[Estimator evaluation](backend/scripts/evaluate_estimator.py) · [Tests and deployment](docs/setup-and-testing.md#tests) · [Development history and AI tools](docs/development-history.md) · [Licence](LICENSE)

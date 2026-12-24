# Scope and engineering decisions

## What is public

This repository is a working version of VibriQ that runs from recording to dashboard. The analytical methods, trained models and monitoring data of the private project are kept separately.

| Component | Public implementation | Effect of what is withheld |
|---|---|---|
| Mobile acquisition | Working Flutter app that records and uploads | Uses the public acquisition settings |
| Signal processing | Standard spectral estimation with Welch's method | Results may differ from the private analysis |
| Recording validation | [Documented limits](signal-processing.md#acceptance-limits) chosen for this version | A recording may be accepted here and refused there, or the reverse |
| Machine learning | Typed scoring interface with an optional PyTorch adapter | No score is produced until a compatible model is supplied |
| Monitoring alerts | Example rules that are off until a threshold is set | Private assessment criteria are excluded |
| Dashboard | Working monitoring interface | Shows the output of the public pipeline |
| Data | Simulated examples and recordings that users make | No monitoring data is supplied |
| Infrastructure | Docker Compose and a reference Cloud Run deployment | Private deployment settings are excluded |

## Checking the estimates

An evaluation runs the estimator on 3,000 synthetic recordings with known answers. It measures how close the frequencies are, whether unusable recordings are refused for the right reason, and what is reported when a recording is not one steady tone.

| Synthetic recordings, 1 to 2 Hz | Accepted | Median error | Largest error |
|---|---|---|---|
| Clear signal, 0.05 m/s² | 100 of 100 | 0.08% | 0.18% |
| Faint signal, 0.005 m/s² | 100 of 100 | 0.15% | 1.03% |
| Near the noise limit, 0.002 m/s² | 2 of 100 | Too few to summarise | Too few to summarise |

The noise is 0.01 m/s² on each axis. All 900 unusable recordings, such as those with an interruption or a changing sampling rate, were refused for the right reason. CI repeats the evaluation on every change.

These figures show that the code behaves as its mathematics predicts. The accuracy of a phone on a real structure has not been measured, and would need a reference sensor. The [signal processing notes](signal-processing.md) explain the method and its limits.

## Engineering decisions

**Sessions can be revoked.** Signing in issues a random token, and the database keeps only its hash. Signing out therefore takes effect at once, which a self-contained token such as a JWT would not allow. Passwords are hashed with Argon2id, and repeated sign-in attempts are limited for each account.

**Each client stores its session in the safest place it has.** The app keeps its token in the Android Keystore or iOS Keychain. The browser gets a cookie that scripts cannot read, with a separate CSRF token for requests that change something. Neither client contains a key.

**Permissions belong to sites.** Users see only the sites they are members of, and only operators can upload. A site that a user cannot see gives the same response as one that does not exist.

**Retries are idempotent.** The app sends a random id with each recording, so an upload repeated after a timeout is measured once. A unique constraint enforces this even when two copies arrive together.

**Statistics come from the database.** The dashboard lists the latest 100 readings of a site, but its counts and 7-day means cover every stored reading. A week is the 168 hours up to the request, so the figures do not depend on the viewer's time zone.

**Analysis runs in the backend process.** It takes milliseconds, so a queue and a separate worker would add more to operate than they would solve. The cost is that a recording being analysed when the process stops is lost. It is marked as failed within a few minutes and the app asks for another. This design runs one backend instance.

**Uploads are bounded.** The backend limits the compressed size, the decompressed size, the number of samples and the number of recordings waiting.

**Trends use the time of the recording.** The phone sends the time of its first reading, so an upload that arrives late still appears in the right place. A clock up to five minutes ahead is accepted, and a time that must be wrong is refused.

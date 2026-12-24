---
name: evaluate-estimator
description: Measures the accuracy of VibriQ's frequency estimator and checks that it refuses unusable recordings. Use after changing spectral.py, processing.py or the limits in config.py, or when asked how accurate the estimator is.
---

# Evaluate the estimator

1. Run the evaluation before the change, and keep the output:

   ```
   cd backend
   uv run python -m scripts.evaluate_estimator
   ```

2. Make the change and run it again. The recordings are the same each time, so any difference comes from the change.

3. Compare the two outputs:
   - **Accepted** should stay near 100 for clear signals. If accuracy improved because more recordings were refused, say so. Errors are not summarised when fewer than 20 recordings were accepted.
   - **Largest error** matters more than the median, since one wrong reading can start a false investigation.
   - **Weak signals**, at 0.002 m/s², may be refused. Accepting more of them is an improvement only if their errors stay small.
   - **For the right reason** should be 100. A bad recording that is refused for the wrong reason sends the user to fix the wrong thing.
   - **Behaviour** covers competing vibrations, drift, movement and missing readings. The case marked LIMIT records a known weakness, so a change there may be an improvement.

4. If a check fails, it names some seeds. Rebuild that recording with the case's function and the seed, and find out whether the estimator or the expectation is wrong before changing either. Do not raise `MAX_ERROR_HZ` or lower `MIN_SHARE` to make it pass.

5. If the change addresses a fault that the evaluation does not cover, add a case to `REFUSALS` or `BEHAVIOURS`. Take its expected answer from how the recording is made.

Report both sets of figures, what became better or worse, and that the recordings are synthetic. They do not test footfall, machinery, a real structure or the sensor in a real phone.

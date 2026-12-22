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
   - **Largest error** matters more than the median, since one wrong reading can start a false investigation.
   - **Accepted** should stay near 100% for clear signals. If accuracy improved because more recordings were refused, say so.
   - **Weak signals**, at 0.002 m/s², may be refused. Accepting more of them is an improvement only if their errors stay small.
   - **For the right reason** should be 100%. A bad recording that is refused for the wrong reason sends the user to fix the wrong thing.

4. If a result is unexpected, find out whether the estimator or the test recording is wrong before changing either. Do not raise `MAX_ERROR` to make it pass.

5. If the change addresses a fault that the evaluation does not cover, add a recording with that fault to `UNUSABLE`.

Report both sets of figures, what became better or worse, and that the recordings are synthetic. They contain one steady tone with random noise, so they do not test closely spaced modes, footfall, machinery or the sensor in a real phone.

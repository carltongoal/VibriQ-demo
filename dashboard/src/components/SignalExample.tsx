import { useMemo, useState } from 'react';
import { formatChange, formatHz } from '../format';

const RATE = 100;
const SECONDS = 8;
const SIZE = RATE * SECONDS;
const TAU = 2 * Math.PI;

// An illustrative single tone. The dashboard receives summaries, not raw sensor data.
function example(frequency: number) {
  const samples = Array.from({ length: SIZE }, (_, i) => Math.sin((TAU * frequency * i) / RATE));
  const windowed = samples.map((sample, i) => (sample * (1 - Math.cos((TAU * i) / SIZE))) / 2);
  // Evaluate just the displayed band, 0–4 Hz, at 1/8 Hz intervals.
  const power = Array.from({ length: 4 * SECONDS + 1 }, (_, bin) => {
    let real = 0;
    let imaginary = 0;
    windowed.forEach((sample, i) => {
      const angle = (TAU * bin * i) / SIZE;
      real += sample * Math.cos(angle);
      imaginary -= sample * Math.sin(angle);
    });
    return real ** 2 + imaginary ** 2;
  });
  const maximum = Math.max(...power);
  return { samples, spectrum: power.map((value) => value / maximum) };
}

function trace(values: number[], centre: number, scale: number) {
  return values
    .map(
      (value, index) =>
        `${((index * 480) / (values.length - 1)).toFixed(2)},${(centre - scale * value).toFixed(2)}`,
    )
    .join(' ');
}

export function SignalExample({ frequency, baseline }: { frequency: number; baseline: number }) {
  const [prediction, setPrediction] = useState('');
  const reference = Number(prediction);
  const { samples, spectrum } = useMemo(() => example(frequency), [frequency]);
  return (
    <section aria-labelledby="example-title">
      <h2 id="example-title">From motion to frequency</h2>
      <p className="quiet">
        Illustration using a single tone at the selected peak of {formatHz(frequency)} Hz. The
        original waveform and spectrum are unavailable.
      </p>
      <svg
        viewBox="0 0 520 214"
        width="100%"
        role="img"
        aria-label={`Example waveform and relative power spectrum for a ${formatHz(frequency)} Hz tone`}
      >
        <g transform="translate(20 0)" fill="var(--ink-soft)" fontSize="12">
          <text y="18">Normalised acceleration · 8 seconds</text>
          <path d="M0 60H480 M0 182H480" stroke="var(--line-strong)" />
          <polyline
            points={trace(samples, 60, 27)}
            stroke="var(--accent)"
            fill="none"
            strokeWidth="1.5"
          />
          <text y="111">Relative power · 0.125 Hz spacing</text>
          <polyline
            points={trace(spectrum, 182, 60)}
            stroke="var(--accent)"
            fill="none"
            strokeWidth="2"
          />
          <path d={`M${baseline * 120} 120V182`} stroke="var(--mean)" strokeDasharray="4 3" />
          {[0, 1, 2, 3, 4].map((hz) => (
            <text key={hz} x={hz * 120} y="202" textAnchor="middle">
              {hz} Hz
            </text>
          ))}
        </g>
      </svg>
      <p className="quiet">
        The dashed line marks the {formatHz(baseline)} Hz site baseline. The backend averages
        multiple windows and interpolates between bins.
      </p>
      <label className="demo-limit">
        Predicted frequency (Hz)
        <input
          type="number"
          min="0"
          step="any"
          placeholder="Optional"
          value={prediction}
          onChange={(event) => {
            setPrediction(event.target.value);
          }}
        />
      </label>
      <p className="quiet" aria-live="polite">
        {Number.isFinite(reference) &&
        reference > 0 &&
        Number.isFinite((frequency / reference) * 100)
          ? `Selected peak: ${formatChange(frequency, reference)} relative to prediction. Confirm the mode independently before comparing.`
          : 'Enter a positive frequency from a model to compare a single peak. Mode matching is manual.'}
      </p>
    </section>
  );
}

import { useState } from 'react';
import { formatHz, formatShort } from '../format';
import type { ProcessingResult, ResultStatus } from '../types';

const ROWS_SHOWN = 10;

const OUTCOMES: Record<ResultStatus, string> = {
  processing: 'Processing',
  complete: 'Complete',
  rejected: 'Rejected',
  failed: 'Failed',
};

interface RecordingsProps {
  results: ProcessingResult[];
  siteNames?: Map<string, string>;
  selectedId?: string | undefined;
  /** Called for recordings that produced a reading. */
  onSelect?: (id: string) => void;
}

/** The upload log, including recordings that produced no measurement. */
export function Recordings({ results, siteNames, selectedId, onSelect }: RecordingsProps) {
  const [expanded, setExpanded] = useState(false);
  if (results.length === 0) {
    return <p className="quiet">No recent recordings. They appear here once uploaded.</p>;
  }
  return (
    <>
      <table className={siteNames ? 'recordings recordings-fleet' : 'recordings'}>
        <thead>
          <tr>
            {siteNames && <th scope="col">Site</th>}
            <th scope="col">Recorded</th>
            <th scope="col">Outcome</th>
            <th scope="col">Peak, Hz</th>
            <th scope="col">
              Peak/
              <wbr />
              background, dB
            </th>
            <th scope="col">Score</th>
          </tr>
        </thead>
        <tbody>
          {(expanded ? results : results.slice(0, ROWS_SHOWN)).map((result) => {
            const select =
              onSelect && result.status === 'complete'
                ? () => {
                    onSelect(result.id);
                  }
                : undefined;
            const time = formatShort(result.timestamp);
            return (
              <tr
                key={result.id}
                className={result.id === selectedId ? 'selected' : undefined}
                onClick={select}
              >
                {siteNames && <td>{siteNames.get(result.siteId) ?? result.siteId}</td>}
                <td className="time">
                  {select ? (
                    <button type="button" aria-pressed={result.id === selectedId}>
                      {time}
                    </button>
                  ) : (
                    time
                  )}
                </td>
                <td>
                  <span className={`outcome-${result.status}`}>{OUTCOMES[result.status]}</span>
                  {result.detail && <p className="quiet">{result.detail}</p>}
                </td>
                <td>{result.peakFreqHz === null ? '—' : formatHz(result.peakFreqHz)}</td>
                <td>{result.peakToBackgroundDb?.toFixed(1) ?? '—'}</td>
                <td>
                  {result.anomalyScore?.toPrecision(3) ??
                    (result.status === 'complete' ? 'Unscored' : '—')}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {results.length > ROWS_SHOWN && (
        <button
          type="button"
          className="link"
          onClick={() => {
            setExpanded(!expanded);
          }}
        >
          {expanded ? 'Show fewer' : `Show all ${results.length}`}
        </button>
      )}
    </>
  );
}

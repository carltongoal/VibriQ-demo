import type { ProcessingResult, ResultStatus } from '../types';

const ROWS_SHOWN = 20;

const statusColours: Record<ResultStatus, string> = {
  complete: 'bg-emerald-50 text-emerald-700',
  processing: 'bg-purple-50 text-purple-700',
  rejected: 'bg-amber-50 text-amber-700',
  failed: 'bg-red-50 text-red-700',
};

interface RecentUploadsProps {
  results: ProcessingResult[];
  siteNames?: Map<string, string>;
}

/** The upload log, including recordings that produced no measurement. */
export default function RecentUploads({ results, siteNames }: RecentUploadsProps) {
  return (
    <section className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs">
      <h3 className="text-sm font-bold text-slate-800 mb-4 uppercase tracking-wider">
        Recent Uploads
      </h3>
      {results.length === 0 ? (
        <p className="text-sm text-slate-500">No recordings have been uploaded.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500 uppercase tracking-wider">
                {siteNames && <th className="py-2 pr-4">Site</th>}
                <th className="py-2 pr-4">Time</th>
                <th className="py-2 pr-4">Outcome</th>
                <th className="py-2 pr-4 text-right">Peak (Hz)</th>
                <th className="py-2 pr-4 text-right">SNR (dB)</th>
                <th className="py-2 text-right">Score</th>
              </tr>
            </thead>
            <tbody>
              {results.slice(0, ROWS_SHOWN).map((result) => (
                <tr key={result.id} className="border-b border-slate-100 align-top">
                  {siteNames && (
                    <td className="py-2 pr-4 font-medium">
                      {siteNames.get(result.bridgeId) ?? result.bridgeId}
                    </td>
                  )}
                  <td className="py-2 pr-4 whitespace-nowrap">
                    {new Date(result.timestamp).toLocaleString('en-GB')}
                  </td>
                  <td className="py-2 pr-4">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusColours[result.status]}`}
                    >
                      {result.status}
                    </span>
                    {result.detail && (
                      <p className="mt-1 text-xs text-slate-500">{result.detail}</p>
                    )}
                  </td>
                  <td className="py-2 pr-4 text-right font-mono">
                    {result.peakFreqHz?.toFixed(2) ?? '—'}
                  </td>
                  <td className="py-2 pr-4 text-right font-mono">
                    {result.snrDb?.toFixed(1) ?? '—'}
                  </td>
                  <td className="py-2 text-right font-mono">
                    {result.anomalyScore?.toPrecision(3) ??
                      (result.status === 'complete' ? 'Unscored' : '—')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

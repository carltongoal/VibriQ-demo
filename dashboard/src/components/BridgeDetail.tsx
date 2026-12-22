import { Activity, AlertTriangle, ArrowLeft, CheckCircle, MapPin, Waves } from 'lucide-react';
import type { Alert, Bridge, ProcessingResult, TripData } from '../types';
import { AnomalyScoreChart, FrequencyTrendChart } from './Charts';
import RecentUploads from './RecentUploads';
import { statusStyles } from './statusStyles';

interface BridgeDetailProps {
  bridge: Bridge;
  trips: TripData[];
  alerts: Alert[];
  results: ProcessingResult[];
  anomalyThreshold: number | null;
  onBack: () => void;
}

export default function BridgeDetail({
  bridge,
  trips,
  alerts,
  results,
  anomalyThreshold,
  onBack,
}: BridgeDetailProps) {
  const latestTrip = trips.at(-1);
  const avgSnr =
    trips.length > 0 ? trips.reduce((sum, t) => sum + t.snrDb, 0) / trips.length : null;
  const styles = statusStyles[bridge.status];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="flex items-center text-slate-500 hover:text-purple-600 transition-colors font-medium"
        >
          <ArrowLeft className="w-5 h-5 mr-2" />
          Back to Fleet
        </button>
        <div className="flex items-center space-x-3">
          <span
            className={`px-3 py-1 rounded-full text-xs font-bold border shadow-xs ${styles.badge}`}
          >
            {bridge.status}
          </span>
          <span className="text-xs text-slate-400">
            Last update:{' '}
            {bridge.lastUpdate ? new Date(bridge.lastUpdate).toLocaleString('en-GB') : 'none'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-2xl p-8 border border-slate-200 shadow-lg">
            <div className="flex items-start justify-between mb-6">
              <div>
                <h1 className="text-3xl font-bold bg-linear-to-r from-slate-900 to-slate-700 bg-clip-text text-transparent mb-2">
                  {bridge.name}
                </h1>
                <p className="text-slate-600 text-sm flex items-center font-medium">
                  <span className="mr-4 px-2 py-1 bg-slate-100 rounded-md font-mono text-xs">
                    {bridge.id}
                  </span>
                  <span className="flex items-center">
                    <MapPin className="w-4 h-4 mr-1.5 text-purple-400" />
                    {bridge.location}
                  </span>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              <div className="bg-linear-to-br from-purple-50 to-purple-100/30 p-5 rounded-xl border border-purple-200 shadow-xs hover:shadow-md transition-shadow">
                <p className="text-purple-600 text-xs uppercase font-bold mb-2 tracking-wider">
                  Baseline Freq
                </p>
                <p className="text-2xl font-mono text-slate-900 font-bold">
                  {bridge.baselineFreqHz?.toFixed(2) ?? '—'}{' '}
                  <span className="text-sm text-slate-500 font-normal">Hz</span>
                </p>
              </div>
              <div
                className={`p-5 rounded-xl border shadow-xs hover:shadow-md transition-shadow ${styles.tile}`}
              >
                <p className="text-slate-600 text-xs uppercase font-bold mb-2 tracking-wider">
                  Latest Peak
                </p>
                <p className="text-2xl font-mono font-bold text-slate-900">
                  {latestTrip?.peakFreqHz.toFixed(2) ?? '—'}{' '}
                  <span className="text-sm text-slate-500 font-normal">Hz</span>
                </p>
              </div>
              <div className="bg-linear-to-br from-emerald-50 to-emerald-100/30 p-5 rounded-xl border border-emerald-200 shadow-xs hover:shadow-md transition-shadow">
                <p className="text-slate-600 text-xs uppercase font-bold mb-2 tracking-wider">
                  Avg SNR
                </p>
                <p className="text-2xl font-mono font-bold text-emerald-700">
                  {avgSnr?.toFixed(1) ?? '—'}{' '}
                  <span className="text-sm text-slate-500 font-normal">dB</span>
                </p>
              </div>
              <div className="bg-linear-to-br from-slate-50 to-slate-100/30 p-5 rounded-xl border border-slate-200 shadow-xs hover:shadow-md transition-shadow">
                <p className="text-slate-600 text-xs uppercase font-bold mb-2 tracking-wider">
                  Readings
                </p>
                <p className="text-2xl font-mono text-slate-900 font-bold">{trips.length}</p>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-6">
              <h3 className="text-sm font-bold text-slate-800 mb-5 flex items-center uppercase tracking-wider">
                <div className="w-8 h-8 rounded-lg bg-linear-to-br from-purple-500 to-pink-500 flex items-center justify-center mr-3 shadow-xs">
                  <Waves className="w-4 h-4 text-white" />
                </div>
                Peak Frequency Trend
              </h3>
              {trips.length > 0 ? (
                <div className="bg-linear-to-br from-white to-slate-50/50 rounded-xl p-4 border border-slate-200 shadow-xs">
                  <FrequencyTrendChart data={trips} baseline={bridge.baselineFreqHz} />
                </div>
              ) : (
                <div className="h-64 flex flex-col items-center justify-center bg-linear-to-br from-slate-50 to-purple-50/30 rounded-xl border-2 border-dashed border-slate-300">
                  <Waves className="w-12 h-12 text-slate-300 mb-3" />
                  <p className="text-slate-500 text-sm font-medium">No measurements yet</p>
                  <p className="text-slate-400 text-xs mt-1">
                    Record a measurement from your phone to see the trend
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl p-8 border border-slate-200 shadow-lg">
            <h3 className="text-sm font-bold text-slate-800 mb-5 uppercase tracking-wider">
              Anomaly Score
            </h3>
            <AnomalyScoreChart results={results} threshold={anomalyThreshold} />
          </div>

          <RecentUploads results={results} />
        </div>
        <div className="space-y-6">
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-xs">
            <h3 className="font-bold text-slate-900 mb-4 flex items-center">
              <AlertTriangle className="w-4 h-4 mr-2 text-amber-500" />
              Recent Alerts
            </h3>

            {alerts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <CheckCircle className="w-8 h-8 text-emerald-100 mb-2" />
                <p className="text-slate-500 text-sm italic">No alerts.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="p-3 rounded border text-sm bg-amber-50 border-amber-100 text-amber-800"
                  >
                    <div className="flex justify-between items-start mb-1">
                      <span className="font-bold text-xs uppercase opacity-75">
                        {alert.type.replaceAll('_', ' ')}
                      </span>
                      <span className="text-[10px] opacity-60">
                        {new Date(alert.timestamp).toLocaleDateString('en-GB')}
                      </span>
                    </div>
                    <p>{alert.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-xs">
            <h3 className="font-bold text-slate-900 mb-4 flex items-center">
              <Activity className="w-4 h-4 mr-2 text-purple-500" />
              Latest Recording
            </h3>
            {latestTrip ? (
              <ul className="space-y-3 text-sm text-slate-500">
                <li className="flex justify-between border-b border-slate-50 pb-2">
                  <span>Measured rate</span>{' '}
                  <span className="font-medium text-slate-900">
                    {latestTrip.sampleRateHz.toFixed(1)} Hz
                  </span>
                </li>
                <li className="flex justify-between border-b border-slate-50 pb-2">
                  <span>Duration</span>{' '}
                  <span className="font-medium text-slate-900">
                    {latestTrip.durationS.toFixed(1)} s
                  </span>
                </li>
                <li className="flex justify-between">
                  <span>SNR</span>{' '}
                  <span className="font-medium text-slate-900">
                    {latestTrip.snrDb.toFixed(1)} dB
                  </span>
                </li>
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No measurements yet</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

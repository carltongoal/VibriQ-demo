import { lazy, Suspense, useMemo, useState } from 'react';
import { Activity, LayoutGrid } from 'lucide-react';
import Dashboard from './components/Dashboard';
import { createSampleData } from './services/sampleData';
import { useDashboardData } from './services/useDashboardData';

// The charting library is only needed on the detail page.
const BridgeDetail = lazy(() => import('./components/BridgeDetail'));

export default function App() {
  const [selectedBridgeId, setSelectedBridgeId] = useState<string | null>(null);
  const [showSample, setShowSample] = useState(false);
  const live = useDashboardData(!showSample);
  const sample = useMemo(() => (showSample ? createSampleData() : null), [showSample]);

  const data = sample ?? live.data;
  const error = showSample ? null : live.error;
  const currentBridge = data?.bridges.find((b) => b.id === selectedBridgeId);
  const connected = !showSample && live.data !== null && error === null;
  const processingCount = data?.systemStatus.processingCount ?? 0;

  const toggleSample = () => {
    setSelectedBridgeId(null);
    setShowSample((shown) => !shown);
  };

  return (
    <div className="min-h-screen bg-linear-to-br from-slate-50 via-white to-purple-50/20 text-slate-900 flex flex-col md:flex-row font-sans">
      {/* Sidebar Navigation */}
      <aside className="w-full md:w-64 bg-linear-to-b from-white to-slate-50 border-r border-slate-200 shrink-0 flex flex-col h-auto md:min-h-screen shadow-lg z-10">
        <div className="p-6 border-b border-slate-200 bg-linear-to-r from-purple-50 to-transparent">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-linear-to-br from-purple-500 to-pink-500 flex items-center justify-center shadow-md">
              <Activity className="w-6 h-6 text-white" />
            </div>
            <div>
              <span className="text-xl font-bold tracking-tight bg-linear-to-r from-purple-600 to-pink-600 bg-clip-text text-transparent">
                VibriQ
              </span>
              <p className="text-[10px] text-slate-500 mt-0.5 font-mono font-semibold">PROTOTYPE</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-2">
          <button
            onClick={() => {
              setSelectedBridgeId(null);
            }}
            className={`w-full flex items-center space-x-3 px-4 py-3 rounded-xl transition-all duration-200 ${
              !selectedBridgeId
                ? 'bg-linear-to-r from-purple-500 to-pink-500 text-white shadow-md shadow-purple-200 font-semibold'
                : 'text-slate-600 hover:bg-linear-to-r hover:from-purple-50 hover:to-pink-50 hover:text-purple-700 hover:shadow-xs'
            }`}
          >
            <LayoutGrid className="w-5 h-5" />
            <span>Dashboard</span>
          </button>
        </nav>

        <div className="p-4 border-t border-slate-200">
          <div className="bg-linear-to-br from-slate-50 to-white rounded-xl p-4 text-xs text-slate-600 border border-slate-200 shadow-xs">
            <p className="font-bold text-slate-900 mb-3 uppercase tracking-wider text-[10px]">
              System Status
            </p>
            <div className="flex items-center space-x-2.5 mb-2.5">
              <div
                className={`w-2.5 h-2.5 rounded-full shadow-lg ${
                  connected
                    ? 'bg-emerald-500 shadow-emerald-500/50'
                    : 'bg-rose-500 shadow-rose-500/50'
                }`}
              ></div>
              <span className="font-medium">
                API:{' '}
                <span
                  className={`font-semibold ${connected ? 'text-emerald-600' : 'text-rose-600'}`}
                >
                  {showSample ? 'Not used' : connected ? 'Connected' : 'Disconnected'}
                </span>
              </span>
            </div>
            <div className="flex items-center space-x-2.5 mb-2.5">
              <div
                className={`w-2.5 h-2.5 rounded-full ${
                  processingCount > 0 ? 'bg-amber-500 animate-pulse' : 'bg-slate-400'
                }`}
              ></div>
              <span className="font-medium">
                Processor:{' '}
                <span className="font-semibold">
                  {processingCount > 0 ? `${processingCount} in progress` : 'Idle'}
                </span>
              </span>
            </div>
            <div className="flex items-center space-x-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-linear-to-r from-purple-500 to-pink-500 shadow-md"></div>
              <span className="font-medium">
                Anomaly scoring:{' '}
                <span className="font-bold text-purple-600">
                  {data?.systemStatus.scoringEnabled ? 'On' : 'Off'}
                </span>
              </span>
            </div>
          </div>
          <button
            onClick={toggleSample}
            className="mt-3 w-full text-xs font-medium text-slate-500 hover:text-purple-700 underline"
          >
            {showSample ? 'Return to live data' : 'View sample data'}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 p-4 md:p-8 overflow-y-auto max-h-screen">
        <div className="max-w-7xl mx-auto">
          {showSample && (
            <div
              role="status"
              className="sticky top-0 z-20 mb-4 p-4 bg-amber-50 border-2 border-amber-300 rounded-xl shadow-md text-sm text-amber-900 font-bold"
            >
              Sample data. These sites and values are invented and are not measurements.
            </div>
          )}

          {!data && !error && (
            <div
              role="status"
              className="mb-4 p-4 bg-linear-to-r from-purple-50 to-pink-50 border border-purple-200 rounded-xl shadow-xs"
            >
              <div className="flex items-center space-x-3">
                <div className="w-2 h-2 rounded-full bg-purple-500 animate-pulse"></div>
                <p className="text-sm text-purple-700 font-medium">
                  Loading data from the VibriQ backend…
                </p>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 p-5 bg-linear-to-r from-amber-50 to-orange-50 border-2 border-amber-300 rounded-xl shadow-md"
            >
              <p className="text-sm text-amber-900 font-bold">
                Unable to load data from the backend
              </p>
              <p className="text-xs text-amber-800 mt-1 font-medium">{error}</p>
              {data && (
                <p className="text-xs text-amber-700 mt-2">
                  The last data received is shown below. Retrying.
                </p>
              )}
            </div>
          )}

          {data && (
            <div key={currentBridge?.id ?? 'fleet'} className="animate-fade-in">
              {currentBridge ? (
                <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
                  <BridgeDetail
                    bridge={currentBridge}
                    trips={data.trips[currentBridge.id] ?? []}
                    alerts={data.alerts[currentBridge.id] ?? []}
                    results={data.results.filter((r) => r.bridgeId === currentBridge.id)}
                    anomalyThreshold={data.systemStatus.anomalyThreshold}
                    onBack={() => {
                      setSelectedBridgeId(null);
                    }}
                  />
                </Suspense>
              ) : (
                <Dashboard
                  bridges={data.bridges}
                  results={data.results}
                  onSelectBridge={setSelectedBridgeId}
                />
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

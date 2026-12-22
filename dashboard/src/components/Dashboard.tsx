import { Activity, MapPin } from 'lucide-react';
import type { Bridge, ProcessingResult } from '../types';
import RecentUploads from './RecentUploads';
import { statusStyles } from './statusStyles';

interface DashboardProps {
  bridges: Bridge[];
  results: ProcessingResult[];
  onSelectBridge: (id: string) => void;
}

export default function Dashboard({ bridges, results, onSelectBridge }: DashboardProps) {
  return (
    <div className="space-y-6">
      <div className="flex justify-between items-end mb-2">
        <div>
          <h2 className="text-3xl font-bold bg-linear-to-r from-slate-900 to-slate-700 bg-clip-text text-transparent">
            Fleet Overview
          </h2>
          <p className="text-slate-600 mt-2 font-medium">Latest vibration measurements by site</p>
        </div>
        <div className="text-right bg-linear-to-br from-purple-50 to-purple-100/50 px-6 py-4 rounded-2xl border border-purple-200 shadow-xs">
          <p className="text-xs text-purple-600 uppercase tracking-wider font-semibold mb-1">
            Total Assets
          </p>
          <p className="text-4xl font-mono font-bold text-purple-700">{bridges.length}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {bridges.map((bridge) => {
          const styles = statusStyles[bridge.status];
          return (
            <button
              type="button"
              key={bridge.id}
              onClick={() => {
                onSelectBridge(bridge.id);
              }}
              className="group text-left bg-white hover:bg-linear-to-br hover:from-white hover:to-purple-50/30 border border-slate-200 hover:border-purple-300 rounded-2xl p-6 cursor-pointer transition-all duration-300 shadow-xs hover:shadow-xl hover:-translate-y-2 relative overflow-hidden backdrop-blur-xs"
            >
              {/* Status Indicator Bar with gradient */}
              <div
                className={`absolute left-0 top-0 bottom-0 w-1.5 bg-linear-to-b ${styles.bar}`}
              />

              {/* Subtle background pattern */}
              <div className="absolute inset-0 opacity-[0.02] group-hover:opacity-[0.04] transition-opacity">
                <div
                  className="absolute inset-0"
                  style={{
                    backgroundImage:
                      'radial-gradient(circle at 2px 2px, currentColor 1px, transparent 0)',
                    backgroundSize: '24px 24px',
                  }}
                ></div>
              </div>

              <div className="flex justify-between items-start mb-5 pl-3 relative z-10">
                <div className="flex-1">
                  <h3 className="font-bold text-xl text-slate-900 group-hover:text-purple-600 transition-colors mb-1">
                    {bridge.name}
                  </h3>
                  <div className="flex items-center text-xs text-slate-500 mt-1.5">
                    <MapPin className="w-3.5 h-3.5 mr-1.5 text-purple-400" />
                    <span className="font-medium">{bridge.location}</span>
                  </div>
                </div>

                <div
                  className={`px-3 py-1.5 rounded-full text-[10px] font-bold tracking-wider border-2 shadow-xs ${styles.badge}`}
                >
                  {bridge.status}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 pl-3 mt-5 pt-5 border-t border-slate-100 relative z-10">
                <div className="bg-linear-to-br from-purple-50 to-transparent p-3 rounded-lg border border-purple-100/50">
                  <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-2 font-semibold">
                    Baseline Freq
                  </p>
                  <p className="font-mono text-slate-900 font-bold text-lg">
                    {bridge.baselineFreqHz === null ? (
                      <span className="text-sm text-slate-500 font-normal">Not set</span>
                    ) : (
                      <>
                        {bridge.baselineFreqHz.toFixed(2)}{' '}
                        <span className="text-xs text-slate-500 font-normal">Hz</span>
                      </>
                    )}
                  </p>
                </div>
                <div className="bg-linear-to-br from-slate-50 to-transparent p-3 rounded-lg border border-slate-100">
                  <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-2 font-semibold">
                    Last Update
                  </p>
                  <p className="font-mono text-slate-900 text-sm font-bold">
                    {bridge.lastUpdate
                      ? new Date(bridge.lastUpdate).toLocaleDateString('en-GB', {
                          month: 'short',
                          day: 'numeric',
                        })
                      : 'No data'}
                  </p>
                </div>
              </div>

              <div className="absolute -right-8 -bottom-8 opacity-[0.03] group-hover:opacity-[0.08] transition-opacity duration-300">
                <Activity className="w-40 h-40 text-purple-900" />
              </div>
            </button>
          );
        })}
      </div>
      {bridges.length === 0 && <p className="text-slate-500">No sites are configured.</p>}

      <RecentUploads results={results} siteNames={new Map(bridges.map((b) => [b.id, b.name]))} />
    </div>
  );
}

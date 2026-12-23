import React, { useState } from 'react';
import { Camera, Flame } from 'lucide-react';
import { formatTimeShort, getHeatColor } from '../lib/format';

export default function UtilizationHeatmap({ series = [], isAdmin, onCaptureSnapshot }) {
  const [metric, setMetric] = useState('cpu');
  const [hovered, setHovered] = useState(null);
  const [capturing, setCapturing] = useState(false);

  const handleCapture = async () => {
    if (!onCaptureSnapshot) return;
    setCapturing(true);
    try {
      await onCaptureSnapshot();
    } finally {
      setCapturing(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 shadow-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-orange-50 text-orange-600 ring-1 ring-orange-100">
            <Flame className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              Host Utilization Heatmap
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                Bonus
              </span>
            </h3>
            <p className="text-xs text-slate-500">
              Time-series snapshots persisted in MongoDB across all physical hosts
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              onClick={() => setMetric('cpu')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                metric === 'cpu'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              vCPU %
            </button>
            <button
              onClick={() => setMetric('ram')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                metric === 'ram'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              RAM %
            </button>
          </div>

          {isAdmin && onCaptureSnapshot && (
            <button
              onClick={handleCapture}
              disabled={capturing}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <Camera className="w-3.5 h-3.5" />
              {capturing ? 'Saving…' : 'Snapshot'}
            </button>
          )}
        </div>
      </div>

      {series.length === 0 ? (
        <p className="text-xs text-slate-500 py-6 text-center">No utilization samples recorded yet.</p>
      ) : (
        <div className="space-y-2.5 overflow-x-auto pb-1">
          {series.map((host) => (
            <div key={host.hostId} className="flex items-center gap-3 min-w-[460px]">
              <div className="w-24 shrink-0">
                <p className="text-xs font-mono font-semibold text-slate-800">{host.hostId}</p>
                <p className="text-[10px] text-slate-400">
                  {host.status === 'powered_off' ? 'Powered Off' : 'Online'}
                </p>
              </div>
              <div className="flex-1 flex items-center gap-1.5">
                {host.samples.length === 0 ? (
                  <span className="text-xs text-slate-400">Awaiting first sample…</span>
                ) : (
                  host.samples.map((s, idx) => {
                    const val = metric === 'cpu' ? s.cpuPercent : s.ramPercent;
                    const colorClass = getHeatColor(val, s.hostStatus);
                    return (
                      <div
                        key={`${host.hostId}-${idx}`}
                        onMouseEnter={() =>
                          setHovered({ hostId: host.hostId, sample: s, value: val })
                        }
                        onMouseLeave={() => setHovered(null)}
                        className={`h-9 flex-1 min-w-[34px] max-w-[68px] rounded-md border flex items-center justify-center text-[11px] font-mono font-semibold cursor-default transition-transform hover:scale-105 ${colorClass}`}
                        title={`${host.hostId} @ ${formatTimeShort(s.sampledAt)}: ${val}% ${metric.toUpperCase()} (${s.runningVms} VMs)`}
                      >
                        {s.hostStatus === 'powered_off' ? 'OFF' : `${Math.round(val)}%`}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Legend + Hover inspector */}
      <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="font-medium text-slate-600 mr-1">Load:</span>
          <span className="px-1.5 py-0.5 rounded bg-slate-50 border border-slate-200 text-slate-500">0%</span>
          <span className="px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-200 text-emerald-800">&lt;25%</span>
          <span className="px-1.5 py-0.5 rounded bg-sky-100 border border-sky-200 text-sky-800">25-49%</span>
          <span className="px-1.5 py-0.5 rounded bg-amber-200 border border-amber-300 text-amber-900">50-69%</span>
          <span className="px-1.5 py-0.5 rounded bg-orange-300 border border-orange-400 text-orange-950">70-84%</span>
          <span className="px-1.5 py-0.5 rounded bg-rose-500 border border-rose-600 text-white">85%+</span>
        </div>

        <div className="font-mono text-[11px] text-slate-600">
          {hovered ? (
            <span>
              <strong className="text-slate-900">{hovered.hostId}</strong> ·{' '}
              {formatTimeShort(hovered.sample.sampledAt)} · CPU {hovered.sample.cpuPercent}% · RAM{' '}
              {hovered.sample.ramPercent}% ({hovered.sample.runningVms} VM
              {hovered.sample.runningVms === 1 ? '' : 's'})
            </span>
          ) : (
            <span>Hover any cell for exact sample details</span>
          )}
        </div>
      </div>
    </div>
  );
}

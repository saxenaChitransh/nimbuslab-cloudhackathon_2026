import React, { useState } from 'react';
import { Server, Power, Sparkles, Zap, Leaf, Cpu, HardDrive, Users } from 'lucide-react';
import { HostStatusBadge } from '../components/StatusBadge';
import UtilizationHeatmap from '../components/UtilizationHeatmap';
import { useAuth } from '../context/AuthContext';
import { utilBarColor, formatInr } from '../lib/format';

export default function HostsPage({
  hosts = [],
  clusterTotals = {},
  heatmapSeries = [],
  lastConsolidation,
  onConsolidate,
  onToggleHostPower,
  onCaptureSnapshot,
}) {
  const { isAdmin } = useAuth();
  const [busyHost, setBusyHost] = useState(null);
  const [consolidating, setConsolidating] = useState(false);

  const handlePower = async (host) => {
    setBusyHost(host.hostId);
    try {
      await onToggleHostPower(host.hostId, host.status === 'online' ? 'powered_off' : 'online');
    } finally {
      setBusyHost(null);
    }
  };

  const handleConsolidate = async () => {
    setConsolidating(true);
    try {
      await onConsolidate();
    } finally {
      setConsolidating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Action Strip */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Physical Compute Nodes</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Each node has 16 physical cores (1.5× overcommit = 24 vCPU) and 32 GB RAM (1.0× strict,
            never overcommitted).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="px-3.5 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <span className="text-slate-500">Cluster Power Draw: </span>
            <span className="font-mono font-bold text-slate-900">
              {clusterTotals.totalPowerWatts ?? 0} W
            </span>
          </div>

          {isAdmin && (
            <button
              onClick={handleConsolidate}
              disabled={consolidating}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {consolidating ? 'Packing VMs…' : 'Run VM Consolidation'}
            </button>
          )}
        </div>
      </div>

      {/* Latest Consolidation Energy Report */}
      {lastConsolidation && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-emerald-100 text-emerald-700">
              <Leaf className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-emerald-950">Latest Consolidation Report</h4>
              <p className="text-xs text-emerald-800 mt-0.5">{lastConsolidation.message}</p>
            </div>
          </div>
          {lastConsolidation.energy && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center shrink-0">
              <div className="bg-white/90 rounded-lg px-3 py-2 border border-emerald-200">
                <p className="text-[10px] uppercase text-slate-500 font-medium">Watts Saved</p>
                <p className="text-sm font-mono font-bold text-emerald-700">
                  {lastConsolidation.energy.wattsSaved} W
                </p>
              </div>
              <div className="bg-white/90 rounded-lg px-3 py-2 border border-emerald-200">
                <p className="text-[10px] uppercase text-slate-500 font-medium">Daily Energy</p>
                <p className="text-sm font-mono font-bold text-emerald-700">
                  {lastConsolidation.energy.kwhSavedPerDay} kWh
                </p>
              </div>
              <div className="bg-white/90 rounded-lg px-3 py-2 border border-emerald-200">
                <p className="text-[10px] uppercase text-slate-500 font-medium">Est. / Month</p>
                <p className="text-sm font-mono font-bold text-emerald-700">
                  {formatInr(lastConsolidation.energy.estimatedMonthlySavingsInr)}
                </p>
              </div>
              <div className="bg-white/90 rounded-lg px-3 py-2 border border-emerald-200">
                <p className="text-[10px] uppercase text-slate-500 font-medium">CO₂ / Month</p>
                <p className="text-sm font-mono font-bold text-emerald-700">
                  {lastConsolidation.energy.co2SavedKgPerMonth} kg
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Detailed Host Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {hosts.map((host) => (
          <div
            key={host.hostId}
            className="bg-white rounded-xl border border-slate-200/80 shadow-card p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`p-2.5 rounded-xl ${
                    host.status === 'online'
                      ? 'bg-blue-50 text-blue-600 ring-1 ring-blue-100'
                      : 'bg-slate-100 text-slate-400 ring-1 ring-slate-200'
                  }`}
                >
                  <Server className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">{host.name}</h3>
                    <span className="font-mono text-xs text-slate-500">({host.hostId})</span>
                  </div>
                  <p className="text-xs text-slate-500">
                    {host.ipAddress} · Zone {host.zone} · {host.hypervisor}
                  </p>
                </div>
              </div>
              <HostStatusBadge status={host.status} />
            </div>

            {/* Spec Pills */}
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-lg bg-slate-50 border border-slate-100 px-3 py-2">
                <p className="text-[10px] uppercase text-slate-400 font-semibold">Physical CPU</p>
                <p className="font-mono font-bold text-slate-800 mt-0.5">
                  {host.physicalCpuCores} Cores
                </p>
              </div>
              <div className="rounded-lg bg-blue-50/70 border border-blue-100 px-3 py-2">
                <p className="text-[10px] uppercase text-blue-500 font-semibold">
                  Virtual ({host.cpuOvercommitRatio}×)
                </p>
                <p className="font-mono font-bold text-blue-900 mt-0.5">{host.totalVcpu} vCPU</p>
              </div>
              <div className="rounded-lg bg-indigo-50/70 border border-indigo-100 px-3 py-2">
                <p className="text-[10px] uppercase text-indigo-500 font-semibold">RAM (1.0×)</p>
                <p className="font-mono font-bold text-indigo-900 mt-0.5">
                  {host.totalRamGb} GB
                </p>
              </div>
            </div>

            {/* Utilization Progress Bars */}
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-medium text-slate-600 flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5 text-blue-600" /> vCPU Allocation
                  </span>
                  <span className="font-mono text-slate-800">
                    <strong>{host.usedVcpu}</strong> used ·{' '}
                    <span className="text-emerald-700 font-semibold">{host.freeVcpu} free</span>
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${utilBarColor(host.cpuUtilizationPercent)}`}
                    style={{ width: `${Math.min(100, host.cpuUtilizationPercent)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-medium text-slate-600 flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-indigo-600" /> RAM Allocation
                  </span>
                  <span className="font-mono text-slate-800">
                    <strong>{host.usedRamGb} GB</strong> used ·{' '}
                    <span className="text-emerald-700 font-semibold">{host.freeRamGb} GB free</span>
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      host.ramUtilizationPercent >= 85 ? 'bg-rose-500' : 'bg-indigo-600'
                    }`}
                    style={{ width: `${Math.min(100, host.ramUtilizationPercent)}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Footer Metadata + Admin Power Toggle */}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1 font-mono">
                  <Zap className="w-3.5 h-3.5 text-amber-500" />
                  {host.currentPowerWatts} W
                </span>
                <span>
                  {host.runningVms} running · {host.stoppedVms} stopped
                </span>
                {host.activeTenants?.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    <Users className="w-3.5 h-3.5" />
                    {host.activeTenants.join(', ')}
                  </span>
                )}
              </div>

              {isAdmin && (
                <button
                  disabled={busyHost === host.hostId}
                  onClick={() => handlePower(host)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-50 ${
                    host.status === 'online'
                      ? 'border-slate-200 text-slate-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  {host.status === 'online' ? 'Power Off' : 'Power On'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Utilization Heatmap */}
      <UtilizationHeatmap
        series={heatmapSeries}
        isAdmin={isAdmin}
        onCaptureSnapshot={onCaptureSnapshot}
      />
    </div>
  );
}

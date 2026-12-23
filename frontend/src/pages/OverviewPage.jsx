import React, { useState } from 'react';
import {
  Server,
  Monitor,
  Cpu,
  HardDrive,
  ReceiptIndianRupee,
  Zap,
  Sparkles,
  ArrowRight,
  Layers,
  Leaf,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import StatCard from '../components/StatCard';
import { HostStatusBadge, EventTypeBadge } from '../components/StatusBadge';
import UtilizationHeatmap from '../components/UtilizationHeatmap';
import { formatInr, formatDateTime, utilBarColor } from '../lib/format';
import { useAuth } from '../context/AuthContext';

export default function OverviewPage({
  hosts = [],
  clusterTotals = {},
  vms = [],
  events = [],
  heatmapSeries = [],
  billSummary,
  placementPolicy,
  onChangePlacementPolicy,
  onConsolidate,
  onCaptureSnapshot,
  onNavigate,
}) {
  const { isAdmin, config } = useAuth();
  const [consolidating, setConsolidating] = useState(false);
  const [switchingPolicy, setSwitchingPolicy] = useState(false);

  const runningVms = vms.filter((v) => v.status === 'running').length;
  const stoppedVms = vms.filter((v) => v.status === 'stopped').length;
  const tenantUsedVcpu = vms.filter((v) => v.status === 'running').reduce((s, v) => s + v.vcpu, 0);
  const tenantUsedRam = vms.filter((v) => v.status === 'running').reduce((s, v) => s + v.ramGb, 0);

  const chartData = hosts.map((h) => ({
    host: h.hostId,
    'Used vCPU': h.usedVcpu,
    'Free vCPU': h.status === 'online' ? h.freeVcpu : 0,
    'Used RAM (GB)': h.usedRamGb,
    'Free RAM (GB)': h.status === 'online' ? h.freeRamGb : 0,
  }));

  const handlePolicySwitch = async (nextPolicy) => {
    if (nextPolicy === placementPolicy) return;
    setSwitchingPolicy(true);
    try {
      await onChangePlacementPolicy(nextPolicy);
    } finally {
      setSwitchingPolicy(false);
    }
  };

  const handleConsolidateClick = async () => {
    setConsolidating(true);
    try {
      await onConsolidate();
    } finally {
      setConsolidating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Control Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0F172A] via-[#172554] to-[#1E3A8A] text-white p-5 sm:p-6 shadow-card flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-300">
            {isAdmin ? 'Cluster Hypervisor Overview' : 'Tenant Cloud Summary'}
          </p>
          <h2 className="text-xl sm:text-2xl font-bold mt-1 tracking-tight">
            {isAdmin
              ? `${clusterTotals.onlineHosts ?? 0} of ${clusterTotals.totalHosts ?? 4} Physical Hosts Online`
              : `${runningVms} Active Virtual Machine${runningVms === 1 ? '' : 's'}`}
          </h2>
          <p className="text-xs sm:text-sm text-blue-100/80 mt-1">
            {config?.physicalHosts || 4} hosts · {config?.physicalCpuCoresPerHost || 16} physical
            cores ({config?.cpuOvercommitRatio || 1.5}× → {config?.vcpuPerHost || 24} vCPU) ·{' '}
            {config?.ramGbPerHost || 32} GB RAM (no overcommit) · ₹
            {config?.billingRates?.perVcpuHour ?? 3}/vCPU-h &amp; ₹
            {config?.billingRates?.perRamGbHour ?? 0.5}/GB-h
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Placement Policy Toggle */}
            <div className="inline-flex items-center rounded-xl bg-white/10 border border-white/15 p-1">
              <span className="px-2 text-[11px] font-medium text-blue-200 hidden sm:inline-flex items-center gap-1">
                <Layers className="w-3 h-3" /> Policy
              </span>
              {['best-fit', 'first-fit'].map((pol) => (
                <button
                  key={pol}
                  disabled={switchingPolicy}
                  onClick={() => handlePolicySwitch(pol)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    placementPolicy === pol
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-blue-100 hover:bg-white/10'
                  }`}
                >
                  {pol === 'best-fit' ? 'Best-Fit' : 'First-Fit'}
                </button>
              ))}
            </div>

            {/* Consolidation Bonus Button */}
            <button
              onClick={handleConsolidateClick}
              disabled={consolidating}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-950/30 transition-colors disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {consolidating ? 'Consolidating…' : 'Consolidate VMs'}
            </button>
          </div>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Running VMs"
          value={isAdmin ? clusterTotals.runningVms ?? 0 : runningVms}
          subtitle={`${isAdmin ? clusterTotals.stoppedVms ?? 0 : stoppedVms} stopped (resources freed)`}
          icon={Monitor}
          tone="emerald"
        />
        <StatCard
          title={isAdmin ? 'Cluster vCPU Pool' : 'My Allocated vCPU'}
          value={
            isAdmin
              ? `${clusterTotals.usedVcpu ?? 0} / ${clusterTotals.totalVcpu ?? 96}`
              : `${tenantUsedVcpu} vCPU`
          }
          subtitle={
            isAdmin
              ? `${clusterTotals.freeVcpu ?? 0} free · ${clusterTotals.physicalCores ?? 64} physical cores`
              : `Across ${runningVms} running instance(s)`
          }
          icon={Cpu}
          tone="blue"
        />
        <StatCard
          title={isAdmin ? 'Cluster RAM Pool' : 'My Allocated RAM'}
          value={
            isAdmin
              ? `${clusterTotals.usedRamGb ?? 0} / ${clusterTotals.totalRamGb ?? 128} GB`
              : `${tenantUsedRam} GB`
          }
          subtitle={
            isAdmin
              ? `${clusterTotals.freeRamGb ?? 0} GB free · 1.0× strict (no overcommit)`
              : 'Guaranteed physical RAM (no overcommit)'
          }
          icon={HardDrive}
          tone="indigo"
        />
        <StatCard
          title={isAdmin ? 'Total Accrued Bill' : 'My Accrued Bill'}
          value={formatInr(billSummary?.totalAmount ?? 0)}
          subtitle={`From ${billSummary?.totalRunningIntervals ?? 0} logged running interval(s)`}
          icon={ReceiptIndianRupee}
          tone="amber"
        />
      </div>

      {/* 4 Physical Hosts Grid */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">Physical Host Pool (4 Nodes)</h3>
            <p className="text-xs text-slate-500">
              Physical capacity vs. virtual capacity after {config?.cpuOvercommitRatio || 1.5}× CPU
              overcommit
            </p>
          </div>
          <button
            onClick={() => onNavigate('hosts')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
          >
            Manage Hosts <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {hosts.map((host) => (
            <div
              key={host.hostId}
              className={`bg-white rounded-xl border shadow-card p-4 transition-all ${
                host.status === 'powered_off'
                  ? 'border-slate-200 bg-slate-50/70 opacity-85'
                  : 'border-slate-200/80 hover:border-blue-300'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`p-2 rounded-lg ${
                      host.status === 'online'
                        ? 'bg-blue-50 text-blue-600'
                        : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    <Server className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-mono font-bold text-slate-900">{host.hostId}</h4>
                    <p className="text-[11px] text-slate-500">{host.ipAddress}</p>
                  </div>
                </div>
                <HostStatusBadge status={host.status} />
              </div>

              {/* Capacity Bars */}
              <div className="mt-4 space-y-3">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-500">
                      vCPU <span className="text-[10px]">({host.physicalCpuCores}c phys)</span>
                    </span>
                    <span className="font-mono font-semibold text-slate-800">
                      {host.usedVcpu}/{host.totalVcpu}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${utilBarColor(host.cpuUtilizationPercent)}`}
                      style={{ width: `${Math.min(100, host.cpuUtilizationPercent)}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {host.freeVcpu} vCPU free ({host.cpuUtilizationPercent}%)
                  </p>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-500">
                      RAM <span className="text-[10px]">(1.0× strict)</span>
                    </span>
                    <span className="font-mono font-semibold text-slate-800">
                      {host.usedRamGb}/{host.totalRamGb} GB
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        host.ramUtilizationPercent >= 85 ? 'bg-rose-500' : 'bg-indigo-600'
                      }`}
                      style={{ width: `${Math.min(100, host.ramUtilizationPercent)}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {host.freeRamGb} GB free ({host.ramUtilizationPercent}%)
                  </p>
                </div>
              </div>

              {/* Footer Stats */}
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>
                  <strong className="text-slate-800">{host.runningVms}</strong> run ·{' '}
                  <strong className="text-slate-800">{host.stoppedVms}</strong> stop
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-slate-600">
                  {host.status === 'powered_off' ? (
                    <>
                      <Leaf className="w-3 h-3 text-emerald-600" /> 0 W
                    </>
                  ) : (
                    <>
                      <Zap className="w-3 h-3 text-amber-500" /> {host.currentPowerWatts} W
                    </>
                  )}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Charts & Recent Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 bg-white rounded-xl border border-slate-200/80 shadow-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Used vs. Free Resource Capacity</h3>
              <p className="text-xs text-slate-500">Live allocation across the 4 simulated hosts</p>
            </div>
            <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
              Total Power: {clusterTotals.totalPowerWatts ?? 0} W
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} barGap={6}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="host" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Used vCPU" stackId="cpu" fill="#2563EB" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Free vCPU" stackId="cpu" fill="#DBEAFE" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Used RAM (GB)" stackId="ram" fill="#4F46E5" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Free RAM (GB)" stackId="ram" fill="#E0E7FF" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Recent Event Stream */}
        <div className="xl:col-span-5 bg-white rounded-xl border border-slate-200/80 shadow-card p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Recent Events</h3>
              <p className="text-xs text-slate-500">Live audit stream from MongoDB EventLog</p>
            </div>
            <button
              onClick={() => onNavigate('events')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              View All
            </button>
          </div>

          <div className="space-y-2.5 flex-1 overflow-y-auto max-h-64 pr-1">
            {events.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">No events logged yet.</p>
            ) : (
              events.slice(0, 6).map((ev) => (
                <div
                  key={ev.id}
                  className="p-2.5 rounded-lg border border-slate-100 bg-slate-50/60 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <EventTypeBadge type={ev.eventType} />
                    <span className="text-[10px] font-mono text-slate-400 whitespace-nowrap">
                      {formatDateTime(ev.timestamp)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 leading-snug">{ev.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Host Utilization Heatmap (Bonus) */}
      <UtilizationHeatmap
        series={heatmapSeries}
        isAdmin={isAdmin}
        onCaptureSnapshot={onCaptureSnapshot}
      />
    </div>
  );
}

import React, { useState, useEffect, useCallback } from 'react';
import {
  ReceiptIndianRupee,
  ChevronDown,
  ChevronRight,
  Clock,
  Info,
  Cpu,
  HardDrive,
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
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { VmStatusBadge } from '../components/StatusBadge';
import StatCard from '../components/StatCard';
import { formatInr, formatDuration, formatDateTime } from '../lib/format';

export default function BillingPage({ tenants = [], initialTenantId = null, refreshKey = 0 }) {
  const { user, isAdmin } = useAuth();
  const [selectedTenantId, setSelectedTenantId] = useState(
    initialTenantId || (isAdmin ? 'all' : 'me')
  );
  const [billData, setBillData] = useState(null);
  const [summaryData, setSummaryData] = useState(null);
  const [expandedVm, setExpandedVm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (initialTenantId) {
      setSelectedTenantId(initialTenantId);
    }
  }, [initialTenantId]);

  const loadBilling = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (isAdmin && selectedTenantId === 'all') {
        const res = await apiRequest('/api/billing/summary');
        setSummaryData(res);
        setBillData(null);
      } else {
        const target = isAdmin ? selectedTenantId : user?.id || 'me';
        const res = await apiRequest(`/api/tenants/${target}/bill`);
        setBillData(res);
        setSummaryData(null);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, selectedTenantId, user]);

  useEffect(() => {
    loadBilling();
  }, [loadBilling, refreshKey]);

  const activeSummary = summaryData || billData?.summary || {};
  const rates = summaryData?.rates || billData?.rates || { perVcpuHour: 3, perRamGbHour: 0.5 };

  return (
    <div className="space-y-6">
      {/* Methodology Banner */}
      <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <div className="text-xs text-blue-900">
            <p className="font-bold">Strict Event-Based Metering &amp; Billing</p>
            <p className="mt-0.5 text-blue-800">
              Every invoice is computed exclusively from <strong>Running intervals</strong> in the
              MongoDB <code className="font-mono bg-blue-100/80 px-1 rounded">EventLog</code>{' '}
              (start/stop/terminate timestamps) — never from VM creation time. Stopped and
              terminated periods bill ₹0.00. Rates: <strong>₹{rates.perVcpuHour}/vCPU-hr</strong>{' '}
              and <strong>₹{rates.perRamGbHour}/GB-hr</strong>.
            </p>
          </div>
        </div>

        {isAdmin && (
          <select
            value={selectedTenantId}
            onChange={(e) => setSelectedTenantId(e.target.value)}
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-blue-200 bg-white text-slate-800 shrink-0"
          >
            <option value="all">All Tenants (Summary)</option>
            {tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.email})
              </option>
            ))}
          </select>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Total Bill (INR)"
          value={loading ? '…' : formatInr(activeSummary.totalAmount)}
          subtitle="Simulated charge — no real money"
          icon={ReceiptIndianRupee}
          tone="amber"
        />
        <StatCard
          title="vCPU Compute Cost"
          value={loading ? '…' : formatInr(activeSummary.totalVcpuCost)}
          subtitle={`${(activeSummary.totalVcpuHours ?? 0).toFixed(3)} vCPU-hours`}
          icon={Cpu}
          tone="blue"
        />
        <StatCard
          title="RAM Memory Cost"
          value={loading ? '…' : formatInr(activeSummary.totalRamCost)}
          subtitle={`${(activeSummary.totalRamGbHours ?? 0).toFixed(3)} GB-hours`}
          icon={HardDrive}
          tone="indigo"
        />
        <StatCard
          title="Running Intervals"
          value={loading ? '…' : activeSummary.totalRunningIntervals ?? 0}
          subtitle={`${formatDuration(activeSummary.totalRunningSeconds ?? 0)} total active runtime`}
          icon={Clock}
          tone="emerald"
        />
      </div>

      {/* Admin All-Tenants Revenue View */}
      {isAdmin && selectedTenantId === 'all' && summaryData && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-6 bg-white rounded-xl border border-slate-200/80 shadow-card p-5">
            <h3 className="text-sm font-bold text-slate-900 mb-1">Revenue by Tenant</h3>
            <p className="text-xs text-slate-500 mb-4">vCPU vs. RAM cost breakdown (INR)</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summaryData.byTenant}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="tenantName" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(val) => formatInr(val)} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="totalVcpuCost" name="vCPU Cost (₹)" stackId="a" fill="#2563EB" />
                  <Bar
                    dataKey="totalRamCost"
                    name="RAM Cost (₹)"
                    stackId="a"
                    fill="#6366F1"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="xl:col-span-6 bg-white rounded-xl border border-slate-200/80 shadow-card overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">Tenant Billing Ledger</h3>
              <p className="text-xs text-slate-500">Click any tenant to inspect VM intervals</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                    <th className="px-4 py-2.5">Tenant</th>
                    <th className="px-4 py-2.5">Runtime</th>
                    <th className="px-4 py-2.5 text-right">vCPU</th>
                    <th className="px-4 py-2.5 text-right">RAM</th>
                    <th className="px-4 py-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summaryData.byTenant.map((t) => (
                    <tr
                      key={t.tenantId}
                      onClick={() => setSelectedTenantId(t.tenantId)}
                      className="hover:bg-blue-50/50 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{t.tenantName}</p>
                        <p className="text-[11px] text-slate-400">{t.organization}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        {formatDuration(t.totalRunningSeconds)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-700">
                        {formatInr(t.totalVcpuCost)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-700">
                        {formatInr(t.totalRamCost)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                        {formatInr(t.totalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Per-VM Event Interval Breakdown */}
      {billData && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Itemized Invoice — {billData.tenant?.name}
              </h3>
              <p className="text-xs text-slate-500">
                Expand any VM row to audit exact start/stop EventLog intervals
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-500">
              As of {formatDateTime(billData.asOf)}
            </span>
          </div>

          {billData.vms.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">
              No billable Running periods recorded for this tenant yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[740px] text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                    <th className="px-4 py-3 w-8" />
                    <th className="px-4 py-3">VM Instance</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Resources</th>
                    <th className="px-4 py-3">Active Time</th>
                    <th className="px-4 py-3 text-right">vCPU Cost</th>
                    <th className="px-4 py-3 text-right">RAM Cost</th>
                    <th className="px-4 py-3 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {billData.vms.map((vm) => {
                    const isOpen = expandedVm === vm.vmId;
                    return (
                      <React.Fragment key={vm.vmId}>
                        <tr
                          onClick={() => setExpandedVm(isOpen ? null : vm.vmId)}
                          className="hover:bg-slate-50 cursor-pointer"
                        >
                          <td className="px-4 py-3 text-slate-400">
                            {isOpen ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-mono font-bold text-slate-900">{vm.vmName}</p>
                            <p className="text-[11px] text-slate-400">
                              {vm.runningPeriodCount} interval(s) · {vm.hostId}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <VmStatusBadge status={vm.status} />
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-700">
                            {vm.vcpu} vCPU · {vm.ramGb} GB
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-700">
                            {formatDuration(vm.totalRunningSeconds)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-700">
                            {formatInr(vm.vcpuCost)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-700">
                            {formatInr(vm.ramCost)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                            {formatInr(vm.totalCost)}
                          </td>
                        </tr>

                        {isOpen && (
                          <tr className="bg-slate-50/90">
                            <td colSpan={8} className="px-8 py-4">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                                EventLog Running Periods ({vm.intervals.length})
                              </p>
                              <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                                <table className="w-full text-[11px]">
                                  <thead className="bg-slate-100 text-slate-600">
                                    <tr>
                                      <th className="px-3 py-2 text-left">Start Event</th>
                                      <th className="px-3 py-2 text-left">Stop Event</th>
                                      <th className="px-3 py-2 text-right">Duration</th>
                                      <th className="px-3 py-2 text-right">vCPU Cost</th>
                                      <th className="px-3 py-2 text-right">RAM Cost</th>
                                      <th className="px-3 py-2 text-right">Period Total</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 font-mono">
                                    {vm.intervals.map((iv, idx) => (
                                      <tr key={idx}>
                                        <td className="px-3 py-2">
                                          <span className="text-emerald-700 font-semibold">
                                            {iv.startEvent}
                                          </span>{' '}
                                          · {formatDateTime(iv.startAt)}
                                        </td>
                                        <td className="px-3 py-2">
                                          {iv.isActive ? (
                                            <span className="text-blue-600 font-semibold">
                                              STILL_RUNNING (live)
                                            </span>
                                          ) : (
                                            <>
                                              <span className="text-amber-700 font-semibold">
                                                {iv.stopEvent}
                                              </span>{' '}
                                              · {formatDateTime(iv.stopAt)}
                                            </>
                                          )}
                                        </td>
                                        <td className="px-3 py-2 text-right">
                                          {formatDuration(iv.durationSeconds)}
                                        </td>
                                        <td className="px-3 py-2 text-right">
                                          {formatInr(iv.vcpuCost)}
                                        </td>
                                        <td className="px-3 py-2 text-right">
                                          {formatInr(iv.ramCost)}
                                        </td>
                                        <td className="px-3 py-2 text-right font-bold text-slate-900">
                                          {formatInr(iv.totalCost)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

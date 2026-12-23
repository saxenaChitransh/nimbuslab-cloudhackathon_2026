import React, { useState, useMemo } from 'react';
import {
  Search,
  Play,
  Square,
  Trash2,
  ArrowRightLeft,
  Plus,
  Monitor,
  Server,
} from 'lucide-react';
import { VmStatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { formatDateTime } from '../lib/format';

export default function VmsPage({
  vms = [],
  hosts = [],
  onOpenCreateVm,
  onVmAction,
  onOpenMigrate,
}) {
  const { isAdmin } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [hostFilter, setHostFilter] = useState('all');
  const [autoMigrateOnStart, setAutoMigrateOnStart] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vms.filter((vm) => {
      if (statusFilter !== 'all' && vm.status !== statusFilter) return false;
      if (hostFilter !== 'all' && vm.hostId !== hostFilter) return false;
      if (
        q &&
        !vm.name.toLowerCase().includes(q) &&
        !vm.osImageName.toLowerCase().includes(q) &&
        !vm.tenantName.toLowerCase().includes(q) &&
        !vm.hostId.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [vms, search, statusFilter, hostFilter]);

  const triggerAction = async (vm, action) => {
    if (action === 'terminate') {
      const ok = window.confirm(
        `Permanently terminate VM "${vm.name}"? Its CPU and RAM will be released and it cannot be restarted.`
      );
      if (!ok) return;
    }
    setBusyId(`${vm.id}-${action}`);
    try {
      await onVmAction(vm.id, action, { autoMigrate: autoMigrateOnStart });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Filters Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-card p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search VMs, OS, tenant, host…"
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-700"
          >
            <option value="all">All Statuses</option>
            <option value="running">Running</option>
            <option value="stopped">Stopped</option>
            <option value="terminated">Terminated</option>
          </select>

          <select
            value={hostFilter}
            onChange={(e) => setHostFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-700"
          >
            <option value="all">All Hosts</option>
            {hosts.map((h) => (
              <option key={h.hostId} value={h.hostId}>
                {h.hostId}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoMigrateOnStart}
              onChange={(e) => setAutoMigrateOnStart(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            Auto-migrate on full-host restart
          </label>

          <button
            onClick={onOpenCreateVm}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" /> Launch VM
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-card overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 px-4 text-center">
            <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center mb-3">
              <Monitor className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-slate-800">No virtual machines found</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              {vms.length === 0
                ? 'Launch your first virtual machine to see automatic Best-Fit / First-Fit host placement and live metering.'
                : 'Try adjusting your search or filter selections.'}
            </p>
            {vms.length === 0 && (
              <button
                onClick={onOpenCreateVm}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
              >
                <Plus className="w-4 h-4" /> Launch First VM
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Instance</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Host</th>
                  <th className="px-4 py-3">Size</th>
                  <th className="px-4 py-3">OS Image</th>
                  {isAdmin && <th className="px-4 py-3">Tenant</th>}
                  <th className="px-4 py-3">Policy / Moves</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((vm) => (
                  <tr key={vm.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-3.5">
                      <p className="font-mono font-bold text-slate-900">{vm.name}</p>
                      <p className="text-[11px] text-slate-400 font-mono">
                        {vm.privateIp} · {formatDateTime(vm.createdAt)}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <VmStatusBadge status={vm.status} />
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                        <Server className="w-3 h-3 text-slate-500" />
                        {vm.hostId}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-700">
                      <strong>{vm.vcpu}</strong> vCPU · <strong>{vm.ramGb}</strong> GB
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">{vm.osImageName}</td>
                    {isAdmin && (
                      <td className="px-4 py-3.5">
                        <span className="text-xs font-medium text-slate-700">{vm.tenantName}</span>
                      </td>
                    )}
                    <td className="px-4 py-3.5">
                      <span className="text-[11px] font-mono text-slate-600 capitalize">
                        {vm.placementPolicyUsed}
                      </span>
                      {vm.migrationCount > 0 && (
                        <span className="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {vm.migrationCount}× moved
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        {vm.status === 'stopped' && (
                          <button
                            disabled={busyId === `${vm.id}-start`}
                            onClick={() => triggerAction(vm, 'start')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 font-semibold disabled:opacity-50"
                            title="Start VM"
                          >
                            <Play className="w-3 h-3" /> Start
                          </button>
                        )}
                        {vm.status === 'running' && (
                          <>
                            <button
                              disabled={busyId === `${vm.id}-stop`}
                              onClick={() => triggerAction(vm, 'stop')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 font-semibold disabled:opacity-50"
                              title="Stop VM (frees CPU & RAM, stays on host)"
                            >
                              <Square className="w-3 h-3" /> Stop
                            </button>
                            {isAdmin && (
                              <button
                                onClick={() => onOpenMigrate(vm)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 font-semibold"
                                title="Live migrate VM to another host"
                              >
                                <ArrowRightLeft className="w-3 h-3" /> Migrate
                              </button>
                            )}
                          </>
                        )}
                        {vm.status !== 'terminated' ? (
                          <button
                            disabled={busyId === `${vm.id}-terminate`}
                            onClick={() => triggerAction(vm, 'terminate')}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 disabled:opacity-50"
                            title="Terminate VM permanently"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">Archived</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

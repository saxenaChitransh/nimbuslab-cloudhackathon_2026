import React, { useState, useEffect, useCallback } from 'react';
import { Activity, Plus, Zap, Trash2, Server } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { VmStatusBadge } from '../components/StatusBadge';

export default function AutoScalePage({ tenants = [], onClusterChanged, onNotify }) {
  const { config, isAdmin } = useAuth();
  const images = config?.osImages || [];

  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [cpuInputs, setCpuInputs] = useState({});
  const [evaluatingId, setEvaluatingId] = useState(null);

  const [form, setForm] = useState({
    name: '',
    namePrefix: 'lab-node',
    vcpu: 2,
    ramGb: 4,
    osImageId: 'python-lab-ubuntu',
    maxInstances: 4,
    cpuThresholdPercent: 75,
    tenantId: '',
  });

  const loadGroups = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/api/autoscale');
      setGroups(res.groups || []);
      const nextInputs = {};
      for (const g of res.groups || []) {
        nextInputs[g.id] = g.currentAvgCpuPercent;
      }
      setCpuInputs(nextInputs);
    } catch (err) {
      onNotify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/autoscale', {
        method: 'POST',
        body: {
          ...form,
          tenantId: isAdmin && form.tenantId ? form.tenantId : undefined,
        },
      });
      setShowForm(false);
      setForm({ ...form, name: '' });
      onNotify?.('success', 'Auto-scaling group created.');
      await loadGroups();
    } catch (err) {
      onNotify?.('error', err.message);
    }
  };

  const handleEvaluate = async (group) => {
    setEvaluatingId(group.id);
    try {
      const avgCpuPercent = Number(cpuInputs[group.id] ?? group.currentAvgCpuPercent);
      const res = await apiRequest(`/api/autoscale/${group.id}/evaluate`, {
        method: 'POST',
        body: { avgCpuPercent },
      });
      onNotify?.(res.scaled ? 'success' : 'info', res.message);
      await loadGroups();
      if (res.scaled) await onClusterChanged?.();
    } catch (err) {
      onNotify?.('error', err.message);
      await loadGroups();
    } finally {
      setEvaluatingId(null);
    }
  };

  const handleDelete = async (group) => {
    if (!window.confirm(`Delete auto-scaling group "${group.name}"? Existing VMs stay intact.`)) {
      return;
    }
    try {
      await apiRequest(`/api/autoscale/${group.id}`, { method: 'DELETE' });
      onNotify?.('success', `Deleted group "${group.name}".`);
      await loadGroups();
    } catch (err) {
      onNotify?.('error', err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-fuchsia-50 text-fuchsia-600 ring-1 ring-fuchsia-100">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              Elastic Auto-Scaling Groups
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                Bonus
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              When a group&apos;s average CPU crosses its threshold, NimbusLab automatically launches
              and places a new VM from the template via the active placement policy.
            </p>
          </div>
        </div>

        <button
          onClick={() => setShowForm((s) => !s)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
        >
          <Plus className="w-4 h-4" />
          New Scaling Group
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="bg-white rounded-xl border border-blue-200 shadow-card p-5 space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-900">Create Auto-Scaling Group</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">Group Name</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. web-tier-asg"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">VM Name Prefix</label>
              <input
                required
                value={form.namePrefix}
                onChange={(e) => setForm({ ...form, namePrefix: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">Template OS</label>
              <select
                value={form.osImageId}
                onChange={(e) => setForm({ ...form, osImageId: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
              >
                {images.map((img) => (
                  <option key={img.id} value={img.id}>
                    {img.name}
                  </option>
                ))}
              </select>
            </div>
            {isAdmin && (
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Tenant</label>
                <select
                  value={form.tenantId}
                  onChange={(e) => setForm({ ...form, tenantId: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                >
                  <option value="">Self (Admin)</option>
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">vCPU per VM</label>
              <input
                type="number"
                min={1}
                max={24}
                value={form.vcpu}
                onChange={(e) => setForm({ ...form, vcpu: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">RAM (GB) per VM</label>
              <input
                type="number"
                min={1}
                max={32}
                value={form.ramGb}
                onChange={(e) => setForm({ ...form, ramGb: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">CPU Threshold (%)</label>
              <input
                type="number"
                min={10}
                max={100}
                value={form.cpuThresholdPercent}
                onChange={(e) => setForm({ ...form, cpuThresholdPercent: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">Max Instances</label>
              <input
                type="number"
                min={1}
                max={16}
                value={form.maxInstances}
                onChange={(e) => setForm({ ...form, maxInstances: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700"
            >
              Create Group
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-xs text-slate-500 text-center py-8">Loading scaling groups…</p>
      ) : groups.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
          <Activity className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-700">No auto-scaling groups configured</p>
          <p className="text-xs text-slate-500 mt-1">
            Create a group to test threshold-based elastic VM provisioning.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {groups.map((g) => {
            const simCpu = cpuInputs[g.id] ?? g.currentAvgCpuPercent;
            const willScale = simCpu > g.cpuThresholdPercent;
            return (
              <div
                key={g.id}
                className="bg-white rounded-xl border border-slate-200/80 shadow-card p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-mono font-bold text-slate-900">{g.name}</h3>
                    <p className="text-xs text-slate-500">
                      {g.tenantName} · Template: {g.template.vcpu} vCPU / {g.template.ramGb} GB ·{' '}
                      {g.template.osImageName}
                    </p>
                  </div>
                  <button
                    onClick={() => handleDelete(g)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    title="Delete group"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-slate-50 border border-slate-100 p-2">
                    <p className="text-[10px] uppercase text-slate-400 font-semibold">Running</p>
                    <p className="text-sm font-mono font-bold text-slate-900">
                      {g.activeInstances} / {g.maxInstances}
                    </p>
                  </div>
                  <div className="rounded-lg bg-amber-50/70 border border-amber-100 p-2">
                    <p className="text-[10px] uppercase text-amber-600 font-semibold">Threshold</p>
                    <p className="text-sm font-mono font-bold text-amber-900">
                      &gt; {g.cpuThresholdPercent}%
                    </p>
                  </div>
                  <div className="rounded-lg bg-blue-50/70 border border-blue-100 p-2">
                    <p className="text-[10px] uppercase text-blue-600 font-semibold">Scaled</p>
                    <p className="text-sm font-mono font-bold text-blue-900">
                      {g.scaleEventsCount}×
                    </p>
                  </div>
                </div>

                {/* Simulate CPU Load Control */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">Simulated Group Avg CPU</span>
                    <span
                      className={`font-mono font-bold ${
                        willScale ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {simCpu}% {willScale ? '(Above threshold!)' : '(Normal)'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={simCpu}
                    onChange={(e) =>
                      setCpuInputs({ ...cpuInputs, [g.id]: Number(e.target.value) })
                    }
                    className={`w-full ${willScale ? 'accent-rose-600' : 'accent-emerald-600'}`}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-500 truncate">{g.lastActionMessage}</p>
                    <button
                      disabled={evaluatingId === g.id}
                      onClick={() => handleEvaluate(g)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white shrink-0 transition-colors disabled:opacity-50 ${
                        willScale
                          ? 'bg-rose-600 hover:bg-rose-700'
                          : 'bg-slate-700 hover:bg-slate-800'
                      }`}
                    >
                      <Zap className="w-3.5 h-3.5" />
                      {evaluatingId === g.id ? 'Checking…' : 'Evaluate Policy'}
                    </button>
                  </div>
                </div>

                {/* Member VMs */}
                {g.members?.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Launched Member VMs
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {g.members.map((m) => (
                        <span
                          key={m.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono"
                        >
                          <Server className="w-3 h-3 text-slate-400" />
                          {m.name} ({m.hostId})
                          <VmStatusBadge status={m.status} />
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { X, ArrowRightLeft, AlertCircle, CheckCircle2, Server } from 'lucide-react';
import { apiRequest } from '../lib/api';

export default function MigrateVmModal({ vm, hosts = [], onClose, onMigrated }) {
  const [targetHostId, setTargetHostId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (vm) {
      setError(null);
      const firstEligible = hosts.find(
        (h) =>
          h.hostId !== vm.hostId &&
          h.status === 'online' &&
          h.freeVcpu >= vm.vcpu &&
          h.freeRamGb >= vm.ramGb
      );
      setTargetHostId(firstEligible?.hostId || '');
    }
  }, [vm, hosts]);

  if (!vm) return null;

  const handleMigrate = async (e) => {
    e.preventDefault();
    if (!targetHostId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest(`/api/vms/${vm.id}`, {
        method: 'PATCH',
        body: { action: 'migrate', targetHostId },
      });
      onMigrated(res);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-elevated border border-slate-200 w-full max-w-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
              <ArrowRightLeft className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Live VM Migration</h3>
              <p className="text-xs text-slate-500">
                Moving <span className="font-mono font-semibold text-slate-800">{vm.name}</span> (
                {vm.vcpu} vCPU, {vm.ramGb} GB RAM) from{' '}
                <span className="font-mono font-semibold">{vm.hostId}</span>
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleMigrate} className="p-6 space-y-4">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-700 block">
              Select Target Physical Host
            </label>
            {hosts.map((h) => {
              const isCurrent = h.hostId === vm.hostId;
              const isOff = h.status !== 'online';
              const hasRoom = h.freeVcpu >= vm.vcpu && h.freeRamGb >= vm.ramGb;
              const disabled = isCurrent || isOff;
              const selected = targetHostId === h.hostId;

              return (
                <button
                  key={h.hostId}
                  type="button"
                  disabled={disabled}
                  onClick={() => setTargetHostId(h.hostId)}
                  className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                    selected
                      ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500/30'
                      : disabled
                      ? 'border-slate-100 bg-slate-50 opacity-60 cursor-not-allowed'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Server className="w-4 h-4 text-slate-500" />
                    <div>
                      <p className="text-xs font-mono font-bold text-slate-900">
                        {h.hostId}{' '}
                        {isCurrent && (
                          <span className="font-sans font-medium text-slate-500">(Current Host)</span>
                        )}
                        {isOff && (
                          <span className="font-sans font-medium text-slate-500">(Powered Off)</span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Free: <span className="font-mono font-semibold">{h.freeVcpu} vCPU</span> ·{' '}
                        <span className="font-mono font-semibold">{h.freeRamGb} GB RAM</span>
                      </p>
                    </div>
                  </div>
                  {!disabled &&
                    (hasRoom ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                        <CheckCircle2 className="w-3 h-3" /> Fits
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                        Insufficient
                      </span>
                    ))}
                </button>
              );
            })}
          </div>

          <p className="text-[11px] text-slate-500">
            Target host capacity is validated strictly by the backend before moving the VM, and
            every migration is recorded in the Event Log.
          </p>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-lg text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !targetHostId}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
            >
              {loading ? 'Migrating…' : 'Migrate VM Now'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

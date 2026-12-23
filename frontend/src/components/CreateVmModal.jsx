import React, { useState, useEffect } from 'react';
import { X, Cpu, HardDrive, Sparkles, AlertCircle, CheckCircle2, Layers } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatInr } from '../lib/format';
import { useAuth } from '../context/AuthContext';

export default function CreateVmModal({
  open,
  onClose,
  onCreated,
  tenants = [],
  placementPolicy = 'best-fit',
}) {
  const { config, isAdmin, user } = useAuth();
  const images = config?.osImages || [];
  const limits = config?.vmLimits || { minVcpu: 1, maxVcpu: 24, minRamGb: 1, maxRamGb: 32 };
  const rates = config?.billingRates || { perVcpuHour: 3, perRamGbHour: 0.5 };

  const [name, setName] = useState('');
  const [vcpu, setVcpu] = useState(2);
  const [ramGb, setRamGb] = useState(4);
  const [osImageId, setOsImageId] = useState('ubuntu-24-04');
  const [tenantId, setTenantId] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // Optional AI sizing helper state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNote, setAiNote] = useState(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setAiNote(null);
      if (images.length > 0 && !images.some((i) => i.id === osImageId)) {
        setOsImageId(images[0].id);
      }
      if (!isAdmin) {
        setTenantId(user?.id || '');
      } else if (!tenantId && tenants.length > 0) {
        setTenantId(tenants[0].id);
      }
    }
  }, [open, isAdmin, user, tenants]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  const selectedImg = images.find((i) => i.id === osImageId) || images[0];
  const hourlyCost = vcpu * rates.perVcpuHour + ramGb * rates.perRamGbHour;

  const handleAiSuggest = async () => {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setAiNote(null);
    setError(null);
    try {
      const res = await apiRequest('/api/ai/recommend', {
        method: 'POST',
        body: { prompt: aiPrompt },
      });
      const rec = res.recommendation;
      setName(rec.suggestedName);
      setVcpu(rec.vcpu);
      setRamGb(rec.ramGb);
      setOsImageId(rec.osImageId);
      setAiNote(`${rec.provider}: ${rec.rationale}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setAiLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest('/api/vms', {
        method: 'POST',
        body: {
          name: name.trim(),
          vcpu: Number(vcpu),
          ramGb: Number(ramGb),
          osImageId,
          tenantId: isAdmin && tenantId ? tenantId : undefined,
          notes,
        },
      });
      setName('');
      setNotes('');
      setAiPrompt('');
      setAiNote(null);
      onCreated(res);
      onClose();
    } catch (err) {
      // Shows exact placement rejection reason e.g. "No host has 12 GB free RAM"
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-elevated border border-slate-200 w-full max-w-2xl max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 sticky top-0 bg-white z-10">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Launch Virtual Machine</h2>
            <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
              <Layers className="w-3.5 h-3.5 text-blue-600" />
              Active placement policy:{' '}
              <span className="font-mono font-semibold text-blue-700">
                {placementPolicy === 'first-fit' ? 'First-Fit' : 'Best-Fit'}
              </span>
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Optional AI Smart Sizing Bar */}
          <div className="rounded-xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50/80 via-blue-50/60 to-white p-3.5">
            <label className="text-xs font-semibold text-indigo-900 flex items-center gap-1.5 mb-2">
              <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
              Smart Workload Sizing (Optional AI Bonus)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder='e.g. "a Linux machine for a Python lab of 40 students"'
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-indigo-200 bg-white focus:border-indigo-400"
              />
              <button
                type="button"
                onClick={handleAiSuggest}
                disabled={aiLoading || !aiPrompt.trim()}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
              >
                {aiLoading ? 'Sizing…' : 'Recommend'}
              </button>
            </div>
            {aiNote && (
              <p className="mt-2 text-[11px] text-indigo-800 flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                {aiNote}
              </p>
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex items-start gap-2.5 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Placement Rejected</p>
                <p className="mt-0.5">{error}</p>
              </div>
            </div>
          )}

          {/* Name & Tenant */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                VM Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. py-lab-section-a"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:border-blue-500"
              />
            </div>

            {isAdmin ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Assign Tenant
                </label>
                <select
                  value={tenantId}
                  onChange={(e) => setTenantId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:border-blue-500"
                >
                  <option value={user?.id}>Admin ({user?.name})</option>
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.organization})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Tenant</label>
                <input
                  type="text"
                  disabled
                  value={`${user?.name} (Isolated)`}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-slate-50 text-slate-500"
                />
              </div>
            )}
          </div>

          {/* OS Image Catalogue */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Operating System Image ({images.length} available)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {images.map((img) => {
                const selected = img.id === osImageId;
                return (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => {
                      setOsImageId(img.id);
                      if (vcpu < img.minVcpu) setVcpu(img.minVcpu);
                      if (ramGb < img.minRamGb) setRamGb(img.minRamGb);
                    }}
                    className={`text-left p-3 rounded-xl border transition-all ${
                      selected
                        ? 'border-blue-500 bg-blue-50/60 ring-1 ring-blue-500/30'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">{img.name}</span>
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                        {img.tag}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{img.description}</p>
                    <p className="text-[10px] font-mono text-slate-400 mt-1.5">
                      Min: {img.minVcpu} vCPU · {img.minRamGb} GB RAM
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Compute Sizing */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60">
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-blue-600" /> vCPU Cores
                </label>
                <span className="text-sm font-mono font-bold text-slate-900">{vcpu} vCPU</span>
              </div>
              <input
                type="range"
                min={selectedImg?.minVcpu || limits.minVcpu}
                max={limits.maxVcpu}
                step={1}
                value={vcpu}
                onChange={(e) => setVcpu(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
              <div className="flex justify-between text-[10px] text-slate-400 mt-1">
                <span>{selectedImg?.minVcpu || 1} vCPU</span>
                <span>{limits.maxVcpu} vCPU (max/host)</span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60">
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <HardDrive className="w-3.5 h-3.5 text-indigo-600" /> Memory (RAM)
                </label>
                <span className="text-sm font-mono font-bold text-slate-900">{ramGb} GB</span>
              </div>
              <input
                type="range"
                min={selectedImg?.minRamGb || limits.minRamGb}
                max={limits.maxRamGb}
                step={1}
                value={ramGb}
                onChange={(e) => setRamGb(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
              <div className="flex justify-between text-[10px] text-slate-400 mt-1">
                <span>{selectedImg?.minRamGb || 1} GB</span>
                <span>{limits.maxRamGb} GB (never overcommitted)</span>
              </div>
            </div>
          </div>

          {/* Optional notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Description / Notes (optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Semester 4 Cloud Computing practical lab"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:border-blue-500"
            />
          </div>

          {/* Cost preview footer */}
          <div className="rounded-xl bg-slate-900 text-white px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] text-slate-400 uppercase tracking-wider font-medium">
                Metered Rate (Running Time Only)
              </p>
              <p className="text-sm font-mono mt-0.5">
                {vcpu} × ₹{rates.perVcpuHour} + {ramGb} × ₹{rates.perRamGbHour} ={' '}
                <strong className="text-emerald-400">{formatInr(hourlyCost)}/hour</strong>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !name.trim()}
                className="px-5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-50"
              >
                {submitting ? 'Placing VM…' : 'Launch & Place VM'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

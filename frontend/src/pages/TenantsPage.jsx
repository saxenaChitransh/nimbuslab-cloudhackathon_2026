import React from 'react';
import { Users, ReceiptIndianRupee, ArrowRight } from 'lucide-react';
import { formatInr, formatDuration } from '../lib/format';

export default function TenantsPage({ tenants = [], onViewTenantBill }) {
  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-card p-5">
        <h2 className="text-lg font-bold text-slate-900">Multi-Tenant Directory</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Every tenant is strictly isolated by JWT identity and can only read/manage their own VMs,
          events, and billing statement.
        </p>
      </div>

      {tenants.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
          <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-700">No tenant accounts registered yet</p>
          <p className="text-xs text-slate-500 mt-1">
            Tenants can self-register from the Sign In page or be seeded via environment variables.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {tenants.map((t) => (
            <div
              key={t.id}
              className="bg-white rounded-xl border border-slate-200/80 shadow-card p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{t.name}</h3>
                    <p className="text-xs text-slate-500">{t.organization}</p>
                    <p className="text-[11px] font-mono text-slate-400 mt-0.5">{t.email}</p>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                    {t.tenantCode || 'TENANT'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 mt-4 text-center">
                  <div className="rounded-lg bg-emerald-50/70 border border-emerald-100 p-2">
                    <p className="text-[10px] uppercase text-emerald-700 font-semibold">Running</p>
                    <p className="text-sm font-mono font-bold text-emerald-900">{t.runningVms}</p>
                  </div>
                  <div className="rounded-lg bg-blue-50/70 border border-blue-100 p-2">
                    <p className="text-[10px] uppercase text-blue-700 font-semibold">vCPU</p>
                    <p className="text-sm font-mono font-bold text-blue-900">{t.allocatedVcpu}</p>
                  </div>
                  <div className="rounded-lg bg-indigo-50/70 border border-indigo-100 p-2">
                    <p className="text-[10px] uppercase text-indigo-700 font-semibold">RAM</p>
                    <p className="text-sm font-mono font-bold text-indigo-900">
                      {t.allocatedRamGb} GB
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] uppercase text-slate-400 font-semibold flex items-center gap-1">
                    <ReceiptIndianRupee className="w-3 h-3" /> Accrued Bill
                  </p>
                  <p className="text-base font-mono font-bold text-slate-900">
                    {formatInr(t.currentBillInr)}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {formatDuration((t.totalRunningHours || 0) * 3600)} billed runtime
                  </p>
                </div>
                <button
                  onClick={() => onViewTenantBill(t.id)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 transition-colors"
                >
                  View Bill <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

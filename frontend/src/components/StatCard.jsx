import React from 'react';

const TONE_MAP = {
  blue: 'bg-blue-50 text-blue-600 ring-blue-100',
  emerald: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
  indigo: 'bg-indigo-50 text-indigo-600 ring-indigo-100',
  amber: 'bg-amber-50 text-amber-600 ring-amber-100',
  rose: 'bg-rose-50 text-rose-600 ring-rose-100',
  slate: 'bg-slate-100 text-slate-600 ring-slate-200',
};

export default function StatCard({ title, value, subtitle, icon: Icon, tone = 'blue', badge }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200/80 shadow-card p-5 hover:border-slate-300 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{title}</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums tracking-tight truncate">
            {value}
          </p>
          {subtitle && <p className="mt-1 text-xs text-slate-500 leading-relaxed">{subtitle}</p>}
        </div>
        {Icon && (
          <div className={`p-2.5 rounded-lg ring-1 shrink-0 ${TONE_MAP[tone] || TONE_MAP.blue}`}>
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>
      {badge && <div className="mt-3 pt-3 border-t border-slate-100">{badge}</div>}
    </div>
  );
}

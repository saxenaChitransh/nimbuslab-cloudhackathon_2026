import React from 'react';

const VM_BADGES = {
  running: {
    label: 'Running',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot: 'bg-emerald-500 animate-pulse',
  },
  stopped: {
    label: 'Stopped',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
    dot: 'bg-amber-500',
  },
  terminated: {
    label: 'Terminated',
    className: 'bg-slate-100 text-slate-600 border-slate-200',
    dot: 'bg-slate-400',
  },
};

const HOST_BADGES = {
  online: {
    label: 'Online',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot: 'bg-emerald-500',
  },
  powered_off: {
    label: 'Powered Off',
    className: 'bg-slate-100 text-slate-600 border-slate-200',
    dot: 'bg-slate-400',
  },
};

const EVENT_COLORS = {
  VM_CREATED: 'bg-blue-50 text-blue-700 border-blue-200',
  VM_STARTED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  VM_STOPPED: 'bg-amber-50 text-amber-700 border-amber-200',
  VM_TERMINATED: 'bg-rose-50 text-rose-700 border-rose-200',
  VM_MIGRATED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  PLACEMENT_REJECTED: 'bg-red-50 text-red-700 border-red-200',
  POLICY_CHANGED: 'bg-violet-50 text-violet-700 border-violet-200',
  HOST_POWER_ON: 'bg-teal-50 text-teal-700 border-teal-200',
  HOST_POWER_OFF: 'bg-slate-100 text-slate-700 border-slate-200',
  CONSOLIDATION_RUN: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  AUTOSCALE_TRIGGERED: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200',
  AUTOSCALE_GROUP_CREATED: 'bg-sky-50 text-sky-700 border-sky-200',
};

export function VmStatusBadge({ status }) {
  const cfg = VM_BADGES[status] || VM_BADGES.terminated;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${cfg.className}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

export function HostStatusBadge({ status }) {
  const cfg = HOST_BADGES[status] || HOST_BADGES.powered_off;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${cfg.className}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

export function EventTypeBadge({ type }) {
  const cls = EVENT_COLORS[type] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold border whitespace-nowrap ${cls}`}
    >
      {type}
    </span>
  );
}

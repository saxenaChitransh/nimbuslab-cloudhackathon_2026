import React, { useState, useMemo } from 'react';
import { ScrollText, Search } from 'lucide-react';
import { EventTypeBadge } from '../components/StatusBadge';
import { formatDateTime } from '../lib/format';

const EVENT_TYPES = [
  'ALL',
  'VM_CREATED',
  'VM_STARTED',
  'VM_STOPPED',
  'VM_TERMINATED',
  'VM_MIGRATED',
  'PLACEMENT_REJECTED',
  'POLICY_CHANGED',
  'HOST_POWER_ON',
  'HOST_POWER_OFF',
  'CONSOLIDATION_RUN',
  'AUTOSCALE_TRIGGERED',
];

export default function EventsPage({ events = [] }) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      if (typeFilter !== 'ALL' && ev.eventType !== typeFilter) return false;
      if (
        q &&
        !ev.message.toLowerCase().includes(q) &&
        !(ev.vmName || '').toLowerCase().includes(q) &&
        !(ev.tenantName || '').toLowerCase().includes(q) &&
        !(ev.hostId || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [events, search, typeFilter]);

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search messages, VMs, tenants, hosts…"
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500"
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-700"
        >
          {EVENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t === 'ALL' ? 'All Event Types' : t}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white rounded-xl border border-slate-200/80 shadow-card overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 text-center">
            <ScrollText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-700">No matching events</p>
            <p className="text-xs text-slate-500 mt-1">
              Lifecycle changes, migrations, rejections, and billing events appear here automatically.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((ev) => (
              <div
                key={ev.id}
                className="px-5 py-3.5 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <EventTypeBadge type={ev.eventType} />
                    {ev.hostId && (
                      <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                        {ev.sourceHostId && ev.targetHostId
                          ? `${ev.sourceHostId} → ${ev.targetHostId}`
                          : ev.hostId}
                      </span>
                    )}
                    {ev.tenantName && (
                      <span className="text-[11px] text-slate-500">Tenant: {ev.tenantName}</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-800">{ev.message}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[11px] font-mono text-slate-500">
                    {formatDateTime(ev.timestamp)}
                  </p>
                  <p className="text-[10px] text-slate-400">{ev.actorEmail}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

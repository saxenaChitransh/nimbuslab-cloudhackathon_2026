export function formatInr(amount) {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDuration(seconds) {
  const sec = Math.max(0, Math.round(Number(seconds) || 0));
  if (sec < 60) return `${sec}s`;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m`;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatTimeShort(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getHeatColor(percent, hostStatus) {
  if (hostStatus === 'powered_off') {
    return 'bg-slate-200/70 text-slate-400 border-slate-200';
  }
  const p = Number(percent) || 0;
  if (p === 0) return 'bg-slate-50 text-slate-400 border-slate-200';
  if (p < 25) return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  if (p < 50) return 'bg-sky-100 text-sky-800 border-sky-200';
  if (p < 70) return 'bg-amber-200 text-amber-900 border-amber-300';
  if (p < 85) return 'bg-orange-300 text-orange-950 border-orange-400';
  return 'bg-rose-500 text-white border-rose-600';
}

export function utilBarColor(percent) {
  const p = Number(percent) || 0;
  if (p >= 85) return 'bg-rose-500';
  if (p >= 65) return 'bg-amber-500';
  return 'bg-blue-600';
}

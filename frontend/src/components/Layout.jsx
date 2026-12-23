import React, { useState } from 'react';
import {
  Cloud,
  LayoutDashboard,
  Server,
  Monitor,
  ReceiptIndianRupee,
  ScrollText,
  Users,
  Activity,
  Plus,
  RefreshCw,
  LogOut,
  Menu,
  X,
  ShieldCheck,
  UserCircle2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Layout({
  activeTab,
  onSelectTab,
  placementPolicy,
  onRefresh,
  isRefreshing,
  onOpenCreateVm,
  children,
}) {
  const { user, isAdmin, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'hosts', label: 'Physical Hosts', icon: Server },
    { id: 'vms', label: 'Virtual Machines', icon: Monitor },
    { id: 'billing', label: isAdmin ? 'Metering & Billing' : 'My Bill', icon: ReceiptIndianRupee },
    { id: 'autoscale', label: 'Auto-Scaling', icon: Activity, tag: 'Bonus' },
    { id: 'events', label: 'Event Log', icon: ScrollText },
    ...(isAdmin ? [{ id: 'tenants', label: 'Tenants', icon: Users }] : []),
  ];

  const handleNav = (id) => {
    onSelectTab(id);
    setSidebarOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B1120] text-slate-300">
      {/* Brand */}
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-900/40">
            <Cloud className="w-4.5 h-4.5 text-white" />
          </div>
          <div>
            <span className="text-base font-bold text-white tracking-tight">NimbusLab</span>
            <p className="text-[10px] font-medium text-slate-400 uppercase tracking-widest -mt-0.5">
              Mini IaaS Console
            </p>
          </div>
        </div>
        <button
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800"
          aria-label="Close menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Role indicator */}
      <div className="px-4 pt-4 pb-2">
        <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-3 py-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            {isAdmin ? (
              <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
            ) : (
              <UserCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span className="truncate">{isAdmin ? 'Administrator Console' : 'Tenant Workspace'}</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1 truncate">
            {user?.organization || user?.email}
          </p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => handleNav(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                active
                  ? 'bg-blue-600/20 text-white border border-blue-500/30'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/70 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className={`w-4 h-4 ${active ? 'text-blue-400' : 'text-slate-400'}`} />
                {item.label}
              </span>
              {item.tag && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-400/20">
                  {item.tag}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer / Profile */}
      <div className="p-3 border-t border-slate-800/80 space-y-2">
        <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-slate-900/60">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-slate-600 to-slate-700 text-white flex items-center justify-center text-xs font-bold shrink-0">
            {(user?.name || 'U').slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">{user?.name}</p>
            <p className="text-[11px] text-slate-400 truncate">{user?.email}</p>
          </div>
        </div>
        <button
          onClick={logout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-rose-500/20 border border-slate-800 hover:border-rose-500/30 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F6FA]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative w-64 max-w-[82vw] h-full shadow-2xl">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-slate-200/80 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {navItems.find((n) => n.id === activeTab)?.label || 'Overview'}
              </h1>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
              Policy:{' '}
              <span className="font-mono font-semibold text-blue-700">
                {placementPolicy === 'first-fit' ? 'First-Fit' : 'Best-Fit'}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              onClick={onRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors disabled:opacity-60"
              title="Refresh live cluster data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              onClick={onOpenCreateVm}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 shadow-sm shadow-blue-600/20 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Launch VM</span>
            </button>
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}

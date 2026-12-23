import React, { useState } from 'react';
import { Cloud, Server, ShieldCheck, Zap, ArrowRight, AlertCircle, Database } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { login, register, config, apiError } = useAuth();
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [organization, setOrganization] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register({ name, organization, email, password });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#0B1120]">
      {/* Left Marketing / Spec Panel */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between p-12 relative overflow-hidden">
        {/* Subtle glowing radial accents */}
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-blue-600/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 right-0 w-96 h-96 bg-indigo-600/20 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-900/40">
            <Cloud className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight">NimbusLab</h1>
            <p className="text-xs text-slate-400">Cloud Hackathon 2026 · Problem 1</p>
          </div>
        </div>

        <div className="relative z-10 max-w-xl">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-500/15 text-blue-300 border border-blue-400/20 mb-5">
            Mini IaaS Cloud Console
          </span>
          <h2 className="text-4xl font-extrabold text-white leading-tight tracking-tight">
            Orchestrate virtual machines with hypervisor precision.
          </h2>
          <p className="mt-4 text-base text-slate-400 leading-relaxed">
            A multi-tenant IaaS console simulating a pool of physical servers with CPU overcommit,
            Best-Fit &amp; First-Fit placement, live migration, event-based metering, and energy-aware
            consolidation.
          </p>

          {/* Live System Parameters Snapshot */}
          <div className="mt-8 grid grid-cols-2 gap-3">
            {[
              {
                icon: Server,
                label: 'Physical Hosts',
                value: `${config?.physicalHosts || 4} × (${config?.physicalCpuCoresPerHost || 16}c / ${config?.ramGbPerHost || 32} GB)`,
              },
              {
                icon: Zap,
                label: 'Overcommit Policy',
                value: `${config?.cpuOvercommitRatio || 1.5}× CPU (${config?.vcpuPerHost || 24} vCPU) · 1.0× RAM`,
              },
              {
                icon: ShieldCheck,
                label: 'Multi-Tenancy',
                value: 'JWT + bcrypt · Strict isolation',
              },
              {
                icon: Database,
                label: 'Metered Billing',
                value: `₹${config?.billingRates?.perVcpuHour ?? 3}/vCPU-h · ₹${config?.billingRates?.perRamGbHour ?? 0.5}/GB-h`,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"
                >
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <Icon className="w-3.5 h-3.5 text-blue-400" />
                    {item.label}
                  </div>
                  <p className="text-sm font-mono font-semibold text-white mt-1.5">{item.value}</p>
                </div>
              );
            })}
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-500">
          Stateless Node.js + Express API · Persistent MongoDB Atlas · React + Vite + Tailwind CSS
        </p>
      </div>

      {/* Right Auth Card */}
      <div className="lg:col-span-6 xl:col-span-5 flex items-center justify-center p-6 sm:p-10 bg-[#F4F6FA]">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-elevated p-7 sm:p-8">
          <div className="flex items-center gap-2.5 lg:hidden mb-6">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center">
              <Cloud className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">NimbusLab</h1>
              <p className="text-[11px] text-slate-500">Mini IaaS Cloud Console</p>
            </div>
          </div>

          <h2 className="text-2xl font-bold text-slate-900">
            {mode === 'login' ? 'Sign in to Console' : 'Create Tenant Account'}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            {mode === 'login'
              ? 'Access your isolated VMs, usage metrics, and billing.'
              : 'Provision your own isolated lab workspace in seconds.'}
          </p>

          {/* Tabs */}
          <div className="mt-6 grid grid-cols-2 rounded-lg bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 text-xs font-semibold rounded-md transition-all ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-2 text-xs font-semibold rounded-md transition-all ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Register Tenant
            </button>
          </div>

          {apiError && (
            <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                Unable to reach backend API ({apiError}). Make sure the backend server is running.
              </span>
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Team / Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Team Gamma"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Class / Project Group
                  </label>
                  <input
                    type="text"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="e.g. CSE Cloud Computing Lab"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white focus:border-blue-500"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.edu"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
              <input
                type="password"
                required
                minLength={mode === 'register' ? 6 : 1}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'Minimum 6 characters' : 'Enter your password'}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white focus:border-blue-500"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm shadow-blue-600/20 disabled:opacity-60 transition-colors"
            >
              <span>
                {submitting
                  ? mode === 'login'
                    ? 'Signing in…'
                    : 'Creating account…'
                  : mode === 'login'
                  ? 'Sign In'
                  : 'Create Workspace'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <p className="mt-6 text-center text-[11px] text-slate-500">
            Simulated compute resources &amp; INR billing — no real charges are ever made.
          </p>
        </div>
      </div>
    </div>
  );
}

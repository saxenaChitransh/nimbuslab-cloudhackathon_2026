import React, { useState, useEffect, useCallback } from 'react';
import { CheckCircle2, AlertCircle, Info, X, Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { apiRequest } from './lib/api';
import Layout from './components/Layout';
import CreateVmModal from './components/CreateVmModal';
import MigrateVmModal from './components/MigrateVmModal';
import LoginPage from './pages/LoginPage';
import OverviewPage from './pages/OverviewPage';
import HostsPage from './pages/HostsPage';
import VmsPage from './pages/VmsPage';
import BillingPage from './pages/BillingPage';
import EventsPage from './pages/EventsPage';
import AutoScalePage from './pages/AutoScalePage';
import TenantsPage from './pages/TenantsPage';

function Toast({ toast, onDismiss }) {
  if (!toast) return null;
  const styles = {
    success: 'bg-emerald-950 text-emerald-50 border-emerald-700',
    error: 'bg-rose-950 text-rose-50 border-rose-700',
    info: 'bg-slate-900 text-slate-50 border-slate-700',
  };
  const Icon =
    toast.type === 'success' ? CheckCircle2 : toast.type === 'error' ? AlertCircle : Info;

  return (
    <div className="fixed bottom-5 right-5 z-[60] max-w-md animate-in">
      <div
        className={`rounded-xl border shadow-elevated px-4 py-3 flex items-start gap-2.5 text-xs ${
          styles[toast.type] || styles.info
        }`}
      >
        <Icon className="w-4 h-4 shrink-0 mt-0.5" />
        <p className="flex-1 leading-relaxed">{toast.message}</p>
        <button onClick={onDismiss} className="opacity-70 hover:opacity-100">
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

function ConsoleApp() {
  const { user, loading, isAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [hosts, setHosts] = useState([]);
  const [clusterTotals, setClusterTotals] = useState({});
  const [vms, setVms] = useState([]);
  const [events, setEvents] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [heatmapSeries, setHeatmapSeries] = useState([]);
  const [billSummary, setBillSummary] = useState(null);
  const [placementPolicy, setPlacementPolicy] = useState('best-fit');
  const [lastConsolidation, setLastConsolidation] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const [createVmOpen, setCreateVmOpen] = useState(false);
  const [migrateTargetVm, setMigrateTargetVm] = useState(null);
  const [billingTenantId, setBillingTenantId] = useState(null);
  const [toast, setToast] = useState(null);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 5500);
    return () => clearTimeout(t);
  }, [toast]);

  const fetchAllData = useCallback(async () => {
    if (!user) return;
    setIsRefreshing(true);
    try {
      const requests = [
        apiRequest('/api/hosts'),
        apiRequest('/api/vms'),
        apiRequest('/api/events?limit=120'),
        apiRequest('/api/settings'),
        apiRequest('/api/hosts/utilization-history?limit=14'),
        isAdmin ? apiRequest('/api/billing/summary') : apiRequest(`/api/tenants/${user.id}/bill`),
      ];
      if (isAdmin) {
        requests.push(apiRequest('/api/tenants'));
      }

      const results = await Promise.all(requests);
      setHosts(results[0].hosts || []);
      setClusterTotals(results[0].clusterTotals || {});
      setVms(results[1].vms || []);
      setEvents(results[2].events || []);
      setPlacementPolicy(results[3].placementPolicy || 'best-fit');
      setHeatmapSeries(results[4].series || []);
      setBillSummary(isAdmin ? results[5] : results[5].summary);
      if (isAdmin && results[6]) {
        setTenants(results[6].tenants || []);
      }
      setRefreshKey((k) => k + 1);
    } catch (err) {
      notify('error', `Failed to sync cluster state: ${err.message}`);
    } finally {
      setIsRefreshing(false);
    }
  }, [user, isAdmin, notify]);

  useEffect(() => {
    if (user) {
      fetchAllData();
      const interval = setInterval(fetchAllData, 30000);
      return () => clearInterval(interval);
    }
    return undefined;
  }, [user, fetchAllData]);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F6FA] gap-3">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
        <p className="text-sm font-medium text-slate-600">Connecting to NimbusLab Console…</p>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const handleChangePlacementPolicy = async (nextPolicy) => {
    try {
      const res = await apiRequest('/api/settings/placement', {
        method: 'PATCH',
        body: { placementPolicy: nextPolicy },
      });
      setPlacementPolicy(res.placementPolicy);
      notify('success', res.message);
      await fetchAllData();
    } catch (err) {
      notify('error', err.message);
    }
  };

  const handleConsolidate = async () => {
    try {
      const res = await apiRequest('/api/hosts/consolidate', { method: 'POST' });
      setLastConsolidation(res);
      notify('success', res.message);
      await fetchAllData();
    } catch (err) {
      notify('error', err.message);
    }
  };

  const handleToggleHostPower = async (hostId, status) => {
    try {
      const res = await apiRequest(`/api/hosts/${hostId}/power`, {
        method: 'PATCH',
        body: { status },
      });
      notify('success', res.message);
      await fetchAllData();
    } catch (err) {
      notify('error', err.message);
    }
  };

  const handleCaptureSnapshot = async () => {
    try {
      await apiRequest('/api/hosts/snapshot', {
        method: 'POST',
        body: { label: 'manual' },
      });
      notify('success', 'Captured fresh utilization snapshot in MongoDB.');
      await fetchAllData();
    } catch (err) {
      notify('error', err.message);
    }
  };

  const handleVmAction = async (vmId, action, extra = {}) => {
    try {
      const res = await apiRequest(`/api/vms/${vmId}`, {
        method: 'PATCH',
        body: { action, ...extra },
      });
      notify('success', res.message);
      await fetchAllData();
    } catch (err) {
      notify('error', err.message);
    }
  };

  const handleViewTenantBill = (tenantId) => {
    setBillingTenantId(tenantId);
    setActiveTab('billing');
  };

  return (
    <>
      <Layout
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab !== 'billing') setBillingTenantId(null);
          setActiveTab(tab);
        }}
        placementPolicy={placementPolicy}
        onRefresh={fetchAllData}
        isRefreshing={isRefreshing}
        onOpenCreateVm={() => setCreateVmOpen(true)}
      >
        {activeTab === 'overview' && (
          <OverviewPage
            hosts={hosts}
            clusterTotals={clusterTotals}
            vms={vms}
            events={events}
            heatmapSeries={heatmapSeries}
            billSummary={billSummary}
            placementPolicy={placementPolicy}
            onChangePlacementPolicy={handleChangePlacementPolicy}
            onConsolidate={handleConsolidate}
            onCaptureSnapshot={handleCaptureSnapshot}
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'hosts' && (
          <HostsPage
            hosts={hosts}
            clusterTotals={clusterTotals}
            heatmapSeries={heatmapSeries}
            lastConsolidation={lastConsolidation}
            onConsolidate={handleConsolidate}
            onToggleHostPower={handleToggleHostPower}
            onCaptureSnapshot={handleCaptureSnapshot}
          />
        )}

        {activeTab === 'vms' && (
          <VmsPage
            vms={vms}
            hosts={hosts}
            onOpenCreateVm={() => setCreateVmOpen(true)}
            onVmAction={handleVmAction}
            onOpenMigrate={(vm) => setMigrateTargetVm(vm)}
          />
        )}

        {activeTab === 'billing' && (
          <BillingPage
            tenants={tenants}
            initialTenantId={billingTenantId}
            refreshKey={refreshKey}
          />
        )}

        {activeTab === 'autoscale' && (
          <AutoScalePage
            tenants={tenants}
            onClusterChanged={fetchAllData}
            onNotify={notify}
          />
        )}

        {activeTab === 'events' && <EventsPage events={events} />}

        {activeTab === 'tenants' && isAdmin && (
          <TenantsPage tenants={tenants} onViewTenantBill={handleViewTenantBill} />
        )}
      </Layout>

      <CreateVmModal
        open={createVmOpen}
        onClose={() => setCreateVmOpen(false)}
        tenants={tenants}
        placementPolicy={placementPolicy}
        onCreated={async (res) => {
          notify('success', res.message);
          await fetchAllData();
        }}
      />

      <MigrateVmModal
        vm={migrateTargetVm}
        hosts={hosts}
        onClose={() => setMigrateTargetVm(null)}
        onMigrated={async (res) => {
          notify('success', res.message);
          await fetchAllData();
        }}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ConsoleApp />
    </AuthProvider>
  );
}

const { ENERGY_CONFIG, HOST_STATES } = require('../config/systemConfig');

/**
 * Estimates power draw (Watts) of a host based on state and CPU utilization.
 * Uses a standard linear server power model: P = P_idle + (P_max - P_idle) * util
 */
function estimateHostPowerWatts(host, usedVcpu = host.usedVcpu) {
  if (host.status === HOST_STATES.POWERED_OFF) return 0;
  const idle = host.idlePowerWatts ?? 110;
  const max = host.maxPowerWatts ?? 340;
  const util = host.totalVcpu > 0 ? Math.min(1, usedVcpu / host.totalVcpu) : 0;
  return Number((idle + (max - idle) * util).toFixed(1));
}

/**
 * First-Fit Decreasing (FFD) bin-packing consolidation planner.
 *
 * Pure function — computes the optimal migration plan WITHOUT touching DB, so it is
 * easy to unit test and inspect.
 *
 * Goals:
 *  - Pack all currently RUNNING VMs onto the minimum number of physical hosts.
 *  - Mark hosts left with 0 running VMs (and 0 stopped VMs? Better: hosts with 0 running VMs
 *    can be powered off if we only consider active load; to keep stopped VM metadata safe, we
 *    can still power off any host with 0 running VMs so energy savings match the spec clearly!).
 *  - Returns { migrations, hostAssignments, hostsToPowerOff, hostsToKeepOnline, energy }.
 */
function planConsolidation({ hosts, runningVms }) {
  const sortedHosts = [...hosts].sort((a, b) => a.hostId.localeCompare(b.hostId));

  // Measure power BEFORE consolidation
  const powerBeforeWatts = sortedHosts.reduce(
    (sum, h) => sum + estimateHostPowerWatts(h, h.usedVcpu),
    0
  );
  const activeHostsBefore = sortedHosts.filter((h) => h.status === HOST_STATES.ONLINE).length;

  // Virtual capacity bins representing each host in deterministic order
  const bins = sortedHosts.map((h) => ({
    hostId: h.hostId,
    name: h.name,
    totalVcpu: h.totalVcpu,
    totalRamGb: h.totalRamGb,
    idlePowerWatts: h.idlePowerWatts ?? 110,
    maxPowerWatts: h.maxPowerWatts ?? 340,
    usedVcpu: 0,
    usedRamGb: 0,
    vms: [],
  }));

  // Sort VMs largest-first (normalized RAM + vCPU demand)
  const sortedVms = [...runningVms].sort((a, b) => {
    const scoreA = a.ramGb / 32 + a.vcpu / 24;
    const scoreB = b.ramGb / 32 + b.vcpu / 24;
    if (Math.abs(scoreB - scoreA) > 1e-6) return scoreB - scoreA;
    return a.name.localeCompare(b.name);
  });

  const unplaced = [];
  const migrations = [];

  for (const vm of sortedVms) {
    // First-Fit bin that can hold this VM
    const targetBin = bins.find(
      (b) =>
        b.totalVcpu - b.usedVcpu >= vm.vcpu &&
        b.totalRamGb - b.usedRamGb >= vm.ramGb
    );

    if (!targetBin) {
      unplaced.push(vm);
      continue;
    }

    targetBin.usedVcpu += vm.vcpu;
    targetBin.usedRamGb += vm.ramGb;
    targetBin.vms.push(vm);

    if (vm.hostId !== targetBin.hostId) {
      migrations.push({
        vmId: vm._id,
        vmName: vm.name,
        tenantId: vm.tenantId,
        tenantName: vm.tenantName,
        vcpu: vm.vcpu,
        ramGb: vm.ramGb,
        sourceHostId: vm.hostId,
        targetHostId: targetBin.hostId,
      });
    }
  }

  // If anything failed to pack, abort consolidation cleanly to preserve safety
  if (unplaced.length > 0) {
    return {
      feasible: false,
      reason: `Cannot safely consolidate: ${unplaced.length} VM(s) could not be packed.`,
      migrations: [],
      hostsToPowerOff: [],
      hostsToKeepOnline: sortedHosts.map((h) => h.hostId),
      energy: {
        activeHostsBefore,
        activeHostsAfter: activeHostsBefore,
        hostsPoweredOff: 0,
        powerBeforeWatts: Number(powerBeforeWatts.toFixed(1)),
        powerAfterWatts: Number(powerBeforeWatts.toFixed(1)),
        wattsSaved: 0,
        kwhSavedPerDay: 0,
        estimatedMonthlySavingsInr: 0,
        co2SavedKgPerMonth: 0,
      },
    };
  }

  // Determine which hosts keep running VMs and which become empty (power off)
  const hostsToKeepOnline = bins.filter((b) => b.vms.length > 0).map((b) => b.hostId);
  const hostsToPowerOff = bins.filter((b) => b.vms.length === 0).map((b) => b.hostId);

  const powerAfterWatts = bins.reduce((sum, b) => {
    if (b.vms.length === 0) return sum; // Powered off = 0 W
    const util = b.totalVcpu > 0 ? Math.min(1, b.usedVcpu / b.totalVcpu) : 0;
    return sum + (b.idlePowerWatts + (b.maxPowerWatts - b.idlePowerWatts) * util);
  }, 0);

  const wattsSaved = Math.max(0, Number((powerBeforeWatts - powerAfterWatts).toFixed(1)));
  const kwhSavedPerDay = Number(((wattsSaved * 24) / 1000).toFixed(2));
  const kwhSavedPerMonth = kwhSavedPerDay * 30;
  const estimatedMonthlySavingsInr = Number(
    (kwhSavedPerMonth * ENERGY_CONFIG.electricityCostPerKwhInr).toFixed(2)
  );
  const co2SavedKgPerMonth = Number(
    (kwhSavedPerMonth * ENERGY_CONFIG.co2KgPerKwh).toFixed(2)
  );

  return {
    feasible: true,
    migrations,
    hostsToKeepOnline,
    hostsToPowerOff,
    binSummary: bins.map((b) => ({
      hostId: b.hostId,
      usedVcpu: b.usedVcpu,
      usedRamGb: b.usedRamGb,
      vmCount: b.vms.length,
      willPowerOff: b.vms.length === 0,
    })),
    energy: {
      activeHostsBefore,
      activeHostsAfter: hostsToKeepOnline.length,
      hostsPoweredOff: hostsToPowerOff.length,
      powerBeforeWatts: Number(powerBeforeWatts.toFixed(1)),
      powerAfterWatts: Number(powerAfterWatts.toFixed(1)),
      wattsSaved,
      kwhSavedPerDay,
      estimatedMonthlySavingsInr,
      co2SavedKgPerMonth,
    },
  };
}

module.exports = {
  estimateHostPowerWatts,
  planConsolidation,
};

const Host = require('../models/Host');
const VM = require('../models/VM');
const UtilizationSample = require('../models/UtilizationSample');
const {
  VM_STATES,
  HOST_STATES,
  HEATMAP_CONFIG,
  PHYSICAL_CPU_CORES_PER_HOST,
  CPU_OVERCOMMIT_RATIO,
  VCPU_PER_HOST,
  RAM_GB_PER_HOST,
  RAM_OVERCOMMIT_RATIO,
  EFFECTIVE_RAM_GB_PER_HOST,
} = require('../config/systemConfig');
const { estimateHostPowerWatts } = require('./consolidationService');

/**
 * Reconciles every host's usedVcpu / usedRamGb strictly from RUNNING VMs in MongoDB.
 * This guarantees statelessness and prevents resource drift even after crashes or redeploys.
 */
async function syncHostAllocations() {
  const [hosts, activeVms] = await Promise.all([
    Host.find().sort({ hostId: 1 }),
    VM.find({ status: { $ne: VM_STATES.TERMINATED } }).lean(),
  ]);

  const usageByHost = new Map();
  for (const h of hosts) {
    usageByHost.set(h.hostId, {
      usedVcpu: 0,
      usedRamGb: 0,
      runningVms: 0,
      stoppedVms: 0,
      tenants: new Set(),
    });
  }

  for (const vm of activeVms) {
    const bucket = usageByHost.get(vm.hostId);
    if (!bucket) continue;
    bucket.tenants.add(vm.tenantName);
    if (vm.status === VM_STATES.RUNNING) {
      bucket.usedVcpu += vm.vcpu;
      bucket.usedRamGb += vm.ramGb;
      bucket.runningVms += 1;
    } else if (vm.status === VM_STATES.STOPPED) {
      bucket.stoppedVms += 1;
    }
  }

  const bulkOps = [];
  const hydratedHosts = [];

  for (const h of hosts) {
    const bucket = usageByHost.get(h.hostId) || {
      usedVcpu: 0,
      usedRamGb: 0,
      runningVms: 0,
      stoppedVms: 0,
      tenants: new Set(),
    };

    // Keep capacity parameters aligned with systemConfig.js automatically on parameter edits!
    const needsSync =
      h.usedVcpu !== bucket.usedVcpu ||
      h.usedRamGb !== bucket.usedRamGb ||
      h.physicalCpuCores !== PHYSICAL_CPU_CORES_PER_HOST ||
      h.cpuOvercommitRatio !== CPU_OVERCOMMIT_RATIO ||
      h.totalVcpu !== VCPU_PER_HOST ||
      h.physicalRamGb !== RAM_GB_PER_HOST ||
      h.ramOvercommitRatio !== RAM_OVERCOMMIT_RATIO ||
      h.totalRamGb !== EFFECTIVE_RAM_GB_PER_HOST;

    if (needsSync) {
      bulkOps.push({
        updateOne: {
          filter: { _id: h._id },
          update: {
            $set: {
              usedVcpu: bucket.usedVcpu,
              usedRamGb: bucket.usedRamGb,
              physicalCpuCores: PHYSICAL_CPU_CORES_PER_HOST,
              cpuOvercommitRatio: CPU_OVERCOMMIT_RATIO,
              totalVcpu: VCPU_PER_HOST,
              physicalRamGb: RAM_GB_PER_HOST,
              ramOvercommitRatio: RAM_OVERCOMMIT_RATIO,
              totalRamGb: EFFECTIVE_RAM_GB_PER_HOST,
            },
          },
        },
      });
    }

    const totalVcpu = VCPU_PER_HOST;
    const totalRamGb = EFFECTIVE_RAM_GB_PER_HOST;
    const freeVcpu = Math.max(0, totalVcpu - bucket.usedVcpu);
    const freeRamGb = Math.max(0, totalRamGb - bucket.usedRamGb);
    const cpuUtilizationPercent =
      totalVcpu > 0 ? Number(((bucket.usedVcpu / totalVcpu) * 100).toFixed(1)) : 0;
    const ramUtilizationPercent =
      totalRamGb > 0 ? Number(((bucket.usedRamGb / totalRamGb) * 100).toFixed(1)) : 0;

    const hostObj = {
      id: h._id.toString(),
      hostId: h.hostId,
      name: h.name,
      zone: h.zone,
      ipAddress: h.ipAddress,
      hypervisor: h.hypervisor,
      status: h.status,
      physicalCpuCores: PHYSICAL_CPU_CORES_PER_HOST,
      cpuOvercommitRatio: CPU_OVERCOMMIT_RATIO,
      totalVcpu,
      usedVcpu: bucket.usedVcpu,
      freeVcpu,
      physicalRamGb: RAM_GB_PER_HOST,
      ramOvercommitRatio: RAM_OVERCOMMIT_RATIO,
      totalRamGb,
      usedRamGb: bucket.usedRamGb,
      freeRamGb,
      cpuUtilizationPercent,
      ramUtilizationPercent,
      runningVms: bucket.runningVms,
      stoppedVms: bucket.stoppedVms,
      activeTenants: Array.from(bucket.tenants),
      idlePowerWatts: h.idlePowerWatts,
      maxPowerWatts: h.maxPowerWatts,
      currentPowerWatts: estimateHostPowerWatts(
        { status: h.status, idlePowerWatts: h.idlePowerWatts, maxPowerWatts: h.maxPowerWatts, totalVcpu },
        bucket.usedVcpu
      ),
      lastPoweredChangeAt: h.lastPoweredChangeAt,
    };

    hydratedHosts.push(hostObj);
  }

  if (bulkOps.length > 0) {
    await Host.bulkWrite(bulkOps);
  }

  return hydratedHosts;
}

/**
 * Captures a timestamped utilization snapshot in MongoDB for the heatmap.
 */
async function recordUtilizationSnapshot(label = 'auto') {
  const hosts = await syncHostAllocations();
  const now = new Date();

  const docs = hosts.map((h) => ({
    hostId: h.hostId,
    cpuPercent: h.status === HOST_STATES.POWERED_OFF ? 0 : h.cpuUtilizationPercent,
    ramPercent: h.status === HOST_STATES.POWERED_OFF ? 0 : h.ramUtilizationPercent,
    usedVcpu: h.usedVcpu,
    usedRamGb: h.usedRamGb,
    runningVms: h.runningVms,
    hostStatus: h.status,
    label,
    sampledAt: now,
  }));

  if (docs.length > 0) {
    await UtilizationSample.insertMany(docs);
  }

  // Trim old samples per host to stay well within MongoDB Atlas M0 512MB free tier
  for (const h of hosts) {
    const oldSamples = await UtilizationSample.find({ hostId: h.hostId })
      .sort({ sampledAt: -1 })
      .skip(HEATMAP_CONFIG.maxSamplesPerHost)
      .select('_id')
      .lean();
    if (oldSamples.length > 0) {
      await UtilizationSample.deleteMany({ _id: { $in: oldSamples.map((s) => s._id) } });
    }
  }

  return docs;
}

module.exports = {
  syncHostAllocations,
  recordUtilizationSnapshot,
};

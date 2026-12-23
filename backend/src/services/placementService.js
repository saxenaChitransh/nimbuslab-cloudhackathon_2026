const { HOST_STATES } = require('../config/systemConfig');

/**
 * Computes free vCPU and free RAM for a host object.
 */
function getHostFreeCapacity(host) {
  const freeVcpu = Math.max(0, Number((host.totalVcpu - host.usedVcpu).toFixed(2)));
  const freeRamGb = Math.max(0, Number((host.totalRamGb - host.usedRamGb).toFixed(2)));
  return { freeVcpu, freeRamGb };
}

/**
 * Checks whether a single host can fit a VM request.
 */
function hostCanFit(host, vcpu, ramGb) {
  const { freeVcpu, freeRamGb } = getHostFreeCapacity(host);
  return freeVcpu >= vcpu && freeRamGb >= ramGb;
}

/**
 * Best-Fit score: smaller score = tighter fit (less wasted leftover capacity).
 * We combine normalized leftover vCPU and leftover RAM so neither resource is starved.
 */
function computeBestFitScore(host, vcpu, ramGb) {
  const { freeVcpu, freeRamGb } = getHostFreeCapacity(host);
  const leftoverVcpu = freeVcpu - vcpu;
  const leftoverRamGb = freeRamGb - ramGb;
  const cpuRatio = host.totalVcpu > 0 ? leftoverVcpu / host.totalVcpu : 1;
  const ramRatio = host.totalRamGb > 0 ? leftoverRamGb / host.totalRamGb : 1;
  return cpuRatio + ramRatio;
}

/**
 * Generates an exact, human-readable rejection reason matching the hackathon spec,
 * e.g. "No host has 12 GB free RAM" or "No host has 18 free vCPU".
 */
function buildRejectionReason(hosts, vcpu, ramGb, excludeHostId = null) {
  const pool = hosts
    .filter((h) => h.hostId !== excludeHostId)
    .map((h) => ({ host: h, ...getHostFreeCapacity(h) }));

  if (pool.length === 0) {
    return 'No eligible physical hosts are available in the cluster';
  }

  const hasEnoughCpu = pool.some((p) => p.freeVcpu >= vcpu);
  const hasEnoughRam = pool.some((p) => p.freeRamGb >= ramGb);
  const maxFreeVcpu = Math.max(...pool.map((p) => p.freeVcpu));
  const maxFreeRamGb = Math.max(...pool.map((p) => p.freeRamGb));

  if (!hasEnoughRam && hasEnoughCpu) {
    return `No host has ${ramGb} GB free RAM (largest available: ${maxFreeRamGb} GB free RAM)`;
  }

  if (!hasEnoughCpu && hasEnoughRam) {
    return `No host has ${vcpu} free vCPU (largest available: ${maxFreeVcpu} free vCPU)`;
  }

  if (!hasEnoughCpu && !hasEnoughRam) {
    return `No host has ${vcpu} free vCPU and ${ramGb} GB free RAM (largest available: ${maxFreeVcpu} vCPU, ${maxFreeRamGb} GB RAM)`;
  }

  // Some hosts have enough CPU separately and some have enough RAM separately,
  // but no single host has BOTH simultaneously (fragmentation!).
  return `Cluster is fragmented: no single host has both ${vcpu} free vCPU and ${ramGb} GB free RAM (max free: ${maxFreeVcpu} vCPU, ${maxFreeRamGb} GB RAM)`;
}

/**
 * Selects a target host using the active placement policy ('best-fit' or 'first-fit').
 *
 * Strategy:
 *  1. Sort hosts deterministically by hostId so First-Fit is predictable.
 *  2. First search online hosts that can fit the VM.
 *  3. If no online host fits and autoWakeHost is true, check powered-off hosts and wake one up.
 *  4. If no host fits anywhere, return { host: null, reason: <exact reason> }.
 */
function selectHost({
  hosts,
  vcpu,
  ramGb,
  policy = 'best-fit',
  excludeHostId = null,
  autoWakeHost = true,
}) {
  const ordered = [...hosts].sort((a, b) => a.hostId.localeCompare(b.hostId));
  const eligible = ordered.filter((h) => h.hostId !== excludeHostId);

  const onlineCandidates = eligible.filter(
    (h) => h.status === HOST_STATES.ONLINE && hostCanFit(h, vcpu, ramGb)
  );

  const pickByPolicy = (candidates) => {
    if (candidates.length === 0) return null;
    if (policy === 'first-fit') {
      return candidates[0];
    }
    // Default: best-fit (tightest remaining normalized resource fit)
    return [...candidates].sort((a, b) => {
      const scoreDiff = computeBestFitScore(a, vcpu, ramGb) - computeBestFitScore(b, vcpu, ramGb);
      if (Math.abs(scoreDiff) > 1e-6) return scoreDiff;
      return a.hostId.localeCompare(b.hostId);
    })[0];
  };

  const chosenOnline = pickByPolicy(onlineCandidates);
  if (chosenOnline) {
    return {
      host: chosenOnline,
      wokeUpHost: false,
      policyApplied: policy,
      reason: null,
    };
  }

  if (autoWakeHost) {
    const poweredOffCandidates = eligible.filter(
      (h) => h.status === HOST_STATES.POWERED_OFF && hostCanFit(h, vcpu, ramGb)
    );
    const chosenOff = pickByPolicy(poweredOffCandidates);
    if (chosenOff) {
      return {
        host: chosenOff,
        wokeUpHost: true,
        policyApplied: policy,
        reason: null,
      };
    }
  }

  const candidatePool = autoWakeHost
    ? eligible
    : eligible.filter((h) => h.status === HOST_STATES.ONLINE);

  return {
    host: null,
    wokeUpHost: false,
    policyApplied: policy,
    reason: buildRejectionReason(candidatePool, vcpu, ramGb, excludeHostId),
  };
}

/**
 * Validates whether a specific target host can accept a VM during live migration.
 */
function validateMigrationTarget(targetHost, vm) {
  if (!targetHost) {
    return { ok: false, reason: 'Target host does not exist' };
  }
  if (targetHost.hostId === vm.hostId) {
    return { ok: false, reason: `VM "${vm.name}" is already running on ${targetHost.hostId}` };
  }
  if (targetHost.status !== HOST_STATES.ONLINE) {
    return {
      ok: false,
      reason: `Target host ${targetHost.hostId} is powered off. Power it on before migrating.`,
    };
  }

  const { freeVcpu, freeRamGb } = getHostFreeCapacity(targetHost);
  if (freeRamGb < vm.ramGb && freeVcpu < vm.vcpu) {
    return {
      ok: false,
      reason: `${targetHost.hostId} does not have enough capacity: needs ${vm.vcpu} vCPU & ${vm.ramGb} GB RAM, only ${freeVcpu} vCPU & ${freeRamGb} GB RAM free`,
    };
  }
  if (freeRamGb < vm.ramGb) {
    return {
      ok: false,
      reason: `${targetHost.hostId} does not have ${vm.ramGb} GB free RAM (only ${freeRamGb} GB free)`,
    };
  }
  if (freeVcpu < vm.vcpu) {
    return {
      ok: false,
      reason: `${targetHost.hostId} does not have ${vm.vcpu} free vCPU (only ${freeVcpu} vCPU free)`,
    };
  }

  return { ok: true, freeVcpu, freeRamGb };
}

module.exports = {
  getHostFreeCapacity,
  hostCanFit,
  computeBestFitScore,
  buildRejectionReason,
  selectHost,
  validateMigrationTarget,
};

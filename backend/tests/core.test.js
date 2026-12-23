const test = require('node:test');
const assert = require('node:assert/strict');
const systemConfig = require('../src/config/systemConfig');
const {
  selectHost,
  validateMigrationTarget,
  buildRejectionReason,
} = require('../src/services/placementService');
const { calculateBillingFromEvents } = require('../src/services/billingService');
const { planConsolidation } = require('../src/services/consolidationService');
const { parsePromptDeterministically } = require('../src/services/aiRecommendService');

function makeHosts(overrides = []) {
  return systemConfig.HOST_DEFINITIONS.map((def, i) => ({
    ...def,
    usedVcpu: 0,
    usedRamGb: 0,
    status: 'online',
    ...(overrides[i] || {}),
  }));
}

test('System config matches exact Cloud Hackathon 2026 Problem 1 parameters', () => {
  assert.equal(systemConfig.PHYSICAL_HOSTS, 4);
  assert.equal(systemConfig.PHYSICAL_CPU_CORES_PER_HOST, 16);
  assert.equal(systemConfig.CPU_OVERCOMMIT_RATIO, 1.5);
  assert.equal(systemConfig.VCPU_PER_HOST, 24);
  assert.equal(systemConfig.RAM_GB_PER_HOST, 32);
  assert.equal(systemConfig.EFFECTIVE_RAM_GB_PER_HOST, 32);
  assert.equal(systemConfig.DEFAULT_PLACEMENT_POLICY, 'best-fit');
  assert.equal(systemConfig.BILLING_RATES.perVcpuHour, 3);
  assert.equal(systemConfig.BILLING_RATES.perRamGbHour, 0.5);
  assert.ok(systemConfig.OS_IMAGES.length >= 4);
});

test('Best-Fit picks tightest fitting host; First-Fit picks lowest hostId that fits', () => {
  const hosts = makeHosts([
    { usedVcpu: 4, usedRamGb: 8 },   // host-01: 20 vCPU, 24 GB free
    { usedVcpu: 18, usedRamGb: 24 }, // host-02: 6 vCPU, 8 GB free (tightest fit for 4/8!)
    { usedVcpu: 10, usedRamGb: 16 }, // host-03: 14 vCPU, 16 GB free
    { usedVcpu: 0, usedRamGb: 0 },   // host-04: 24 vCPU, 32 GB free
  ]);

  const bestFit = selectHost({ hosts, vcpu: 4, ramGb: 8, policy: 'best-fit' });
  assert.equal(bestFit.host.hostId, 'host-02');

  const firstFit = selectHost({ hosts, vcpu: 4, ramGb: 8, policy: 'first-fit' });
  assert.equal(firstFit.host.hostId, 'host-01');
});

test('Placement rejects with exact RAM/vCPU/fragmentation reasons', () => {
  const ramLimitedHosts = makeHosts([
    { usedVcpu: 4, usedRamGb: 24 }, // 20 vCPU free, 8 GB RAM free
    { usedVcpu: 4, usedRamGb: 24 },
    { usedVcpu: 4, usedRamGb: 24 },
    { usedVcpu: 4, usedRamGb: 24 },
  ]);

  const ramReject = selectHost({ hosts: ramLimitedHosts, vcpu: 4, ramGb: 12, policy: 'best-fit' });
  assert.equal(ramReject.host, null);
  assert.match(ramReject.reason, /12 GB free RAM/i);

  const cpuLimitedHosts = makeHosts([
    { usedVcpu: 20, usedRamGb: 4 }, // 4 vCPU free, 28 GB RAM free
    { usedVcpu: 20, usedRamGb: 4 },
    { usedVcpu: 20, usedRamGb: 4 },
    { usedVcpu: 20, usedRamGb: 4 },
  ]);
  const cpuReject = selectHost({ hosts: cpuLimitedHosts, vcpu: 8, ramGb: 4, policy: 'first-fit' });
  assert.equal(cpuReject.host, null);
  assert.match(cpuReject.reason, /8 free vCPU/i);

  // Fragmentation: host-01 has enough CPU but not RAM; host-02 has enough RAM but not CPU
  const fragmented = [
    { ...makeHosts()[0], usedVcpu: 4, usedRamGb: 28 },
    { ...makeHosts()[1], usedVcpu: 20, usedRamGb: 4 },
  ];
  const fragReason = buildRejectionReason(fragmented, 8, 12);
  assert.match(fragReason, /fragmented/i);
});

test('Live migration validates target capacity, online status, and distinct host', () => {
  const hosts = makeHosts([
    { usedVcpu: 4, usedRamGb: 8 },
    { usedVcpu: 20, usedRamGb: 28 }, // only 4 vCPU, 4 GB free
    { usedVcpu: 0, usedRamGb: 0, status: 'powered_off' },
  ]);
  const vm = { name: 'web-1', hostId: 'host-01', vcpu: 4, ramGb: 8 };

  assert.equal(validateMigrationTarget(hosts[0], vm).ok, false);
  assert.equal(validateMigrationTarget(hosts[1], vm).ok, false);
  assert.match(validateMigrationTarget(hosts[1], vm).reason, /8 GB free RAM/i);
  assert.equal(validateMigrationTarget(hosts[2], vm).ok, false);
  assert.equal(validateMigrationTarget(hosts[3], vm).ok, true);
});

test('Event-based billing calculates ONLY Running intervals (never time since creation)', () => {
  const t0 = new Date('2026-12-01T10:00:00.000Z'); // Created (Running)
  const t1 = new Date('2026-12-01T12:00:00.000Z'); // Stopped (2 hours billed!)
  const t2 = new Date('2026-12-01T18:00:00.000Z'); // Started again (6 hours stopped = ₹0!)
  const t3 = new Date('2026-12-01T19:00:00.000Z'); // Terminated (1 hour billed!)
  const now = new Date('2026-12-02T10:00:00.000Z'); // 24h after creation, only 3h active!

  const vmId = '670000000000000000000001';
  const vms = [{ _id: vmId, name: 'lab-vm', status: 'terminated', hostId: 'host-01', vcpu: 2, ramGb: 4 }];
  const events = [
    { eventType: 'VM_CREATED', vmId, vmName: 'lab-vm', hostId: 'host-01', vcpu: 2, ramGb: 4, metadata: { initialStatus: 'running' }, timestamp: t0 },
    { eventType: 'VM_STOPPED', vmId, vmName: 'lab-vm', hostId: 'host-01', vcpu: 2, ramGb: 4, timestamp: t1 },
    { eventType: 'VM_STARTED', vmId, vmName: 'lab-vm', hostId: 'host-01', vcpu: 2, ramGb: 4, timestamp: t2 },
    { eventType: 'VM_TERMINATED', vmId, vmName: 'lab-vm', hostId: 'host-01', vcpu: 2, ramGb: 4, timestamp: t3 },
  ];

  const bill = calculateBillingFromEvents({ events, vms, asOf: now });
  // 2 vCPU * ₹3 + 4 GB * ₹0.50 = ₹6 + ₹2 = ₹8/hour * 3 hours = ₹24.00
  assert.equal(bill.summary.totalRunningHours, 3);
  assert.equal(bill.summary.totalVcpuCost, 18);
  assert.equal(bill.summary.totalRamCost, 6);
  assert.equal(bill.summary.totalAmount, 24);
  assert.equal(bill.summary.totalRunningIntervals, 2);
});

test('Consolidation bin-packs spread VMs onto fewest hosts and calculates energy savings', () => {
  const runningVms = [
    { _id: '1', name: 'vm-1', hostId: 'host-01', vcpu: 4, ramGb: 8, tenantId: 't1', tenantName: 'A' },
    { _id: '2', name: 'vm-2', hostId: 'host-02', vcpu: 4, ramGb: 8, tenantId: 't1', tenantName: 'A' },
    { _id: '3', name: 'vm-3', hostId: 'host-03', vcpu: 4, ramGb: 8, tenantId: 't2', tenantName: 'B' },
    { _id: '4', name: 'vm-4', hostId: 'host-04', vcpu: 4, ramGb: 8, tenantId: 't2', tenantName: 'B' },
  ];
  const hosts = makeHosts([
    { usedVcpu: 4, usedRamGb: 8 },
    { usedVcpu: 4, usedRamGb: 8 },
    { usedVcpu: 4, usedRamGb: 8 },
    { usedVcpu: 4, usedRamGb: 8 },
  ]);

  const plan = planConsolidation({ hosts, runningVms });
  assert.equal(plan.feasible, true);
  // All 4 VMs (16 vCPU, 32 GB RAM total) fit on host-01 alone!
  assert.deepEqual(plan.hostsToKeepOnline, ['host-01']);
  assert.equal(plan.hostsToPowerOff.length, 3);
  assert.equal(plan.migrations.length, 3);
  assert.ok(plan.energy.wattsSaved > 300); // ~330 W idle saved across 3 powered-off hosts
});

test('Natural-language AI fallback recommends Python lab sizing cleanly', () => {
  const rec = parsePromptDeterministically('a Linux machine for a Python lab of 40 students');
  assert.equal(rec.osImageId, 'python-lab-ubuntu');
  assert.ok(rec.vcpu >= 4);
  assert.ok(rec.ramGb >= 8);
  assert.ok(rec.estimatedHourlyCostInr > 0);
});

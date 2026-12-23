const bcrypt = require('bcryptjs');
const Host = require('../models/Host');
const User = require('../models/User');
const VM = require('../models/VM');
const EventLog = require('../models/EventLog');
const SystemSetting = require('../models/SystemSetting');
const UtilizationSample = require('../models/UtilizationSample');
const AutoScaleGroup = require('../models/AutoScaleGroup');
const {
  HOST_DEFINITIONS,
  HOST_STATES,
  VM_STATES,
  OS_IMAGES,
  DEFAULT_PLACEMENT_POLICY,
} = require('../config/systemConfig');
const { syncHostAllocations, recordUtilizationSnapshot } = require('./hostSyncService');

/**
 * Idempotent bootstrap — runs on server startup and safely skips records that already exist.
 * NEVER overwrites or wipes existing user data on redeploy!
 *
 * Security rule: Demo passwords come ONLY from environment variables (DEMO_*_PASSWORD).
 * Zero hardcoded secrets are committed to the repository.
 */
async function ensureClusterInitialized() {
  // 1. Ensure all 4 physical hosts exist (matching systemConfig.js)
  for (const def of HOST_DEFINITIONS) {
    await Host.updateOne(
      { hostId: def.hostId },
      {
        $setOnInsert: {
          ...def,
          usedVcpu: 0,
          usedRamGb: 0,
          status: HOST_STATES.ONLINE,
          lastPoweredChangeAt: new Date(),
        },
      },
      { upsert: true }
    );
  }

  // 2. Ensure global SystemSetting exists
  await SystemSetting.updateOne(
    { key: 'global' },
    {
      $setOnInsert: {
        key: 'global',
        placementPolicy: DEFAULT_PLACEMENT_POLICY,
        autoWakeHostOnDemand: true,
        updatedBy: 'system',
      },
    },
    { upsert: true }
  );

  // 3. Seed demo users ONLY if their passwords are provided via environment variables
  const seedUsers = [
    {
      email: process.env.DEMO_ADMIN_EMAIL || 'admin@nimbuslab.local',
      password: process.env.DEMO_ADMIN_PASSWORD,
      name: 'Nimbus Admin',
      organization: 'Cloud Operations Center',
      role: 'admin',
      tenantCode: 'OPS-ADMIN',
    },
    {
      email: process.env.DEMO_TENANT1_EMAIL || 'team.alpha@nimbuslab.local',
      password: process.env.DEMO_TENANT1_PASSWORD,
      name: 'Team Alpha',
      organization: 'CS Python Lab Group',
      role: 'tenant',
      tenantCode: 'TEN-ALPHA',
    },
    {
      email: process.env.DEMO_TENANT2_EMAIL || 'team.beta@nimbuslab.local',
      password: process.env.DEMO_TENANT2_PASSWORD,
      name: 'Team Beta',
      organization: 'Systems Project Group',
      role: 'tenant',
      tenantCode: 'TEN-BETA',
    },
  ];

  const createdTenants = {};
  for (const cfg of seedUsers) {
    const existing = await User.findOne({ email: cfg.email.toLowerCase() });
    if (existing) {
      createdTenants[cfg.tenantCode] = existing;
      continue;
    }
    if (!cfg.password) {
      continue;
    }
    const passwordHash = await bcrypt.hash(cfg.password, 10);
    const created = await User.create({
      name: cfg.name,
      organization: cfg.organization,
      email: cfg.email.toLowerCase(),
      passwordHash,
      role: cfg.role,
      tenantCode: cfg.tenantCode,
    });
    createdTenants[cfg.tenantCode] = created;
  }

  // 4. Seed realistic sample VMs & event log ONLY if the database has zero VMs
  const existingVmCount = await VM.countDocuments();
  const alpha = createdTenants['TEN-ALPHA'];
  const beta = createdTenants['TEN-BETA'];
  const admin = createdTenants['OPS-ADMIN'];

  if (existingVmCount === 0 && alpha && beta) {
    const now = Date.now();
    const hoursAgo = (h) => new Date(now - h * 3600 * 1000);

    const sampleVms = [
      {
        name: 'py-lab-batch1',
        tenant: alpha,
        hostId: 'host-01',
        vcpu: 4,
        ramGb: 8,
        os: OS_IMAGES[1], // Python Lab
        ip: '10.240.1.10',
        status: VM_STATES.RUNNING,
        createdAt: hoursAgo(6),
        startedAt: hoursAgo(6),
      },
      {
        name: 'alpha-api-node',
        tenant: alpha,
        hostId: 'host-02',
        vcpu: 2,
        ramGb: 4,
        os: OS_IMAGES[0], // Ubuntu
        ip: '10.240.1.11',
        status: VM_STATES.STOPPED,
        createdAt: hoursAgo(10),
        startedAt: hoursAgo(10),
        stoppedAt: hoursAgo(4),
      },
      {
        name: 'beta-db-primary',
        tenant: beta,
        hostId: 'host-01',
        vcpu: 4,
        ramGb: 12,
        os: OS_IMAGES[2], // Debian
        ip: '10.240.2.10',
        status: VM_STATES.RUNNING,
        createdAt: hoursAgo(5),
        startedAt: hoursAgo(5),
      },
      {
        name: 'beta-sec-lab',
        tenant: beta,
        hostId: 'host-03',
        vcpu: 2,
        ramGb: 4,
        os: OS_IMAGES[4], // Rocky
        ip: '10.240.2.11',
        status: VM_STATES.RUNNING,
        createdAt: hoursAgo(3),
        startedAt: hoursAgo(3),
      },
    ];

    for (const s of sampleVms) {
      const vm = await VM.create({
        name: s.name,
        tenantId: s.tenant._id,
        tenantName: s.tenant.name,
        hostId: s.hostId,
        vcpu: s.vcpu,
        ramGb: s.ramGb,
        osImageId: s.os.id,
        osImageName: s.os.name,
        status: s.status,
        placementPolicyUsed: DEFAULT_PLACEMENT_POLICY,
        privateIp: s.ip,
        lastStartedAt: s.startedAt,
        lastStoppedAt: s.stoppedAt || null,
        createdAt: s.createdAt,
        updatedAt: s.stoppedAt || s.startedAt,
      });

      await EventLog.create({
        eventType: 'VM_CREATED',
        vmId: vm._id,
        vmName: vm.name,
        tenantId: s.tenant._id,
        tenantName: s.tenant.name,
        actorId: admin?._id || s.tenant._id,
        actorRole: admin ? 'admin' : 'tenant',
        actorEmail: admin?.email || s.tenant.email,
        hostId: s.hostId,
        vcpu: s.vcpu,
        ramGb: s.ramGb,
        message: `Created VM "${vm.name}" (${s.vcpu} vCPU, ${s.ramGb} GB RAM, ${s.os.name}) on ${s.hostId} using best-fit`,
        metadata: { initialStatus: 'running', policy: 'best-fit' },
        timestamp: s.createdAt,
      });

      if (s.stoppedAt) {
        await EventLog.create({
          eventType: 'VM_STOPPED',
          vmId: vm._id,
          vmName: vm.name,
          tenantId: s.tenant._id,
          tenantName: s.tenant.name,
          actorId: s.tenant._id,
          actorRole: 'tenant',
          actorEmail: s.tenant.email,
          hostId: s.hostId,
          vcpu: s.vcpu,
          ramGb: s.ramGb,
          message: `Stopped VM "${vm.name}" on ${s.hostId}; released ${s.vcpu} vCPU and ${s.ramGb} GB RAM`,
          timestamp: s.stoppedAt,
        });
      }
    }

    // Seed one sample Auto-Scaling Group for Team Alpha
    await AutoScaleGroup.create({
      name: 'python-lab-asg',
      tenantId: alpha._id,
      tenantName: alpha.name,
      template: {
        namePrefix: 'py-worker',
        vcpu: 2,
        ramGb: 4,
        osImageId: OS_IMAGES[1].id,
        osImageName: OS_IMAGES[1].name,
      },
      minInstances: 1,
      maxInstances: 4,
      cpuThresholdPercent: 75,
      currentAvgCpuPercent: 58,
      lastActionMessage: 'Load normal (58% < 75% threshold).',
    });
  }

  // Always reconcile host utilization strictly from active VMs in MongoDB
  await syncHostAllocations();

  // Seed initial utilization snapshot if empty (so heatmap shows live baseline immediately)
  const sampleCount = await UtilizationSample.countDocuments();
  if (sampleCount === 0) {
    await recordUtilizationSnapshot('initial-baseline');
  }
}

module.exports = { ensureClusterInitialized };

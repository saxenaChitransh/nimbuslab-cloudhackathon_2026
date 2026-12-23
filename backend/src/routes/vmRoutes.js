const express = require('express');
const VM = require('../models/VM');
const Host = require('../models/Host');
const User = require('../models/User');
const EventLog = require('../models/EventLog');
const SystemSetting = require('../models/SystemSetting');
const {
  OS_IMAGES,
  VM_LIMITS,
  VM_STATES,
  HOST_STATES,
  DEFAULT_PLACEMENT_POLICY,
} = require('../config/systemConfig');
const { requireAuth } = require('../middleware/auth');
const { syncHostAllocations, recordUtilizationSnapshot } = require('../services/hostSyncService');
const { selectHost, validateMigrationTarget } = require('../services/placementService');

const router = express.Router();

function generatePrivateIp(hostId) {
  const hostNum = hostId.replace(/\D/g, '') || '1';
  const octet = Math.floor(Math.random() * 200) + 20;
  return `10.240.${hostNum}.${octet}`;
}

async function getSettings() {
  const doc = await SystemSetting.findOne({ key: 'global' }).lean();
  return {
    placementPolicy: doc?.placementPolicy || DEFAULT_PLACEMENT_POLICY,
    autoWakeHostOnDemand: doc?.autoWakeHostOnDemand !== false,
  };
}

// GET /api/vms — Strictly tenant-isolated unless admin
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const filter = {};

    if (req.user.role === 'tenant') {
      filter.tenantId = req.user._id;
    } else if (req.query.tenantId) {
      filter.tenantId = req.query.tenantId;
    }

    if (req.query.hostId) {
      filter.hostId = req.query.hostId;
    }
    if (req.query.status && Object.values(VM_STATES).includes(req.query.status)) {
      filter.status = req.query.status;
    }

    const vms = await VM.find(filter).sort({ createdAt: -1 }).lean();

    res.json({
      vms: vms.map((v) => ({
        id: v._id.toString(),
        name: v.name,
        tenantId: v.tenantId.toString(),
        tenantName: v.tenantName,
        hostId: v.hostId,
        vcpu: v.vcpu,
        ramGb: v.ramGb,
        osImageId: v.osImageId,
        osImageName: v.osImageName,
        status: v.status,
        placementPolicyUsed: v.placementPolicyUsed,
        privateIp: v.privateIp,
        autoScaleGroupId: v.autoScaleGroupId ? v.autoScaleGroupId.toString() : null,
        notes: v.notes,
        migrationCount: v.migrationCount,
        lastStartedAt: v.lastStartedAt,
        lastStoppedAt: v.lastStoppedAt,
        terminatedAt: v.terminatedAt,
        createdAt: v.createdAt,
        updatedAt: v.updatedAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/vms/:id — Tenant-isolated detail view
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const vm = await VM.findById(req.params.id).lean();
    if (!vm) return res.status(404).json({ error: 'VM not found.' });

    if (req.user.role !== 'admin' && vm.tenantId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Forbidden: you can only view your own VMs.' });
    }

    const events = await EventLog.find({ vmId: vm._id }).sort({ timestamp: -1 }).limit(50).lean();
    res.json({ vm: { ...vm, id: vm._id.toString() }, events });
  } catch (err) {
    next(err);
  }
});

// POST /api/vms — Create & place a VM using active policy (best-fit or first-fit)
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const { name, vcpu, ramGb, osImageId, tenantId, notes } = req.body || {};

    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ error: 'VM name must be at least 2 characters.' });
    }

    const parsedVcpu = Number(vcpu);
    const parsedRam = Number(ramGb);

    if (!Number.isInteger(parsedVcpu) || parsedVcpu < VM_LIMITS.minVcpu) {
      return res.status(400).json({ error: `vCPU must be a whole number >= ${VM_LIMITS.minVcpu}.` });
    }
    if (!Number.isInteger(parsedRam) || parsedRam < VM_LIMITS.minRamGb) {
      return res.status(400).json({ error: `RAM (GB) must be a whole number >= ${VM_LIMITS.minRamGb}.` });
    }

    const image = OS_IMAGES.find((img) => img.id === osImageId);
    if (!image) {
      return res.status(400).json({
        error: `Invalid OS image. Choose one of: ${OS_IMAGES.map((i) => i.id).join(', ')}.`,
      });
    }

    if (parsedVcpu < image.minVcpu || parsedRam < image.minRamGb) {
      return res.status(400).json({
        error: `${image.name} requires at least ${image.minVcpu} vCPU and ${image.minRamGb} GB RAM.`,
      });
    }

    // Resolve tenant ownership (tenant is ALWAYS isolated to self; admin can pick any tenant)
    let owner = req.user;
    if (req.user.role === 'admin' && tenantId && tenantId !== req.user._id.toString()) {
      const targetUser = await User.findById(tenantId);
      if (!targetUser) {
        return res.status(404).json({ error: 'Selected tenant account does not exist.' });
      }
      owner = targetUser;
    }

    // Sync live host utilization from MongoDB before placing
    const hosts = await syncHostAllocations();
    const settings = await getSettings();

    const placement = selectHost({
      hosts,
      vcpu: parsedVcpu,
      ramGb: parsedRam,
      policy: settings.placementPolicy,
      autoWakeHost: settings.autoWakeHostOnDemand,
    });

    if (!placement.host) {
      await EventLog.create({
        eventType: 'PLACEMENT_REJECTED',
        vmName: String(name).trim(),
        tenantId: owner._id,
        tenantName: owner.name,
        actorId: req.user._id,
        actorRole: req.user.role,
        actorEmail: req.user.email,
        vcpu: parsedVcpu,
        ramGb: parsedRam,
        message: `Rejected VM "${String(name).trim()}" (${parsedVcpu} vCPU, ${parsedRam} GB RAM): ${placement.reason}`,
        metadata: { policy: settings.placementPolicy, reason: placement.reason },
      });

      return res.status(409).json({
        error: placement.reason,
        reason: placement.reason,
        policy: settings.placementPolicy,
      });
    }

    // Wake host if it was powered off during consolidation
    if (placement.wokeUpHost) {
      await Host.updateOne(
        { hostId: placement.host.hostId },
        { $set: { status: HOST_STATES.ONLINE, lastPoweredChangeAt: new Date() } }
      );
      await EventLog.create({
        eventType: 'HOST_POWER_ON',
        actorId: req.user._id,
        actorRole: req.user.role,
        actorEmail: req.user.email,
        hostId: placement.host.hostId,
        message: `Auto-powered ON ${placement.host.hostId} to place VM "${String(name).trim()}"`,
      });
    }

    const now = new Date();
    const vm = await VM.create({
      name: String(name).trim(),
      tenantId: owner._id,
      tenantName: owner.name,
      hostId: placement.host.hostId,
      vcpu: parsedVcpu,
      ramGb: parsedRam,
      osImageId: image.id,
      osImageName: image.name,
      status: VM_STATES.RUNNING,
      placementPolicyUsed: settings.placementPolicy,
      privateIp: generatePrivateIp(placement.host.hostId),
      notes: String(notes || '').trim(),
      lastStartedAt: now,
    });

    await EventLog.create({
      eventType: 'VM_CREATED',
      vmId: vm._id,
      vmName: vm.name,
      tenantId: owner._id,
      tenantName: owner.name,
      actorId: req.user._id,
      actorRole: req.user.role,
      actorEmail: req.user.email,
      hostId: vm.hostId,
      vcpu: vm.vcpu,
      ramGb: vm.ramGb,
      message: `Created VM "${vm.name}" (${vm.vcpu} vCPU, ${vm.ramGb} GB RAM, ${image.name}) on ${vm.hostId} via ${settings.placementPolicy}`,
      metadata: { initialStatus: 'running', policy: settings.placementPolicy, wokeUpHost: placement.wokeUpHost },
      timestamp: now,
    });

    await recordUtilizationSnapshot('vm-created');
    const updatedHosts = await syncHostAllocations();

    res.status(201).json({
      message: `VM "${vm.name}" placed on ${vm.hostId} using ${settings.placementPolicy}${placement.wokeUpHost ? ' (auto-woke powered-off host)' : ''}.`,
      vm: {
        id: vm._id.toString(),
        name: vm.name,
        tenantId: vm.tenantId.toString(),
        tenantName: vm.tenantName,
        hostId: vm.hostId,
        vcpu: vm.vcpu,
        ramGb: vm.ramGb,
        osImageId: vm.osImageId,
        osImageName: vm.osImageName,
        status: vm.status,
        placementPolicyUsed: vm.placementPolicyUsed,
        privateIp: vm.privateIp,
        notes: vm.notes,
        migrationCount: vm.migrationCount,
        lastStartedAt: vm.lastStartedAt,
        createdAt: vm.createdAt,
      },
      placement: {
        hostId: vm.hostId,
        policy: settings.placementPolicy,
        wokeUpHost: placement.wokeUpHost,
      },
      hosts: updatedHosts,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/vms/:id — Lifecycle & live migration: { action: "start" | "stop" | "terminate" | "migrate", targetHostId?, autoMigrate? }
router.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    const { action, targetHostId, autoMigrate = true } = req.body || {};
    const validActions = ['start', 'stop', 'terminate', 'migrate'];

    if (!validActions.includes(action)) {
      return res.status(400).json({
        error: `Invalid action "${action}". Allowed actions: ${validActions.join(', ')}.`,
      });
    }

    const vm = await VM.findById(req.params.id);
    if (!vm) return res.status(404).json({ error: 'VM not found.' });

    // Strict tenant isolation
    if (req.user.role !== 'admin' && vm.tenantId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Forbidden: you cannot manage another tenant\'s VM.' });
    }

    if (action === 'migrate' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden: only admins can perform live VM migration.' });
    }

    if (vm.status === VM_STATES.TERMINATED) {
      return res.status(409).json({ error: `VM "${vm.name}" is already terminated and cannot be modified.` });
    }

    const now = new Date();
    const hosts = await syncHostAllocations();
    const settings = await getSettings();

    // --- STOP ---
    if (action === 'stop') {
      if (vm.status === VM_STATES.STOPPED) {
        return res.status(409).json({ error: `VM "${vm.name}" is already stopped.` });
      }
      vm.status = VM_STATES.STOPPED;
      vm.lastStoppedAt = now;
      await vm.save();

      await EventLog.create({
        eventType: 'VM_STOPPED',
        vmId: vm._id,
        vmName: vm.name,
        tenantId: vm.tenantId,
        tenantName: vm.tenantName,
        actorId: req.user._id,
        actorRole: req.user.role,
        actorEmail: req.user.email,
        hostId: vm.hostId,
        vcpu: vm.vcpu,
        ramGb: vm.ramGb,
        message: `Stopped VM "${vm.name}" on ${vm.hostId}; freed ${vm.vcpu} vCPU and ${vm.ramGb} GB RAM (retained on host)`,
        timestamp: now,
      });

      await recordUtilizationSnapshot('vm-stopped');
      return res.json({
        message: `VM "${vm.name}" stopped. Freed ${vm.vcpu} vCPU and ${vm.ramGb} GB RAM on ${vm.hostId}.`,
        vm: { ...vm.toObject(), id: vm._id.toString() },
      });
    }

    // --- TERMINATE ---
    if (action === 'terminate') {
      const wasRunning = vm.status === VM_STATES.RUNNING;
      vm.status = VM_STATES.TERMINATED;
      vm.terminatedAt = now;
      if (wasRunning) vm.lastStoppedAt = now;
      await vm.save();

      await EventLog.create({
        eventType: 'VM_TERMINATED',
        vmId: vm._id,
        vmName: vm.name,
        tenantId: vm.tenantId,
        tenantName: vm.tenantName,
        actorId: req.user._id,
        actorRole: req.user.role,
        actorEmail: req.user.email,
        hostId: vm.hostId,
        vcpu: vm.vcpu,
        ramGb: vm.ramGb,
        message: `Terminated VM "${vm.name}" on ${vm.hostId}${wasRunning ? `; released ${vm.vcpu} vCPU and ${vm.ramGb} GB RAM` : ''}`,
        timestamp: now,
      });

      await recordUtilizationSnapshot('vm-terminated');
      return res.json({
        message: `VM "${vm.name}" terminated permanently.`,
        vm: { ...vm.toObject(), id: vm._id.toString() },
      });
    }

    // --- START / RESTART ---
    if (action === 'start') {
      if (vm.status === VM_STATES.RUNNING) {
        return res.status(409).json({ error: `VM "${vm.name}" is already running.` });
      }

      const currentHost = hosts.find((h) => h.hostId === vm.hostId);
      const currentHostFits =
        currentHost &&
        currentHost.status === HOST_STATES.ONLINE &&
        currentHost.freeVcpu >= vm.vcpu &&
        currentHost.freeRamGb >= vm.ramGb;

      // If current host was powered off while VM was stopped, wake it up if it has room
      const currentHostOffButFits =
        currentHost &&
        currentHost.status === HOST_STATES.POWERED_OFF &&
        currentHost.totalVcpu >= vm.vcpu &&
        currentHost.totalRamGb >= vm.ramGb;

      let migratedInfo = null;

      if (currentHostFits) {
        // Starts right back on its assigned host!
      } else if (currentHostOffButFits && settings.autoWakeHostOnDemand) {
        await Host.updateOne(
          { hostId: currentHost.hostId },
          { $set: { status: HOST_STATES.ONLINE, lastPoweredChangeAt: now } }
        );
        await EventLog.create({
          eventType: 'HOST_POWER_ON',
          actorId: req.user._id,
          actorRole: req.user.role,
          actorEmail: req.user.email,
          hostId: currentHost.hostId,
          message: `Auto-powered ON ${currentHost.hostId} to restart VM "${vm.name}"`,
          timestamp: now,
        });
      } else {
        // Assigned host is full! Auto-migrate if enabled, otherwise reject with exact reason
        const fullReason = currentHost
          ? `${currentHost.hostId} is full (${currentHost.freeVcpu} free vCPU, ${currentHost.freeRamGb} GB free RAM; VM needs ${vm.vcpu} vCPU, ${vm.ramGb} GB RAM)`
          : `Assigned host ${vm.hostId} unavailable`;

        if (!autoMigrate) {
          return res.status(409).json({
            error: `Cannot restart "${vm.name}": ${fullReason}.`,
            reason: fullReason,
          });
        }

        const altPlacement = selectHost({
          hosts,
          vcpu: vm.vcpu,
          ramGb: vm.ramGb,
          policy: settings.placementPolicy,
          excludeHostId: vm.hostId,
          autoWakeHost: settings.autoWakeHostOnDemand,
        });

        if (!altPlacement.host) {
          const rejectMsg = `Cannot restart "${vm.name}": ${fullReason}, and ${altPlacement.reason}`;
          await EventLog.create({
            eventType: 'PLACEMENT_REJECTED',
            vmId: vm._id,
            vmName: vm.name,
            tenantId: vm.tenantId,
            tenantName: vm.tenantName,
            actorId: req.user._id,
            actorRole: req.user.role,
            actorEmail: req.user.email,
            hostId: vm.hostId,
            vcpu: vm.vcpu,
            ramGb: vm.ramGb,
            message: rejectMsg,
            timestamp: now,
          });
          return res.status(409).json({ error: rejectMsg, reason: rejectMsg });
        }

        const previousHostId = vm.hostId;
        if (altPlacement.wokeUpHost) {
          await Host.updateOne(
            { hostId: altPlacement.host.hostId },
            { $set: { status: HOST_STATES.ONLINE, lastPoweredChangeAt: now } }
          );
        }

        vm.hostId = altPlacement.host.hostId;
        vm.migrationCount += 1;
        vm.privateIp = generatePrivateIp(altPlacement.host.hostId);
        migratedInfo = { from: previousHostId, to: altPlacement.host.hostId };

        await EventLog.create({
          eventType: 'VM_MIGRATED',
          vmId: vm._id,
          vmName: vm.name,
          tenantId: vm.tenantId,
          tenantName: vm.tenantName,
          actorId: req.user._id,
          actorRole: req.user.role,
          actorEmail: req.user.email,
          hostId: vm.hostId,
          sourceHostId: previousHostId,
          targetHostId: vm.hostId,
          vcpu: vm.vcpu,
          ramGb: vm.ramGb,
          message: `Auto-migrated VM "${vm.name}" from ${previousHostId} to ${vm.hostId} on restart (${previousHostId} had insufficient room)`,
          metadata: { trigger: 'restart-auto-migrate', policy: settings.placementPolicy },
          timestamp: now,
        });
      }

      vm.status = VM_STATES.RUNNING;
      vm.lastStartedAt = now;
      await vm.save();

      await EventLog.create({
        eventType: 'VM_STARTED',
        vmId: vm._id,
        vmName: vm.name,
        tenantId: vm.tenantId,
        tenantName: vm.tenantName,
        actorId: req.user._id,
        actorRole: req.user.role,
        actorEmail: req.user.email,
        hostId: vm.hostId,
        vcpu: vm.vcpu,
        ramGb: vm.ramGb,
        message: `Started VM "${vm.name}" on ${vm.hostId}; allocated ${vm.vcpu} vCPU and ${vm.ramGb} GB RAM`,
        timestamp: now,
      });

      await recordUtilizationSnapshot('vm-started');
      return res.json({
        message: migratedInfo
          ? `Original host ${migratedInfo.from} was full — VM "${vm.name}" auto-migrated to ${migratedInfo.to} and started.`
          : `VM "${vm.name}" started on ${vm.hostId}.`,
        migrated: migratedInfo,
        vm: { ...vm.toObject(), id: vm._id.toString() },
      });
    }

    // --- LIVE MIGRATE ---
    if (action === 'migrate') {
      if (vm.status !== VM_STATES.RUNNING) {
        return res.status(409).json({
          error: `Only running VMs can be live migrated. "${vm.name}" is currently ${vm.status}.`,
        });
      }
      if (!targetHostId) {
        return res.status(400).json({ error: 'targetHostId is required for live migration.' });
      }

      const targetHost = hosts.find((h) => h.hostId === targetHostId);
      const check = validateMigrationTarget(targetHost, vm);
      if (!check.ok) {
        return res.status(409).json({ error: check.reason, reason: check.reason });
      }

      const sourceHostId = vm.hostId;
      vm.hostId = targetHost.hostId;
      vm.migrationCount += 1;
      await vm.save();

      await EventLog.create({
        eventType: 'VM_MIGRATED',
        vmId: vm._id,
        vmName: vm.name,
        tenantId: vm.tenantId,
        tenantName: vm.tenantName,
        actorId: req.user._id,
        actorRole: req.user.role,
        actorEmail: req.user.email,
        hostId: targetHost.hostId,
        sourceHostId,
        targetHostId: targetHost.hostId,
        vcpu: vm.vcpu,
        ramGb: vm.ramGb,
        message: `Live migrated VM "${vm.name}" (${vm.vcpu} vCPU, ${vm.ramGb} GB RAM) from ${sourceHostId} to ${targetHost.hostId}`,
        metadata: { trigger: 'manual-admin-migration' },
        timestamp: now,
      });

      await recordUtilizationSnapshot('vm-migrated');
      return res.json({
        message: `Live migrated "${vm.name}" from ${sourceHostId} to ${targetHost.hostId}.`,
        vm: { ...vm.toObject(), id: vm._id.toString() },
      });
    }
  } catch (err) {
    next(err);
  }
});

// DELETE /api/vms/:id — Convenience alias to terminate a VM
router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const vm = await VM.findById(req.params.id);
    if (!vm) return res.status(404).json({ error: 'VM not found.' });

    if (req.user.role !== 'admin' && vm.tenantId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Forbidden: you cannot terminate another tenant\'s VM.' });
    }
    if (vm.status === VM_STATES.TERMINATED) {
      return res.json({ message: `VM "${vm.name}" is already terminated.`, vm: { ...vm.toObject(), id: vm._id.toString() } });
    }

    const now = new Date();
    const wasRunning = vm.status === VM_STATES.RUNNING;
    vm.status = VM_STATES.TERMINATED;
    vm.terminatedAt = now;
    if (wasRunning) vm.lastStoppedAt = now;
    await vm.save();

    await EventLog.create({
      eventType: 'VM_TERMINATED',
      vmId: vm._id,
      vmName: vm.name,
      tenantId: vm.tenantId,
      tenantName: vm.tenantName,
      actorId: req.user._id,
      actorRole: req.user.role,
      actorEmail: req.user.email,
      hostId: vm.hostId,
      vcpu: vm.vcpu,
      ramGb: vm.ramGb,
      message: `Terminated VM "${vm.name}" on ${vm.hostId}`,
      timestamp: now,
    });

    await recordUtilizationSnapshot('vm-terminated');
    res.json({ message: `VM "${vm.name}" terminated.`, vm: { ...vm.toObject(), id: vm._id.toString() } });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

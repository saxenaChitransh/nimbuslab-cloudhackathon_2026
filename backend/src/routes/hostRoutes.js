const express = require('express');
const Host = require('../models/Host');
const VM = require('../models/VM');
const EventLog = require('../models/EventLog');
const UtilizationSample = require('../models/UtilizationSample');
const { HOST_STATES, VM_STATES } = require('../config/systemConfig');
const { requireAuth, requireRole } = require('../middleware/auth');
const { syncHostAllocations, recordUtilizationSnapshot } = require('../services/hostSyncService');
const { planConsolidation } = require('../services/consolidationService');

const router = express.Router();

// GET /api/hosts — Live dashboard capacity (physical, virtual, used, free) for all 4 hosts
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const hosts = await syncHostAllocations();

    const clusterTotals = hosts.reduce(
      (acc, h) => {
        acc.totalHosts += 1;
        if (h.status === HOST_STATES.ONLINE) acc.onlineHosts += 1;
        else acc.poweredOffHosts += 1;
        acc.physicalCores += h.physicalCpuCores;
        acc.totalVcpu += h.totalVcpu;
        acc.usedVcpu += h.usedVcpu;
        acc.freeVcpu += h.status === HOST_STATES.ONLINE ? h.freeVcpu : 0;
        acc.physicalRamGb += h.physicalRamGb;
        acc.totalRamGb += h.totalRamGb;
        acc.usedRamGb += h.usedRamGb;
        acc.freeRamGb += h.status === HOST_STATES.ONLINE ? h.freeRamGb : 0;
        acc.runningVms += h.runningVms;
        acc.stoppedVms += h.stoppedVms;
        acc.totalPowerWatts += h.currentPowerWatts;
        return acc;
      },
      {
        totalHosts: 0,
        onlineHosts: 0,
        poweredOffHosts: 0,
        physicalCores: 0,
        totalVcpu: 0,
        usedVcpu: 0,
        freeVcpu: 0,
        physicalRamGb: 0,
        totalRamGb: 0,
        usedRamGb: 0,
        freeRamGb: 0,
        runningVms: 0,
        stoppedVms: 0,
        totalPowerWatts: 0,
      }
    );

    clusterTotals.cpuUtilizationPercent =
      clusterTotals.totalVcpu > 0
        ? Number(((clusterTotals.usedVcpu / clusterTotals.totalVcpu) * 100).toFixed(1))
        : 0;
    clusterTotals.ramUtilizationPercent =
      clusterTotals.totalRamGb > 0
        ? Number(((clusterTotals.usedRamGb / clusterTotals.totalRamGb) * 100).toFixed(1))
        : 0;
    clusterTotals.totalPowerWatts = Number(clusterTotals.totalPowerWatts.toFixed(1));

    // Tenant privacy: mask other tenant names in activeTenants for non-admins
    const visibleHosts =
      req.user.role === 'admin'
        ? hosts
        : hosts.map((h) => ({
            ...h,
            activeTenants: h.activeTenants.filter((t) => t === req.user.name),
          }));

    res.json({ hosts: visibleHosts, clusterTotals });
  } catch (err) {
    next(err);
  }
});

// GET /api/hosts/utilization-history — Time-series samples for the Utilization Heatmap bonus
router.get('/utilization-history', requireAuth, async (req, res, next) => {
  try {
    const limitPerHost = Math.min(24, Math.max(4, parseInt(req.query.limit, 10) || 16));
    const hosts = await syncHostAllocations();

    const samples = await UtilizationSample.find()
      .sort({ sampledAt: -1 })
      .limit(limitPerHost * hosts.length)
      .lean();

    const byHost = {};
    for (const h of hosts) {
      byHost[h.hostId] = [];
    }
    for (const s of samples) {
      if (byHost[s.hostId] && byHost[s.hostId].length < limitPerHost) {
        byHost[s.hostId].push(s);
      }
    }

    // Return chronologically oldest -> newest per host
    const series = hosts.map((h) => ({
      hostId: h.hostId,
      name: h.name,
      status: h.status,
      samples: (byHost[h.hostId] || []).reverse().map((s) => ({
        cpuPercent: s.cpuPercent,
        ramPercent: s.ramPercent,
        usedVcpu: s.usedVcpu,
        usedRamGb: s.usedRamGb,
        runningVms: s.runningVms,
        hostStatus: s.hostStatus,
        label: s.label,
        sampledAt: s.sampledAt,
      })),
    }));

    res.json({ series });
  } catch (err) {
    next(err);
  }
});

// POST /api/hosts/snapshot — Capture a fresh utilization snapshot in MongoDB
router.post('/snapshot', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const docs = await recordUtilizationSnapshot(req.body?.label || 'manual-snapshot');
    res.status(201).json({ message: 'Utilization snapshot captured.', samples: docs });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/hosts/:hostId/power — Admin toggles host power on/off (blocks powering off active hosts)
router.patch('/:hostId/power', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const { hostId } = req.params;
    const { status } = req.body || {};

    if (![HOST_STATES.ONLINE, HOST_STATES.POWERED_OFF].includes(status)) {
      return res.status(400).json({ error: 'Invalid status. Use "online" or "powered_off".' });
    }

    const host = await Host.findOne({ hostId });
    if (!host) {
      return res.status(404).json({ error: `Host "${hostId}" not found.` });
    }

    if (status === HOST_STATES.POWERED_OFF) {
      const runningCount = await VM.countDocuments({ hostId, status: VM_STATES.RUNNING });
      if (runningCount > 0) {
        return res.status(409).json({
          error: `Cannot power off ${hostId}: ${runningCount} running VM(s) are hosted on it. Migrate or stop them first.`,
        });
      }
    }

    if (host.status === status) {
      const hosts = await syncHostAllocations();
      return res.json({ host: hosts.find((h) => h.hostId === hostId), message: `Host ${hostId} is already ${status}.` });
    }

    host.status = status;
    host.lastPoweredChangeAt = new Date();
    await host.save();

    await EventLog.create({
      eventType: status === HOST_STATES.ONLINE ? 'HOST_POWER_ON' : 'HOST_POWER_OFF',
      actorId: req.user._id,
      actorRole: req.user.role,
      actorEmail: req.user.email,
      hostId: host.hostId,
      message: `Host ${host.hostId} was powered ${status === HOST_STATES.ONLINE ? 'ON' : 'OFF'} by ${req.user.email}`,
    });

    await recordUtilizationSnapshot(status === HOST_STATES.ONLINE ? 'host-on' : 'host-off');
    const hosts = await syncHostAllocations();
    res.json({
      host: hosts.find((h) => h.hostId === hostId),
      message: `Host ${hostId} is now ${status === HOST_STATES.ONLINE ? 'Online' : 'Powered Off'}.`,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/hosts/consolidate — BONUS: Pack running VMs onto fewest hosts & power off empty hosts
router.post('/consolidate', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const hosts = await syncHostAllocations();
    const runningVms = await VM.find({ status: VM_STATES.RUNNING });

    const plan = planConsolidation({ hosts, runningVms });

    if (!plan.feasible) {
      return res.status(409).json({ error: plan.reason, plan });
    }

    // Apply all live migrations
    for (const mig of plan.migrations) {
      await VM.updateOne(
        { _id: mig.vmId },
        {
          $set: {
            hostId: mig.targetHostId,
            placementPolicyUsed: 'consolidation',
          },
          $inc: { migrationCount: 1 },
        }
      );

      await EventLog.create({
        eventType: 'VM_MIGRATED',
        vmId: mig.vmId,
        vmName: mig.vmName,
        tenantId: mig.tenantId,
        tenantName: mig.tenantName,
        actorId: req.user._id,
        actorRole: req.user.role,
        actorEmail: req.user.email,
        hostId: mig.targetHostId,
        sourceHostId: mig.sourceHostId,
        targetHostId: mig.targetHostId,
        vcpu: mig.vcpu,
        ramGb: mig.ramGb,
        message: `Consolidated VM "${mig.vmName}" from ${mig.sourceHostId} to ${mig.targetHostId}`,
        metadata: { trigger: 'consolidation' },
      });
    }

    // Power off emptied hosts and ensure needed hosts are online
    for (const hostId of plan.hostsToKeepOnline) {
      const h = await Host.findOne({ hostId });
      if (h && h.status !== HOST_STATES.ONLINE) {
        h.status = HOST_STATES.ONLINE;
        h.lastPoweredChangeAt = new Date();
        await h.save();
        await EventLog.create({
          eventType: 'HOST_POWER_ON',
          actorId: req.user._id,
          actorRole: req.user.role,
          actorEmail: req.user.email,
          hostId,
          message: `Powered ON ${hostId} during VM consolidation`,
        });
      }
    }

    for (const hostId of plan.hostsToPowerOff) {
      const h = await Host.findOne({ hostId });
      if (h && h.status !== HOST_STATES.POWERED_OFF) {
        h.status = HOST_STATES.POWERED_OFF;
        h.lastPoweredChangeAt = new Date();
        await h.save();
        await EventLog.create({
          eventType: 'HOST_POWER_OFF',
          actorId: req.user._id,
          actorRole: req.user.role,
          actorEmail: req.user.email,
          hostId,
          message: `Powered OFF empty host ${hostId} after consolidation to save energy`,
        });
      }
    }

    await EventLog.create({
      eventType: 'CONSOLIDATION_RUN',
      actorId: req.user._id,
      actorRole: req.user.role,
      actorEmail: req.user.email,
      message: `Consolidation completed: ${plan.migrations.length} VM(s) migrated, ${plan.hostsToPowerOff.length} host(s) idle/powered off, saving ${plan.energy.wattsSaved} W (${plan.energy.kwhSavedPerDay} kWh/day)`,
      metadata: plan.energy,
    });

    await recordUtilizationSnapshot('consolidation');
    const updatedHosts = await syncHostAllocations();

    res.json({
      message:
        plan.migrations.length === 0 && plan.energy.wattsSaved === 0
          ? 'Cluster is already optimally consolidated.'
          : `Consolidated ${plan.migrations.length} VM(s) onto ${plan.energy.activeHostsAfter} host(s). Powered off ${plan.hostsToPowerOff.length} empty host(s), saving ${plan.energy.wattsSaved} W (${plan.energy.kwhSavedPerDay} kWh/day).`,
      migrationsCount: plan.migrations.length,
      migrations: plan.migrations.map((m) => ({
        vmName: m.vmName,
        sourceHostId: m.sourceHostId,
        targetHostId: m.targetHostId,
      })),
      hostsPoweredOff: plan.hostsToPowerOff,
      hostsOnline: plan.hostsToKeepOnline,
      energy: plan.energy,
      hosts: updatedHosts,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

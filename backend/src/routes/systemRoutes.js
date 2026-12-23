const express = require('express');
const EventLog = require('../models/EventLog');
const SystemSetting = require('../models/SystemSetting');
const User = require('../models/User');
const VM = require('../models/VM');
const AutoScaleGroup = require('../models/AutoScaleGroup');
const {
  PLACEMENT_POLICIES,
  DEFAULT_PLACEMENT_POLICY,
  OS_IMAGES,
  VM_STATES,
  HOST_STATES,
  AUTOSCALE_DEFAULTS,
} = require('../config/systemConfig');
const { requireAuth, requireRole } = require('../middleware/auth');
const { calculateBillingFromEvents } = require('../services/billingService');
const { syncHostAllocations, recordUtilizationSnapshot } = require('../services/hostSyncService');
const { selectHost } = require('../services/placementService');
const { recommendVmSpec } = require('../services/aiRecommendService');
const Host = require('../models/Host');

const router = express.Router();

// GET /api/settings
router.get('/settings', requireAuth, async (req, res, next) => {
  try {
    const doc = await SystemSetting.findOne({ key: 'global' }).lean();
    res.json({
      placementPolicy: doc?.placementPolicy || DEFAULT_PLACEMENT_POLICY,
      availablePolicies: PLACEMENT_POLICIES,
      autoWakeHostOnDemand: doc?.autoWakeHostOnDemand !== false,
      updatedBy: doc?.updatedBy || 'system',
      updatedAt: doc?.updatedAt || null,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/settings/placement — Admin switches best-fit <-> first-fit
router.patch('/settings/placement', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const { placementPolicy, autoWakeHostOnDemand } = req.body || {};
    if (placementPolicy && !PLACEMENT_POLICIES.includes(placementPolicy)) {
      return res.status(400).json({
        error: `Invalid placement policy. Allowed values: ${PLACEMENT_POLICIES.join(', ')}.`,
      });
    }

    const existing = await SystemSetting.findOne({ key: 'global' });
    const prevPolicy = existing?.placementPolicy || DEFAULT_PLACEMENT_POLICY;

    const update = { updatedBy: req.user.email };
    if (placementPolicy) update.placementPolicy = placementPolicy;
    if (typeof autoWakeHostOnDemand === 'boolean') update.autoWakeHostOnDemand = autoWakeHostOnDemand;

    const updated = await SystemSetting.findOneAndUpdate(
      { key: 'global' },
      { $set: update },
      { returnDocument: 'after', upsert: true }
    );

    if (placementPolicy && placementPolicy !== prevPolicy) {
      await EventLog.create({
        eventType: 'POLICY_CHANGED',
        actorId: req.user._id,
        actorRole: req.user.role,
        actorEmail: req.user.email,
        message: `Placement policy switched from ${prevPolicy} to ${placementPolicy} by ${req.user.email}`,
        metadata: { previous: prevPolicy, current: placementPolicy },
      });
    }

    res.json({
      message: `Placement policy updated to ${updated.placementPolicy}.`,
      placementPolicy: updated.placementPolicy,
      autoWakeHostOnDemand: updated.autoWakeHostOnDemand,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/events — Tenant-isolated event log
router.get('/events', requireAuth, async (req, res, next) => {
  try {
    const limit = Math.min(200, Math.max(10, parseInt(req.query.limit, 10) || 100));
    const filter = {};

    if (req.user.role === 'tenant') {
      filter.tenantId = req.user._id;
    } else if (req.query.tenantId) {
      filter.tenantId = req.query.tenantId;
    }

    if (req.query.eventType) filter.eventType = req.query.eventType;
    if (req.query.vmId) filter.vmId = req.query.vmId;

    const events = await EventLog.find(filter).sort({ timestamp: -1 }).limit(limit).lean();
    res.json({
      events: events.map((e) => ({
        id: e._id.toString(),
        eventType: e.eventType,
        vmId: e.vmId ? e.vmId.toString() : null,
        vmName: e.vmName,
        tenantId: e.tenantId ? e.tenantId.toString() : null,
        tenantName: e.tenantName,
        actorRole: e.actorRole,
        actorEmail: e.actorEmail,
        hostId: e.hostId,
        sourceHostId: e.sourceHostId,
        targetHostId: e.targetHostId,
        vcpu: e.vcpu,
        ramGb: e.ramGb,
        message: e.message,
        metadata: e.metadata,
        timestamp: e.timestamp,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/billing/summary — Admin global billing breakdown
router.get('/billing/summary', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const [tenants, vms, events] = await Promise.all([
      User.find({ role: 'tenant' }).sort({ name: 1 }),
      VM.find().lean(),
      EventLog.find({
        eventType: { $in: ['VM_CREATED', 'VM_STARTED', 'VM_STOPPED', 'VM_TERMINATED'] },
      })
        .sort({ timestamp: 1 })
        .lean(),
    ]);

    const now = new Date();
    const overall = calculateBillingFromEvents({ events, vms, asOf: now });

    const byTenant = tenants.map((t) => {
      const tid = t._id.toString();
      const tVms = vms.filter((v) => v.tenantId.toString() === tid);
      const tEvents = events.filter((e) => e.tenantId && e.tenantId.toString() === tid);
      const bill = calculateBillingFromEvents({ events: tEvents, vms: tVms, asOf: now });
      return {
        tenantId: tid,
        tenantName: t.name,
        organization: t.organization,
        email: t.email,
        ...bill.summary,
      };
    });

    res.json({
      ...overall.summary,
      rates: overall.rates,
      formula: overall.formula,
      asOf: overall.asOf,
      byTenant,
    });
  } catch (err) {
    next(err);
  }
});

// --- BONUS: Auto-Scaling Groups ---
router.get('/autoscale', requireAuth, async (req, res, next) => {
  try {
    const filter = req.user.role === 'admin' ? {} : { tenantId: req.user._id };
    const groups = await AutoScaleGroup.find(filter).sort({ createdAt: -1 }).lean();
    const vms = await VM.find({
      autoScaleGroupId: { $in: groups.map((g) => g._id) },
      status: { $ne: VM_STATES.TERMINATED },
    }).lean();

    const enriched = groups.map((g) => {
      const members = vms.filter(
        (v) => v.autoScaleGroupId && v.autoScaleGroupId.toString() === g._id.toString()
      );
      return {
        id: g._id.toString(),
        name: g.name,
        tenantId: g.tenantId.toString(),
        tenantName: g.tenantName,
        template: g.template,
        minInstances: g.minInstances,
        maxInstances: g.maxInstances,
        cpuThresholdPercent: g.cpuThresholdPercent,
        currentAvgCpuPercent: g.currentAvgCpuPercent,
        activeInstances: members.filter((m) => m.status === VM_STATES.RUNNING).length,
        totalInstances: members.length,
        lastScaledAt: g.lastScaledAt,
        lastActionMessage: g.lastActionMessage,
        scaleEventsCount: g.scaleEventsCount,
        members: members.map((m) => ({
          id: m._id.toString(),
          name: m.name,
          hostId: m.hostId,
          status: m.status,
        })),
      };
    });

    res.json({ groups: enriched });
  } catch (err) {
    next(err);
  }
});

router.post('/autoscale', requireAuth, async (req, res, next) => {
  try {
    const {
      name,
      tenantId,
      namePrefix,
      vcpu = 2,
      ramGb = 4,
      osImageId = 'ubuntu-24-04',
      minInstances = AUTOSCALE_DEFAULTS.defaultMinInstances,
      maxInstances = AUTOSCALE_DEFAULTS.defaultMaxInstances,
      cpuThresholdPercent = AUTOSCALE_DEFAULTS.defaultCpuThreshold,
    } = req.body || {};

    if (!name || !namePrefix) {
      return res.status(400).json({ error: 'Group name and VM name prefix are required.' });
    }

    const image = OS_IMAGES.find((i) => i.id === osImageId) || OS_IMAGES[0];
    let owner = req.user;
    if (req.user.role === 'admin' && tenantId) {
      const target = await User.findById(tenantId);
      if (target) owner = target;
    }

    const group = await AutoScaleGroup.create({
      name: String(name).trim(),
      tenantId: owner._id,
      tenantName: owner.name,
      template: {
        namePrefix: String(namePrefix).trim(),
        vcpu: Math.max(image.minVcpu, Number(vcpu) || 2),
        ramGb: Math.max(image.minRamGb, Number(ramGb) || 4),
        osImageId: image.id,
        osImageName: image.name,
      },
      minInstances: Number(minInstances),
      maxInstances: Number(maxInstances),
      cpuThresholdPercent: Number(cpuThresholdPercent),
      currentAvgCpuPercent: 45,
      lastActionMessage: `Created group; scales out above ${cpuThresholdPercent}% avg CPU.`,
    });

    await EventLog.create({
      eventType: 'AUTOSCALE_GROUP_CREATED',
      tenantId: owner._id,
      tenantName: owner.name,
      actorId: req.user._id,
      actorRole: req.user.role,
      actorEmail: req.user.email,
      message: `Created auto-scaling group "${group.name}" (threshold ${group.cpuThresholdPercent}% CPU, max ${group.maxInstances} VMs)`,
    });

    res.status(201).json({ group: { ...group.toObject(), id: group._id.toString() } });
  } catch (err) {
    next(err);
  }
});

// POST /api/autoscale/:id/evaluate — Checks simulated/reported CPU against threshold & launches a VM if exceeded
router.post('/autoscale/:id/evaluate', requireAuth, async (req, res, next) => {
  try {
    const group = await AutoScaleGroup.findById(req.params.id);
    if (!group) return res.status(404).json({ error: 'Auto-scaling group not found.' });

    if (req.user.role !== 'admin' && group.tenantId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Forbidden: cannot evaluate another tenant\'s scaling group.' });
    }

    const avgCpu = Math.min(100, Math.max(0, Number(req.body?.avgCpuPercent ?? group.currentAvgCpuPercent)));
    group.currentAvgCpuPercent = avgCpu;

    const activeCount = await VM.countDocuments({
      autoScaleGroupId: group._id,
      status: VM_STATES.RUNNING,
    });

    if (avgCpu <= group.cpuThresholdPercent) {
      group.lastActionMessage = `Avg CPU ${avgCpu}% is within threshold (≤ ${group.cpuThresholdPercent}%). No scale-out needed.`;
      await group.save();
      return res.json({ scaled: false, message: group.lastActionMessage, group });
    }

    if (activeCount >= group.maxInstances) {
      group.lastActionMessage = `Avg CPU ${avgCpu}% exceeds ${group.cpuThresholdPercent}%, but max capacity (${group.maxInstances} VMs) is reached.`;
      await group.save();
      return res.json({ scaled: false, message: group.lastActionMessage, group });
    }

    // Launch a real VM from template through the exact placement engine!
    const hosts = await syncHostAllocations();
    const settingsDoc = await SystemSetting.findOne({ key: 'global' }).lean();
    const policy = settingsDoc?.placementPolicy || DEFAULT_PLACEMENT_POLICY;

    const placement = selectHost({
      hosts,
      vcpu: group.template.vcpu,
      ramGb: group.template.ramGb,
      policy,
      autoWakeHost: settingsDoc?.autoWakeHostOnDemand !== false,
    });

    if (!placement.host) {
      group.lastActionMessage = `Scale-out blocked at ${avgCpu}% CPU: ${placement.reason}`;
      await group.save();
      await EventLog.create({
        eventType: 'PLACEMENT_REJECTED',
        tenantId: group.tenantId,
        tenantName: group.tenantName,
        actorId: req.user._id,
        actorRole: req.user.role,
        actorEmail: req.user.email,
        vcpu: group.template.vcpu,
        ramGb: group.template.ramGb,
        message: `Auto-scale rejected for "${group.name}": ${placement.reason}`,
      });
      return res.status(409).json({ scaled: false, error: placement.reason, group });
    }

    if (placement.wokeUpHost) {
      await Host.updateOne(
        { hostId: placement.host.hostId },
        { $set: { status: HOST_STATES.ONLINE, lastPoweredChangeAt: new Date() } }
      );
    }

    const now = new Date();
    const vmName = `${group.template.namePrefix}-${group.scaleEventsCount + 1}`;
    const hostNum = placement.host.hostId.replace(/\D/g, '') || '1';
    const vm = await VM.create({
      name: vmName,
      tenantId: group.tenantId,
      tenantName: group.tenantName,
      hostId: placement.host.hostId,
      vcpu: group.template.vcpu,
      ramGb: group.template.ramGb,
      osImageId: group.template.osImageId,
      osImageName: group.template.osImageName,
      status: VM_STATES.RUNNING,
      placementPolicyUsed: 'autoscale',
      privateIp: `10.240.${hostNum}.${Math.floor(Math.random() * 150) + 100}`,
      autoScaleGroupId: group._id,
      notes: `Auto-scaled from ${group.name} at ${avgCpu}% avg CPU`,
      lastStartedAt: now,
    });

    group.scaleEventsCount += 1;
    group.lastScaledAt = now;
    group.lastActionMessage = `Scaled out! Launched "${vm.name}" on ${vm.hostId} (avg CPU ${avgCpu}% > ${group.cpuThresholdPercent}%).`;
    await group.save();

    await EventLog.create({
      eventType: 'VM_CREATED',
      vmId: vm._id,
      vmName: vm.name,
      tenantId: group.tenantId,
      tenantName: group.tenantName,
      actorId: req.user._id,
      actorRole: 'system',
      actorEmail: 'autoscaler@nimbuslab.local',
      hostId: vm.hostId,
      vcpu: vm.vcpu,
      ramGb: vm.ramGb,
      message: `Auto-scaled VM "${vm.name}" (${vm.vcpu} vCPU, ${vm.ramGb} GB RAM) onto ${vm.hostId} from group "${group.name}"`,
      metadata: { initialStatus: 'running', trigger: 'autoscale', avgCpu, threshold: group.cpuThresholdPercent },
      timestamp: now,
    });

    await EventLog.create({
      eventType: 'AUTOSCALE_TRIGGERED',
      vmId: vm._id,
      vmName: vm.name,
      tenantId: group.tenantId,
      tenantName: group.tenantName,
      actorId: req.user._id,
      actorRole: req.user.role,
      actorEmail: req.user.email,
      hostId: vm.hostId,
      message: `Group "${group.name}" hit ${avgCpu}% CPU (> ${group.cpuThresholdPercent}%) — launched "${vm.name}" on ${vm.hostId}`,
      timestamp: now,
    });

    await recordUtilizationSnapshot('autoscale');
    res.status(201).json({
      scaled: true,
      message: group.lastActionMessage,
      vm: { ...vm.toObject(), id: vm._id.toString() },
      group: { ...group.toObject(), id: group._id.toString() },
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/autoscale/:id', requireAuth, async (req, res, next) => {
  try {
    const group = await AutoScaleGroup.findById(req.params.id);
    if (!group) return res.status(404).json({ error: 'Auto-scaling group not found.' });
    if (req.user.role !== 'admin' && group.tenantId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    await group.deleteOne();
    res.json({ message: `Deleted auto-scaling group "${group.name}".` });
  } catch (err) {
    next(err);
  }
});

// --- OPTIONAL AI BONUS: Natural-language VM sizing assistant ---
router.post('/ai/recommend', requireAuth, async (req, res, next) => {
  try {
    const { prompt } = req.body || {};
    if (!prompt || String(prompt).trim().length < 5) {
      return res.status(400).json({ error: 'Please describe the workload you need (at least 5 characters).' });
    }
    const recommendation = await recommendVmSpec(String(prompt).trim());
    res.json({ recommendation });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

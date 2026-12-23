const express = require('express');
const User = require('../models/User');
const VM = require('../models/VM');
const EventLog = require('../models/EventLog');
const { requireAuth, requireRole } = require('../middleware/auth');
const { calculateBillingFromEvents } = require('../services/billingService');

const router = express.Router();

// GET /api/tenants — Admin lists all tenants with VM counts & live event-based bill
router.get('/', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const tenants = await User.find({ role: 'tenant' }).sort({ createdAt: 1 });
    const [allVms, allEvents] = await Promise.all([
      VM.find().lean(),
      EventLog.find({
        eventType: { $in: ['VM_CREATED', 'VM_STARTED', 'VM_STOPPED', 'VM_TERMINATED'] },
      }).lean(),
    ]);

    const now = new Date();
    const list = tenants.map((t) => {
      const tid = t._id.toString();
      const tVms = allVms.filter((v) => v.tenantId.toString() === tid);
      const tEvents = allEvents.filter((e) => e.tenantId && e.tenantId.toString() === tid);
      const bill = calculateBillingFromEvents({ events: tEvents, vms: tVms, asOf: now });

      return {
        ...t.toSafeJSON(),
        runningVms: tVms.filter((v) => v.status === 'running').length,
        stoppedVms: tVms.filter((v) => v.status === 'stopped').length,
        terminatedVms: tVms.filter((v) => v.status === 'terminated').length,
        allocatedVcpu: tVms.filter((v) => v.status === 'running').reduce((s, v) => s + v.vcpu, 0),
        allocatedRamGb: tVms.filter((v) => v.status === 'running').reduce((s, v) => s + v.ramGb, 0),
        currentBillInr: bill.summary.totalAmount,
        totalRunningHours: bill.summary.totalRunningHours,
      };
    });

    res.json({ tenants: list });
  } catch (err) {
    next(err);
  }
});

// GET /api/tenants/:id/bill — Mandatory endpoint! Strict tenant isolation enforced.
router.get('/:id/bill', requireAuth, async (req, res, next) => {
  try {
    const targetId = req.params.id === 'me' ? req.user._id.toString() : req.params.id;

    if (req.user.role !== 'admin' && targetId !== req.user._id.toString()) {
      return res.status(403).json({
        error: 'Forbidden: you can only view your own billing statement.',
      });
    }

    const tenant = await User.findById(targetId);
    if (!tenant) {
      return res.status(404).json({ error: 'Tenant not found.' });
    }

    const [vms, events] = await Promise.all([
      VM.find({ tenantId: tenant._id }).lean(),
      EventLog.find({
        tenantId: tenant._id,
        eventType: { $in: ['VM_CREATED', 'VM_STARTED', 'VM_STOPPED', 'VM_TERMINATED'] },
      })
        .sort({ timestamp: 1 })
        .lean(),
    ]);

    const bill = calculateBillingFromEvents({ events, vms, asOf: new Date() });

    res.json({
      tenant: tenant.toSafeJSON(),
      ...bill,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

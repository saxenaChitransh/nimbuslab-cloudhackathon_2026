const mongoose = require('mongoose');

/**
 * Append-only EventLog — THE authoritative source for:
 *  1. Event-based metering & billing (every Running interval is derived from start/stop/terminate events)
 *  2. Audit trail for VM lifecycle, live migrations, consolidation, placement changes, and auto-scaling
 */
const eventLogSchema = new mongoose.Schema(
  {
    eventType: {
      type: String,
      required: true,
      enum: [
        'VM_CREATED',
        'VM_STARTED',
        'VM_STOPPED',
        'VM_TERMINATED',
        'VM_MIGRATED',
        'PLACEMENT_REJECTED',
        'POLICY_CHANGED',
        'HOST_POWER_ON',
        'HOST_POWER_OFF',
        'CONSOLIDATION_RUN',
        'AUTOSCALE_TRIGGERED',
        'AUTOSCALE_GROUP_CREATED',
      ],
      index: true,
    },
    vmId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VM',
      default: null,
      index: true,
    },
    vmName: {
      type: String,
      default: null,
    },
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    tenantName: {
      type: String,
      default: null,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actorRole: {
      type: String,
      default: 'system',
    },
    actorEmail: {
      type: String,
      default: 'system@nimbuslab.local',
    },
    hostId: {
      type: String,
      default: null,
    },
    sourceHostId: {
      type: String,
      default: null,
    },
    targetHostId: {
      type: String,
      default: null,
    },
    // Resource snapshot at the time of the event (keeps historical billing accurate)
    vcpu: {
      type: Number,
      default: 0,
    },
    ramGb: {
      type: Number,
      default: 0,
    },
    message: {
      type: String,
      required: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: false,
  }
);

eventLogSchema.index({ tenantId: 1, timestamp: 1 });
eventLogSchema.index({ vmId: 1, timestamp: 1 });

module.exports = mongoose.model('EventLog', eventLogSchema);

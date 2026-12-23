const mongoose = require('mongoose');
const { VM_STATES } = require('../config/systemConfig');

const vmSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
    },
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    tenantName: {
      type: String,
      required: true,
    },
    hostId: {
      type: String,
      required: true,
      index: true,
    },
    vcpu: {
      type: Number,
      required: true,
      min: 1,
    },
    ramGb: {
      type: Number,
      required: true,
      min: 1,
    },
    osImageId: {
      type: String,
      required: true,
    },
    osImageName: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: Object.values(VM_STATES),
      default: VM_STATES.RUNNING,
      index: true,
    },
    placementPolicyUsed: {
      type: String,
      enum: ['best-fit', 'first-fit', 'consolidation', 'manual', 'autoscale'],
      default: 'best-fit',
    },
    privateIp: {
      type: String,
      required: true,
    },
    autoScaleGroupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AutoScaleGroup',
      default: null,
    },
    notes: {
      type: String,
      maxlength: 200,
      default: '',
    },
    lastStartedAt: {
      type: Date,
      default: null,
    },
    lastStoppedAt: {
      type: Date,
      default: null,
    },
    terminatedAt: {
      type: Date,
      default: null,
    },
    migrationCount: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

vmSchema.index({ tenantId: 1, status: 1 });
vmSchema.index({ hostId: 1, status: 1 });

module.exports = mongoose.model('VM', vmSchema);

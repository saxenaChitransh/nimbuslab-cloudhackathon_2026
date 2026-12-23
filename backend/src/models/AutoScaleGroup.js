const mongoose = require('mongoose');
const { AUTOSCALE_DEFAULTS } = require('../config/systemConfig');

const autoScaleGroupSchema = new mongoose.Schema(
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
    template: {
      namePrefix: { type: String, required: true, trim: true },
      vcpu: { type: Number, required: true, min: 1 },
      ramGb: { type: Number, required: true, min: 1 },
      osImageId: { type: String, required: true },
      osImageName: { type: String, required: true },
    },
    minInstances: {
      type: Number,
      default: AUTOSCALE_DEFAULTS.defaultMinInstances,
      min: 0,
      max: 16,
    },
    maxInstances: {
      type: Number,
      default: AUTOSCALE_DEFAULTS.defaultMaxInstances,
      min: 1,
      max: 16,
    },
    cpuThresholdPercent: {
      type: Number,
      default: AUTOSCALE_DEFAULTS.defaultCpuThreshold,
      min: 10,
      max: 100,
    },
    currentAvgCpuPercent: {
      type: Number,
      default: 40,
      min: 0,
      max: 100,
    },
    lastScaledAt: {
      type: Date,
      default: null,
    },
    lastActionMessage: {
      type: String,
      default: 'Monitoring group load.',
    },
    scaleEventsCount: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('AutoScaleGroup', autoScaleGroupSchema);

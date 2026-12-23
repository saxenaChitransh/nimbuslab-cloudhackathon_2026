const mongoose = require('mongoose');

const utilizationSampleSchema = new mongoose.Schema(
  {
    hostId: {
      type: String,
      required: true,
      index: true,
    },
    cpuPercent: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    ramPercent: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    usedVcpu: {
      type: Number,
      required: true,
    },
    usedRamGb: {
      type: Number,
      required: true,
    },
    runningVms: {
      type: Number,
      default: 0,
    },
    hostStatus: {
      type: String,
      default: 'online',
    },
    label: {
      type: String,
      default: '',
    },
    sampledAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { timestamps: false }
);

utilizationSampleSchema.index({ hostId: 1, sampledAt: -1 });

module.exports = mongoose.model('UtilizationSample', utilizationSampleSchema);

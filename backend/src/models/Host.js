const mongoose = require('mongoose');
const { HOST_STATES } = require('../config/systemConfig');

const hostSchema = new mongoose.Schema(
  {
    hostId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    zone: {
      type: String,
      default: 'rack-a',
    },
    ipAddress: {
      type: String,
      required: true,
    },
    hypervisor: {
      type: String,
      default: 'KVM / QEMU 8.2 (Simulated)',
    },
    physicalCpuCores: {
      type: Number,
      required: true,
    },
    cpuOvercommitRatio: {
      type: Number,
      required: true,
    },
    totalVcpu: {
      type: Number,
      required: true,
    },
    physicalRamGb: {
      type: Number,
      required: true,
    },
    ramOvercommitRatio: {
      type: Number,
      required: true,
    },
    totalRamGb: {
      type: Number,
      required: true,
    },
    usedVcpu: {
      type: Number,
      default: 0,
      min: 0,
    },
    usedRamGb: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: Object.values(HOST_STATES),
      default: HOST_STATES.ONLINE,
      index: true,
    },
    idlePowerWatts: {
      type: Number,
      default: 110,
    },
    maxPowerWatts: {
      type: Number,
      default: 340,
    },
    lastPoweredChangeAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Host', hostSchema);

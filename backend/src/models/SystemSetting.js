const mongoose = require('mongoose');
const { DEFAULT_PLACEMENT_POLICY, PLACEMENT_POLICIES } = require('../config/systemConfig');

const systemSettingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: 'global',
    },
    placementPolicy: {
      type: String,
      enum: PLACEMENT_POLICIES,
      default: DEFAULT_PLACEMENT_POLICY,
    },
    autoWakeHostOnDemand: {
      type: Boolean,
      default: true,
    },
    updatedBy: {
      type: String,
      default: 'system',
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('SystemSetting', systemSettingSchema);

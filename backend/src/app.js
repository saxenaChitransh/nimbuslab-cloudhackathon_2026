
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const systemConfig = require('./config/systemConfig');
const { getDatabaseStatus } = require('./config/db');

const authRoutes = require('./routes/authRoutes');
const hostRoutes = require('./routes/hostRoutes');
const vmRoutes = require('./routes/vmRoutes');
const tenantRoutes = require('./routes/tenantRoutes');
const systemRoutes = require('./routes/systemRoutes');

const {
  notFoundHandler,
  errorHandler
} = require('./middleware/errorHandler');

const app = express();

app.use(helmet());

// CORS CONFIGURATION
const defaultOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174'
];

const configuredOrigins = (process.env.CLIENT_URL || '')
  .split(',')
  .map(origin => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);

const allowedOrigins = [
  ...new Set([...defaultOrigins, ...configuredOrigins])
];

console.log('Allowed frontend origins:', allowedOrigins);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin.replace(/\/$/, ''))) {
      return callback(null, true);
    }

    console.error('Blocked CORS origin:', origin);
    return callback(new Error(`CORS blocked origin: ${origin}`));
  },
  credentials: true
}));

app.use(express.json({ limit: '1mb' }));

// HEALTH CHECK
app.get('/health', (req, res) => {
  const commit =
    process.env.RENDER_GIT_COMMIT ||
    process.env.GIT_COMMIT ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    'local-dev';

  res.status(200).json({
    roll_no: process.env.ROLL_NO || 'SET_ROLL_NO_ENV',
    problem: systemConfig.PROBLEM_NUMBER,
    commit: commit.slice(0, 12),
    status: 'ok',
    service: systemConfig.APP_NAME,
    database: getDatabaseStatus(),
    timestamp: new Date().toISOString()
  });
});

// SYSTEM CONFIGURATION
app.get('/api/config', (req, res) => {
  res.json({
    appName: systemConfig.APP_NAME,
    problemNumber: systemConfig.PROBLEM_NUMBER,
    physicalHosts: systemConfig.PHYSICAL_HOSTS,
    physicalCpuCoresPerHost: systemConfig.PHYSICAL_CPU_CORES_PER_HOST,
    ramGbPerHost: systemConfig.RAM_GB_PER_HOST,
    cpuOvercommitRatio: systemConfig.CPU_OVERCOMMIT_RATIO,
    ramOvercommitRatio: systemConfig.RAM_OVERCOMMIT_RATIO,
    vcpuPerHost: systemConfig.VCPU_PER_HOST,
    effectiveRamGbPerHost: systemConfig.EFFECTIVE_RAM_GB_PER_HOST,
    defaultPlacementPolicy: systemConfig.DEFAULT_PLACEMENT_POLICY,
    placementPolicies: systemConfig.PLACEMENT_POLICIES,
    billingRates: systemConfig.BILLING_RATES,
    vmLimits: systemConfig.VM_LIMITS,
    osImages: systemConfig.OS_IMAGES,
    energyConfig: systemConfig.ENERGY_CONFIG,
    aiEnabled: Boolean(process.env.HF_API_TOKEN)
  });
});

// API ROUTES
app.use('/api/auth', authRoutes);
app.use('/api/hosts', hostRoutes);
app.use('/api/vms', vmRoutes);
app.use('/api/tenants', tenantRoutes);
app.use('/api', systemRoutes);

// ERROR HANDLERS
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;

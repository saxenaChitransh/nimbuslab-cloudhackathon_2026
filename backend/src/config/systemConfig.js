/**
 * NimbusLab — Single Source of Truth for ALL Compulsory System Parameters
 * Cloud Hackathon 2026 · Problem 1: Mini IaaS Console
 *
 * Viva Tip: Change any parameter here (e.g., PHYSICAL_HOSTS, CPU_OVERCOMMIT_RATIO,
 * BILLING_RATES, or DEFAULT_PLACEMENT_POLICY) and redeploy — the entire placement
 * engine, billing calculator, host seeder, and frontend console read from this file.
 */

const PHYSICAL_HOSTS = 4;
const PHYSICAL_CPU_CORES_PER_HOST = 16;
const RAM_GB_PER_HOST = 32;
const CPU_OVERCOMMIT_RATIO = 1.5; // 16 * 1.5 = 24 vCPU per host
const RAM_OVERCOMMIT_RATIO = 1.0; // RAM is NEVER overcommitted

const VCPU_PER_HOST = Math.floor(PHYSICAL_CPU_CORES_PER_HOST * CPU_OVERCOMMIT_RATIO); // 24 vCPU
const EFFECTIVE_RAM_GB_PER_HOST = Math.floor(RAM_GB_PER_HOST * RAM_OVERCOMMIT_RATIO); // 32 GB

const PLACEMENT_POLICIES = ['best-fit', 'first-fit'];
const DEFAULT_PLACEMENT_POLICY = 'best-fit';

const BILLING_RATES = {
  currency: 'INR',
  symbol: '₹',
  perVcpuHour: 3.0,   // ₹3 per vCPU-hour
  perRamGbHour: 0.5,  // ₹0.50 per GB-hour of RAM
};

const VM_STATES = {
  RUNNING: 'running',
  STOPPED: 'stopped',
  TERMINATED: 'terminated',
};

const HOST_STATES = {
  ONLINE: 'online',
  POWERED_OFF: 'powered_off',
};

const VM_LIMITS = {
  minVcpu: 1,
  maxVcpu: VCPU_PER_HOST,
  minRamGb: 1,
  maxRamGb: EFFECTIVE_RAM_GB_PER_HOST,
};

// Catalog of simulated physical hosts (scaled automatically from PHYSICAL_HOSTS)
const HOST_DEFINITIONS = Array.from({ length: PHYSICAL_HOSTS }, (_, idx) => {
  const num = idx + 1;
  return {
    hostId: `host-0${num}`,
    name: `Nimbus Host 0${num}`,
    zone: idx < 2 ? 'rack-a' : 'rack-b',
    ipAddress: `10.10.0.${10 + num}`,
    hypervisor: 'KVM / QEMU 8.2 (Simulated)',
    physicalCpuCores: PHYSICAL_CPU_CORES_PER_HOST,
    cpuOvercommitRatio: CPU_OVERCOMMIT_RATIO,
    totalVcpu: VCPU_PER_HOST,
    physicalRamGb: RAM_GB_PER_HOST,
    ramOvercommitRatio: RAM_OVERCOMMIT_RATIO,
    totalRamGb: EFFECTIVE_RAM_GB_PER_HOST,
    idlePowerWatts: 110,  // Baseline server idle draw (used by consolidation energy model)
    maxPowerWatts: 340,   // Server draw at 100% load
  };
});

// Catalog of >= 4 OS images (we provide 5 realistic lab/server images)
const OS_IMAGES = [
  {
    id: 'ubuntu-24-04',
    name: 'Ubuntu 24.04 LTS',
    family: 'Linux',
    version: '24.04 Noble',
    minVcpu: 1,
    minRamGb: 1,
    defaultUser: 'ubuntu',
    description: 'General-purpose Linux server ideal for web services, Docker, and cloud labs.',
    tag: 'Recommended',
  },
  {
    id: 'python-lab-ubuntu',
    name: 'Ubuntu 24.04 · Python & ML Lab',
    family: 'Linux',
    version: '24.04 + Py3.12',
    minVcpu: 2,
    minRamGb: 4,
    defaultUser: 'student',
    description: 'Pre-configured with Python 3.12, JupyterLab, NumPy, Pandas, and scikit-learn.',
    tag: 'Education',
  },
  {
    id: 'debian-12',
    name: 'Debian 12 (Bookworm)',
    family: 'Linux',
    version: '12.7 Stable',
    minVcpu: 1,
    minRamGb: 1,
    defaultUser: 'debian',
    description: 'Rock-solid minimal server distribution for databases and backend APIs.',
    tag: 'Stable',
  },
  {
    id: 'alpine-3-20',
    name: 'Alpine Linux 3.20',
    family: 'Linux',
    version: '3.20 Minimal',
    minVcpu: 1,
    minRamGb: 1,
    defaultUser: 'root',
    description: 'Ultra-lightweight container-friendly Linux image with tiny memory footprint.',
    tag: 'Lightweight',
  },
  {
    id: 'rocky-9',
    name: 'Rocky Linux 9',
    family: 'Enterprise Linux',
    version: '9.4 Blue Onyx',
    minVcpu: 2,
    minRamGb: 2,
    defaultUser: 'rocky',
    description: 'RHEL-compatible enterprise OS for systems engineering and security courses.',
    tag: 'Enterprise',
  },
];

// Energy estimation parameters for Consolidation Bonus
const ENERGY_CONFIG = {
  electricityCostPerKwhInr: 8.0, // Typical commercial tariff ₹8 / kWh
  co2KgPerKwh: 0.71,             // India grid average emission factor
};

// Auto-scaling defaults (Bonus)
const AUTOSCALE_DEFAULTS = {
  defaultCpuThreshold: 75,
  defaultMinInstances: 1,
  defaultMaxInstances: 5,
};

// Utilization heatmap retention
const HEATMAP_CONFIG = {
  maxSamplesPerHost: 24,
};

module.exports = {
  PROBLEM_NUMBER: 1,
  APP_NAME: 'NimbusLab',
  PHYSICAL_HOSTS,
  PHYSICAL_CPU_CORES_PER_HOST,
  RAM_GB_PER_HOST,
  CPU_OVERCOMMIT_RATIO,
  RAM_OVERCOMMIT_RATIO,
  VCPU_PER_HOST,
  EFFECTIVE_RAM_GB_PER_HOST,
  PLACEMENT_POLICIES,
  DEFAULT_PLACEMENT_POLICY,
  BILLING_RATES,
  VM_STATES,
  HOST_STATES,
  VM_LIMITS,
  HOST_DEFINITIONS,
  OS_IMAGES,
  ENERGY_CONFIG,
  AUTOSCALE_DEFAULTS,
  HEATMAP_CONFIG,
};

const { BILLING_RATES } = require('../config/systemConfig');

const MS_PER_HOUR = 1000 * 60 * 60;

/**
 * Pure event-based billing calculator.
 *
 * STRICT RULE (Hackathon PDF):
 *   Every bill is worked out EXCLUSIVELY from the EventLog using the start and stop
 *   time of every Running period — NEVER from `now - vm.createdAt`.
 *
 * Lifecycle state transitions parsed per VM:
 *   - Opens a Running interval:  VM_CREATED (if started running), VM_STARTED
 *   - Closes a Running interval: VM_STOPPED, VM_TERMINATED
 *   - Still open at `asOfTime`:  billed up to `asOfTime` (ongoing Running period)
 *   - VM_MIGRATED:               does NOT close or double-bill the Running interval
 */
function calculateBillingFromEvents({ events, vms = [], asOf = new Date(), rates = BILLING_RATES }) {
  const asOfMs = asOf instanceof Date ? asOf.getTime() : new Date(asOf).getTime();

  // Map VM metadata for display (fallback to event fields if VM record unavailable)
  const vmMap = new Map();
  for (const vm of vms) {
    vmMap.set(vm._id.toString(), vm);
  }

  // Group relevant lifecycle events chronologically per VM
  const eventsByVm = new Map();
  const billingEventTypes = new Set(['VM_CREATED', 'VM_STARTED', 'VM_STOPPED', 'VM_TERMINATED']);

  const sortedEvents = [...events]
    .filter((ev) => ev.vmId && billingEventTypes.has(ev.eventType))
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  for (const ev of sortedEvents) {
    const key = ev.vmId.toString();
    if (!eventsByVm.has(key)) {
      eventsByVm.set(key, []);
    }
    eventsByVm.get(key).push(ev);
  }

  const vmBills = [];
  let totalVcpuHours = 0;
  let totalRamGbHours = 0;
  let totalVcpuCost = 0;
  let totalRamCost = 0;
  let totalRunningSeconds = 0;
  let totalIntervals = 0;

  for (const [vmId, vmEvents] of eventsByVm.entries()) {
    const vmDoc = vmMap.get(vmId);
    const intervals = [];
    let openStart = null;
    let vmVcpu = vmDoc?.vcpu || 0;
    let vmRamGb = vmDoc?.ramGb || 0;
    const vmName = vmDoc?.name || vmEvents[0]?.vmName || `vm-${vmId.slice(-6)}`;
    const vmStatus = vmDoc?.status || 'terminated';
    const hostId = vmDoc?.hostId || vmEvents[vmEvents.length - 1]?.hostId || 'unknown';
    const osImageName = vmDoc?.osImageName || '';

    for (const ev of vmEvents) {
      const evTimeMs = new Date(ev.timestamp).getTime();
      const evVcpu = ev.vcpu || vmVcpu;
      const evRamGb = ev.ramGb || vmRamGb;

      if (ev.eventType === 'VM_CREATED') {
        vmVcpu = evVcpu;
        vmRamGb = evRamGb;
        // Only open interval if VM was created in running state (default true)
        const initialStatus = ev.metadata?.initialStatus || 'running';
        if (initialStatus === 'running' && !openStart) {
          openStart = {
            startAt: new Date(evTimeMs),
            startEventType: ev.eventType,
            vcpu: evVcpu,
            ramGb: evRamGb,
          };
        }
      } else if (ev.eventType === 'VM_STARTED') {
        if (!openStart) {
          openStart = {
            startAt: new Date(evTimeMs),
            startEventType: ev.eventType,
            vcpu: evVcpu,
            ramGb: evRamGb,
          };
        }
      } else if (ev.eventType === 'VM_STOPPED' || ev.eventType === 'VM_TERMINATED') {
        if (openStart) {
          const durationMs = Math.max(0, evTimeMs - openStart.startAt.getTime());
          const durationHours = durationMs / MS_PER_HOUR;
          const vcpuHours = durationHours * openStart.vcpu;
          const ramGbHours = durationHours * openStart.ramGb;
          const vcpuCost = vcpuHours * rates.perVcpuHour;
          const ramCost = ramGbHours * rates.perRamGbHour;

          intervals.push({
            startAt: openStart.startAt.toISOString(),
            stopAt: new Date(evTimeMs).toISOString(),
            startEvent: openStart.startEventType,
            stopEvent: ev.eventType,
            isActive: false,
            vcpu: openStart.vcpu,
            ramGb: openStart.ramGb,
            durationSeconds: Number((durationMs / 1000).toFixed(2)),
            durationHours: Number(durationHours.toFixed(6)),
            vcpuHours: Number(vcpuHours.toFixed(6)),
            ramGbHours: Number(ramGbHours.toFixed(6)),
            vcpuCost: Number(vcpuCost.toFixed(4)),
            ramCost: Number(ramCost.toFixed(4)),
            totalCost: Number((vcpuCost + ramCost).toFixed(4)),
          });

          openStart = null;
        }
      }
    }

    // If VM is still running (an unclosed start event), accrue up to asOf
    if (openStart && asOfMs >= openStart.startAt.getTime()) {
      const durationMs = Math.max(0, asOfMs - openStart.startAt.getTime());
      const durationHours = durationMs / MS_PER_HOUR;
      const vcpuHours = durationHours * openStart.vcpu;
      const ramGbHours = durationHours * openStart.ramGb;
      const vcpuCost = vcpuHours * rates.perVcpuHour;
      const ramCost = ramGbHours * rates.perRamGbHour;

      intervals.push({
        startAt: openStart.startAt.toISOString(),
        stopAt: null,
        startEvent: openStart.startEventType,
        stopEvent: 'STILL_RUNNING',
        isActive: true,
        vcpu: openStart.vcpu,
        ramGb: openStart.ramGb,
        durationSeconds: Number((durationMs / 1000).toFixed(2)),
        durationHours: Number(durationHours.toFixed(6)),
        vcpuHours: Number(vcpuHours.toFixed(6)),
        ramGbHours: Number(ramGbHours.toFixed(6)),
        vcpuCost: Number(vcpuCost.toFixed(4)),
        ramCost: Number(ramCost.toFixed(4)),
        totalCost: Number((vcpuCost + ramCost).toFixed(4)),
      });
    }

    const vmDurationSec = intervals.reduce((acc, i) => acc + i.durationSeconds, 0);
    const vmVcpuHours = intervals.reduce((acc, i) => acc + i.vcpuHours, 0);
    const vmRamGbHours = intervals.reduce((acc, i) => acc + i.ramGbHours, 0);
    const vmVcpuCost = intervals.reduce((acc, i) => acc + i.vcpuCost, 0);
    const vmRamCost = intervals.reduce((acc, i) => acc + i.ramCost, 0);
    const vmTotalCost = vmVcpuCost + vmRamCost;

    totalRunningSeconds += vmDurationSec;
    totalVcpuHours += vmVcpuHours;
    totalRamGbHours += vmRamGbHours;
    totalVcpuCost += vmVcpuCost;
    totalRamCost += vmRamCost;
    totalIntervals += intervals.length;

    vmBills.push({
      vmId,
      vmName,
      status: vmStatus,
      hostId,
      osImageName,
      vcpu: vmVcpu,
      ramGb: vmRamGb,
      runningPeriodCount: intervals.length,
      totalRunningSeconds: Number(vmDurationSec.toFixed(2)),
      totalRunningHours: Number((vmDurationSec / 3600).toFixed(4)),
      vcpuHours: Number(vmVcpuHours.toFixed(4)),
      ramGbHours: Number(vmRamGbHours.toFixed(4)),
      vcpuCost: Number(vmVcpuCost.toFixed(2)),
      ramCost: Number(vmRamCost.toFixed(2)),
      totalCost: Number(vmTotalCost.toFixed(2)),
      intervals,
    });
  }

  // Sort highest bill first
  vmBills.sort((a, b) => b.totalCost - a.totalCost);

  return {
    asOf: new Date(asOfMs).toISOString(),
    methodology: 'event-based-running-intervals',
    formula: `${rates.symbol}${rates.perVcpuHour}/vCPU-hour + ${rates.symbol}${rates.perRamGbHour}/GB-hour (computed strictly from EventLog Running intervals)`,
    rates,
    summary: {
      totalVmsBilled: vmBills.length,
      totalRunningIntervals: totalIntervals,
      totalRunningSeconds: Number(totalRunningSeconds.toFixed(2)),
      totalRunningHours: Number((totalRunningSeconds / 3600).toFixed(4)),
      totalVcpuHours: Number(totalVcpuHours.toFixed(4)),
      totalRamGbHours: Number(totalRamGbHours.toFixed(4)),
      totalVcpuCost: Number(totalVcpuCost.toFixed(2)),
      totalRamCost: Number(totalRamCost.toFixed(2)),
      totalAmount: Number((totalVcpuCost + totalRamCost).toFixed(2)),
    },
    vms: vmBills,
  };
}

module.exports = {
  calculateBillingFromEvents,
};

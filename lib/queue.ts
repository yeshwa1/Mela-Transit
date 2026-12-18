import type { QueueSummary, TransitReport } from './types';

export const QUEUE_WINDOW_MS = 45 * 60 * 1000;

const QUEUE_TYPES = new Set([
  'queue_none',
  'queue_15',
  'queue_30',
  'no_taxis',
]);

const TYPE_MINUTES: Record<string, number> = {
  queue_none: 0,
  queue_15: 15,
  queue_30: 30,
  no_taxis: 45,
};

export function aggregateQueue(
  reports: TransitReport[],
  nodeId: string,
  now = Date.now(),
): QueueSummary {
  const relevant = reports.filter((report) => {
    if (report.targetType !== 'node' || report.targetId !== nodeId) return false;
    if (!QUEUE_TYPES.has(report.reportType)) return false;
    const created = Date.parse(report.createdAt);
    return Number.isFinite(created) && created <= now && now - created <= QUEUE_WINDOW_MS;
  });

  if (relevant.length === 0) {
    return { level: 'unknown', estimatedMinutes: 0, reportCount: 0 };
  }

  let weightedMinutes = 0;
  let totalWeight = 0;
  let newest = 0;

  for (const report of relevant) {
    const created = Date.parse(report.createdAt);
    const age = Math.max(0, now - created);
    const recency = Math.max(0.1, 1 - age / QUEUE_WINDOW_MS);
    const weight = Math.max(0.1, report.trustWeight) * recency;
    const minutes = report.valueMinutes ?? TYPE_MINUTES[report.reportType] ?? 0;
    weightedMinutes += minutes * weight;
    totalWeight += weight;
    newest = Math.max(newest, created);
  }

  const estimatedMinutes = Math.round(weightedMinutes / totalWeight);
  const level =
    estimatedMinutes < 3
      ? 'none'
      : estimatedMinutes < 12
        ? 'light'
        : estimatedMinutes < 25
          ? 'moderate'
          : 'heavy';

  return {
    level,
    estimatedMinutes,
    reportCount: relevant.length,
    updatedAt: new Date(newest).toISOString(),
  };
}

export function isQueueReportType(reportType: string): boolean {
  return QUEUE_TYPES.has(reportType);
}

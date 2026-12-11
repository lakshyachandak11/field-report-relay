import { CRITICAL_SCORE, STALE_AFTER_MS } from "./reports";
import type { FieldReport } from "./reports-api";

export function isActive(report: FieldReport): boolean {
  return report.status !== "Resolved";
}

export function isStale(report: FieldReport, now: number): boolean {
  return now - new Date(report.last_updated_at).getTime() > STALE_AFTER_MS;
}

/** Resolved cases leave the priority queue and are kept in the archive. */
export function splitByResolved(reports: FieldReport[]) {
  return {
    queue: reports.filter(isActive),
    archive: reports.filter((report) => !isActive(report)),
  };
}

/** Open requests that nobody owns yet, or that nobody has touched for over 15 minutes. */
export function needsAttention(report: FieldReport, now: number): boolean {
  return isActive(report) && (report.status === "Unassigned" || isStale(report, now));
}

/**
 * A report arrived out of order when the server had already received a report
 * that was written later in the field.
 */
export function findOutOfOrderIds(reports: FieldReport[]): Set<string> {
  const byArrival = reports.toSorted(
    (a, b) => new Date(a.synced_at_server).getTime() - new Date(b.synced_at_server).getTime(),
  );
  const ids = new Set<string>();
  let latestDeviceTime = Number.NEGATIVE_INFINITY;
  for (const report of byArrival) {
    const deviceTime = new Date(report.created_at_device).getTime();
    if (deviceTime < latestDeviceTime) ids.add(report.id);
    else latestDeviceTime = deviceTime;
  }
  return ids;
}

export function summarize(reports: FieldReport[], now: number) {
  const active = reports.filter(isActive);
  return {
    totalActive: active.length,
    critical: active.filter((r) => r.priority_score >= CRITICAL_SCORE).length,
    duplicatesMerged: reports.reduce((sum, r) => sum + Math.max(0, r.duplicate_count - 1), 0),
    attention: reports.filter((r) => needsAttention(r, now)).length,
  };
}

export function formatDelay(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

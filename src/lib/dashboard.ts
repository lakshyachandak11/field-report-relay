import { matchesLocationFilter, parseLocationParts } from "./bengaluru-locations";
import {
  CRITICAL_SCORE,
  STALE_AFTER_MS,
  normalizeApiStatus,
  type DisasterType,
  type FieldReport,
  type IncidentType,
} from "./reports";

export type QueueSortMode = "priority" | "pincode" | "area";

export interface QueueFilterOptions {
  locationQuery: string;
  disasterType: DisasterType | "ALL";
  helpType: IncidentType | "ALL";
}

export function filterAndSortReports(
  reports: FieldReport[],
  filters: string | QueueFilterOptions,
  sortMode: QueueSortMode,
): FieldReport[] {
  const opts: QueueFilterOptions =
    typeof filters === "string"
      ? { locationQuery: filters, disasterType: "ALL", helpType: "ALL" }
      : filters;

  const filtered = reports.filter((r) => {
    if (opts.locationQuery.trim() && !matchesLocationFilter(r.location, opts.locationQuery)) {
      return false;
    }
    if (opts.disasterType !== "ALL" && r.disasterType !== opts.disasterType) {
      return false;
    }
    if (opts.helpType !== "ALL" && r.incident_type !== opts.helpType) {
      return false;
    }
    return true;
  });

  switch (sortMode) {
    case "priority":
      return filtered.toSorted(
        (a, b) => b.priority_score - a.priority_score || b.client_timestamp - a.client_timestamp,
      );
    case "pincode":
      return filtered.toSorted((a, b) => {
        const pinA = a.pincode ?? parseLocationParts(a.location).pincode ?? "999999";
        const pinB = b.pincode ?? parseLocationParts(b.location).pincode ?? "999999";
        return pinA.localeCompare(pinB) || b.priority_score - a.priority_score;
      });
    case "area":
      return filtered.toSorted((a, b) => {
        const areaA = a.area ?? parseLocationParts(a.location).areaText;
        const areaB = b.area ?? parseLocationParts(b.location).areaText;
        return areaA.localeCompare(areaB) || b.priority_score - a.priority_score;
      });
  }
}

export function isActive(report: FieldReport): boolean {
  return normalizeApiStatus(report.status) !== "RESOLVED";
}

export function isUnassigned(report: FieldReport): boolean {
  return normalizeApiStatus(report.status) === "UNASSIGNED";
}

export function isStale(report: FieldReport, now: number): boolean {
  return now - report.last_updated > STALE_AFTER_MS;
}

/** Resolved cases leave the priority queue and are kept in the archive. */
export function splitByResolved(reports: FieldReport[]) {
  return {
    queue: reports.filter(isActive),
    archive: reports.filter((report) => !isActive(report)),
  };
}

/** Open requests that are UNASSIGNED, or that nobody has touched for over 10 minutes. */
export function needsAttention(report: FieldReport, now: number): boolean {
  return isActive(report) && (isUnassigned(report) || isStale(report, now));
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
    const deviceTime = report.client_timestamp;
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
    nearbyDuplicates: reports.filter((r) => r.possible_duplicate_of !== null).length,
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

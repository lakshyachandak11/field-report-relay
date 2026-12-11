import { z } from "zod";

import {
  API_CATEGORIES,
  INCIDENT_TYPES,
  NEARBY_DUPLICATE_METERS,
  computePriorityScore,
  haversineMeters,
  isApiCategory,
  isIncidentType,
  normalizeApiStatus,
  resolveZoneCoords,
  toApiCategory,
  toIncidentType,
  type ApiCategory,
  type ApiReportStatus,
  type FieldReport,
  type IncidentType,
  type ZoneCoords,
} from "./reports";

const incomingReportSchema = z.object({
  id: z.string().min(1).optional(),
  client_uuid: z.string().min(1).optional(),
  category: z.string().optional(),
  incident_type: z.string().optional(),
  urgency: z.coerce.number().int().min(1).max(5),
  people_affected: z.coerce.number().int().min(1).max(1_000_000),
  location: z.string().trim().min(1).max(120),
  coords: z
    .object({
      lat: z.number(),
      lng: z.number(),
    })
    .optional(),
  notes: z.string().max(500).optional(),
  reporter_name: z.string().trim().max(100).optional(),
  client_timestamp: z.number().optional(),
  created_at_device: z.string().optional(),
  status: z.string().optional(),
  assigned_to: z.string().nullable().optional(),
  last_updated: z.number().optional(),
});

export interface SyncItemOutcome {
  id: string;
  outcome: "inserted" | "merged";
  ignored: boolean;
  reason?: string;
  duplicate_count: number;
  possible_duplicate_of: string | null;
  priority_score: number;
  synced_at_server: string;
}

export interface SyncBatchResponse {
  outcome: "inserted" | "merged";
  id: string;
  duplicate_count: number;
  priority_score: number;
  synced_at_server: string;
  results: SyncItemOutcome[];
}

export interface PatchReportInput {
  status?: string | undefined;
  assigned_to?: string | null | undefined;
  assigned_team?: string | null | undefined;
}

interface StoredReport {
  id: string;
  client_uuid: string;
  category: ApiCategory;
  incident_type: IncidentType;
  urgency: number;
  people_affected: number;
  location: string;
  coords: ZoneCoords;
  notes: string;
  reporter_name: string;
  client_timestamp: number;
  status: ApiReportStatus;
  assigned_to: string | null;
  last_updated: number;
  possible_duplicate_of: string | null;
  duplicate_count: number;
  created_at_device: string;
  synced_at_server: string;
}

function resolveCategoryPair(
  rawCategory: string | undefined,
  rawIncidentType: string | undefined,
): { category: ApiCategory; incident_type: IncidentType } | null {
  if (rawCategory && isApiCategory(rawCategory)) {
    const incident_type =
      rawIncidentType && isIncidentType(rawIncidentType)
        ? rawIncidentType
        : toIncidentType(rawCategory);
    return { category: rawCategory, incident_type };
  }
  if (rawCategory && isIncidentType(rawCategory)) {
    return { category: toApiCategory(rawCategory), incident_type: rawCategory };
  }
  if (rawIncidentType && isIncidentType(rawIncidentType)) {
    return { category: toApiCategory(rawIncidentType), incident_type: rawIncidentType };
  }
  if (rawIncidentType && isApiCategory(rawIncidentType)) {
    return { category: rawIncidentType, incident_type: toIncidentType(rawIncidentType) };
  }
  return null;
}

function toFieldReport(stored: StoredReport, now: number): FieldReport {
  return {
    ...stored,
    priority_score: computePriorityScore(
      stored.urgency,
      stored.people_affected,
      stored.client_timestamp,
      now,
    ),
  };
}

function findNearbySameCategoryDuplicate(
  reports: Iterable<StoredReport>,
  excludeId: string,
  category: ApiCategory,
  coords: ZoneCoords,
): string | null {
  let closestId: string | null = null;
  let closestDist = NEARBY_DUPLICATE_METERS;
  for (const existing of reports) {
    if (existing.id === excludeId) continue;
    if (existing.category !== category) continue;
    const distance = haversineMeters(existing.coords, coords);
    if (distance < closestDist) {
      closestDist = distance;
      closestId = existing.id;
    }
  }
  return closestId;
}

function normalizeAssignedTo(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed === "None") return null;
  return trimmed;
}

function toIso(ts: number): string {
  return new Date(ts).toISOString();
}

function buildSeedRecords(now: number): StoredReport[] {
  const minsAgo = (m: number) => now - m * 60_000;

  const specs: Array<{
    id: string;
    category: ApiCategory;
    urgency: number;
    people_affected: number;
    location: string;
    coords: ZoneCoords;
    notes: string;
    reporter_name: string;
    ageMinutes: number;
    status: ApiReportStatus;
    assigned_to: string | null;
    updatedMinutesAgo: number;
  }> = [
    {
      id: "seed-1000-0000-0000-000000000001",
      category: "Trapped",
      urgency: 5,
      people_affected: 14,
      location: "Sector 4 - North Bridge",
      coords: { lat: 12.925, lng: 77.546 },
      notes: "14 residents stranded on bridge approach as river crest rises.",
      reporter_name: "Meera Nair",
      ageMinutes: 32,
      status: "UNASSIGNED",
      assigned_to: null,
      updatedMinutesAgo: 32,
    },
    {
      id: "seed-1000-0000-0000-000000000002",
      category: "Medical",
      urgency: 5,
      people_affected: 9,
      location: "Ward 12 - Lowland School",
      coords: { lat: 12.931, lng: 77.552 },
      notes: "Elderly shelter occupants need insulin and oxygen concentrator power.",
      reporter_name: "Dr. Kabir Sen",
      ageMinutes: 24,
      status: "UNASSIGNED",
      assigned_to: null,
      updatedMinutesAgo: 24,
    },
    {
      id: "seed-1000-0000-0000-000000000003",
      category: "Food/Water",
      urgency: 4,
      people_affected: 28,
      location: "Riverside Colony",
      coords: { lat: 12.918, lng: 77.539 },
      notes: "Clean drinking water exhausted; mains submerged since morning.",
      reporter_name: "Arjun Patel",
      ageMinutes: 19,
      status: "UNASSIGNED",
      assigned_to: null,
      updatedMinutesAgo: 19,
    },
    {
      id: "seed-1000-0000-0000-000000000004",
      category: "Infrastructure",
      urgency: 4,
      people_affected: 18,
      location: "Central Highway",
      coords: { lat: 12.942, lng: 77.561 },
      notes: "Culvert washout blocking ambulance route; barricades needed.",
      reporter_name: "Rohan Verma",
      ageMinutes: 22,
      status: "IN_PROGRESS",
      assigned_to: "Rescue Team Alpha",
      updatedMinutesAgo: 16,
    },
    {
      id: "seed-1000-0000-0000-000000000005",
      category: "Medical",
      urgency: 4,
      people_affected: 6,
      location: "Ward 12 - Lowland School (East Gate)",
      coords: { lat: 12.9313, lng: 77.5522 },
      notes: "Second call from east gate reporting urgent medical supplies needed.",
      reporter_name: "Sonia Das",
      ageMinutes: 5,
      status: "UNASSIGNED",
      assigned_to: null,
      updatedMinutesAgo: 5,
    },
    {
      id: "seed-1000-0000-0000-000000000006",
      category: "Trapped",
      urgency: 3,
      people_affected: 7,
      location: "Riverside Colony",
      coords: { lat: 12.9195, lng: 77.5405 },
      notes: "Family on second floor terrace requesting inflatable boat pickup.",
      reporter_name: "Neha Kulkarni",
      ageMinutes: 12,
      status: "ASSIGNED",
      assigned_to: "Swift Boat Squad",
      updatedMinutesAgo: 3,
    },
    {
      id: "seed-1000-0000-0000-000000000007",
      category: "Food/Water",
      urgency: 3,
      people_affected: 22,
      location: "Sector 4 - North Bridge",
      coords: { lat: 12.9265, lng: 77.5475 },
      notes: "Relief camp requesting dry rations and infant formula.",
      reporter_name: "Vikram Joshi",
      ageMinutes: 8,
      status: "IN_PROGRESS",
      assigned_to: "Relief Logistics",
      updatedMinutesAgo: 2,
    },
    {
      id: "seed-1000-0000-0000-000000000008",
      category: "Medical",
      urgency: 2,
      people_affected: 3,
      location: "Central Highway",
      coords: { lat: 12.9435, lng: 77.5625 },
      notes: "Minor lacerations treated by mobile clinic; evacuated safely.",
      reporter_name: "Ananya Roy",
      ageMinutes: 40,
      status: "RESOLVED",
      assigned_to: "Medical Unit 2",
      updatedMinutesAgo: 4,
    },
  ];

  const records: StoredReport[] = [];
  for (const spec of specs) {
    const clientTs = minsAgo(spec.ageMinutes);
    const updatedTs = minsAgo(spec.updatedMinutesAgo);
    const possibleDup = findNearbySameCategoryDuplicate(
      records,
      spec.id,
      spec.category,
      spec.coords,
    );
    records.push({
      id: spec.id,
      client_uuid: spec.id,
      category: spec.category,
      incident_type: toIncidentType(spec.category),
      urgency: spec.urgency,
      people_affected: spec.people_affected,
      location: spec.location,
      coords: spec.coords,
      notes: spec.notes,
      reporter_name: spec.reporter_name,
      client_timestamp: clientTs,
      status: spec.status,
      assigned_to: spec.assigned_to,
      last_updated: updatedTs,
      possible_duplicate_of: possibleDup,
      duplicate_count: 1,
      created_at_device: toIso(clientTs),
      synced_at_server: toIso(clientTs + 15_000),
    });
  }
  return records;
}

export function createReportStore() {
  const reports = new Map<string, StoredReport>();

  const sync = (rawBody: unknown, now: number = Date.now()): SyncBatchResponse => {
    const entries = Array.isArray(rawBody) ? rawBody : [rawBody];
    if (entries.length === 0) {
      throw new Error("Sync payload cannot be empty");
    }

    const nowIso = new Date(now).toISOString();
    const results: SyncItemOutcome[] = [];

    for (const rawEntry of entries) {
      const parsed = incomingReportSchema.safeParse(rawEntry);
      if (!parsed.success) {
        throw new Error(`Invalid report payload: ${parsed.error.issues[0]?.message ?? "bad input"}`);
      }
      const data = parsed.data;
      const categoryPair = resolveCategoryPair(data.category, data.incident_type);
      if (!categoryPair) {
        throw new Error(
          `Invalid category or incident_type. Expected one of ${API_CATEGORIES.join(", ")} or ${INCIDENT_TYPES.join(", ")}`,
        );
      }

      const id = data.id ?? data.client_uuid ?? crypto.randomUUID();
      const clientUuid = data.client_uuid ?? id;
      const parsedDeviceTs = data.created_at_device ? Date.parse(data.created_at_device) : Number.NaN;
      const clientTimestamp =
        data.client_timestamp ?? (Number.isFinite(parsedDeviceTs) ? parsedDeviceTs : now);
      const createdAtDevice = data.created_at_device ?? new Date(clientTimestamp).toISOString();
      const coords = data.coords ?? resolveZoneCoords(data.location);
      const notes = (data.notes ?? "").trim();
      const reporterName =
        data.reporter_name && data.reporter_name.length > 0 ? data.reporter_name : "Field Reporter";
      const incomingStatus = data.status ? (normalizeApiStatus(data.status) ?? "UNASSIGNED") : "UNASSIGNED";
      const assignedTo = normalizeAssignedTo(data.assigned_to);

      const existing = reports.get(id);
      if (existing) {
        if (clientTimestamp < existing.client_timestamp) {
          // Out-of-order stale packet: ignore older client_timestamp.
          results.push({
            id: existing.id,
            outcome: "merged",
            ignored: true,
            reason: "older_client_timestamp",
            duplicate_count: existing.duplicate_count,
            possible_duplicate_of: existing.possible_duplicate_of,
            priority_score: computePriorityScore(
              existing.urgency,
              existing.people_affected,
              existing.client_timestamp,
              now,
            ),
            synced_at_server: existing.synced_at_server,
          });
          continue;
        }

        const updated: StoredReport =
          clientTimestamp === existing.client_timestamp
            ? {
                ...existing,
                duplicate_count: existing.duplicate_count + 1,
                synced_at_server: nowIso,
              }
            : {
                ...existing,
                category: categoryPair.category,
                incident_type: categoryPair.incident_type,
                urgency: data.urgency,
                people_affected: data.people_affected,
                location: data.location,
                coords,
                notes,
                reporter_name: reporterName,
                client_timestamp: clientTimestamp,
                created_at_device: createdAtDevice,
                duplicate_count: existing.duplicate_count + 1,
                last_updated: Math.max(existing.last_updated, clientTimestamp),
                synced_at_server: nowIso,
              };

        reports.set(id, updated);
        results.push({
          id: updated.id,
          outcome: "merged",
          ignored: false,
          duplicate_count: updated.duplicate_count,
          possible_duplicate_of: updated.possible_duplicate_of,
          priority_score: computePriorityScore(
            updated.urgency,
            updated.people_affected,
            updated.client_timestamp,
            now,
          ),
          synced_at_server: updated.synced_at_server,
        });
        continue;
      }

      const possibleDuplicateOf = findNearbySameCategoryDuplicate(
        reports.values(),
        id,
        categoryPair.category,
        coords,
      );

      const created: StoredReport = {
        id,
        client_uuid: clientUuid,
        category: categoryPair.category,
        incident_type: categoryPair.incident_type,
        urgency: data.urgency,
        people_affected: data.people_affected,
        location: data.location,
        coords,
        notes,
        reporter_name: reporterName,
        client_timestamp: clientTimestamp,
        status: incomingStatus,
        assigned_to: assignedTo,
        last_updated: data.last_updated ?? clientTimestamp,
        possible_duplicate_of: possibleDuplicateOf,
        duplicate_count: 1,
        created_at_device: createdAtDevice,
        synced_at_server: nowIso,
      };
      reports.set(id, created);
      results.push({
        id: created.id,
        outcome: "inserted",
        ignored: false,
        duplicate_count: 1,
        possible_duplicate_of: possibleDuplicateOf,
        priority_score: computePriorityScore(
          created.urgency,
          created.people_affected,
          created.client_timestamp,
          now,
        ),
        synced_at_server: created.synced_at_server,
      });
    }

    const primary = results[0];
    if (!primary) {
      throw new Error("No reports processed");
    }
    return {
      outcome: primary.outcome,
      id: primary.id,
      duplicate_count: primary.duplicate_count,
      priority_score: primary.priority_score,
      synced_at_server: primary.synced_at_server,
      results,
    };
  };

  const list = (now: number = Date.now()): FieldReport[] => {
    const items = Array.from(reports.values(), (stored) => toFieldReport(stored, now));
    return items.toSorted(
      (a, b) => b.priority_score - a.priority_score || b.client_timestamp - a.client_timestamp,
    );
  };

  const patch = (
    id: string,
    input: PatchReportInput,
    now: number = Date.now(),
  ): FieldReport | null => {
    const existing = reports.get(id);
    if (!existing) return null;

    let nextStatus = existing.status;
    if (input.status !== undefined) {
      const normalized = normalizeApiStatus(input.status);
      if (!normalized) {
        throw new Error(`Invalid status: ${input.status}`);
      }
      nextStatus = normalized;
    }

    let nextAssigned = existing.assigned_to;
    if (input.assigned_to !== undefined) {
      nextAssigned = normalizeAssignedTo(input.assigned_to);
    } else if (input.assigned_team !== undefined) {
      nextAssigned = normalizeAssignedTo(input.assigned_team);
    }

    const updated: StoredReport = {
      ...existing,
      status: nextStatus,
      assigned_to: nextAssigned,
      last_updated: now,
    };
    reports.set(id, updated);
    return toFieldReport(updated, now);
  };

  const seed = (now: number = Date.now()): FieldReport[] => {
    reports.clear();
    for (const record of buildSeedRecords(now)) {
      reports.set(record.id, record);
    }
    return list(now);
  };

  const clear = () => {
    reports.clear();
  };

  return { sync, list, patch, seed, clear };
}

export type ReportStore = ReturnType<typeof createReportStore>;

const GLOBAL_STORE_KEY = Symbol.for("crisis_sync.shared_report_store.v1");

function isReportStore(value: unknown): value is ReportStore {
  return (
    value !== null &&
    typeof value === "object" &&
    "sync" in value &&
    "list" in value &&
    "patch" in value &&
    "seed" in value
  );
}

export function getSharedReportStore(): ReportStore {
  const existing: unknown = Reflect.get(globalThis, GLOBAL_STORE_KEY);
  if (isReportStore(existing)) return existing;
  const created = createReportStore();
  Reflect.set(globalThis, GLOBAL_STORE_KEY, created);
  return created;
}

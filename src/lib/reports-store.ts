import { z } from "zod";

import {
  API_CATEGORIES,
  DISASTER_TYPES,
  INCIDENT_TYPES,
  NEARBY_DUPLICATE_METERS,
  computePriorityScore,
  extractLocationMetadata,
  haversineMeters,
  isApiCategory,
  isIncidentType,
  normalizeApiStatus,
  resolveZoneCoords,
  toApiCategory,
  toIncidentType,
  type ApiCategory,
  type ApiReportStatus,
  type DisasterType,
  type FieldReport,
  type IncidentType,
  type ZoneCoords,
} from "./reports";

const incomingReportSchema = z
  .object({
    id: z.string().min(1).optional(),
    client_uuid: z.string().min(1).optional(),
    idempotencyKey: z.string().min(1).optional(),
    idempotency_key: z.string().min(1).optional(),
    disasterType: z.string().optional(),
    disaster_type: z.string().optional(),
    category: z.string().optional(),
    incident_type: z.string().optional(),
    helpType: z.string().optional(),
    help_type: z.string().optional(),
    emergencyType: z.string().optional(),
    urgency: z.coerce.number().int().min(1).max(5),
    people_affected: z.coerce.number().int().min(1).max(1_000_000),
    location: z.string().trim().min(1).max(200),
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
  })
  .transform((data) => ({
    ...data,
    disasterType: resolveDisasterType(data.disasterType, data.disaster_type),
  }));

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
  idempotencyKey?: string | undefined;
  disasterType: DisasterType;
  category: ApiCategory;
  incident_type: IncidentType;
  urgency: number;
  people_affected: number;
  location: string;
  pincode: string | null;
  area: string;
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

function resolveDisasterType(
  rawCamel: string | undefined,
  rawSnake: string | undefined,
): DisasterType {
  const candidate = (rawCamel ?? rawSnake ?? "").trim();
  if (!candidate) return "Other";
  for (const allowed of DISASTER_TYPES) {
    if (allowed.toLowerCase() === candidate.toLowerCase()) return allowed;
  }
  return "Other";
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
    disasterType: resolveDisasterType(stored.disasterType, undefined),
    priority_score: computePriorityScore(
      stored.urgency,
      stored.people_affected,
      stored.client_timestamp,
      now,
    ),
  };
}

function findExistingByIdOrIdempotencyKey(
  reports: Map<string, StoredReport>,
  id: string,
  idempotencyKey: string | undefined,
): StoredReport | undefined {
  const byId = reports.get(id);
  if (byId) return byId;
  if (!idempotencyKey) return undefined;
  for (const existing of reports.values()) {
    if (existing.idempotencyKey === idempotencyKey) return existing;
  }
  return undefined;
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
    disasterType: DisasterType;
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
      disasterType: "Flood",
      category: "Trapped",
      urgency: 5,
      people_affected: 14,
      location: "560001 - MG Road, Cubbon Park, Vidhana Soudha, Raj Bhavan",
      coords: { lat: 12.9756, lng: 77.6066 },
      notes: "14 commuters stranded near flooded MG Road metro underpass.",
      reporter_name: "Meera Nair",
      ageMinutes: 32,
      status: "UNASSIGNED",
      assigned_to: null,
      updatedMinutesAgo: 32,
    },
    {
      id: "seed-1000-0000-0000-000000000002",
      disasterType: "Flood",
      category: "Medical",
      urgency: 5,
      people_affected: 9,
      location: "560034 - Koramangala (1st, 3rd, 4th, 5th, 6th, 7th, 8th Blocks), Jakkasandra",
      coords: { lat: 12.9352, lng: 77.6245 },
      notes: "Ground-floor clinic inundated in 4th Block; insulin & oxygen needed.",
      reporter_name: "Dr. Kabir Sen",
      ageMinutes: 24,
      status: "UNASSIGNED",
      assigned_to: null,
      updatedMinutesAgo: 24,
    },
    {
      id: "seed-1000-0000-0000-000000000003",
      disasterType: "Fire",
      category: "Medical",
      urgency: 4,
      people_affected: 28,
      location: "560066 - Whitefield, ITPL, Nallurhalli, Siddapura, Ramagondanahalli",
      coords: { lat: 12.9698, lng: 77.75 },
      notes: "Transformer & warehouse fire near ITPL main gate; smoke inhalation triage needed.",
      reporter_name: "Arjun Patel",
      ageMinutes: 19,
      status: "UNASSIGNED",
      assigned_to: null,
      updatedMinutesAgo: 19,
    },
    {
      id: "seed-1000-0000-0000-000000000004",
      disasterType: "Storm",
      category: "Infrastructure",
      urgency: 4,
      people_affected: 18,
      location: "560070 - Banashankari 2nd Stage, Padmanabhanagar, Yarab Nagar",
      coords: { lat: 12.9255, lng: 77.5698 },
      notes: "Fallen avenue trees and snapped power lines blocking ambulance route.",
      reporter_name: "Rohan Verma",
      ageMinutes: 22,
      status: "IN_PROGRESS",
      assigned_to: "Rescue Team Alpha",
      updatedMinutesAgo: 16,
    },
    {
      id: "seed-1000-0000-0000-000000000005",
      disasterType: "Flood",
      category: "Medical",
      urgency: 4,
      people_affected: 6,
      location: "560034 - Koramangala (1st, 3rd, 4th, 5th, 6th, 7th, 8th Blocks), Jakkasandra",
      coords: { lat: 12.9355, lng: 77.6247 },
      notes: "Second medical distress call ~40m east of Koramangala 4th Block clinic.",
      reporter_name: "Sonia Das",
      ageMinutes: 5,
      status: "UNASSIGNED",
      assigned_to: null,
      updatedMinutesAgo: 5,
    },
    {
      id: "seed-1000-0000-0000-000000000006",
      disasterType: "Flood",
      category: "Trapped",
      urgency: 3,
      people_affected: 7,
      location: "560103 - Bellandur, Devarabisanahalli, Kariyammana Agrahara, Ibblur",
      coords: { lat: 12.926, lng: 77.6762 },
      notes: "Bellandur Lake overflow; apartment basement flooded, boat evacuation requested.",
      reporter_name: "Neha Kulkarni",
      ageMinutes: 12,
      status: "ASSIGNED",
      assigned_to: "Swift Boat Squad",
      updatedMinutesAgo: 3,
    },
    {
      id: "seed-1000-0000-0000-000000000007",
      disasterType: "Storm",
      category: "Food/Water",
      urgency: 3,
      people_affected: 22,
      location: "560038 - Indiranagar (1st & 2nd Stage), HAL 2nd Stage, Defence Colony",
      coords: { lat: 12.9784, lng: 77.6408 },
      notes: "Tree-fall power outage in 2nd Stage; community kitchen needs water & infant formula.",
      reporter_name: "Vikram Joshi",
      ageMinutes: 8,
      status: "IN_PROGRESS",
      assigned_to: "Relief Logistics",
      updatedMinutesAgo: 2,
    },
    {
      id: "seed-1000-0000-0000-000000000008",
      disasterType: "Storm",
      category: "Medical",
      urgency: 2,
      people_affected: 3,
      location: "560011 - Jayanagar (1st to 4th Block), Madhavan Park",
      coords: { lat: 12.9299, lng: 77.5838 },
      notes: "Minor injuries from fallen branch near Madhavan Park during squall.",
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
    const { pincode, area } = extractLocationMetadata(spec.location);
    records.push({
      id: spec.id,
      client_uuid: spec.id,
      idempotencyKey: spec.id,
      disasterType: spec.disasterType,
      category: spec.category,
      incident_type: toIncidentType(spec.category),
      urgency: spec.urgency,
      people_affected: spec.people_affected,
      location: spec.location,
      pincode,
      area,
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

export function createReportStore(
  backingMap: Map<string, StoredReport> = new Map<string, StoredReport>(),
) {
  const reports = backingMap;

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
      const disasterType = data.disasterType;
      const categoryPair = resolveCategoryPair(
        data.category,
        data.incident_type ?? data.helpType ?? data.help_type ?? data.emergencyType,
      );
      if (!categoryPair) {
        throw new Error(
          `Invalid category or help type. Expected one of ${API_CATEGORIES.join(", ")} or ${INCIDENT_TYPES.join(", ")}`,
        );
      }

      const id = data.id ?? data.client_uuid ?? crypto.randomUUID();
      const clientUuid = data.client_uuid ?? id;
      const idempotencyKey = data.idempotencyKey ?? data.idempotency_key ?? clientUuid;
      const parsedDeviceTs = data.created_at_device ? Date.parse(data.created_at_device) : Number.NaN;
      const clientTimestamp =
        data.client_timestamp ?? (Number.isFinite(parsedDeviceTs) ? parsedDeviceTs : now);
      const createdAtDevice = data.created_at_device ?? new Date(clientTimestamp).toISOString();
      const coords = data.coords ?? resolveZoneCoords(data.location);
      const { pincode, area } = extractLocationMetadata(data.location);
      const notes = (data.notes ?? "").trim();
      const reporterName =
        data.reporter_name && data.reporter_name.length > 0 ? data.reporter_name : "Field Reporter";
      const incomingStatus = data.status ? (normalizeApiStatus(data.status) ?? "UNASSIGNED") : "UNASSIGNED";
      const assignedTo = normalizeAssignedTo(data.assigned_to);

      const existing = findExistingByIdOrIdempotencyKey(reports, id, idempotencyKey);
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
                idempotencyKey: existing.idempotencyKey ?? idempotencyKey,
                duplicate_count: existing.duplicate_count + 1,
                synced_at_server: nowIso,
              }
            : {
                ...existing,
                idempotencyKey: existing.idempotencyKey ?? idempotencyKey,
                disasterType,
                category: categoryPair.category,
                incident_type: categoryPair.incident_type,
                urgency: data.urgency,
                people_affected: data.people_affected,
                location: data.location,
                pincode,
                area,
                coords,
                notes,
                reporter_name: reporterName,
                client_timestamp: clientTimestamp,
                created_at_device: createdAtDevice,
                duplicate_count: existing.duplicate_count + 1,
                last_updated: Math.max(existing.last_updated, clientTimestamp),
                synced_at_server: nowIso,
              };

        reports.set(existing.id, updated);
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
        idempotencyKey,
        disasterType,
        category: categoryPair.category,
        incident_type: categoryPair.incident_type,
        urgency: data.urgency,
        people_affected: data.people_affected,
        location: data.location,
        pincode,
        area,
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

const GLOBAL_MAP_KEY = Symbol.for("crisis_sync.shared_report_map.v2");

function isStoredReportMap(value: unknown): value is Map<string, StoredReport> {
  return value instanceof Map;
}

export function getSharedReportStore(): ReportStore {
  const existing: unknown = Reflect.get(globalThis, GLOBAL_MAP_KEY);
  if (isStoredReportMap(existing)) {
    return createReportStore(existing);
  }
  const map = new Map<string, StoredReport>();
  Reflect.set(globalThis, GLOBAL_MAP_KEY, map);
  return createReportStore(map);
}

import { z } from "zod";

import { parseLocationParts } from "./bengaluru-locations";
import {
  DISASTER_TYPES,
  INCIDENT_TYPES,
  extractLocationMetadata,
  resolveZoneCoords,
  toApiCategory,
  type ApiSyncPayload,
  type DisasterType,
  type IncidentType,
  type ReportInput,
  type ReportPayload,
} from "./reports";

export const OUTBOX_STORAGE_KEY = "field-hub-outbox-v1";

export const OUTBOX_STATUSES = ["PENDING", "SYNCING", "SENT", "FAILED"] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

const HELP_TYPE_PRIORITY_WEIGHT: Record<IncidentType, number> = {
  Medical: 30,
  Rescue: 25,
  "Water/Food": 10,
  Shelter: 5,
};

const rawStatusSchema = z.enum([
  "PENDING",
  "SYNCING",
  "SENT",
  "FAILED",
  "pending",
  "sending",
  "synced",
  "failed",
]);

function normalizeStatus(raw: z.infer<typeof rawStatusSchema>): OutboxStatus {
  switch (raw) {
    case "PENDING":
    case "pending":
    case "SYNCING":
    case "sending":
      return "PENDING";
    case "SENT":
    case "synced":
      return "SENT";
    case "FAILED":
    case "failed":
      return "FAILED";
  }
}

export const storedOutboxItemSchema = z.object({
  /** Local row id; a test duplicate shares its client_uuid with the original. */
  id: z.string(),
  client_uuid: z.string(),
  idempotencyKey: z.string().optional(),
  client_timestamp: z.number().optional(),
  created_at_device: z.string(),
  reporter_name: z.string(),
  location: z.string(),
  disasterType: z.enum(DISASTER_TYPES).optional(),
  disaster_type: z.enum(DISASTER_TYPES).optional(),
  incident_type: z.enum(INCIDENT_TYPES),
  urgency: z.number(),
  people_affected: z.number(),
  notes: z.string(),
  coords: z.object({ lat: z.number(), lng: z.number() }).optional(),
  status: rawStatusSchema,
  attempts: z.number(),
  last_error: z.string().optional(),
  outcome: z.enum(["inserted", "merged"]).optional(),
  duplicate_count: z.number().optional(),
  synced_at_server: z.string().optional(),
  test_kind: z.enum(["duplicate", "delayed"]).optional(),
});

export interface OutboxItem {
  id: string;
  client_uuid: string;
  idempotencyKey: string;
  client_timestamp: number;
  created_at_device: string;
  reporter_name: string;
  location: string;
  disasterType: DisasterType;
  incident_type: IncidentType;
  urgency: number;
  people_affected: number;
  notes: string;
  coords?: { lat: number; lng: number } | undefined;
  status: OutboxStatus;
  attempts: number;
  last_error?: string | undefined;
  outcome?: "inserted" | "merged" | undefined;
  duplicate_count?: number | undefined;
  synced_at_server?: string | undefined;
  test_kind?: "duplicate" | "delayed" | undefined;
}

export function createOutboxItem(
  input: ReportInput,
  now: number = Date.now(),
  uuid: string = crypto.randomUUID(),
  idempotencyKey: string = crypto.randomUUID(),
): OutboxItem {
  return {
    ...input,
    id: uuid,
    client_uuid: uuid,
    idempotencyKey,
    client_timestamp: now,
    created_at_device: new Date(now).toISOString(),
    coords: resolveZoneCoords(input.location),
    status: "PENDING",
    attempts: 0,
  };
}

export function toPayload(item: OutboxItem): ReportPayload {
  return {
    client_uuid: item.client_uuid,
    created_at_device: item.created_at_device,
    reporter_name: item.reporter_name,
    location: item.location,
    disasterType: item.disasterType,
    incident_type: item.incident_type,
    urgency: item.urgency,
    people_affected: item.people_affected,
    notes: item.notes,
  };
}

export function toApiSyncPayload(item: OutboxItem): ApiSyncPayload {
  const { pincode, area } = extractLocationMetadata(item.location);
  return {
    id: item.client_uuid,
    client_uuid: item.client_uuid,
    idempotencyKey: item.idempotencyKey,
    disasterType: item.disasterType,
    category: toApiCategory(item.incident_type),
    incident_type: item.incident_type,
    urgency: item.urgency,
    people_affected: item.people_affected,
    location: item.location,
    pincode,
    area,
    coords: item.coords ?? resolveZoneCoords(item.location),
    notes: item.notes,
    reporter_name: item.reporter_name,
    client_timestamp: item.client_timestamp,
    created_at_device: item.created_at_device,
    status: "UNASSIGNED",
    assigned_to: null,
    last_updated: item.client_timestamp,
  };
}

export function outboxSyncScore(item: OutboxItem): number {
  return (
    item.urgency * 15 +
    HELP_TYPE_PRIORITY_WEIGHT[item.incident_type] +
    item.people_affected * 2
  );
}

/** Priority-first ordering for syncing: highest urgency/medical/rescue score first, then oldest. */
export function compareOutboxPriority(a: OutboxItem, b: OutboxItem): number {
  return outboxSyncScore(b) - outboxSyncScore(a) || a.client_timestamp - b.client_timestamp;
}

/** Compact plain-text SMS relay string when cellular data is unavailable. */
export function formatCompactSmsPayload(item: OutboxItem): string {
  const { pincode, areaText } = parseLocationParts(item.location);
  const locToken = pincode ?? areaText;
  const details = item.notes.trim() || `${areaText} (U${item.urgency}, ${item.people_affected} ppl)`;
  return `CRISIS-SYNC | ${locToken} | ${item.disasterType} | ${item.incident_type} | ${details}`;
}

/** Parses what was saved on the device. A report caught mid-send goes back to PENDING. */
export function parseOutbox(raw: string | null): OutboxItem[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const items: OutboxItem[] = [];
  for (const entry of parsed) {
    const result = storedOutboxItemSchema.safeParse(entry);
    if (!result.success) continue;
    const data = result.data;
    const parsedTimestamp = Date.parse(data.created_at_device);
    const clientTimestamp =
      typeof data.client_timestamp === "number"
        ? data.client_timestamp
        : Number.isFinite(parsedTimestamp)
          ? parsedTimestamp
          : 0;
    items.push({
      ...data,
      idempotencyKey: data.idempotencyKey ?? data.client_uuid,
      disasterType: data.disasterType ?? data.disaster_type ?? "Other",
      client_timestamp: clientTimestamp,
      status: normalizeStatus(data.status),
    });
  }
  return items;
}

export function loadOutbox(): OutboxItem[] {
  try {
    if (typeof window === "undefined") return [];
    return parseOutbox(window.localStorage.getItem(OUTBOX_STORAGE_KEY));
  } catch {
    return [];
  }
}

export function saveOutbox(items: OutboxItem[]): void {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Storage full or blocked: the queue still works for this session.
  }
}

export function needsSync(item: OutboxItem): boolean {
  return item.status === "PENDING" || item.status === "FAILED";
}

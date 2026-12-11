import { z } from "zod";

import {
  INCIDENT_TYPES,
  resolveZoneCoords,
  toApiCategory,
  type ApiSyncPayload,
  type ReportInput,
  type ReportPayload,
} from "./reports";

export const OUTBOX_STORAGE_KEY = "field-hub-outbox-v1";

export const OUTBOX_STATUSES = ["PENDING", "SYNCING", "SENT", "FAILED"] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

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
  client_timestamp: z.number().optional(),
  created_at_device: z.string(),
  reporter_name: z.string(),
  location: z.string(),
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
  client_timestamp: number;
  created_at_device: string;
  reporter_name: string;
  location: string;
  incident_type: (typeof INCIDENT_TYPES)[number];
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
): OutboxItem {
  return {
    ...input,
    id: uuid,
    client_uuid: uuid,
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
    incident_type: item.incident_type,
    urgency: item.urgency,
    people_affected: item.people_affected,
    notes: item.notes,
  };
}

export function toApiSyncPayload(item: OutboxItem): ApiSyncPayload {
  return {
    id: item.client_uuid,
    client_uuid: item.client_uuid,
    category: toApiCategory(item.incident_type),
    incident_type: item.incident_type,
    urgency: item.urgency,
    people_affected: item.people_affected,
    location: item.location,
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

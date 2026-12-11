import { z } from "zod";

import { INCIDENT_TYPES, type ReportPayload } from "./reports";

export const OUTBOX_STORAGE_KEY = "field-hub-outbox-v1";

export const outboxItemSchema = z.object({
  /** Local row id; a test duplicate shares its client_uuid with the original. */
  id: z.string(),
  client_uuid: z.string(),
  created_at_device: z.string(),
  reporter_name: z.string(),
  location: z.string(),
  incident_type: z.enum(INCIDENT_TYPES),
  urgency: z.number(),
  people_affected: z.number(),
  notes: z.string(),
  status: z.enum(["pending", "sending", "failed", "synced"]),
  attempts: z.number(),
  last_error: z.string().optional(),
  outcome: z.enum(["inserted", "merged"]).optional(),
  duplicate_count: z.number().optional(),
  synced_at_server: z.string().optional(),
  test_kind: z.enum(["duplicate", "delayed"]).optional(),
});
export type OutboxItem = z.infer<typeof outboxItemSchema>;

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

/** Parses what was saved on the device. A report caught mid-send goes back to pending. */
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
    const result = outboxItemSchema.safeParse(entry);
    if (!result.success) continue;
    items.push(
      result.data.status === "sending" ? { ...result.data, status: "pending" } : result.data,
    );
  }
  return items;
}

export function loadOutbox(): OutboxItem[] {
  try {
    return parseOutbox(window.localStorage.getItem(OUTBOX_STORAGE_KEY));
  } catch {
    return [];
  }
}

export function saveOutbox(items: OutboxItem[]): void {
  try {
    window.localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Storage full or blocked: the queue still works for this session.
  }
}

export function needsSync(item: OutboxItem): boolean {
  return item.status === "pending" || item.status === "failed";
}

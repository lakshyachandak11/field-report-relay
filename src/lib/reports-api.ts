import { z } from "zod";

import {
  fieldReportSchema,
  syncResultSchema,
  type ApiSyncPayload,
  type FieldReport,
  type SyncResult,
} from "./reports";

export type { FieldReport };

export const REPORTS_QUERY_KEY = ["field-reports"] as const;

export const SYNC_API_URL = "/api/reports/sync";
export const REPORTS_API_URL = "/api/reports";
export const SEED_API_URL = "/api/seed";

const backendItemSchema = z.object({
  id: z.string().optional(),
  outcome: z.enum(["inserted", "merged"]).optional(),
  duplicate_count: z.number().optional(),
  priority_score: z.number().optional(),
  synced_at_server: z.string().optional(),
  possible_duplicate_of: z.string().nullable().optional(),
  merged: z.boolean().optional(),
});

const backendEnvelopeSchema = z.object({
  results: z.array(backendItemSchema).optional(),
  synced: z.array(backendItemSchema).optional(),
  reports: z.array(backendItemSchema).optional(),
  merged: z.union([z.number(), z.array(backendItemSchema)]).optional(),
  inserted: z.number().optional(),
  outcome: z.enum(["inserted", "merged"]).optional(),
  id: z.string().optional(),
  duplicate_count: z.number().optional(),
  priority_score: z.number().optional(),
  synced_at_server: z.string().optional(),
});

const seedResponseSchema = z.object({
  seeded: z.number(),
  reports: z.array(fieldReportSchema),
});

function normalizeBackendResponse(json: unknown, fallbackId: string): SyncResult {
  const direct = syncResultSchema.safeParse(json);
  if (direct.success) return direct.data;

  const nowIso = new Date().toISOString();

  if (Array.isArray(json)) {
    const first = backendItemSchema.safeParse(json[0]);
    if (first.success) {
      const item = first.data;
      const isMerged =
        item.outcome === "merged" ||
        item.merged === true ||
        (typeof item.possible_duplicate_of === "string" && item.possible_duplicate_of.length > 0);
      return {
        outcome: isMerged ? "merged" : "inserted",
        id: item.id ?? fallbackId,
        duplicate_count: item.duplicate_count ?? (isMerged ? 2 : 1),
        priority_score: item.priority_score ?? 0,
        synced_at_server: item.synced_at_server ?? nowIso,
      };
    }
    return {
      outcome: "inserted",
      id: fallbackId,
      duplicate_count: 1,
      priority_score: 0,
      synced_at_server: nowIso,
    };
  }

  const envelope = backendEnvelopeSchema.safeParse(json);
  if (envelope.success) {
    const data = envelope.data;
    const firstItem = data.results?.[0] ?? data.synced?.[0] ?? data.reports?.[0];
    const mergedCount = typeof data.merged === "number" ? data.merged : data.merged?.length ?? 0;
    const isMerged =
      data.outcome === "merged" ||
      firstItem?.outcome === "merged" ||
      firstItem?.merged === true ||
      mergedCount > 0;
    return {
      outcome: isMerged ? "merged" : "inserted",
      id: firstItem?.id ?? data.id ?? fallbackId,
      duplicate_count: firstItem?.duplicate_count ?? data.duplicate_count ?? (isMerged ? 2 : 1),
      priority_score: firstItem?.priority_score ?? data.priority_score ?? 0,
      synced_at_server: firstItem?.synced_at_server ?? data.synced_at_server ?? nowIso,
    };
  }

  return {
    outcome: "inserted",
    id: fallbackId,
    duplicate_count: 1,
    priority_score: 0,
    synced_at_server: nowIso,
  };
}

/** Sends one or more reports to POST /api/reports/sync. */
export async function syncReportsHttp(payloads: ApiSyncPayload[]): Promise<SyncResult> {
  const response = await fetch(SYNC_API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payloads),
  });
  if (!response.ok) {
    let detail = "";
    try {
      detail = (await response.text()).trim();
    } catch {
      detail = "";
    }
    const suffix = detail ? ` — ${detail.slice(0, 120)}` : "";
    throw new Error(`Sync HTTP ${response.status}${suffix}`);
  }
  const fallbackId = payloads[0]?.id ?? "";
  try {
    const json: unknown = await response.json();
    return normalizeBackendResponse(json, fallbackId);
  } catch {
    return {
      outcome: "inserted",
      id: fallbackId,
      duplicate_count: 1,
      priority_score: 0,
      synced_at_server: new Date().toISOString(),
    };
  }
}

/** Fetches all reports sorted dynamically by priority_score descending from GET /api/reports. */
export async function listReports(): Promise<FieldReport[]> {
  const response = await fetch(REPORTS_API_URL);
  if (!response.ok) {
    throw new Error(`Failed to fetch reports (HTTP ${response.status})`);
  }
  const json: unknown = await response.json();
  return z.array(fieldReportSchema).parse(json);
}

/** Updates status and team assignment via PATCH /api/reports/:id. */
export async function updateAssignment(input: {
  id: string;
  status: string;
  assigned_to: string | null;
}): Promise<FieldReport> {
  const response = await fetch(`${REPORTS_API_URL}/${encodeURIComponent(input.id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      status: input.status,
      assigned_to: input.assigned_to,
    }),
  });
  if (!response.ok) {
    throw new Error(`Failed to update report (HTTP ${response.status})`);
  }
  const json: unknown = await response.json();
  return fieldReportSchema.parse(json);
}

/** Populates 8 realistic flood reports via POST /api/seed. */
export async function seedDemoReports(): Promise<{ seeded: number; reports: FieldReport[] }> {
  const response = await fetch(SEED_API_URL, {
    method: "POST",
  });
  if (!response.ok) {
    throw new Error(`Failed to seed demo data (HTTP ${response.status})`);
  }
  const json: unknown = await response.json();
  return seedResponseSchema.parse(json);
}

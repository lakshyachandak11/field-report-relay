import { z } from "zod";

export const ZONES = [
  "Sector 4 - North Bridge",
  "Ward 12 - Lowland School",
  "Riverside Colony",
  "Central Highway",
] as const;

export const INCIDENT_TYPES = ["Medical", "Rescue", "Water/Food", "Shelter"] as const;
export type IncidentType = (typeof INCIDENT_TYPES)[number];

export const STATUSES = ["Unassigned", "Assigned", "In Progress", "Resolved"] as const;
export type ReportStatus = (typeof STATUSES)[number];

export const TEAMS = ["None", "Rescue Team Alpha", "Medical Unit 2", "Relief Logistics"] as const;
export type Team = (typeof TEAMS)[number];

export const URGENCY_LEVELS = [
  { value: 1, label: "Low" },
  { value: 2, label: "Minor" },
  { value: 3, label: "Moderate" },
  { value: 4, label: "High" },
  { value: 5, label: "Critical" },
] as const;

/** A request is stale once nobody has updated it for this long. */
export const STALE_AFTER_MS = 15 * 60 * 1000;
/** Scores at or above this count as critical priority. */
export const CRITICAL_SCORE = 75;

export function isIncidentType(value: string): value is IncidentType {
  return INCIDENT_TYPES.some((t) => t === value);
}
export function isStatus(value: string): value is ReportStatus {
  return STATUSES.some((s) => s === value);
}
export function isTeam(value: string): value is Team {
  return TEAMS.some((t) => t === value);
}

/** What a reporter fills in. The server checks the same rules again. */
export const reportInputSchema = z.object({
  reporter_name: z
    .string()
    .trim()
    .min(1, "Enter the reporter's name")
    .max(100, "Keep the name under 100 characters"),
  location: z
    .string()
    .trim()
    .min(1, "Choose or type a location")
    .max(120, "Keep the location under 120 characters"),
  incident_type: z.enum(INCIDENT_TYPES, { error: "Choose an emergency type" }),
  urgency: z
    .number({ error: "Choose an urgency level" })
    .int("Choose an urgency level")
    .min(1, "Choose an urgency level")
    .max(5, "Choose an urgency level"),
  people_affected: z
    .number({ error: "Enter how many people are affected" })
    .int("Use a whole number of people")
    .min(1, "At least 1 person must be affected")
    .max(1_000_000, "That number is too large"),
  notes: z.string().trim().max(500, "Keep notes under 500 characters"),
});
export type ReportInput = z.infer<typeof reportInputSchema>;

/** A report as it travels from the device to the server. */
export interface ReportPayload extends ReportInput {
  client_uuid: string;
  created_at_device: string;
}

export const syncResultSchema = z.object({
  outcome: z.enum(["inserted", "merged"]),
  id: z.string(),
  duplicate_count: z.number(),
  priority_score: z.number(),
  synced_at_server: z.string(),
});
export type SyncResult = z.infer<typeof syncResultSchema>;

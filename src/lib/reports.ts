import { z } from "zod";

import {
  BENGALURU_LOCATIONS,
  parseLocationParts,
  resolveBengaluruCoords,
} from "./bengaluru-locations";

export const ZONES = BENGALURU_LOCATIONS.map((loc) => loc.label);

export const DISASTER_TYPES = [
  "Flood",
  "Storm",
  "Earthquake",
  "Fire",
  "Landslide",
  "Heatwave",
  "Other",
] as const;
export type DisasterType = (typeof DISASTER_TYPES)[number];

export const INCIDENT_TYPES = ["Medical", "Rescue", "Water/Food", "Shelter"] as const;
export type IncidentType = (typeof INCIDENT_TYPES)[number];

export const API_CATEGORIES = ["Medical", "Trapped", "Food/Water", "Infrastructure"] as const;
export type ApiCategory = (typeof API_CATEGORIES)[number];

export const API_STATUSES = ["UNASSIGNED", "ASSIGNED", "IN_PROGRESS", "RESOLVED"] as const;
export type ApiReportStatus = (typeof API_STATUSES)[number];

export const STATUSES = ["Unassigned", "Assigned", "In Progress", "Resolved"] as const;
export type ReportStatus = (typeof STATUSES)[number];

export const STATUS_LABELS: Record<ApiReportStatus, ReportStatus> = {
  UNASSIGNED: "Unassigned",
  ASSIGNED: "Assigned",
  IN_PROGRESS: "In Progress",
  RESOLVED: "Resolved",
};

export const TEAMS = [
  "None",
  "Rescue Team Alpha",
  "Medical Unit 2",
  "Relief Logistics",
  "Swift Boat Squad",
] as const;
export type Team = (typeof TEAMS)[number];

export const URGENCY_LEVELS = [
  { value: 1, label: "Low" },
  { value: 2, label: "Minor" },
  { value: 3, label: "Moderate" },
  { value: 4, label: "High" },
  { value: 5, label: "Critical" },
] as const;

/** A request is stale once nobody has updated it for over 10 minutes. */
export const STALE_AFTER_MS = 10 * 60 * 1000;
/** Scores at or above this count as critical priority. */
export const CRITICAL_SCORE = 75;
/** Distance threshold (in meters) for flagging nearby same-category duplicates. */
export const NEARBY_DUPLICATE_METERS = 100;

export function isDisasterType(value: string): value is DisasterType {
  return DISASTER_TYPES.some((d) => d === value);
}

export function isIncidentType(value: string): value is IncidentType {
  return INCIDENT_TYPES.some((t) => t === value);
}

export function isApiCategory(value: string): value is ApiCategory {
  return API_CATEGORIES.some((c) => c === value);
}

export function isApiStatus(value: string): value is ApiReportStatus {
  return API_STATUSES.some((s) => s === value);
}

export function isStatus(value: string): value is ReportStatus {
  return STATUSES.some((s) => s === value);
}

export function isTeam(value: string): value is Team {
  return TEAMS.some((t) => t === value);
}

export function normalizeApiStatus(value: string): ApiReportStatus | null {
  switch (value.trim().toUpperCase().replaceAll(" ", "_")) {
    case "UNASSIGNED":
      return "UNASSIGNED";
    case "ASSIGNED":
      return "ASSIGNED";
    case "IN_PROGRESS":
      return "IN_PROGRESS";
    case "RESOLVED":
      return "RESOLVED";
    default:
      return null;
  }
}

export function statusLabel(status: string): ReportStatus {
  const normalized = normalizeApiStatus(status);
  if (!normalized) return "Unassigned";
  return STATUS_LABELS[normalized];
}

export interface ZoneCoords {
  lat: number;
  lng: number;
}

export function toApiCategory(incidentType: IncidentType): ApiCategory {
  switch (incidentType) {
    case "Medical":
      return "Medical";
    case "Rescue":
      return "Trapped";
    case "Water/Food":
      return "Food/Water";
    case "Shelter":
      return "Infrastructure";
  }
}

export function toIncidentType(category: ApiCategory): IncidentType {
  switch (category) {
    case "Medical":
      return "Medical";
    case "Trapped":
      return "Rescue";
    case "Food/Water":
      return "Water/Food";
    case "Infrastructure":
      return "Shelter";
  }
}

export function resolveZoneCoords(location: string): ZoneCoords {
  return resolveBengaluruCoords(location);
}

export function extractLocationMetadata(location: string): {
  pincode: string | null;
  area: string;
} {
  const parts = parseLocationParts(location);
  return { pincode: parts.pincode, area: parts.areaText };
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineMeters(a: ZoneCoords, b: ZoneCoords): number {
  const earthRadiusMeters = 6_371_000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * earthRadiusMeters * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** Dynamic priority: (urgency * 15) + (people_affected * 2) + age_in_minutes. */
export function computePriorityScore(
  urgency: number,
  peopleAffected: number,
  clientTimestamp: number,
  now: number = Date.now(),
): number {
  const ageInMinutes = Math.max(0, Math.floor((now - clientTimestamp) / 60_000));
  return urgency * 15 + peopleAffected * 2 + ageInMinutes;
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
    .min(1, "Choose or type a Bengaluru pincode or locality")
    .max(200, "Keep the location under 200 characters"),
  disasterType: z.enum(DISASTER_TYPES, { error: "Choose a disaster type" }),
  incident_type: z.enum(INCIDENT_TYPES, { error: "Choose the type of help needed" }),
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

/** Challenge 07 /api/reports/sync item payload aligned with API_CONTRACT.md. */
export interface ApiSyncPayload {
  id: string;
  client_uuid: string;
  idempotencyKey?: string | undefined;
  disasterType: DisasterType;
  category: ApiCategory;
  incident_type: IncidentType;
  urgency: number;
  people_affected: number;
  location: string;
  pincode?: string | null;
  area?: string;
  coords: ZoneCoords;
  notes: string;
  reporter_name: string;
  client_timestamp: number;
  created_at_device: string;
  status: "UNASSIGNED";
  assigned_to: null;
  last_updated: number;
}

/** Unified report record stored and returned by the backend API routes. */
export const fieldReportSchema = z.object({
  id: z.string(),
  client_uuid: z.string(),
  idempotencyKey: z.string().optional(),
  disasterType: z.enum(DISASTER_TYPES).default("Other").catch("Other"),
  category: z.enum(API_CATEGORIES),
  incident_type: z.enum(INCIDENT_TYPES),
  urgency: z.number(),
  people_affected: z.number(),
  location: z.string(),
  pincode: z.string().nullable().optional(),
  area: z.string().optional(),
  coords: z.object({ lat: z.number(), lng: z.number() }),
  notes: z.string(),
  reporter_name: z.string(),
  client_timestamp: z.number(),
  status: z.enum(API_STATUSES),
  assigned_to: z.string().nullable(),
  last_updated: z.number(),
  priority_score: z.number(),
  possible_duplicate_of: z.string().nullable(),
  duplicate_count: z.number(),
  created_at_device: z.string(),
  synced_at_server: z.string(),
});
export type FieldReport = z.infer<typeof fieldReportSchema>;

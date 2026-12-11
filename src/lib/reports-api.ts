import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

import { syncResultSchema, type ReportPayload, type SyncResult } from "./reports";

export type FieldReport = Tables<"field_reports">;

export const REPORTS_QUERY_KEY = ["field-reports"] as const;

/** Sends one report. The server inserts it or merges it into an existing one. */
export async function syncReport(payload: ReportPayload): Promise<SyncResult> {
  const { data, error } = await supabase.rpc("sync_field_report", {
    p_client_uuid: payload.client_uuid,
    p_reporter_name: payload.reporter_name,
    p_location: payload.location,
    p_incident_type: payload.incident_type,
    p_urgency: payload.urgency,
    p_people_affected: payload.people_affected,
    p_notes: payload.notes,
    p_created_at_device: payload.created_at_device,
  });
  if (error) throw new Error(error.message);
  return syncResultSchema.parse(data);
}

/** Every report, highest priority first, with scores refreshed for their current age. */
export async function listReports(): Promise<FieldReport[]> {
  const { data, error } = await supabase.rpc("get_field_reports");
  if (error) throw new Error(error.message);
  return data;
}

export async function updateAssignment(input: {
  id: string;
  status: string;
  assigned_team: string;
}): Promise<FieldReport> {
  const { data, error } = await supabase.rpc("update_field_report_assignment", {
    p_id: input.id,
    p_status: input.status,
    p_assigned_team: input.assigned_team,
  });
  if (error) throw new Error(error.message);
  return data;
}

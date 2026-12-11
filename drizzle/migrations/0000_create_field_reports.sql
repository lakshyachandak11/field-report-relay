CREATE TABLE public.field_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_uuid text NOT NULL,
  dedup_key text NOT NULL,
  reporter_name text NOT NULL,
  location text NOT NULL,
  incident_type text NOT NULL,
  urgency int NOT NULL,
  people_affected int NOT NULL,
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Unassigned',
  assigned_team text NOT NULL DEFAULT 'None',
  duplicate_count int NOT NULL DEFAULT 1,
  priority_score numeric NOT NULL DEFAULT 0,
  created_at_device timestamptz NOT NULL,
  synced_at_server timestamptz NOT NULL DEFAULT now(),
  last_updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT field_reports_urgency_range CHECK (urgency BETWEEN 1 AND 5),
  CONSTRAINT field_reports_people_min CHECK (people_affected >= 1),
  CONSTRAINT field_reports_incident_type CHECK (incident_type IN ('Medical', 'Rescue', 'Water/Food', 'Shelter')),
  CONSTRAINT field_reports_status CHECK (status IN ('Unassigned', 'Assigned', 'In Progress', 'Resolved')),
  CONSTRAINT field_reports_team CHECK (assigned_team IN ('None', 'Rescue Team Alpha', 'Medical Unit 2', 'Relief Logistics'))
);

CREATE UNIQUE INDEX field_reports_client_uuid_idx ON public.field_reports (client_uuid);
CREATE INDEX field_reports_dedup_idx ON public.field_reports (dedup_key, synced_at_server DESC);
CREATE INDEX field_reports_priority_idx ON public.field_reports (priority_score DESC);
CREATE INDEX field_reports_device_time_idx ON public.field_reports (created_at_device DESC);

GRANT SELECT ON public.field_reports TO anon, authenticated;
GRANT ALL ON public.field_reports TO service_role;

ALTER TABLE public.field_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read field reports"
  ON public.field_reports FOR SELECT TO anon, authenticated USING (true);

-- priority_score = min(100, round(urgency*12 + min(people*0.5, 25) + min(age_in_minutes*0.5, 15)))
CREATE OR REPLACE FUNCTION public.compute_priority_score(p_urgency int, p_people int, p_created_at_device timestamptz)
RETURNS numeric
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT LEAST(
    100,
    ROUND(
      (p_urgency * 12)
      + LEAST(p_people * 0.5, 25)
      + LEAST(GREATEST(EXTRACT(EPOCH FROM (now() - p_created_at_device)) / 60.0, 0) * 0.5, 15)
    )
  )::numeric;
$$;

CREATE OR REPLACE FUNCTION public.field_report_dedup_key(p_location text, p_incident_type text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT lower(regexp_replace(btrim(p_location), '\s+', ' ', 'g')) || '|' || lower(btrim(p_incident_type));
$$;

CREATE OR REPLACE FUNCTION public.sync_field_report(
  p_client_uuid text,
  p_reporter_name text,
  p_location text,
  p_incident_type text,
  p_urgency int,
  p_people_affected int,
  p_notes text,
  p_created_at_device timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_client_uuid text := btrim(coalesce(p_client_uuid, ''));
  v_name text := btrim(coalesce(p_reporter_name, ''));
  v_location text := regexp_replace(btrim(coalesce(p_location, '')), '\s+', ' ', 'g');
  v_notes text := btrim(coalesce(p_notes, ''));
  v_key text;
  v_existing public.field_reports%ROWTYPE;
  v_row public.field_reports%ROWTYPE;
BEGIN
  IF v_client_uuid = '' OR length(v_client_uuid) > 100 THEN
    RAISE EXCEPTION 'invalid client_uuid' USING ERRCODE = '22023';
  END IF;
  IF v_name = '' OR length(v_name) > 100 THEN
    RAISE EXCEPTION 'reporter_name is required (max 100 characters)' USING ERRCODE = '22023';
  END IF;
  IF v_location = '' OR length(v_location) > 120 THEN
    RAISE EXCEPTION 'location is required (max 120 characters)' USING ERRCODE = '22023';
  END IF;
  IF p_incident_type IS NULL OR p_incident_type NOT IN ('Medical', 'Rescue', 'Water/Food', 'Shelter') THEN
    RAISE EXCEPTION 'invalid incident_type' USING ERRCODE = '22023';
  END IF;
  IF p_urgency IS NULL OR p_urgency < 1 OR p_urgency > 5 THEN
    RAISE EXCEPTION 'urgency must be between 1 and 5' USING ERRCODE = '22023';
  END IF;
  IF p_people_affected IS NULL OR p_people_affected < 1 OR p_people_affected > 1000000 THEN
    RAISE EXCEPTION 'people_affected must be at least 1' USING ERRCODE = '22023';
  END IF;
  IF length(v_notes) > 500 THEN
    RAISE EXCEPTION 'notes too long (max 500 characters)' USING ERRCODE = '22023';
  END IF;
  IF p_created_at_device IS NULL THEN
    RAISE EXCEPTION 'created_at_device is required' USING ERRCODE = '22023';
  END IF;

  v_key := public.field_report_dedup_key(v_location, p_incident_type);

  -- One sync at a time, so two copies arriving together cannot both be inserted.
  PERFORM pg_advisory_xact_lock(hashtext('field_reports_sync'));

  SELECT * INTO v_existing
  FROM public.field_reports fr
  WHERE fr.client_uuid = v_client_uuid
     OR (fr.dedup_key = v_key AND fr.synced_at_server >= now() - interval '15 minutes')
  ORDER BY (fr.client_uuid = v_client_uuid) DESC, fr.synced_at_server DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    UPDATE public.field_reports fr
    SET duplicate_count = fr.duplicate_count + 1,
        last_updated_at = now(),
        priority_score = public.compute_priority_score(fr.urgency, fr.people_affected, fr.created_at_device)
    WHERE fr.id = v_existing.id
    RETURNING * INTO v_row;

    RETURN jsonb_build_object(
      'outcome', 'merged',
      'id', v_row.id,
      'duplicate_count', v_row.duplicate_count,
      'priority_score', v_row.priority_score,
      'synced_at_server', v_row.synced_at_server
    );
  END IF;

  INSERT INTO public.field_reports (
    client_uuid, dedup_key, reporter_name, location, incident_type,
    urgency, people_affected, notes, priority_score, created_at_device
  ) VALUES (
    v_client_uuid, v_key, v_name, v_location, p_incident_type,
    p_urgency, p_people_affected, v_notes,
    public.compute_priority_score(p_urgency, p_people_affected, p_created_at_device),
    p_created_at_device
  )
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'outcome', 'inserted',
    'id', v_row.id,
    'duplicate_count', v_row.duplicate_count,
    'priority_score', v_row.priority_score,
    'synced_at_server', v_row.synced_at_server
  );
END;
$$;

-- Refreshes the stored scores (age keeps growing) and returns every report, highest priority first.
CREATE OR REPLACE FUNCTION public.get_field_reports()
RETURNS SETOF public.field_reports
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.field_reports fr
  SET priority_score = public.compute_priority_score(fr.urgency, fr.people_affected, fr.created_at_device)
  WHERE fr.status <> 'Resolved'
    AND fr.priority_score IS DISTINCT FROM public.compute_priority_score(fr.urgency, fr.people_affected, fr.created_at_device);

  RETURN QUERY
  SELECT * FROM public.field_reports fr
  ORDER BY fr.priority_score DESC, fr.created_at_device ASC
  LIMIT 500;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_field_report_assignment(
  p_id uuid,
  p_status text,
  p_assigned_team text
)
RETURNS public.field_reports
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.field_reports%ROWTYPE;
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('Unassigned', 'Assigned', 'In Progress', 'Resolved') THEN
    RAISE EXCEPTION 'invalid status' USING ERRCODE = '22023';
  END IF;
  IF p_assigned_team IS NULL OR p_assigned_team NOT IN ('None', 'Rescue Team Alpha', 'Medical Unit 2', 'Relief Logistics') THEN
    RAISE EXCEPTION 'invalid assigned_team' USING ERRCODE = '22023';
  END IF;

  UPDATE public.field_reports fr
  SET status = p_status,
      assigned_team = p_assigned_team,
      last_updated_at = now()
  WHERE fr.id = p_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'report not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_row;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.sync_field_report(text, text, text, text, int, int, text, timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_field_reports() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.update_field_report_assignment(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_field_report(text, text, text, text, int, int, text, timestamptz) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_field_reports() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_field_report_assignment(uuid, text, text) TO anon, authenticated, service_role;

INSERT INTO public.field_reports (
  client_uuid, dedup_key, reporter_name, location, incident_type, urgency, people_affected, notes,
  status, assigned_team, duplicate_count, priority_score, created_at_device, synced_at_server, last_updated_at
) VALUES
  ('seed-0001-lowland-school', public.field_report_dedup_key('Ward 12 - Lowland School', 'Shelter'),
   'Meera Nair', 'Ward 12 - Lowland School', 'Shelter', 3, 60,
   'Ground floor flooded. Families moved to first-floor classrooms and need dry bedding.',
   'Unassigned', 'None', 1,
   public.compute_priority_score(3, 60, now() - interval '38 minutes'),
   now() - interval '38 minutes', now() - interval '37 minutes', now() - interval '37 minutes'),
  ('seed-0002-north-bridge', public.field_report_dedup_key('Sector 4 - North Bridge', 'Rescue'),
   'Arjun Rao', 'Sector 4 - North Bridge', 'Rescue', 5, 14,
   'Bridge approach submerged. Two vehicles stranded with people on the roofs.',
   'In Progress', 'Rescue Team Alpha', 3,
   public.compute_priority_score(5, 14, now() - interval '12 minutes'),
   now() - interval '12 minutes', now() - interval '11 minutes', now() - interval '4 minutes'),
  ('seed-0003-riverside-colony', public.field_report_dedup_key('Riverside Colony', 'Medical'),
   'Dr. Kavya Shetty', 'Riverside Colony', 'Medical', 4, 5,
   'Elderly residents without insulin. One suspected fracture.',
   'Assigned', 'Medical Unit 2', 1,
   public.compute_priority_score(4, 5, now() - interval '9 minutes'),
   now() - interval '9 minutes', now() - interval '8 minutes', now() - interval '6 minutes'),
  ('seed-0004-central-highway', public.field_report_dedup_key('Central Highway', 'Water/Food'),
   'Imran Sheikh', 'Central Highway', 'Water/Food', 2, 120,
   'Stranded bus passengers and truck drivers. Drinking water is running out.',
   'Unassigned', 'None', 2,
   public.compute_priority_score(2, 120, now() - interval '52 minutes'),
   now() - interval '52 minutes', now() - interval '6 minutes', now() - interval '6 minutes');
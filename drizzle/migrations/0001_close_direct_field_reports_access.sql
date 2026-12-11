DROP POLICY IF EXISTS "Anyone can read field reports" ON public.field_reports;

REVOKE ALL ON TABLE public.field_reports FROM PUBLIC, anon, authenticated;
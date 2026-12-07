-- ============================================================
-- NARA COFFE: Migrasi Role Manager Operasional, SKD, Off-Day & Gaji Prorata
-- Jalankan file ini di Supabase SQL Editor setelah supabase/schema.sql
-- Aman dijalankan berulang kali (idempoten).
-- ============================================================

-- 1. Perbarui constraint role pada tabel employees agar mendukung 'manager'
ALTER TABLE public.employees
  DROP CONSTRAINT IF EXISTS employees_role_check;

ALTER TABLE public.employees
  ADD CONSTRAINT employees_role_check
  CHECK (role IN ('employee', 'manager', 'owner', 'superadmin'));

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS off_day_of_week integer NOT NULL DEFAULT 1;

-- 2. Tambah kolom SKD pada leave_requests
ALTER TABLE public.leave_requests
  ADD COLUMN IF NOT EXISTS skd_photo_url text DEFAULT '',
  ADD COLUMN IF NOT EXISTS skd_uploaded_at text DEFAULT '',
  ADD COLUMN IF NOT EXISTS skd_deadline_at text DEFAULT '',
  ADD COLUMN IF NOT EXISTS skd_late boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS skd_status text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS is_paid_sick boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reviewed_by_name text DEFAULT '';

-- 3. Tambah kolom prorata pada payslips
ALTER TABLE public.payslips
  ADD COLUMN IF NOT EXISTS required_work_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS off_days_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_sick_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS monthly_base_salary bigint NOT NULL DEFAULT 0;

-- 4. Tabel off_day_overrides (override hari libur tanggal tertentu)
CREATE TABLE IF NOT EXISTS public.off_day_overrides (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  date_key text NOT NULL,
  is_off boolean NOT NULL DEFAULT true,
  note text DEFAULT '',
  updated_by text DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_off_day_user_date
  ON public.off_day_overrides(user_id, date_key);

ALTER TABLE public.off_day_overrides ENABLE ROW LEVEL SECURITY;

-- 5. Tabel manager_reports (laporan bulanan dari Manager Operasional ke Owner)
CREATE TABLE IF NOT EXISTS public.manager_reports (
  id text PRIMARY KEY,
  month_key text NOT NULL,
  submitted_by_id text NOT NULL,
  submitted_by_name text NOT NULL,
  summary_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text DEFAULT '',
  status text NOT NULL DEFAULT 'Terkirim',
  owner_read_at text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.manager_reports ENABLE ROW LEVEL SECURITY;

-- 6. Seed akun default Manager Operasional bila belum ada
INSERT INTO public.employees (
  id, name, position, role, username, password_hash,
  shift_start, shift_end, off_day_of_week,
  base_salary, transport_per_day, overtime_per_hour
) VALUES (
  'manager-1',
  'Manager Operasional',
  'Manager Operasional',
  'manager',
  'manager',
  crypt('manager123', gen_salt('bf')),
  '09:00',
  '17:00',
  0,
  3000000,
  15000,
  10000
)
ON CONFLICT (id) DO NOTHING;

-- 7. Helper RBAC Manager / Owner / Superadmin
CREATE OR REPLACE FUNCTION public._nara_require_manager_or_owner(p_token text)
RETURNS public.employees
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me public.employees;
BEGIN
  v_me := public._nara_require_session(p_token);
  IF v_me.role NOT IN ('manager', 'owner', 'superadmin') THEN
    RAISE EXCEPTION 'Akses ditolak. Fitur ini khusus untuk Manager Operasional, Owner, atau Superadmin.'
      USING ERRCODE = '42501';
  END IF;
  RETURN v_me;
END;
$$;

-- 8. RPC: Unggah SKD menyusul (H+2)
CREATE OR REPLACE FUNCTION public.nara_upload_leave_skd(
  p_token text,
  p_id text,
  p_skd_photo_url text
)
RETURNS public.leave_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me public.employees;
  v_existing public.leave_requests;
  v_now timestamptz := now();
  v_deadline timestamptz;
  v_is_late boolean;
  v_saved public.leave_requests;
BEGIN
  v_me := public._nara_require_session(p_token);
  SELECT * INTO v_existing FROM public.leave_requests WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data pengajuan sakit tidak ditemukan.';
  END IF;
  IF v_existing.user_id <> v_me.id AND v_me.role NOT IN ('owner', 'superadmin') THEN
    RAISE EXCEPTION 'Anda tidak berhak mengunggah SKD untuk pengajuan ini.'
      USING ERRCODE = '42501';
  END IF;

  IF COALESCE(v_existing.skd_deadline_at, '') <> '' THEN
    v_deadline := v_existing.skd_deadline_at::timestamptz;
  ELSE
    v_deadline := COALESCE(v_existing.created_at, v_now) + interval '2 days';
  END IF;

  v_is_late := v_now > v_deadline;

  UPDATE public.leave_requests
  SET
    skd_photo_url = COALESCE(p_skd_photo_url, ''),
    skd_uploaded_at = v_now::text,
    skd_deadline_at = v_deadline::text,
    skd_late = v_is_late,
    skd_status = 'pending'
  WHERE id = p_id
  RETURNING * INTO v_saved;

  RETURN v_saved;
END;
$$;

-- 9. RPC: Persetujuan Izin / Sakit + Verifikasi SKD (Manager / Owner)
CREATE OR REPLACE FUNCTION public.nara_update_leave_status(
  p_token text,
  p_id text,
  p_status text,
  p_skd_status text DEFAULT NULL,
  p_is_paid_sick boolean DEFAULT NULL
)
RETURNS public.leave_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me public.employees;
  v_existing public.leave_requests;
  v_requester_role text;
  v_next_skd_status text;
  v_next_paid boolean;
  v_saved public.leave_requests;
BEGIN
  v_me := public._nara_require_manager_or_owner(p_token);
  SELECT * INTO v_existing FROM public.leave_requests WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data pengajuan tidak ditemukan.';
  END IF;

  IF v_me.role = 'manager' THEN
    IF v_existing.user_id = v_me.id THEN
      RAISE EXCEPTION 'Manager Operasional tidak dapat menyetujui pengajuan pribadi sendiri.'
        USING ERRCODE = '42501';
    END IF;
    SELECT role INTO v_requester_role FROM public.employees WHERE id = v_existing.user_id;
    IF v_requester_role <> 'employee' THEN
      RAISE EXCEPTION 'Manager Operasional hanya dapat memproses pengajuan karyawan.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  v_next_skd_status := COALESCE(v_existing.skd_status, 'none');
  v_next_paid := COALESCE(v_existing.is_paid_sick, false);

  IF v_existing.type = 'Sakit' THEN
    IF p_status = 'Disetujui' THEN
      IF p_skd_status = 'verified' OR p_is_paid_sick = true THEN
        v_next_skd_status := 'verified';
        v_next_paid := true;
      ELSE
        v_next_skd_status := COALESCE(p_skd_status, CASE WHEN COALESCE(v_existing.skd_photo_url, '') <> '' THEN 'rejected' ELSE 'none' END);
        v_next_paid := false;
      END IF;
    ELSIF p_status = 'Ditolak' THEN
      v_next_skd_status := CASE WHEN COALESCE(v_existing.skd_photo_url, '') <> '' THEN 'rejected' ELSE 'none' END;
      v_next_paid := false;
    END IF;
  END IF;

  UPDATE public.leave_requests
  SET
    status = p_status,
    skd_status = v_next_skd_status,
    is_paid_sick = v_next_paid,
    reviewed_by_name = v_me.name
  WHERE id = p_id
  RETURNING * INTO v_saved;

  RETURN v_saved;
END;
$$;

-- 10. RPC: Atur jadwal shift & hari libur rutin karyawan (Manager / Owner)
CREATE OR REPLACE FUNCTION public.nara_update_employee_schedule(
  p_token text,
  p_emp_id text,
  p_shift_start text,
  p_shift_end text,
  p_off_day_of_week integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me public.employees;
  v_role text;
BEGIN
  v_me := public._nara_require_manager_or_owner(p_token);
  SELECT role INTO v_role FROM public.employees WHERE id = p_emp_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data karyawan tidak ditemukan.';
  END IF;
  IF v_me.role = 'manager' AND v_role <> 'employee' THEN
    RAISE EXCEPTION 'Manager Operasional hanya dapat mengatur jadwal karyawan.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.employees
  SET
    shift_start = COALESCE(p_shift_start, '08:00'),
    shift_end = COALESCE(p_shift_end, '16:00'),
    off_day_of_week = COALESCE(p_off_day_of_week, 1)
  WHERE id = p_emp_id;
END;
$$;

-- 11. RPC: Override hari libur tanggal tertentu (Manager / Owner)
CREATE OR REPLACE FUNCTION public.nara_upsert_off_day_override(
  p_token text,
  p_payload jsonb
)
RETURNS public.off_day_overrides
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me public.employees;
  v_saved public.off_day_overrides;
BEGIN
  v_me := public._nara_require_manager_or_owner(p_token);
  INSERT INTO public.off_day_overrides (id, user_id, date_key, is_off, note, updated_by, updated_at)
  VALUES (
    COALESCE(p_payload->>'id', 'off-' || (p_payload->>'user_id') || '-' || (p_payload->>'date_key')),
    p_payload->>'user_id',
    p_payload->>'date_key',
    COALESCE((p_payload->>'is_off')::boolean, true),
    COALESCE(p_payload->>'note', ''),
    v_me.name,
    now()
  )
  ON CONFLICT (user_id, date_key) DO UPDATE SET
    is_off = excluded.is_off,
    note = excluded.note,
    updated_by = excluded.updated_by,
    updated_at = excluded.updated_at
  RETURNING * INTO v_saved;
  RETURN v_saved;
END;
$$;

CREATE OR REPLACE FUNCTION public.nara_delete_off_day_override(
  p_token text,
  p_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public._nara_require_manager_or_owner(p_token);
  DELETE FROM public.off_day_overrides WHERE id = p_id;
END;
$$;

-- 12. RPC: Kirim & Tandai Laporan Bulanan Manager Operasional
CREATE OR REPLACE FUNCTION public.nara_submit_manager_report(
  p_token text,
  p_payload jsonb
)
RETURNS public.manager_reports
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me public.employees;
  v_saved public.manager_reports;
BEGIN
  v_me := public._nara_require_manager_or_owner(p_token);
  INSERT INTO public.manager_reports (
    id, month_key, submitted_by_id, submitted_by_name, summary_json, notes, status, created_at
  ) VALUES (
    COALESCE(p_payload->>'id', 'rep-' || (p_payload->>'month_key')),
    p_payload->>'month_key',
    v_me.id,
    v_me.name,
    COALESCE((p_payload->>'summary_json')::jsonb, '{}'::jsonb),
    COALESCE(p_payload->>'notes', ''),
    'Terkirim',
    now()
  )
  ON CONFLICT (id) DO UPDATE SET
    summary_json = excluded.summary_json,
    notes = excluded.notes,
    status = 'Terkirim',
    created_at = excluded.created_at
  RETURNING * INTO v_saved;
  RETURN v_saved;
END;
$$;

CREATE OR REPLACE FUNCTION public.nara_mark_manager_report_read(
  p_token text,
  p_id text
)
RETURNS public.manager_reports
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_saved public.manager_reports;
BEGIN
  PERFORM public._nara_require_owner(p_token);
  UPDATE public.manager_reports
  SET status = 'Diterima Owner', owner_read_at = now()::text
  WHERE id = p_id
  RETURNING * INTO v_saved;
  RETURN v_saved;
END;
$$;

GRANT EXECUTE ON FUNCTION public.nara_upload_leave_skd(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_update_leave_status(text, text, text, text, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_update_employee_schedule(text, text, text, text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_upsert_off_day_override(text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_delete_off_day_override(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_submit_manager_report(text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_mark_manager_report_read(text, text) TO anon, authenticated;

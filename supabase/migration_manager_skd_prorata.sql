-- ============================================================
-- NARA COFFE: Migrasi Lengkap Role Manager Operasional, SKD, Off-Day & Gaji Prorata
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
  crypt('manager123', gen_salt('bf', 10)),
  '09:00',
  '17:00',
  0,
  3000000,
  15000,
  10000
)
ON CONFLICT (id) DO NOTHING;

-- 7. Perbarui helper _nara_emp_public_json agar menyertakan off_day_of_week
CREATE OR REPLACE FUNCTION public._nara_emp_public_json(e public.employees)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT jsonb_build_object(
    'id', e.id,
    'name', e.name,
    'position', e.position,
    'role', e.role,
    'username', e.username,
    'shift_start', e.shift_start,
    'shift_end', e.shift_end,
    'off_day_of_week', COALESCE(e.off_day_of_week, 1),
    'is_active', e.is_active,
    'base_salary', e.base_salary,
    'transport_per_day', e.transport_per_day,
    'overtime_per_hour', e.overtime_per_hour,
    'photo_url', e.photo_url,
    'birth_place', e.birth_place,
    'birth_date', e.birth_date,
    'address', e.address,
    'phone', e.phone,
    'join_date', e.join_date,
    'created_at', e.created_at
  );
$$;

REVOKE ALL ON FUNCTION public._nara_emp_public_json(public.employees) FROM public, anon, authenticated;

-- 8. Helper RBAC Owner & Manager/Owner
CREATE OR REPLACE FUNCTION public._nara_require_owner(p_token text)
RETURNS public.employees
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_me public.employees;
BEGIN
  v_me := public._nara_require_session(p_token);
  IF v_me.role NOT IN ('owner', 'superadmin') THEN
    RAISE EXCEPTION 'Akses ditolak. Fitur ini khusus untuk Owner atau Superadmin.'
      USING ERRCODE = '42501';
  END IF;
  RETURN v_me;
END;
$$;

REVOKE ALL ON FUNCTION public._nara_require_owner(text) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public._nara_require_manager_or_owner(p_token text)
RETURNS public.employees
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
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

REVOKE ALL ON FUNCTION public._nara_require_manager_or_owner(text) FROM public, anon, authenticated;

-- 9. Perbarui RPC nara_fetch_all agar Manager Operasional melihat data tim (karyawan + diri sendiri),
--    serta Owner & Manager menerima offDayOverrides dan managerReports
CREATE OR REPLACE FUNCTION public.nara_fetch_all(p_token text, p_months_back integer DEFAULT 3)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_me public.employees := public._nara_require_session(p_token);
  v_shop public.shop_config;
  v_shop_json jsonb;
  v_months integer := coalesce(p_months_back, 3);
  v_cutoff_date text := null;
  v_cutoff_month text := null;
BEGIN
  SELECT * INTO v_shop FROM public.shop_config WHERE id = 1;

  IF v_months > 0 THEN
    v_cutoff_date := to_char(((now() AT TIME ZONE 'Asia/Jakarta')::date - make_interval(months => v_months)), 'YYYY-MM-DD');
    v_cutoff_month := left(v_cutoff_date, 7);
  END IF;

  IF v_me.role IN ('owner', 'superadmin') THEN
    v_shop_json := CASE
      WHEN v_me.role = 'superadmin' THEN to_jsonb(v_shop)
      ELSE jsonb_build_object(
        'id', v_shop.id,
        'shop_name', v_shop.shop_name,
        'lat', v_shop.lat,
        'lng', v_shop.lng,
        'radius_meters', v_shop.radius_meters,
        'late_tolerance_minutes', v_shop.late_tolerance_minutes,
        'default_base_salary', v_shop.default_base_salary,
        'default_transport_per_day', v_shop.default_transport_per_day,
        'default_overtime_per_hour', v_shop.default_overtime_per_hour,
        'enable_browser_notif', v_shop.enable_browser_notif,
        'telegram_bot_token', '',
        'telegram_chat_id', '',
        'notify_webhook_url', ''
      )
    END;

    RETURN jsonb_build_object(
      'currentUserId', v_me.id,
      'shopConfig', v_shop_json,
      'employees', coalesce((
        SELECT jsonb_agg(public._nara_emp_public_json(e) ORDER BY e.created_at ASC, e.id ASC)
        FROM public.employees e
        WHERE v_me.role = 'superadmin' OR e.role <> 'superadmin'
      ), '[]'::jsonb),
      'attendanceRecords', coalesce((
        SELECT jsonb_agg(to_jsonb(r) ORDER BY r.clock_in_at DESC)
        FROM public.attendance_records r
        WHERE v_cutoff_date IS NULL OR r.date_key >= v_cutoff_date
      ), '[]'::jsonb),
      'leaveRequests', coalesce((
        SELECT jsonb_agg(to_jsonb(l) ORDER BY l.created_at DESC)
        FROM public.leave_requests l
        WHERE v_cutoff_date IS NULL OR l.date_key >= v_cutoff_date OR l.status = 'Menunggu'
      ), '[]'::jsonb),
      'kasbonRequests', coalesce((
        SELECT jsonb_agg(to_jsonb(k) ORDER BY k.created_at DESC)
        FROM public.kasbon_requests k
        WHERE v_cutoff_month IS NULL OR k.month_key >= v_cutoff_month OR k.status = 'Menunggu'
      ), '[]'::jsonb),
      'payrollAdjustments', coalesce((
        SELECT jsonb_agg(to_jsonb(a))
        FROM public.payroll_adjustments a
        WHERE v_cutoff_month IS NULL OR a.month_key >= v_cutoff_month
      ), '[]'::jsonb),
      'payslips', coalesce((
        SELECT jsonb_agg(to_jsonb(p) ORDER BY p.published_at DESC)
        FROM public.payslips p
        WHERE v_cutoff_month IS NULL OR p.month_key >= v_cutoff_month
      ), '[]'::jsonb),
      'offDayOverrides', coalesce((
        SELECT jsonb_agg(to_jsonb(o) ORDER BY o.date_key ASC)
        FROM public.off_day_overrides o
        WHERE v_cutoff_date IS NULL OR o.date_key >= v_cutoff_date
      ), '[]'::jsonb),
      'managerReports', coalesce((
        SELECT jsonb_agg(to_jsonb(m) ORDER BY m.created_at DESC)
        FROM (SELECT * FROM public.manager_reports ORDER BY created_at DESC LIMIT 36) m
      ), '[]'::jsonb)
    );
  ELSIF v_me.role = 'manager' THEN
    v_shop_json := jsonb_build_object(
      'id', v_shop.id,
      'shop_name', v_shop.shop_name,
      'lat', v_shop.lat,
      'lng', v_shop.lng,
      'radius_meters', v_shop.radius_meters,
      'late_tolerance_minutes', v_shop.late_tolerance_minutes,
      'default_base_salary', v_shop.default_base_salary,
      'default_transport_per_day', v_shop.default_transport_per_day,
      'default_overtime_per_hour', v_shop.default_overtime_per_hour,
      'enable_browser_notif', false,
      'telegram_bot_token', '',
      'telegram_chat_id', '',
      'notify_webhook_url', ''
    );

    RETURN jsonb_build_object(
      'currentUserId', v_me.id,
      'shopConfig', v_shop_json,
      'employees', coalesce((
        SELECT jsonb_agg(public._nara_emp_public_json(e) ORDER BY e.created_at ASC, e.id ASC)
        FROM public.employees e
        WHERE e.role = 'employee' OR e.id = v_me.id
      ), '[]'::jsonb),
      'attendanceRecords', coalesce((
        SELECT jsonb_agg(to_jsonb(r) ORDER BY r.clock_in_at DESC)
        FROM public.attendance_records r
        JOIN public.employees e ON e.id = r.user_id
        WHERE (e.role = 'employee' OR e.id = v_me.id)
          AND (v_cutoff_date IS NULL OR r.date_key >= v_cutoff_date)
      ), '[]'::jsonb),
      'leaveRequests', coalesce((
        SELECT jsonb_agg(to_jsonb(l) ORDER BY l.created_at DESC)
        FROM public.leave_requests l
        JOIN public.employees e ON e.id = l.user_id
        WHERE (e.role = 'employee' OR e.id = v_me.id)
          AND (v_cutoff_date IS NULL OR l.date_key >= v_cutoff_date OR l.status = 'Menunggu')
      ), '[]'::jsonb),
      'kasbonRequests', coalesce((
        SELECT jsonb_agg(to_jsonb(k) ORDER BY k.created_at DESC)
        FROM public.kasbon_requests k
        WHERE k.user_id = v_me.id
          AND (v_cutoff_month IS NULL OR k.month_key >= v_cutoff_month OR k.status = 'Menunggu')
      ), '[]'::jsonb),
      'payrollAdjustments', '[]'::jsonb,
      'payslips', coalesce((
        SELECT jsonb_agg(to_jsonb(p) ORDER BY p.published_at DESC)
        FROM public.payslips p
        WHERE p.user_id = v_me.id
          AND (v_cutoff_month IS NULL OR p.month_key >= v_cutoff_month)
      ), '[]'::jsonb),
      'offDayOverrides', coalesce((
        SELECT jsonb_agg(to_jsonb(o) ORDER BY o.date_key ASC)
        FROM public.off_day_overrides o
        JOIN public.employees e ON e.id = o.user_id
        WHERE (e.role = 'employee' OR e.id = v_me.id)
          AND (v_cutoff_date IS NULL OR o.date_key >= v_cutoff_date)
      ), '[]'::jsonb),
      'managerReports', coalesce((
        SELECT jsonb_agg(to_jsonb(m) ORDER BY m.created_at DESC)
        FROM (SELECT * FROM public.manager_reports ORDER BY created_at DESC LIMIT 36) m
      ), '[]'::jsonb)
    );
  ELSE
    v_shop_json := jsonb_build_object(
      'id', v_shop.id,
      'shop_name', v_shop.shop_name,
      'lat', v_shop.lat,
      'lng', v_shop.lng,
      'radius_meters', v_shop.radius_meters,
      'late_tolerance_minutes', v_shop.late_tolerance_minutes,
      'default_base_salary', v_shop.default_base_salary,
      'default_transport_per_day', v_shop.default_transport_per_day,
      'default_overtime_per_hour', v_shop.default_overtime_per_hour,
      'enable_browser_notif', false,
      'telegram_bot_token', '',
      'telegram_chat_id', '',
      'notify_webhook_url', ''
    );

    RETURN jsonb_build_object(
      'currentUserId', v_me.id,
      'shopConfig', v_shop_json,
      'employees', jsonb_build_array(public._nara_emp_public_json(v_me)),
      'attendanceRecords', coalesce((
        SELECT jsonb_agg(to_jsonb(r) ORDER BY r.clock_in_at DESC)
        FROM public.attendance_records r
        WHERE r.user_id = v_me.id
          AND (v_cutoff_date IS NULL OR r.date_key >= v_cutoff_date)
      ), '[]'::jsonb),
      'leaveRequests', coalesce((
        SELECT jsonb_agg(to_jsonb(l) ORDER BY l.created_at DESC)
        FROM public.leave_requests l
        WHERE l.user_id = v_me.id
          AND (v_cutoff_date IS NULL OR l.date_key >= v_cutoff_date OR l.status = 'Menunggu')
      ), '[]'::jsonb),
      'kasbonRequests', coalesce((
        SELECT jsonb_agg(to_jsonb(k) ORDER BY k.created_at DESC)
        FROM public.kasbon_requests k
        WHERE k.user_id = v_me.id
          AND (v_cutoff_month IS NULL OR k.month_key >= v_cutoff_month OR k.status = 'Menunggu')
      ), '[]'::jsonb),
      'payrollAdjustments', '[]'::jsonb,
      'payslips', coalesce((
        SELECT jsonb_agg(to_jsonb(p) ORDER BY p.published_at DESC)
        FROM public.payslips p
        WHERE p.user_id = v_me.id
          AND (v_cutoff_month IS NULL OR p.month_key >= v_cutoff_month)
      ), '[]'::jsonb),
      'offDayOverrides', coalesce((
        SELECT jsonb_agg(to_jsonb(o) ORDER BY o.date_key ASC)
        FROM public.off_day_overrides o
        WHERE o.user_id = v_me.id
          AND (v_cutoff_date IS NULL OR o.date_key >= v_cutoff_date)
      ), '[]'::jsonb),
      'managerReports', '[]'::jsonb
    );
  END IF;
END;
$$;

-- 10. Perbarui nara_upsert_employee agar menyimpan off_day_of_week
CREATE OR REPLACE FUNCTION public.nara_upsert_employee(p_token text, p_payload jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_me public.employees := public._nara_require_owner(p_token);
  v_raw_pw text := trim(coalesce(p_payload->>'password', ''));
  v_new_hash text;
  v_existing_role text;
BEGIN
  SELECT role INTO v_existing_role FROM public.employees WHERE id = p_payload->>'id';
  IF v_me.role = 'owner' AND (
    coalesce(v_existing_role, '') = 'superadmin' OR
    coalesce(p_payload->>'role', 'employee') = 'superadmin'
  ) THEN
    RAISE EXCEPTION 'Owner tidak dapat membuat atau mengubah akun Superadmin.' USING ERRCODE = '42501';
  END IF;

  IF v_raw_pw <> '' THEN
    v_new_hash := crypt(v_raw_pw, gen_salt('bf', 10));
  END IF;

  INSERT INTO public.employees (
    id, name, position, role, username, password_hash, shift_start, shift_end,
    off_day_of_week, is_active, base_salary, transport_per_day, overtime_per_hour,
    photo_url, birth_place, birth_date, address, phone, join_date
  ) VALUES (
    p_payload->>'id',
    p_payload->>'name',
    coalesce(nullif(p_payload->>'position', ''), 'Barista'),
    coalesce(nullif(p_payload->>'role', ''), 'employee'),
    lower(trim(p_payload->>'username')),
    coalesce(v_new_hash, crypt('123456', gen_salt('bf', 10))),
    coalesce(nullif(p_payload->>'shift_start', ''), '08:00'),
    coalesce(nullif(p_payload->>'shift_end', ''), '16:00'),
    coalesce((p_payload->>'off_day_of_week')::integer, 1),
    coalesce((p_payload->>'is_active')::boolean, true),
    coalesce((p_payload->>'base_salary')::integer, 2000000),
    coalesce((p_payload->>'transport_per_day')::integer, 10000),
    coalesce((p_payload->>'overtime_per_hour')::integer, 8000),
    coalesce(p_payload->>'photo_url', ''),
    coalesce(p_payload->>'birth_place', ''),
    coalesce(p_payload->>'birth_date', ''),
    coalesce(p_payload->>'address', ''),
    coalesce(p_payload->>'phone', ''),
    coalesce(p_payload->>'join_date', '')
  )
  ON CONFLICT (id) DO UPDATE SET
    name = excluded.name,
    position = excluded.position,
    role = excluded.role,
    username = excluded.username,
    password_hash = coalesce(v_new_hash, public.employees.password_hash),
    shift_start = excluded.shift_start,
    shift_end = excluded.shift_end,
    off_day_of_week = excluded.off_day_of_week,
    is_active = excluded.is_active,
    base_salary = excluded.base_salary,
    transport_per_day = excluded.transport_per_day,
    overtime_per_hour = excluded.overtime_per_hour,
    photo_url = excluded.photo_url,
    birth_place = excluded.birth_place,
    birth_date = excluded.birth_date,
    address = excluded.address,
    phone = excluded.phone,
    join_date = excluded.join_date;

  IF coalesce((p_payload->>'is_active')::boolean, true) = false THEN
    DELETE FROM public.auth_sessions WHERE user_id = p_payload->>'id';
  END IF;

  PERFORM public._nara_write_audit(
    v_me,
    'UPSERT_ACCOUNT',
    'Simpan akun ' || coalesce(p_payload->>'name', p_payload->>'id') || ' (' || coalesce(p_payload->>'role', 'employee') || ')'
  );
END;
$$;

-- 11. Perbarui nara_upsert_attendance & nara_delete_attendance agar Manager Operasional bisa koreksi absen tim
CREATE OR REPLACE FUNCTION public.nara_upsert_attendance(p_token text, p_payload jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_me public.employees := public._nara_require_manager_or_owner(p_token);
  v_target_role text;
BEGIN
  IF v_me.role = 'manager' THEN
    SELECT role INTO v_target_role FROM public.employees WHERE id = p_payload->>'user_id';
    IF coalesce(v_target_role, '') <> 'employee' THEN
      RAISE EXCEPTION 'Manager Operasional hanya dapat mengoreksi absen karyawan.' USING ERRCODE = '42501';
    END IF;
  END IF;

  INSERT INTO public.attendance_records (
    id, user_id, date_key, clock_in_at, clock_in_photo, clock_in_distance,
    clock_out_at, clock_out_photo, clock_out_distance, gps_accuracy, gps_flag, late_minutes
  ) VALUES (
    p_payload->>'id',
    p_payload->>'user_id',
    p_payload->>'date_key',
    (p_payload->>'clock_in_at')::timestamptz,
    nullif(p_payload->>'clock_in_photo', ''),
    nullif(p_payload->>'clock_in_distance', '')::integer,
    nullif(p_payload->>'clock_out_at', '')::timestamptz,
    nullif(p_payload->>'clock_out_photo', ''),
    nullif(p_payload->>'clock_out_distance', '')::integer,
    nullif(p_payload->>'gps_accuracy', '')::integer,
    coalesce(p_payload->>'gps_flag', ''),
    coalesce((p_payload->>'late_minutes')::integer, 0)
  )
  ON CONFLICT (id) DO UPDATE SET
    clock_in_at = excluded.clock_in_at,
    clock_in_photo = excluded.clock_in_photo,
    clock_in_distance = excluded.clock_in_distance,
    clock_out_at = excluded.clock_out_at,
    clock_out_photo = excluded.clock_out_photo,
    clock_out_distance = excluded.clock_out_distance,
    gps_accuracy = excluded.gps_accuracy,
    gps_flag = excluded.gps_flag,
    late_minutes = excluded.late_minutes;

  PERFORM public._nara_write_audit(
    v_me,
    'UPSERT_ATTENDANCE',
    'Koreksi absen ' || coalesce(p_payload->>'id', '')
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.nara_delete_attendance(p_token text, p_rec_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_me public.employees := public._nara_require_manager_or_owner(p_token);
  v_target_role text;
BEGIN
  IF v_me.role = 'manager' THEN
    SELECT e.role INTO v_target_role
    FROM public.attendance_records r
    JOIN public.employees e ON e.id = r.user_id
    WHERE r.id = p_rec_id;
    IF v_target_role IS NOT NULL AND v_target_role <> 'employee' THEN
      RAISE EXCEPTION 'Manager Operasional hanya dapat menghapus absen karyawan.' USING ERRCODE = '42501';
    END IF;
  END IF;

  DELETE FROM public.attendance_records WHERE id = p_rec_id;
  PERFORM public._nara_write_audit(v_me, 'DELETE_ATTENDANCE', 'Hapus absen ' || p_rec_id);
END;
$$;

-- 12. Perbarui nara_insert_leave agar mendukung lampiran SKD & batas H+2
DROP FUNCTION IF EXISTS public.nara_insert_leave(text, jsonb);

CREATE OR REPLACE FUNCTION public.nara_insert_leave(p_token text, p_payload jsonb)
RETURNS public.leave_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_me public.employees := public._nara_require_session(p_token);
  v_created timestamptz := coalesce(nullif(p_payload->>'created_at', '')::timestamptz, now());
  v_is_sick boolean := coalesce(p_payload->>'type', '') = 'Sakit';
  v_skd_url text := CASE WHEN v_is_sick THEN coalesce(p_payload->>'skd_photo_url', '') ELSE '' END;
  v_skd_deadline text := CASE WHEN v_is_sick THEN (v_created + interval '2 days')::text ELSE '' END;
  v_skd_uploaded text := CASE WHEN v_is_sick AND v_skd_url <> '' THEN v_created::text ELSE '' END;
  v_skd_status text := CASE WHEN v_is_sick AND v_skd_url <> '' THEN 'pending' ELSE 'none' END;
  v_saved public.leave_requests;
BEGIN
  INSERT INTO public.leave_requests (
    id, user_id, type, date_key, reason, status,
    skd_photo_url, skd_uploaded_at, skd_deadline_at, skd_late, skd_status, is_paid_sick,
    created_at
  ) VALUES (
    p_payload->>'id',
    v_me.id,
    p_payload->>'type',
    p_payload->>'date_key',
    p_payload->>'reason',
    'Menunggu',
    v_skd_url,
    v_skd_uploaded,
    v_skd_deadline,
    false,
    v_skd_status,
    false,
    v_created
  )
  RETURNING * INTO v_saved;

  PERFORM public._nara_notify_owner(
    coalesce((SELECT shop_name FROM public.shop_config WHERE id = 1), 'Nara Coffe') || ' | Pengajuan ' || coalesce(p_payload->>'type', 'Izin'),
    v_me.name || ' mengajukan ' || coalesce(p_payload->>'type', 'Izin') || ' untuk ' || coalesce(p_payload->>'date_key', '') || ': ' || coalesce(p_payload->>'reason', '')
  );

  RETURN v_saved;
END;
$$;

-- 13. RPC: Unggah SKD menyusul (H+2)
CREATE OR REPLACE FUNCTION public.nara_upload_leave_skd(
  p_token text,
  p_id text,
  p_skd_photo_url text
)
RETURNS public.leave_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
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

  IF coalesce(v_existing.skd_deadline_at, '') <> '' THEN
    v_deadline := v_existing.skd_deadline_at::timestamptz;
  ELSE
    v_deadline := coalesce(v_existing.created_at, v_now) + interval '2 days';
  END IF;

  v_is_late := v_now > v_deadline;

  UPDATE public.leave_requests
  SET
    skd_photo_url = coalesce(p_skd_photo_url, ''),
    skd_uploaded_at = v_now::text,
    skd_deadline_at = v_deadline::text,
    skd_late = v_is_late,
    skd_status = 'pending'
  WHERE id = p_id
  RETURNING * INTO v_saved;

  RETURN v_saved;
END;
$$;

-- 14. RPC: Persetujuan Izin / Sakit + Verifikasi SKD (Manager / Owner)
DROP FUNCTION IF EXISTS public.nara_update_leave_status(text, text, text);
DROP FUNCTION IF EXISTS public.nara_update_leave_status(text, text, text, text, boolean);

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
SET search_path = public, extensions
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

  v_next_skd_status := coalesce(v_existing.skd_status, 'none');
  v_next_paid := coalesce(v_existing.is_paid_sick, false);

  IF v_existing.type = 'Sakit' THEN
    IF p_status = 'Disetujui' THEN
      IF p_skd_status = 'verified' OR p_is_paid_sick = true THEN
        v_next_skd_status := 'verified';
        v_next_paid := true;
      ELSE
        v_next_skd_status := coalesce(p_skd_status, CASE WHEN coalesce(v_existing.skd_photo_url, '') <> '' THEN 'rejected' ELSE 'none' END);
        v_next_paid := false;
      END IF;
    ELSIF p_status = 'Ditolak' THEN
      v_next_skd_status := CASE WHEN coalesce(v_existing.skd_photo_url, '') <> '' THEN 'rejected' ELSE 'none' END;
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

  PERFORM public._nara_write_audit(v_me, 'UPDATE_LEAVE', 'Izin ' || p_id || ' -> ' || p_status);
  RETURN v_saved;
END;
$$;

-- 15. Perbarui nara_upsert_payslip agar menyimpan kolom prorata
CREATE OR REPLACE FUNCTION public.nara_upsert_payslip(p_token text, p_payload jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_me public.employees := public._nara_require_owner(p_token);
BEGIN
  INSERT INTO public.payslips (
    id, user_id, employee_name, employee_position, month_key,
    required_work_days, off_days_count, present_days, paid_sick_days,
    overtime_hours, monthly_base_salary, base_salary, transport_per_day, transport_total,
    overtime_per_hour, overtime_total, bonus, bonus_note, kasbon_total,
    deduction, deduction_note, net_salary, published_at
  ) VALUES (
    p_payload->>'id',
    p_payload->>'user_id',
    p_payload->>'employee_name',
    coalesce(nullif(p_payload->>'employee_position', ''), 'Barista'),
    p_payload->>'month_key',
    coalesce((p_payload->>'required_work_days')::integer, 0),
    coalesce((p_payload->>'off_days_count')::integer, 0),
    coalesce((p_payload->>'present_days')::integer, 0),
    coalesce((p_payload->>'paid_sick_days')::integer, 0),
    coalesce((p_payload->>'overtime_hours')::integer, 0),
    coalesce((p_payload->>'monthly_base_salary')::bigint, coalesce((p_payload->>'base_salary')::bigint, 0)),
    coalesce((p_payload->>'base_salary')::integer, 0),
    coalesce((p_payload->>'transport_per_day')::integer, 0),
    coalesce((p_payload->>'transport_total')::integer, 0),
    coalesce((p_payload->>'overtime_per_hour')::integer, 0),
    coalesce((p_payload->>'overtime_total')::integer, 0),
    coalesce((p_payload->>'bonus')::integer, 0),
    coalesce(p_payload->>'bonus_note', ''),
    coalesce((p_payload->>'kasbon_total')::integer, 0),
    coalesce((p_payload->>'deduction')::integer, 0),
    coalesce(p_payload->>'deduction_note', ''),
    coalesce((p_payload->>'net_salary')::integer, 0),
    coalesce(nullif(p_payload->>'published_at', '')::timestamptz, now())
  )
  ON CONFLICT (id) DO UPDATE SET
    employee_name = excluded.employee_name,
    employee_position = excluded.employee_position,
    required_work_days = excluded.required_work_days,
    off_days_count = excluded.off_days_count,
    present_days = excluded.present_days,
    paid_sick_days = excluded.paid_sick_days,
    overtime_hours = excluded.overtime_hours,
    monthly_base_salary = excluded.monthly_base_salary,
    base_salary = excluded.base_salary,
    transport_per_day = excluded.transport_per_day,
    transport_total = excluded.transport_total,
    overtime_per_hour = excluded.overtime_per_hour,
    overtime_total = excluded.overtime_total,
    bonus = excluded.bonus,
    bonus_note = excluded.bonus_note,
    kasbon_total = excluded.kasbon_total,
    deduction = excluded.deduction,
    deduction_note = excluded.deduction_note,
    net_salary = excluded.net_salary,
    published_at = excluded.published_at;
END;
$$;

-- 16. RPC: Atur jadwal shift & hari libur rutin karyawan (Manager / Owner)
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
SET search_path = public, extensions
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
    shift_start = coalesce(p_shift_start, '08:00'),
    shift_end = coalesce(p_shift_end, '16:00'),
    off_day_of_week = coalesce(p_off_day_of_week, 1)
  WHERE id = p_emp_id;
END;
$$;

-- 17. RPC: Override hari libur tanggal tertentu (Manager / Owner)
CREATE OR REPLACE FUNCTION public.nara_upsert_off_day_override(
  p_token text,
  p_payload jsonb
)
RETURNS public.off_day_overrides
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_me public.employees;
  v_saved public.off_day_overrides;
BEGIN
  v_me := public._nara_require_manager_or_owner(p_token);
  INSERT INTO public.off_day_overrides (id, user_id, date_key, is_off, note, updated_by, updated_at)
  VALUES (
    coalesce(p_payload->>'id', 'off-' || (p_payload->>'user_id') || '-' || (p_payload->>'date_key')),
    p_payload->>'user_id',
    p_payload->>'date_key',
    coalesce((p_payload->>'is_off')::boolean, true),
    coalesce(p_payload->>'note', ''),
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
SET search_path = public, extensions
AS $$
BEGIN
  PERFORM public._nara_require_manager_or_owner(p_token);
  DELETE FROM public.off_day_overrides WHERE id = p_id;
END;
$$;

-- 18. RPC: Kirim & Tandai Laporan Bulanan Manager Operasional
CREATE OR REPLACE FUNCTION public.nara_submit_manager_report(
  p_token text,
  p_payload jsonb
)
RETURNS public.manager_reports
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_me public.employees;
  v_saved public.manager_reports;
BEGIN
  v_me := public._nara_require_manager_or_owner(p_token);
  INSERT INTO public.manager_reports (
    id, month_key, submitted_by_id, submitted_by_name, summary_json, notes, status, created_at
  ) VALUES (
    coalesce(p_payload->>'id', 'rep-' || (p_payload->>'month_key')),
    p_payload->>'month_key',
    v_me.id,
    v_me.name,
    coalesce((p_payload->>'summary_json')::jsonb, '{}'::jsonb),
    coalesce(p_payload->>'notes', ''),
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
SET search_path = public, extensions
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

-- 19. Hak eksekusi RPC untuk anon & authenticated
GRANT EXECUTE ON FUNCTION public.nara_fetch_all(text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_upsert_employee(text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_upsert_attendance(text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_delete_attendance(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_insert_leave(text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_upload_leave_skd(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_update_leave_status(text, text, text, text, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_upsert_payslip(text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_update_employee_schedule(text, text, text, text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_upsert_off_day_override(text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_delete_off_day_override(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_submit_manager_report(text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_mark_manager_report_read(text, text) TO anon, authenticated;

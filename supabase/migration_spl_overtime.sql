-- ============================================================
-- NARA COFFE: Migrasi SPL (Surat Perintah Lembur) oleh Manager Operasional ke Owner
-- Jalankan file ini di Supabase SQL Editor setelah migration_manager_skd_prorata.sql
-- Aman dijalankan berulang kali (idempoten).
-- ============================================================

-- 1. Tabel overtime_requests (SPL Lembur)
CREATE TABLE IF NOT EXISTS public.overtime_requests (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  date_key text NOT NULL,
  requested_hours integer NOT NULL DEFAULT 1,
  approved_hours integer,
  reason text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Menunggu',
  submitted_by_id text NOT NULL DEFAULT '',
  submitted_by_name text NOT NULL DEFAULT '',
  owner_note text DEFAULT '',
  reviewed_by_name text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_overtime_user_date
  ON public.overtime_requests(user_id, date_key DESC);

ALTER TABLE public.overtime_requests ENABLE ROW LEVEL SECURITY;

-- 2. Perbarui nara_fetch_all agar menyertakan overtimeRequests untuk Owner, Manager, & Karyawan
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
      ), '[]'::jsonb),
      'overtimeRequests', coalesce((
        SELECT jsonb_agg(to_jsonb(ot) ORDER BY ot.created_at DESC)
        FROM public.overtime_requests ot
        WHERE v_cutoff_date IS NULL OR ot.date_key >= v_cutoff_date OR ot.status = 'Menunggu'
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
      ), '[]'::jsonb),
      'overtimeRequests', coalesce((
        SELECT jsonb_agg(to_jsonb(ot) ORDER BY ot.created_at DESC)
        FROM public.overtime_requests ot
        JOIN public.employees e ON e.id = ot.user_id
        WHERE (e.role = 'employee' OR e.id = v_me.id)
          AND (v_cutoff_date IS NULL OR ot.date_key >= v_cutoff_date OR ot.status = 'Menunggu')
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
      'managerReports', '[]'::jsonb,
      'overtimeRequests', coalesce((
        SELECT jsonb_agg(to_jsonb(ot) ORDER BY ot.created_at DESC)
        FROM public.overtime_requests ot
        WHERE ot.user_id = v_me.id
          AND (v_cutoff_date IS NULL OR ot.date_key >= v_cutoff_date OR ot.status = 'Menunggu')
      ), '[]'::jsonb)
    );
  END IF;
END;
$$;

-- 3. RPC: Pengajuan SPL Lembur (batch multi-karyawan oleh Manager Operasional / Owner)
CREATE OR REPLACE FUNCTION public.nara_insert_overtime_batch(
  p_token text,
  p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_me public.employees := public._nara_require_manager_or_owner(p_token);
  v_item jsonb;
  v_uid text;
  v_target_role text;
  v_id text;
  v_hours integer;
  v_saved public.overtime_requests;
  v_results jsonb := '[]'::jsonb;
BEGIN
  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p_items, '[]'::jsonb))
  LOOP
    v_uid := trim(coalesce(v_item->>'user_id', ''));
    IF v_uid = '' THEN CONTINUE; END IF;

    IF v_me.role = 'manager' AND v_uid <> v_me.id THEN
      SELECT role INTO v_target_role FROM public.employees WHERE id = v_uid;
      IF coalesce(v_target_role, '') <> 'employee' THEN
        RAISE EXCEPTION 'Manager Operasional hanya dapat mengajukan SPL untuk karyawan atau diri sendiri.'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    v_id := coalesce(
      nullif(v_item->>'id', ''),
      'spl-' || extract(epoch from now())::bigint::text || '-' || substr(encode(gen_random_bytes(3), 'hex'), 1, 6)
    );
    v_hours := greatest(1, coalesce((v_item->>'requested_hours')::integer, 1));

    INSERT INTO public.overtime_requests (
      id, user_id, date_key, requested_hours, approved_hours, reason,
      status, submitted_by_id, submitted_by_name, owner_note, reviewed_by_name, created_at
    ) VALUES (
      v_id,
      v_uid,
      v_item->>'date_key',
      v_hours,
      NULL,
      coalesce(v_item->>'reason', ''),
      'Menunggu',
      v_me.id,
      v_me.name,
      '',
      '',
      coalesce(nullif(v_item->>'created_at', '')::timestamptz, now())
    )
    RETURNING * INTO v_saved;

    v_results := v_results || jsonb_build_array(to_jsonb(v_saved));
  END LOOP;

  PERFORM public._nara_write_audit(
    v_me,
    'SUBMIT_SPL',
    'Ajukan SPL untuk ' || jsonb_array_length(v_results)::text || ' orang'
  );

  RETURN v_results;
END;
$$;

-- 4. RPC: Persetujuan & Revisi Jam SPL Lembur (Owner Only)
CREATE OR REPLACE FUNCTION public.nara_update_overtime_status(
  p_token text,
  p_id text,
  p_status text,
  p_approved_hours integer DEFAULT NULL,
  p_owner_note text DEFAULT ''
)
RETURNS public.overtime_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_me public.employees := public._nara_require_owner(p_token);
  v_existing public.overtime_requests;
  v_final_hours integer;
  v_saved public.overtime_requests;
BEGIN
  SELECT * INTO v_existing FROM public.overtime_requests WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data SPL lembur tidak ditemukan.';
  END IF;

  IF p_status = 'Disetujui' THEN
    v_final_hours := greatest(0, coalesce(p_approved_hours, v_existing.requested_hours, 0));
  ELSE
    v_final_hours := NULL;
  END IF;

  UPDATE public.overtime_requests
  SET
    status = p_status,
    approved_hours = v_final_hours,
    owner_note = coalesce(p_owner_note, ''),
    reviewed_by_name = v_me.name
  WHERE id = p_id
  RETURNING * INTO v_saved;

  PERFORM public._nara_write_audit(
    v_me,
    'UPDATE_SPL',
    'SPL ' || p_id || ' -> ' || p_status ||
      CASE WHEN v_final_hours IS NOT NULL THEN ' (' || v_final_hours::text || ' jam)' ELSE '' END
  );

  RETURN v_saved;
END;
$$;

GRANT EXECUTE ON FUNCTION public.nara_fetch_all(text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_insert_overtime_batch(text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nara_update_overtime_status(text, text, text, integer, text) TO anon, authenticated;

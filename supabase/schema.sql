-- =========================================================
-- Nara Coffe Attendance - Skema Database & Auth Aman Supabase
-- Jalankan seluruh script ini di Supabase Dashboard > SQL Editor
-- =========================================================

create extension if not exists pgcrypto;
create extension if not exists pg_net;

-- 1. Pengaturan Kedai (1 baris default id = 1)
create table if not exists public.shop_config (
  id integer primary key default 1,
  shop_name text not null default 'Nara Coffe',
  lat double precision,
  lng double precision,
  radius_meters integer not null default 50,
  late_tolerance_minutes integer not null default 10,
  default_base_salary integer not null default 2000000,
  default_transport_per_day integer not null default 10000,
  default_overtime_per_hour integer not null default 8000,
  enable_browser_notif boolean not null default false,
  telegram_bot_token text default '',
  telegram_chat_id text default '',
  notify_webhook_url text default '',
  updated_at timestamptz not null default now()
);

-- 2. Daftar Karyawan, Owner & Superadmin (password disimpan sebagai bcrypt hash)
create table if not exists public.employees (
  id text primary key,
  name text not null,
  position text not null default 'Barista',
  role text not null check (role in ('employee', 'owner', 'superadmin')) default 'employee',
  username text unique,
  password_hash text,
  shift_start text not null default '08:00',
  shift_end text not null default '16:00',
  is_active boolean not null default true,
  base_salary integer not null default 2000000,
  transport_per_day integer not null default 10000,
  overtime_per_hour integer not null default 8000,
  photo_url text default '',
  birth_place text default '',
  birth_date text default '',
  address text default '',
  phone text default '',
  join_date text default '',
  created_at timestamptz not null default now()
);

-- Migrasi aman constraint role agar mendukung 'superadmin' pada database lama
do $$
begin
  alter table public.employees drop constraint if exists employees_role_check;
  alter table public.employees
    add constraint employees_role_check check (role in ('employee', 'owner', 'superadmin'));
exception when others then
  null;
end $$;

-- Migrasi aman jika database lama masih punya kolom plaintext `password`
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'employees' and column_name = 'password_hash'
  ) then
    alter table public.employees add column password_hash text;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'employees' and column_name = 'password'
  ) then
    update public.employees
    set password_hash = crypt(coalesce(nullif(password, ''), '123456'), gen_salt('bf', 10))
    where password_hash is null;
    alter table public.employees drop column password;
  end if;
end $$;

-- 2b. Sesi Login Server-Side (token disimpan sebagai SHA-256 hash)
create table if not exists public.auth_sessions (
  token_hash text primary key,
  user_id text not null references public.employees(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_auth_sessions_user
  on public.auth_sessions(user_id);

-- 2c. Langganan Web Push PWA (agar notifikasi masuk saat aplikasi ditutup)
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id text not null references public.employees(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  user_agent text default '',
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user
  on public.push_subscriptions(user_id);

-- 2d. Audit Log Aktivitas Sensitif (khusus Superadmin)
create table if not exists public.audit_logs (
  id text primary key,
  actor_id text,
  actor_name text not null default '',
  actor_role text not null default '',
  action text not null,
  detail text default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created
  on public.audit_logs(created_at desc);

-- 3. Catatan Absensi Harian
create table if not exists public.attendance_records (
  id text primary key,
  user_id text not null references public.employees(id) on delete cascade,
  date_key text not null,
  clock_in_at timestamptz not null default now(),
  clock_in_photo text,
  clock_in_distance integer,
  clock_out_at timestamptz,
  clock_out_photo text,
  clock_out_distance integer,
  gps_accuracy integer,
  gps_flag text default '',
  late_minutes integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_attendance_user_date
  on public.attendance_records(user_id, date_key desc);

-- 4. Pengajuan Izin / Sakit / Tukar Shift
create table if not exists public.leave_requests (
  id text primary key,
  user_id text not null references public.employees(id) on delete cascade,
  type text not null,
  date_key text not null,
  reason text not null,
  status text not null default 'Menunggu',
  created_at timestamptz not null default now()
);

-- 4b. Pengajuan Kasbon Karyawan
create table if not exists public.kasbon_requests (
  id text primary key,
  user_id text not null references public.employees(id) on delete cascade,
  month_key text not null,
  amount integer not null,
  approved_amount integer,
  owner_note text default '',
  reason text not null,
  status text not null default 'Menunggu',
  created_at timestamptz not null default now()
);

alter table public.kasbon_requests add column if not exists approved_amount integer;
alter table public.kasbon_requests add column if not exists owner_note text default '';

-- 5. Penyesuaian Bonus, Kasbon & Lembur Manual per Bulan
create table if not exists public.payroll_adjustments (
  adj_key text primary key,
  user_id text not null references public.employees(id) on delete cascade,
  month_key text not null,
  bonus integer not null default 0,
  bonus_note text default '',
  deduction integer not null default 0,
  deduction_note text default '',
  extra_overtime_hours integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 6. Slip Gaji Terbit
create table if not exists public.payslips (
  id text primary key,
  user_id text not null references public.employees(id) on delete cascade,
  employee_name text not null,
  employee_position text default 'Barista',
  month_key text not null,
  present_days integer not null default 0,
  overtime_hours integer not null default 0,
  base_salary integer not null default 0,
  transport_per_day integer not null default 0,
  transport_total integer not null default 0,
  overtime_per_hour integer not null default 0,
  overtime_total integer not null default 0,
  bonus integer not null default 0,
  bonus_note text default '',
  kasbon_total integer not null default 0,
  deduction integer not null default 0,
  deduction_note text default '',
  net_salary integer not null default 0,
  published_at timestamptz not null default now()
);

-- 7. Seed Data Awal (hanya masuk jika belum ada; password langsung di-hash bcrypt)
insert into public.shop_config (id, shop_name)
values (1, 'Nara Coffe')
on conflict (id) do nothing;

insert into public.employees (id, name, position, role, username, password_hash, shift_start, shift_end)
values
  ('superadmin-1', 'Superadmin', 'Administrator Sistem', 'superadmin', 'superadmin', crypt('superadmin123', gen_salt('bf', 10)), '08:00', '22:00'),
  ('owner-1', 'Owner', 'Pemilik Kedai', 'owner', 'owner', crypt('owner123', gen_salt('bf', 10)), '08:00', '22:00'),
  ('emp-1', 'Karyawan 1', 'Barista', 'employee', 'karyawan1', crypt('123456', gen_salt('bf', 10)), '08:00', '16:00'),
  ('emp-2', 'Karyawan 2', 'Barista', 'employee', 'karyawan2', crypt('123456', gen_salt('bf', 10)), '10:00', '18:00'),
  ('emp-3', 'Karyawan 3', 'Kasir / Barista', 'employee', 'karyawan3', crypt('123456', gen_salt('bf', 10)), '14:00', '22:00')
on conflict (id) do nothing;

-- 8. Kunci Penuh Akses Langsung ke Tabel (Zero Direct Anon Table Access)
-- Semua akses data wajib melalui fungsi RPC terverifikasi token di bawah ini.
revoke all on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;

-- Pastikan service_role (Edge Functions seperti send-push) tetap memiliki akses penuh
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;

alter table public.shop_config enable row level security;
alter table public.employees enable row level security;
alter table public.auth_sessions enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.audit_logs enable row level security;
alter table public.attendance_records enable row level security;
alter table public.leave_requests enable row level security;
alter table public.kasbon_requests enable row level security;
alter table public.payroll_adjustments enable row level security;
alter table public.payslips enable row level security;

drop policy if exists "nara_all_shop_config" on public.shop_config;
drop policy if exists "nara_all_employees" on public.employees;
drop policy if exists "nara_all_attendance" on public.attendance_records;
drop policy if exists "nara_all_leaves" on public.leave_requests;
drop policy if exists "nara_all_kasbon" on public.kasbon_requests;
drop policy if exists "nara_all_adjustments" on public.payroll_adjustments;
drop policy if exists "nara_all_payslips" on public.payslips;

-- 9. Storage Bucket untuk Foto Selfie Absen & Foto Profil (<= 100 KB)
insert into storage.buckets (id, name, public)
values ('attendance-photos', 'attendance-photos', true)
on conflict (id) do nothing;

drop policy if exists "nara_photos_read" on storage.objects;
create policy "nara_photos_read"
  on storage.objects for select
  using (bucket_id = 'attendance-photos');

drop policy if exists "nara_photos_insert" on storage.objects;
create policy "nara_photos_insert"
  on storage.objects for insert
  with check (bucket_id = 'attendance-photos');

drop policy if exists "nara_photos_update" on storage.objects;
create policy "nara_photos_update"
  on storage.objects for update
  using (bucket_id = 'attendance-photos');

drop policy if exists "nara_photos_delete" on storage.objects;
create policy "nara_photos_delete"
  on storage.objects for delete
  using (bucket_id = 'attendance-photos');

-- 10. Helper Internal Verifikasi Sesi & Role (tidak diekspos langsung ke anon)
create or replace function public._nara_require_session(p_token text)
returns public.employees
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hash text;
  v_emp public.employees;
begin
  if coalesce(trim(p_token), '') = '' then
    raise exception 'Sesi tidak ditemukan. Silakan masuk kembali.' using errcode = '28000';
  end if;

  v_hash := encode(digest(p_token, 'sha256'), 'hex');

  select e.*
  into v_emp
  from public.auth_sessions s
  join public.employees e on e.id = s.user_id
  where s.token_hash = v_hash
    and s.expires_at > now();

  if not found then
    raise exception 'Sesi berakhir atau tidak valid. Silakan masuk kembali.' using errcode = '28000';
  end if;

  return v_emp;
end;
$$;

revoke all on function public._nara_require_session(text) from public, anon, authenticated;

create or replace function public._nara_emp_public_json(e public.employees)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'id', e.id,
    'name', e.name,
    'position', e.position,
    'role', e.role,
    'username', e.username,
    'shift_start', e.shift_start,
    'shift_end', e.shift_end,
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

revoke all on function public._nara_emp_public_json(public.employees) from public, anon, authenticated;

-- Helper Internal Kirim Notifikasi Telegram / Webhook dari Server (token tetap rahasia)
create or replace function public._nara_notify_owner(p_title text, p_message text)
returns void
language plpgsql
security definer
set search_path = public, extensions, net
as $$
declare
  v_shop public.shop_config;
  v_bot text;
  v_chat text;
  v_webhook text;
begin
  select * into v_shop from public.shop_config where id = 1;
  if not found then return; end if;

  v_bot := trim(coalesce(v_shop.telegram_bot_token, ''));
  v_chat := trim(coalesce(v_shop.telegram_chat_id, ''));
  v_webhook := trim(coalesce(v_shop.notify_webhook_url, ''));

  if v_bot <> '' and v_chat <> '' then
    begin
      perform net.http_post(
        url := 'https://api.telegram.org/bot' || v_bot || '/sendMessage',
        headers := '{"Content-Type":"application/json"}'::jsonb,
        body := jsonb_build_object(
          'chat_id', v_chat,
          'text', '*' || p_title || '*' || E'\n' || p_message,
          'parse_mode', 'Markdown'
        )
      );
    exception when others then
      null;
    end;
  end if;

  if v_webhook <> '' then
    begin
      perform net.http_post(
        url := v_webhook,
        headers := '{"Content-Type":"application/json"}'::jsonb,
        body := jsonb_build_object(
          'shop', coalesce(v_shop.shop_name, 'Nara Coffe'),
          'title', p_title,
          'message', p_message,
          'sentAt', now()
        )
      );
    exception when others then
      null;
    end;
  end if;
end;
$$;

revoke all on function public._nara_notify_owner(text, text) from public, anon, authenticated;

create or replace function public._nara_write_audit(
  p_actor public.employees,
  p_action text,
  p_detail text default ''
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  insert into public.audit_logs (id, actor_id, actor_name, actor_role, action, detail, created_at)
  values (
    'aud-' || extract(epoch from now())::bigint::text || '-' || substr(encode(gen_random_bytes(4), 'hex'), 1, 6),
    p_actor.id,
    coalesce(p_actor.name, ''),
    coalesce(p_actor.role, ''),
    p_action,
    coalesce(p_detail, ''),
    now()
  );
exception when others then
  null;
end;
$$;

revoke all on function public._nara_write_audit(public.employees, text, text) from public, anon, authenticated;

-- 11. RPC Autentikasi (Login & Logout)
create or replace function public.nara_login(p_username text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_clean text := lower(trim(coalesce(p_username, '')));
  v_emp public.employees;
  v_token text;
  v_hash text;
begin
  if v_clean = '' or coalesce(p_password, '') = '' then
    raise exception 'Masukkan username dan password Anda.';
  end if;

  select * into v_emp
  from public.employees
  where lower(username) = v_clean;

  if not found or v_emp.password_hash is null or crypt(p_password, v_emp.password_hash) <> v_emp.password_hash then
    raise exception 'Username atau password salah. Periksa kembali data login Anda.';
  end if;

  if v_emp.is_active = false and v_emp.role not in ('owner', 'superadmin') then
    raise exception 'Akun Anda sedang nonaktif. Hubungi Owner untuk mengaktifkan kembali.';
  end if;

  -- Bersihkan sesi kedaluwarsa
  delete from public.auth_sessions where expires_at <= now();

  v_token := encode(gen_random_bytes(32), 'hex');
  v_hash := encode(digest(v_token, 'sha256'), 'hex');

  insert into public.auth_sessions (token_hash, user_id, expires_at)
  values (v_hash, v_emp.id, now() + interval '30 days');

  perform public._nara_write_audit(v_emp, 'LOGIN', 'Masuk sebagai ' || v_emp.role || ' (' || v_emp.username || ')');

  return jsonb_build_object(
    'token', v_token,
    'user', public._nara_emp_public_json(v_emp)
  );
end;
$$;

create or replace function public.nara_logout(p_token text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if coalesce(trim(p_token), '') <> '' then
    delete from public.auth_sessions
    where token_hash = encode(digest(p_token, 'sha256'), 'hex');
  end if;
end;
$$;

-- 12. RPC Muat Data Sesuai Role (RBAC + hemat egress: default 3 bulan terakhir)
create or replace function public.nara_fetch_all(p_token text, p_months_back integer default 3)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
  v_shop public.shop_config;
  v_shop_json jsonb;
  v_months integer := coalesce(p_months_back, 3);
  v_cutoff_date text := null;
  v_cutoff_month text := null;
begin
  select * into v_shop from public.shop_config where id = 1;

  if v_months > 0 then
    v_cutoff_date := to_char(((now() at time zone 'Asia/Jakarta')::date - make_interval(months => v_months)), 'YYYY-MM-DD');
    v_cutoff_month := left(v_cutoff_date, 7);
  end if;

  if v_me.role in ('owner', 'superadmin') then
    v_shop_json := case
      when v_me.role = 'superadmin' then to_jsonb(v_shop)
      else jsonb_build_object(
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
    end;

    return jsonb_build_object(
      'currentUserId', v_me.id,
      'shopConfig', v_shop_json,
      'employees', coalesce((
        select jsonb_agg(public._nara_emp_public_json(e) order by e.created_at asc, e.id asc)
        from public.employees e
        where v_me.role = 'superadmin' or e.role <> 'superadmin'
      ), '[]'::jsonb),
      'attendanceRecords', coalesce((
        select jsonb_agg(to_jsonb(r) order by r.clock_in_at desc)
        from public.attendance_records r
        where v_cutoff_date is null or r.date_key >= v_cutoff_date
      ), '[]'::jsonb),
      'leaveRequests', coalesce((
        select jsonb_agg(to_jsonb(l) order by l.created_at desc)
        from public.leave_requests l
        where v_cutoff_date is null or l.date_key >= v_cutoff_date or l.status = 'Menunggu'
      ), '[]'::jsonb),
      'kasbonRequests', coalesce((
        select jsonb_agg(to_jsonb(k) order by k.created_at desc)
        from public.kasbon_requests k
        where v_cutoff_month is null or k.month_key >= v_cutoff_month or k.status = 'Menunggu'
      ), '[]'::jsonb),
      'payrollAdjustments', coalesce((
        select jsonb_agg(to_jsonb(a))
        from public.payroll_adjustments a
        where v_cutoff_month is null or a.month_key >= v_cutoff_month
      ), '[]'::jsonb),
      'payslips', coalesce((
        select jsonb_agg(to_jsonb(p) order by p.published_at desc)
        from public.payslips p
        where v_cutoff_month is null or p.month_key >= v_cutoff_month
      ), '[]'::jsonb)
    );
  else
    -- Karyawan tidak menerima telegram_bot_token / webhook_url maupun data karyawan lain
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

    return jsonb_build_object(
      'currentUserId', v_me.id,
      'shopConfig', v_shop_json,
      'employees', jsonb_build_array(public._nara_emp_public_json(v_me)),
      'attendanceRecords', coalesce((
        select jsonb_agg(to_jsonb(r) order by r.clock_in_at desc)
        from public.attendance_records r
        where r.user_id = v_me.id
          and (v_cutoff_date is null or r.date_key >= v_cutoff_date)
      ), '[]'::jsonb),
      'leaveRequests', coalesce((
        select jsonb_agg(to_jsonb(l) order by l.created_at desc)
        from public.leave_requests l
        where l.user_id = v_me.id
          and (v_cutoff_date is null or l.date_key >= v_cutoff_date or l.status = 'Menunggu')
      ), '[]'::jsonb),
      'kasbonRequests', coalesce((
        select jsonb_agg(to_jsonb(k) order by k.created_at desc)
        from public.kasbon_requests k
        where k.user_id = v_me.id
          and (v_cutoff_month is null or k.month_key >= v_cutoff_month or k.status = 'Menunggu')
      ), '[]'::jsonb),
      'payrollAdjustments', '[]'::jsonb,
      'payslips', coalesce((
        select jsonb_agg(to_jsonb(p) order by p.published_at desc)
        from public.payslips p
        where p.user_id = v_me.id
          and (v_cutoff_month is null or p.month_key >= v_cutoff_month)
      ), '[]'::jsonb)
    );
  end if;
end;
$$;

-- 13. RPC Pengaturan Kedai (Owner Only)
create or replace function public.nara_save_shop_config(p_token text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
begin
  if v_me.role not in ('owner', 'superadmin') then
    raise exception 'Hanya Owner atau Superadmin yang dapat mengubah pengaturan kedai.' using errcode = '42501';
  end if;

  insert into public.shop_config (
    id, shop_name, lat, lng, radius_meters, late_tolerance_minutes,
    default_base_salary, default_transport_per_day, default_overtime_per_hour,
    enable_browser_notif, telegram_bot_token, telegram_chat_id, notify_webhook_url, updated_at
  ) values (
    1,
    coalesce(nullif(p_payload->>'shop_name', ''), 'Nara Coffe'),
    nullif(p_payload->>'lat', '')::double precision,
    nullif(p_payload->>'lng', '')::double precision,
    coalesce((p_payload->>'radius_meters')::integer, 50),
    coalesce((p_payload->>'late_tolerance_minutes')::integer, 10),
    coalesce((p_payload->>'default_base_salary')::integer, 2000000),
    coalesce((p_payload->>'default_transport_per_day')::integer, 10000),
    coalesce((p_payload->>'default_overtime_per_hour')::integer, 8000),
    coalesce((p_payload->>'enable_browser_notif')::boolean, false),
    coalesce(p_payload->>'telegram_bot_token', ''),
    coalesce(p_payload->>'telegram_chat_id', ''),
    coalesce(p_payload->>'notify_webhook_url', ''),
    now()
  )
  on conflict (id) do update set
    shop_name = excluded.shop_name,
    lat = excluded.lat,
    lng = excluded.lng,
    radius_meters = excluded.radius_meters,
    late_tolerance_minutes = excluded.late_tolerance_minutes,
    default_base_salary = excluded.default_base_salary,
    default_transport_per_day = excluded.default_transport_per_day,
    default_overtime_per_hour = excluded.default_overtime_per_hour,
    enable_browser_notif = excluded.enable_browser_notif,
    -- Hanya Superadmin yang boleh mengubah Telegram/Webhook; Owner mempertahankan nilai lama
    telegram_bot_token = case when v_me.role = 'superadmin' then excluded.telegram_bot_token else public.shop_config.telegram_bot_token end,
    telegram_chat_id = case when v_me.role = 'superadmin' then excluded.telegram_chat_id else public.shop_config.telegram_chat_id end,
    notify_webhook_url = case when v_me.role = 'superadmin' then excluded.notify_webhook_url else public.shop_config.notify_webhook_url end,
    updated_at = now();

  perform public._nara_write_audit(v_me, 'UPDATE_SHOP_CONFIG', 'Memperbarui pengaturan kedai');
end;
$$;

-- 14. RPC Kelola Karyawan (Owner Only + Hash Password Bcrypt)
create or replace function public.nara_upsert_employee(p_token text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
  v_raw_pw text := trim(coalesce(p_payload->>'password', ''));
  v_new_hash text;
  v_existing_role text;
begin
  if v_me.role not in ('owner', 'superadmin') then
    raise exception 'Hanya Owner atau Superadmin yang dapat mengelola data karyawan.' using errcode = '42501';
  end if;

  select role into v_existing_role from public.employees where id = p_payload->>'id';
  if v_me.role = 'owner' and (
    coalesce(v_existing_role, '') = 'superadmin' or
    coalesce(p_payload->>'role', 'employee') = 'superadmin'
  ) then
    raise exception 'Owner tidak dapat membuat atau mengubah akun Superadmin.' using errcode = '42501';
  end if;

  if v_raw_pw <> '' then
    v_new_hash := crypt(v_raw_pw, gen_salt('bf', 10));
  end if;

  insert into public.employees (
    id, name, position, role, username, password_hash, shift_start, shift_end,
    is_active, base_salary, transport_per_day, overtime_per_hour,
    photo_url, birth_place, birth_date, address, phone, join_date
  ) values (
    p_payload->>'id',
    p_payload->>'name',
    coalesce(nullif(p_payload->>'position', ''), 'Barista'),
    coalesce(nullif(p_payload->>'role', ''), 'employee'),
    lower(trim(p_payload->>'username')),
    coalesce(v_new_hash, crypt('123456', gen_salt('bf', 10))),
    coalesce(nullif(p_payload->>'shift_start', ''), '08:00'),
    coalesce(nullif(p_payload->>'shift_end', ''), '16:00'),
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
  on conflict (id) do update set
    name = excluded.name,
    position = excluded.position,
    role = excluded.role,
    username = excluded.username,
    password_hash = coalesce(v_new_hash, public.employees.password_hash),
    shift_start = excluded.shift_start,
    shift_end = excluded.shift_end,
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

  -- Jika karyawan dinonaktifkan, cabut semua sesi aktifnya
  if coalesce((p_payload->>'is_active')::boolean, true) = false then
    delete from public.auth_sessions where user_id = p_payload->>'id';
  end if;

  perform public._nara_write_audit(
    v_me,
    'UPSERT_ACCOUNT',
    'Simpan akun ' || coalesce(p_payload->>'name', p_payload->>'id') || ' (' || coalesce(p_payload->>'role', 'employee') || ')'
  );
end;
$$;

create or replace function public.nara_delete_employee(p_token text, p_emp_id text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
  v_target public.employees;
begin
  if v_me.role not in ('owner', 'superadmin') then
    raise exception 'Hanya Owner atau Superadmin yang dapat menghapus karyawan.' using errcode = '42501';
  end if;
  if p_emp_id = v_me.id then
    raise exception 'Akun yang sedang aktif tidak dapat dihapus.';
  end if;
  select * into v_target from public.employees where id = p_emp_id;
  if v_target.role = 'superadmin' then
    raise exception 'Akun Superadmin tidak dapat dihapus.' using errcode = '42501';
  end if;
  delete from public.employees where id = p_emp_id;
  perform public._nara_write_audit(v_me, 'DELETE_ACCOUNT', 'Hapus akun ' || coalesce(v_target.name, p_emp_id));
end;
$$;

-- 15. RPC Absensi Server-Side (identitas diambil dari token sesi, bukan dari client)
create or replace function public.nara_record_attendance(
  p_token text,
  p_mode text,
  p_photo_url text,
  p_distance integer,
  p_gps_accuracy integer default null,
  p_gps_flag text default ''
)
returns public.attendance_records
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
  v_now timestamptz := now();
  v_wib timestamp := v_now at time zone 'Asia/Jakarta';
  v_date_key text := to_char(v_wib, 'YYYY-MM-DD');
  v_id text := v_me.id || '-' || v_date_key;
  v_tolerance integer := 10;
  v_scheduled timestamp;
  v_diff_min integer := 0;
  v_late integer := 0;
  v_result public.attendance_records;
begin
  if v_me.is_active = false then
    raise exception 'Akun nonaktif tidak dapat melakukan absensi.' using errcode = '42501';
  end if;

  select coalesce(late_tolerance_minutes, 10) into v_tolerance from public.shop_config where id = 1;

  if p_mode = 'in' then
    if v_me.shift_start is not null then
      v_scheduled := to_timestamp(v_date_key || ' ' || v_me.shift_start, 'YYYY-MM-DD HH24:MI');
      v_diff_min := floor(extract(epoch from (v_wib - v_scheduled)) / 60);
      if v_diff_min > v_tolerance then
        v_late := v_diff_min;
      end if;
    end if;

    insert into public.attendance_records (
      id, user_id, date_key, clock_in_at, clock_in_photo, clock_in_distance,
      gps_accuracy, gps_flag, late_minutes
    ) values (
      v_id, v_me.id, v_date_key, v_now, p_photo_url, p_distance,
      p_gps_accuracy, coalesce(p_gps_flag, ''), v_late
    )
    on conflict (id) do update set
      clock_in_photo = coalesce(excluded.clock_in_photo, public.attendance_records.clock_in_photo),
      clock_in_distance = coalesce(excluded.clock_in_distance, public.attendance_records.clock_in_distance),
      gps_accuracy = coalesce(excluded.gps_accuracy, public.attendance_records.gps_accuracy),
      gps_flag = coalesce(nullif(excluded.gps_flag, ''), public.attendance_records.gps_flag)
    returning * into v_result;
  else
    update public.attendance_records
    set
      clock_out_at = v_now,
      clock_out_photo = p_photo_url,
      clock_out_distance = p_distance,
      gps_accuracy = coalesce(p_gps_accuracy, gps_accuracy),
      gps_flag = case
        when coalesce(p_gps_flag, '') <> '' then p_gps_flag
        else gps_flag
      end
    where id = v_id
    returning * into v_result;
  end if;

  -- Kirim notifikasi Telegram/Webhook ke Owner langsung dari server
  perform public._nara_notify_owner(
    coalesce((select shop_name from public.shop_config where id = 1), 'Nara Coffe') || ' | ' ||
      case when p_mode = 'in' then 'Absen Masuk' else 'Absen Pulang' end,
    v_me.name || ' ' ||
      case when p_mode = 'in' then 'masuk' else 'pulang' end ||
      ' pukul ' || to_char(v_wib, 'HH24:MI') ||
      case when p_distance is not null then ' (jarak ' || p_distance || ' m).' else '.' end ||
      case when coalesce(p_gps_flag, '') <> '' then E'\nCatatan: ' || p_gps_flag else '' end
  );

  return v_result;
end;
$$;

create or replace function public.nara_upsert_attendance(p_token text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
begin
  if v_me.role not in ('owner', 'superadmin') then
    raise exception 'Hanya Owner atau Superadmin yang dapat melakukan koreksi absen manual.' using errcode = '42501';
  end if;

  insert into public.attendance_records (
    id, user_id, date_key, clock_in_at, clock_in_photo, clock_in_distance,
    clock_out_at, clock_out_photo, clock_out_distance, gps_accuracy, gps_flag, late_minutes
  ) values (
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
  on conflict (id) do update set
    clock_in_at = excluded.clock_in_at,
    clock_in_photo = excluded.clock_in_photo,
    clock_in_distance = excluded.clock_in_distance,
    clock_out_at = excluded.clock_out_at,
    clock_out_photo = excluded.clock_out_photo,
    clock_out_distance = excluded.clock_out_distance,
    gps_accuracy = excluded.gps_accuracy,
    gps_flag = excluded.gps_flag,
    late_minutes = excluded.late_minutes;

  perform public._nara_write_audit(
    v_me,
    'UPSERT_ATTENDANCE',
    'Koreksi absen ' || coalesce(p_payload->>'id', '')
  );
end;
$$;

create or replace function public.nara_delete_attendance(p_token text, p_rec_id text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
begin
  if v_me.role not in ('owner', 'superadmin') then
    raise exception 'Hanya Owner atau Superadmin yang dapat menghapus catatan absen.' using errcode = '42501';
  end if;
  delete from public.attendance_records where id = p_rec_id;
  perform public._nara_write_audit(v_me, 'DELETE_ATTENDANCE', 'Hapus absen ' || p_rec_id);
end;
$$;

-- 16. RPC Izin, Kasbon, Penyesuaian Gaji & Slip Gaji
create or replace function public.nara_insert_leave(p_token text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
begin
  insert into public.leave_requests (id, user_id, type, date_key, reason, status, created_at)
  values (
    p_payload->>'id',
    v_me.id,
    p_payload->>'type',
    p_payload->>'date_key',
    p_payload->>'reason',
    'Menunggu',
    coalesce(nullif(p_payload->>'created_at', '')::timestamptz, now())
  );

  perform public._nara_notify_owner(
    coalesce((select shop_name from public.shop_config where id = 1), 'Nara Coffe') || ' | Pengajuan ' || coalesce(p_payload->>'type', 'Izin'),
    v_me.name || ' mengajukan ' || coalesce(p_payload->>'type', 'Izin') || ' untuk ' || coalesce(p_payload->>'date_key', '') || ': ' || coalesce(p_payload->>'reason', '')
  );
end;
$$;

create or replace function public.nara_update_leave_status(p_token text, p_id text, p_status text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
begin
  if v_me.role not in ('owner', 'superadmin') then
    raise exception 'Hanya Owner atau Superadmin yang dapat memproses pengajuan izin.' using errcode = '42501';
  end if;
  update public.leave_requests set status = p_status where id = p_id;
  perform public._nara_write_audit(v_me, 'UPDATE_LEAVE', 'Izin ' || p_id || ' -> ' || p_status);
end;
$$;

create or replace function public.nara_insert_kasbon(p_token text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
begin
  insert into public.kasbon_requests (id, user_id, month_key, amount, reason, status, created_at)
  values (
    p_payload->>'id',
    v_me.id,
    p_payload->>'month_key',
    greatest(0, coalesce((p_payload->>'amount')::integer, 0)),
    coalesce(p_payload->>'reason', ''),
    'Menunggu',
    coalesce(nullif(p_payload->>'created_at', '')::timestamptz, now())
  );

  perform public._nara_notify_owner(
    coalesce((select shop_name from public.shop_config where id = 1), 'Nara Coffe') || ' | Pengajuan Kasbon',
    v_me.name || ' mengajukan kasbon Rp ' || coalesce((p_payload->>'amount')::text, '0') || ' (' || coalesce(p_payload->>'month_key', '') || '): ' || coalesce(p_payload->>'reason', '')
  );
end;
$$;

create or replace function public.nara_update_kasbon_status(
  p_token text,
  p_id text,
  p_status text,
  p_approved_amount integer default null,
  p_owner_note text default ''
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
  v_orig_amount integer;
  v_final_amount integer;
begin
  if v_me.role not in ('owner', 'superadmin') then
    raise exception 'Hanya Owner atau Superadmin yang dapat memproses pengajuan kasbon.' using errcode = '42501';
  end if;

  select amount into v_orig_amount from public.kasbon_requests where id = p_id;

  if p_status = 'Disetujui' then
    v_final_amount := greatest(0, coalesce(p_approved_amount, v_orig_amount, 0));
  else
    v_final_amount := null;
  end if;

  update public.kasbon_requests
  set
    status = p_status,
    approved_amount = v_final_amount,
    owner_note = coalesce(p_owner_note, '')
  where id = p_id;

  perform public._nara_write_audit(
    v_me,
    'UPDATE_KASBON',
    'Kasbon ' || p_id || ' -> ' || p_status ||
      case when v_final_amount is not null then ' (Rp ' || v_final_amount::text || ')' else '' end
  );
end;
$$;

create or replace function public.nara_upsert_adjustment(p_token text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
begin
  if v_me.role not in ('owner', 'superadmin') then
    raise exception 'Hanya Owner atau Superadmin yang dapat mengubah penyesuaian gaji.' using errcode = '42501';
  end if;

  insert into public.payroll_adjustments (
    adj_key, user_id, month_key, bonus, bonus_note, deduction, deduction_note, extra_overtime_hours, updated_at
  ) values (
    p_payload->>'adj_key',
    p_payload->>'user_id',
    p_payload->>'month_key',
    coalesce((p_payload->>'bonus')::integer, 0),
    coalesce(p_payload->>'bonus_note', ''),
    coalesce((p_payload->>'deduction')::integer, 0),
    coalesce(p_payload->>'deduction_note', ''),
    coalesce((p_payload->>'extra_overtime_hours')::integer, 0),
    now()
  )
  on conflict (adj_key) do update set
    bonus = excluded.bonus,
    bonus_note = excluded.bonus_note,
    deduction = excluded.deduction,
    deduction_note = excluded.deduction_note,
    extra_overtime_hours = excluded.extra_overtime_hours,
    updated_at = now();
end;
$$;

create or replace function public.nara_upsert_payslip(p_token text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
begin
  if v_me.role not in ('owner', 'superadmin') then
    raise exception 'Hanya Owner atau Superadmin yang dapat menerbitkan slip gaji.' using errcode = '42501';
  end if;

  insert into public.payslips (
    id, user_id, employee_name, employee_position, month_key,
    present_days, overtime_hours, base_salary, transport_per_day, transport_total,
    overtime_per_hour, overtime_total, bonus, bonus_note, kasbon_total,
    deduction, deduction_note, net_salary, published_at
  ) values (
    p_payload->>'id',
    p_payload->>'user_id',
    p_payload->>'employee_name',
    coalesce(nullif(p_payload->>'employee_position', ''), 'Barista'),
    p_payload->>'month_key',
    coalesce((p_payload->>'present_days')::integer, 0),
    coalesce((p_payload->>'overtime_hours')::integer, 0),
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
  on conflict (id) do update set
    employee_name = excluded.employee_name,
    employee_position = excluded.employee_position,
    present_days = excluded.present_days,
    overtime_hours = excluded.overtime_hours,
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
end;
$$;

-- 17. RPC Retensi Foto Selfie (> N hari) - Owner Only
-- Menghapus referensi foto lama agar Storage 1 GB tidak penuh; jam absen & gaji tetap utuh.
create or replace function public.nara_cleanup_old_photos(p_token text, p_days integer default 90)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
  v_days integer := greatest(7, coalesce(p_days, 90));
  v_cutoff text := to_char(((now() at time zone 'Asia/Jakarta')::date - v_days), 'YYYY-MM-DD');
  v_urls text[] := '{}';
  v_updated integer := 0;
begin
  if v_me.role <> 'superadmin' then
    raise exception 'Hanya Superadmin yang dapat membersihkan foto lama.' using errcode = '42501';
  end if;

  select coalesce(array_agg(u), '{}') into v_urls
  from (
    select clock_in_photo as u from public.attendance_records
    where date_key < v_cutoff and clock_in_photo is not null and clock_in_photo <> ''
    union all
    select clock_out_photo as u from public.attendance_records
    where date_key < v_cutoff and clock_out_photo is not null and clock_out_photo <> ''
  ) t;

  update public.attendance_records
  set clock_in_photo = null, clock_out_photo = null
  where date_key < v_cutoff
    and (clock_in_photo is not null or clock_out_photo is not null);

  get diagnostics v_updated = row_count;
  perform public._nara_write_audit(v_me, 'CLEANUP_PHOTOS', 'Bersihkan foto > ' || v_days || ' hari (' || v_updated || ' catatan)');

  return jsonb_build_object(
    'cutoffDate', v_cutoff,
    'recordsCleaned', v_updated,
    'photoUrls', to_jsonb(v_urls)
  );
end;
$$;

-- 18. RPC Langganan Web Push PWA (Owner & Karyawan)
create or replace function public.nara_save_push_subscription(
  p_token text,
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default ''
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
begin
  if coalesce(trim(p_endpoint), '') = '' or coalesce(trim(p_p256dh), '') = '' or coalesce(trim(p_auth), '') = '' then
    raise exception 'Data langganan push tidak lengkap.';
  end if;

  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, user_agent, updated_at)
  values (trim(p_endpoint), v_me.id, trim(p_p256dh), trim(p_auth), coalesce(p_user_agent, ''), now())
  on conflict (endpoint) do update set
    user_id = excluded.user_id,
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    user_agent = excluded.user_agent,
    updated_at = now();
end;
$$;

create or replace function public.nara_delete_push_subscription(
  p_token text,
  p_endpoint text
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
begin
  if coalesce(trim(p_endpoint), '') <> '' then
    delete from public.push_subscriptions
    where endpoint = trim(p_endpoint) and user_id = v_me.id;
  end if;
end;
$$;

-- 19. RPC Khusus Superadmin (Metadata Sistem, Sesi Aktif, Push Devices, Audit Log, Reset)
create or replace function public.nara_fetch_superadmin_meta(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
  v_current_hash text := encode(digest(p_token, 'sha256'), 'hex');
begin
  if v_me.role <> 'superadmin' then
    raise exception 'Hanya Superadmin yang dapat mengakses data sistem.' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'stats', jsonb_build_object(
      'employeesCount', (select count(*) from public.employees),
      'attendanceCount', (select count(*) from public.attendance_records),
      'photosCount', (
        select count(*) filter (where clock_in_photo is not null and clock_in_photo <> '') +
               count(*) filter (where clock_out_photo is not null and clock_out_photo <> '')
        from public.attendance_records
      ),
      'leavesCount', (select count(*) from public.leave_requests),
      'kasbonsCount', (select count(*) from public.kasbon_requests),
      'payslipsCount', (select count(*) from public.payslips),
      'activeSessionsCount', (select count(*) from public.auth_sessions where expires_at > now()),
      'pushDevicesCount', (select count(*) from public.push_subscriptions)
    ),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'tokenHash', s.token_hash,
        'userId', s.user_id,
        'userName', e.name,
        'userRole', e.role,
        'expiresAt', s.expires_at,
        'createdAt', s.created_at,
        'isCurrent', (s.token_hash = v_current_hash)
      ) order by s.created_at desc)
      from public.auth_sessions s
      join public.employees e on e.id = s.user_id
      where s.expires_at > now()
    ), '[]'::jsonb),
    'pushDevices', coalesce((
      select jsonb_agg(jsonb_build_object(
        'endpoint', p.endpoint,
        'userId', p.user_id,
        'userName', e.name,
        'userRole', e.role,
        'userAgent', p.user_agent,
        'updatedAt', p.updated_at
      ) order by p.updated_at desc)
      from public.push_subscriptions p
      join public.employees e on e.id = p.user_id
    ), '[]'::jsonb),
    'auditLogs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'actorId', a.actor_id,
        'actorName', a.actor_name,
        'actorRole', a.actor_role,
        'action', a.action,
        'detail', a.detail,
        'createdAt', a.created_at
      ) order by a.created_at desc)
      from (select * from public.audit_logs order by created_at desc limit 150) a
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.nara_revoke_session(p_token text, p_target_hash text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
begin
  if v_me.role <> 'superadmin' then
    raise exception 'Hanya Superadmin yang dapat mencabut sesi.' using errcode = '42501';
  end if;
  delete from public.auth_sessions where token_hash = p_target_hash;
  perform public._nara_write_audit(v_me, 'REVOKE_SESSION', 'Paksa logout sesi ' || left(coalesce(p_target_hash, ''), 8));
end;
$$;

create or replace function public.nara_admin_delete_push_subscription(p_token text, p_endpoint text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
begin
  if v_me.role <> 'superadmin' then
    raise exception 'Hanya Superadmin yang dapat menghapus perangkat push.' using errcode = '42501';
  end if;
  delete from public.push_subscriptions where endpoint = trim(coalesce(p_endpoint, ''));
  perform public._nara_write_audit(v_me, 'DELETE_PUSH_DEVICE', 'Hapus perangkat push');
end;
$$;

create or replace function public.nara_reset_operational_data(p_token text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_me public.employees := public._nara_require_session(p_token);
begin
  if v_me.role <> 'superadmin' then
    raise exception 'Hanya Superadmin yang dapat mereset data operasional.' using errcode = '42501';
  end if;
  delete from public.attendance_records;
  delete from public.leave_requests;
  delete from public.kasbon_requests;
  delete from public.payroll_adjustments;
  delete from public.payslips;
  perform public._nara_write_audit(v_me, 'RESET_DATA', 'Mereset seluruh data operasional (absen, izin, kasbon, slip gaji)');
end;
$$;

-- Izinkan eksekusi hanya untuk fungsi RPC publik yang terverifikasi
grant usage on schema public to anon, authenticated;
grant execute on function public.nara_login(text, text) to anon, authenticated;
grant execute on function public.nara_logout(text) to anon, authenticated;
grant execute on function public.nara_fetch_all(text, integer) to anon, authenticated;
grant execute on function public.nara_save_shop_config(text, jsonb) to anon, authenticated;
grant execute on function public.nara_upsert_employee(text, jsonb) to anon, authenticated;
grant execute on function public.nara_delete_employee(text, text) to anon, authenticated;
grant execute on function public.nara_record_attendance(text, text, text, integer, integer, text) to anon, authenticated;
grant execute on function public.nara_upsert_attendance(text, jsonb) to anon, authenticated;
grant execute on function public.nara_delete_attendance(text, text) to anon, authenticated;
grant execute on function public.nara_insert_leave(text, jsonb) to anon, authenticated;
grant execute on function public.nara_update_leave_status(text, text, text) to anon, authenticated;
grant execute on function public.nara_insert_kasbon(text, jsonb) to anon, authenticated;
grant execute on function public.nara_update_kasbon_status(text, text, text, integer, text) to anon, authenticated;
grant execute on function public.nara_upsert_adjustment(text, jsonb) to anon, authenticated;
grant execute on function public.nara_upsert_payslip(text, jsonb) to anon, authenticated;
grant execute on function public.nara_cleanup_old_photos(text, integer) to anon, authenticated;
grant execute on function public.nara_save_push_subscription(text, text, text, text, text) to anon, authenticated;
grant execute on function public.nara_delete_push_subscription(text, text) to anon, authenticated;
grant execute on function public.nara_fetch_superadmin_meta(text) to anon, authenticated;
grant execute on function public.nara_revoke_session(text, text) to anon, authenticated;
grant execute on function public.nara_admin_delete_push_subscription(text, text) to anon, authenticated;
grant execute on function public.nara_reset_operational_data(text) to anon, authenticated;

-- Hapus fungsi RPC lama yang tidak memverifikasi sesi atau signature lama
drop function if exists public.record_attendance_server(text, text, text, integer, integer, text);
drop function if exists public.nara_fetch_all(text);
drop function if exists public.nara_update_kasbon_status(text, text, text);

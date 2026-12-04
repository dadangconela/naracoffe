-- =========================================================
-- Nara Coffe Attendance - Skema Database & Storage Supabase
-- Jalankan seluruh script ini di Supabase Dashboard > SQL Editor
-- =========================================================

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

-- 2. Daftar Karyawan & Owner
create table if not exists public.employees (
  id text primary key,
  name text not null,
  position text not null default 'Barista',
  role text not null check (role in ('employee', 'owner')) default 'employee',
  username text unique,
  password text not null default '123456',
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

-- 4b. Pengajuan Kasbon Karyawan (otomatis memotong gaji jika Disetujui)
create table if not exists public.kasbon_requests (
  id text primary key,
  user_id text not null references public.employees(id) on delete cascade,
  month_key text not null,
  amount integer not null,
  reason text not null,
  status text not null default 'Menunggu',
  created_at timestamptz not null default now()
);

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

-- 7. Seed Data Awal (hanya masuk jika belum ada)
insert into public.shop_config (id, shop_name)
values (1, 'Nara Coffe')
on conflict (id) do nothing;

insert into public.employees (id, name, position, role, username, password, shift_start, shift_end)
values
  ('owner-1', 'Owner', 'Pemilik Kedai', 'owner', 'owner', 'owner123', '08:00', '22:00'),
  ('emp-1', 'Karyawan 1', 'Barista', 'employee', 'karyawan1', '123456', '08:00', '16:00'),
  ('emp-2', 'Karyawan 2', 'Barista', 'employee', 'karyawan2', '123456', '10:00', '18:00'),
  ('emp-3', 'Karyawan 3', 'Kasir / Barista', 'employee', 'karyawan3', '123456', '14:00', '22:00')
on conflict (id) do nothing;

-- 8. Hak Akses Schema & Row Level Security (akses anonim aplikasi internal PIN kedai)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
alter default privileges in schema public
  grant select, insert, update, delete on tables to anon, authenticated;

alter table public.shop_config enable row level security;
alter table public.employees enable row level security;
alter table public.attendance_records enable row level security;
alter table public.leave_requests enable row level security;
alter table public.kasbon_requests enable row level security;
alter table public.payroll_adjustments enable row level security;
alter table public.payslips enable row level security;

drop policy if exists "nara_all_shop_config" on public.shop_config;
create policy "nara_all_shop_config" on public.shop_config for all using (true) with check (true);

drop policy if exists "nara_all_employees" on public.employees;
create policy "nara_all_employees" on public.employees for all using (true) with check (true);

drop policy if exists "nara_all_attendance" on public.attendance_records;
create policy "nara_all_attendance" on public.attendance_records for all using (true) with check (true);

drop policy if exists "nara_all_leaves" on public.leave_requests;
create policy "nara_all_leaves" on public.leave_requests for all using (true) with check (true);

drop policy if exists "nara_all_kasbon" on public.kasbon_requests;
create policy "nara_all_kasbon" on public.kasbon_requests for all using (true) with check (true);

drop policy if exists "nara_all_adjustments" on public.payroll_adjustments;
create policy "nara_all_adjustments" on public.payroll_adjustments for all using (true) with check (true);

drop policy if exists "nara_all_payslips" on public.payslips;
create policy "nara_all_payslips" on public.payslips for all using (true) with check (true);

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


-- 10. Fungsi Server-Side Timestamp (Anti Manipulasi Jam HP)
-- Menggunakan waktu server PostgreSQL (zona waktu Asia/Jakarta) untuk jam masuk, pulang, dan telat
create or replace function public.record_attendance_server(
  p_user_id text,
  p_mode text,
  p_photo_url text,
  p_distance integer,
  p_gps_accuracy integer default null,
  p_gps_flag text default ''
)
returns public.attendance_records
language plpgsql
security definer
as $$
declare
  v_now timestamptz := now();
  v_wib timestamp := v_now at time zone 'Asia/Jakarta';
  v_date_key text := to_char(v_wib, 'YYYY-MM-DD');
  v_id text := p_user_id || '-' || v_date_key;
  v_shift_start text;
  v_tolerance integer := 10;
  v_scheduled timestamp;
  v_diff_min integer := 0;
  v_late integer := 0;
  v_result public.attendance_records;
begin
  select shift_start into v_shift_start from public.employees where id = p_user_id;
  select coalesce(late_tolerance_minutes, 10) into v_tolerance from public.shop_config where id = 1;

  if p_mode = 'in' then
    if v_shift_start is not null then
      v_scheduled := to_timestamp(v_date_key || ' ' || v_shift_start, 'YYYY-MM-DD HH24:MI');
      v_diff_min := floor(extract(epoch from (v_wib - v_scheduled)) / 60);
      if v_diff_min > v_tolerance then
        v_late := v_diff_min;
      end if;
    end if;

    insert into public.attendance_records (
      id, user_id, date_key, clock_in_at, clock_in_photo, clock_in_distance,
      gps_accuracy, gps_flag, late_minutes
    )
    values (
      v_id, p_user_id, v_date_key, v_now, p_photo_url, p_distance,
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

  return v_result;
end;
$$;

grant execute on function public.record_attendance_server(text, text, text, integer, integer, text)
  to anon, authenticated;

-- 11. Aktifkan Supabase Realtime agar Dashboard Owner update otomatis
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'attendance_records'
  ) then
    alter publication supabase_realtime add table public.attendance_records;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'leave_requests'
  ) then
    alter publication supabase_realtime add table public.leave_requests;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'kasbon_requests'
  ) then
    alter publication supabase_realtime add table public.kasbon_requests;
  end if;
end $$;

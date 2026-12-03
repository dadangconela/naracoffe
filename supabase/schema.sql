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
  clock_in_at timestamptz not null,
  clock_in_photo text,
  clock_in_distance integer,
  clock_out_at timestamptz,
  clock_out_photo text,
  clock_out_distance integer,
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

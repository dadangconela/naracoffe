# Spec: Konsol Desktop Superadmin Nara Coffe

## Problem Statement

Aplikasi absensi Nara Coffe saat ini dirancang khusus untuk tampilan mobile (`max-w-md`) agar karyawan dan Owner dapat menggunakannya dengan cepat dari HP. Namun seiring bertambahnya kebutuhan analisis bulanan, pengawasan keamanan akun, manajemen perangkat Web Push, retensi foto selfie untuk menjaga kuota Supabase Free, serta pengaturan integrasi sensitif (Telegram Bot, Webhook, dan reset data), tampilan mobile menjadi terlalu sempit dan berisiko apabila pengaturan teknis berbahaya tetap berada di menu harian Owner.

Pemilik/pengelola sistem membutuhkan satu role khusus (**Superadmin**) dengan tampilan **Desktop Dashboard full-width** untuk melakukan analisis mendalam, mengawasi seluruh operasional level Owner, sekaligus mengisolasi seluruh kontrol teknis dan keamanan sistem di satu tempat yang aman.

## Solution

Menambahkan role **`superadmin`** yang masuk melalui halaman login yang sama (`/`), namun secara otomatis diarahkan ke **Konsol Desktop full-width** dengan sidebar kiri bertema identitas hangat Nara Coffe (canvas krem, panel putih, sidebar espresso dengan aksen hijau hutan Nara, serta drawer responsif untuk layar kecil).

Konsol Superadmin menggabungkan dua kelompok fungsi utama:
1. **Operasional & Analisis (Level Owner Desktop):** ringkasan KPI & biaya gaji bulanan, grafik tren kehadiran 7 hari, rapor kedisiplinan, persetujuan kasbon (termasuk nominal berbeda) & izin/sakit, tabel rekap kehadiran/kasbon/izin lengkap dengan filter & export CSV, serta pengelolaan gaji & penerbitan slip gaji.
2. **Sistem & Keamanan (Khusus Superadmin):** manajemen semua akun (Owner, Superadmin, dan Karyawan) beserta reset password darurat, daftar sesi login aktif dengan tombol paksa logout, pengaturan integrasi Telegram/Webhook & daftar perangkat Web Push terdaftar, backup JSON penuh, retensi hapus foto selfie lama (>30/60/90 hari), reset data operasional berkonfirmasi ketik ulang, serta Audit Log aktivitas sensitif.

Sementara itu, **Owner** tetap menggunakan tampilan mobile yang cepat dan bersih untuk operasional harian tanpa dibebani pengaturan teknis berbahaya, dan akun Superadmin tidak pernah muncul di daftar karyawan maupun perhitungan gaji Owner.

## User Stories

1. As a Superadmin, I want to log in through the existing login page using my credentials, so that I am automatically routed to the full-width Desktop Admin Console without needing a separate URL.
2. As a Superadmin, I want the desktop layout to match Nara Coffe's warm visual identity and collapse into a drawer on smaller screens, so that the console feels cohesive with the mobile app and stays usable on tablets.
3. As a Superadmin, I want to see key operational KPIs (monthly estimated payroll burn, overtime share, active staff count, pending kasbon and leave counts) on the overview screen, so that I can evaluate business health at a glance.
4. As a Superadmin, I want to see system health counters (database row counts, total stored selfie photos, active login sessions, and registered Web Push devices) on the overview screen, so that I can monitor Supabase Free Tier usage proactively.
5. As a Superadmin, I want to view the 7-day attendance trend chart and monthly employee discipline report side by side on desktop, so that I can analyze punctuality and shift coverage more deeply than on a small phone screen.
6. As a Superadmin, I want to review and process pending kasbon requests (reject, approve full amount, or approve with a different amount and optional note), so that I can handle cash advance approvals directly from desktop.
7. As a Superadmin, I want to review and approve or reject pending leave, sick, and shift-swap requests, so that operational approvals can be completed from desktop as well as from the Owner's phone.
8. As a Superadmin, I want to browse full attendance, kasbon, and leave history in wide desktop tables filtered by month and employee, so that I can inspect records comfortably without horizontal cramping.
9. As a Superadmin, I want to preview attendance selfie photos in a lightbox and perform manual attendance corrections from the desktop recap table, so that I can audit and fix missed clock-ins or clock-outs.
10. As a Superadmin, I want to manage monthly payroll calculations, manual bonus/deduction adjustments, and publish employee payslips from desktop, so that payroll processing is faster on a larger screen.
11. As a Superadmin, I want to manage all accounts (employees, Owner, and my own Superadmin profile) including emergency password resets, so that locked-out Owners or staff can always recover access.
12. As a Superadmin, I want my Superadmin account to be hidden from the Owner's staff list, attendance list, and payroll calculations, so that system administration never pollutes shop operational data.
13. As a Superadmin, I want to prevent Owners from viewing, editing, or deleting the Superadmin account, so that system-level privileges remain strictly isolated.
14. As a Superadmin, I want to inspect all active login sessions across devices and force-logout any session other than my current one, so that I can immediately revoke access if an employee's phone is lost or compromised.
15. As a Superadmin, I want to exclusively configure Telegram Bot Token, Telegram Chat ID, and Webhook URL, so that notification secrets are never exposed to employees or cluttering the Owner's mobile settings.
16. As a Superadmin, I want to view all registered Web Push devices and remove stale subscriptions, so that I can troubleshoot and maintain background push delivery.
17. As a Superadmin, I want to test notification channels (Telegram, Webhook, and Web Push) from the console, so that I can verify end-to-end delivery after changing settings.
18. As a Superadmin, I want to download a complete JSON backup of shop data and export filtered attendance CSV files, so that I can keep offline archives outside Supabase.
19. As a Superadmin, I want to clean up old attendance selfie photos older than 30, 60, or 90 days while keeping clock-in/out times and payslips intact, so that the 1 GB Storage quota never fills up.
20. As a Superadmin, I want to reset operational data (attendance, leaves, kasbon, adjustments, payslips) behind an explicit typed confirmation (`RESET`), so that test data can be cleared safely without accidental loss or deleting user accounts.
21. As a Superadmin, I want to view a filterable Audit Log of sensitive actions (logins, account changes, manual attendance edits, kasbon/leave decisions, photo cleanup, forced logouts, and data resets), so that I have full accountability over system changes.
22. As an Owner, I want my mobile Settings tab to only show daily operational settings (my profile, shop GPS, default salary rates, and my phone's push toggle), so that my mobile interface stays fast and free of dangerous technical controls.

## Implementation Decisions

- **Role & Database Schema:**
  - Extend the account role constraint to support three roles: `employee`, `owner`, and `superadmin`.
  - Seed a default `superadmin` account with server-side hashed password (`bcrypt` in PostgreSQL, `scrypt` in local SQLite).
  - Add a dedicated `audit_logs` table storing actor identity, role, action code, detail text, and timestamp, locked behind Row Level Security with zero anonymous direct table access.
- **Authorization & RBAC Boundaries:**
  - Operational write RPCs (attendance correction, kasbon/leave approval, employee management, payroll adjustments, payslip publishing, shop GPS/rate config) accept both `owner` and `superadmin`.
  - Technical & security RPCs (system metadata & stats, session revocation, admin push device deletion, photo retention cleanup, operational data reset, Telegram/Webhook secret updates) strictly require `superadmin`.
  - Data fetch RPC excludes `superadmin` accounts and Telegram/Webhook secrets from `owner` responses, and restricts `employee` responses strictly to their own records.
  - Web Push Edge Function authorizes both `owner` and `superadmin` to notify employees and delivers owner-targeted events to active `owner` and `superadmin` devices.
- **Desktop Layout & Navigation:**
  - Role-based root switch renders the full-width Desktop Admin Console whenever the authenticated session belongs to `superadmin`, leaving the mobile `max-w-md` shell untouched for `owner` and `employee`.
  - Two-group left sidebar navigation (`Operasional & Analisis` and `Sistem & Keamanan`) persists on desktop viewports and collapses into a keyboard-dismissible (`Escape`) slide-over drawer on narrow viewports.
  - Existing payroll, staff management, manual attendance correction, and currency input modules are reused inside the desktop views rather than duplicated.
- **Owner Mobile Decluttering:**
  - Remove Telegram/Webhook inputs, photo retention cleanup, and data reset controls from the Owner's mobile settings view, keeping only Owner profile/password, GPS/tolerance, default salary rates, and personal device push toggle.

## Testing Decisions

- **Testing Philosophy:** Verify external behavior through the highest practical seams (server-side DB/RPC authorization contracts and production bundle compilation) rather than testing internal React state details.
- **Primary Test Seams:**
  1. **Local Database & Auth/RBAC Module Seam:** Exercise end-to-end authentication, role isolation (Owner cannot see Superadmin or access Superadmin metadata), audit log recording on sensitive actions, and session revocation (force-logged-out tokens immediately fail subsequent requests).
  2. **Production Build & Service Worker Seam:** Verify the full Vite production build and custom Service Worker (`injectManifest`) bundle cleanly with zero syntax or module resolution errors.
- **Prior Art:** Follows the existing Node-based smoke tests used to verify authentication, 3-month fetch filtering, 90-day photo cleanup, custom kasbon approval, and Owner account updates.

## Out of Scope

- Multi-outlet / multi-branch management (multiple GPS locations and branch-level managers).
- Multi-tenant SaaS billing, subscription management, or cross-brand isolation.
- Automated scheduled cron backup uploads to Google Drive / S3 (manual JSON backup and CSV export are provided instead).
- Migrating authentication from server-side session tokens to Supabase Auth (`auth.users`) or adding email-based password recovery.

## Further Notes

- Default seeded Superadmin credentials (`superadmin` / `superadmin123`) should be changed immediately via **Akun & Sesi** after first login.
- Both the updated database schema (for `superadmin` role constraint, `audit_logs`, and Superadmin RPCs) and the updated `send-push` Edge Function must be applied in Supabase Dashboard for production activation.

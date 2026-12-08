# Spec: Revisi UI/UX Beranda Owner Bergaya Gojek (Grid Menu 3x3)

## Problem Statement

Saat ini halaman utama Owner menumpuk terlalu banyak fitur sekaligus dalam satu halaman gulir yang panjang: daftar absensi harian seluruh tim, kartu laporan Manager Operasional, persetujuan SPL Lembur, persetujuan Kasbon, persetujuan Izin/Sakit, serta switcher Rekap dan Analisis. Akibatnya, Owner harus menggulir jauh untuk menemukan menu yang dibutuhkan, informasi penting mudah tenggelam, dan navigasi terasa penuh di layar ponsel.

## Solution

Mengubah halaman utama Owner (`Beranda`) menjadi tampilan peluncur menu bergaya Gojek yang ringkas, cepat dipindai, dan terstruktur:
- Bagian atas menampilkan Hero Header kedai dan satu kartu ringkas (Hadir Hari Ini, Total Perlu Tinjau, dan Estimasi Gaji Bulan Ini).
- Di bawahnya terdapat **Grid 3x3 (9 kotak menu)** dengan ikon jelas dan badge jumlah antrean pending di pojok kotak.
- Di bawah grid muncul kartu **Perlu Tindakan Cepat** hanya jika ada antrean pending atau peringatan operasional aktif (belum absen / lupa pulang).
- Mengetuk kotak menu membawa Owner ke halaman sub-menu yang fokus dan bersih dengan tombol **Kembali ke Beranda (`<`)**, sementara 4 tab navigasi bawah (`Beranda`, `Karyawan`, `Gaji`, `Atur`) tetap tersedia untuk perpindahan 1 ketukan.

## User Stories

1. As an Owner, I want to see a compact summary card at the top of the home screen (Today's Attendance, Pending Reviews, and Estimated Monthly Payroll), so that I can grasp shop health in 3 seconds without scrolling.
2. As an Owner, I want a 3x3 icon tile grid (Gojek-style launcher) on my home screen, so that I can jump straight to any operational or financial menu with one tap.
3. As an Owner, I want the 3x3 grid to include all 9 core menus (`Absensi`, `Laporan`, `SPL Lembur`, `Kasbon`, `Izin & SKD`, `Rekap`, `Karyawan`, `Gaji & Slip`, and `Pengaturan`), so that nothing is hidden or hard to discover.
4. As an Owner, I want each actionable tile (`Laporan`, `SPL Lembur`, `Kasbon`, `Izin & SKD`) to display a red numeric badge whenever there are pending items, so that I immediately know where my approval is needed.
5. As an Owner, I want the `Absensi` tile to open a dedicated Daily Attendance page with date navigation, selfie photo zoom, and manual clock-in/out correction, so that attendance monitoring is uncluttered by financial approvals.
6. As an Owner, I want the `Laporan` tile to open a dedicated Manager Operational Reports page showing all monthly reports submitted by Manager Operasional and a button to mark each report as received, so that I can review operational summaries cleanly before running payroll.
7. As an Owner, I want the `SPL Lembur` tile to open a dedicated Overtime SPL page showing pending SPL requests (with full approve, revise hours + note, and reject actions) as well as recent SPL history, so that overtime approvals are focused and auditable.
8. As an Owner, I want the `Kasbon` tile to open a dedicated Kasbon page showing pending Kasbon requests (with full approve, revise amount + note, and reject actions) as well as recent Kasbon history, so that cash advances are easy to review.
9. As an Owner, I want the `Izin & SKD` tile to open a dedicated Leave & SKD page showing pending leave requests (especially personal leaves submitted by Manager Operasional and SKD verification controls) and leave history, so that leave reviews stay separate from daily attendance.
10. As an Owner, I want the `Rekap` tile to open a dedicated Recap & Analytics page combining monthly CSV export (attendance, kasbon, leave), 7-day attendance trend chart, discipline report, and monthly payroll burn summary, so that reporting and analytics live in one clear place.
11. As an Owner, I want the `Karyawan`, `Gaji & Slip`, and `Pengaturan` tiles to navigate directly to their corresponding main tabs, so that both the 3x3 launcher and the bottom bar lead consistently to the same views.
12. As an Owner, I want every sub-page opened from the 3x3 grid to display a clear `< Kembali ke Beranda` top bar with the sub-page title, so that I always know where I am and can return to the home grid in one tap.
13. As an Owner, I want the 4-tab bottom navigation bar (`Beranda`, `Karyawan`, `Gaji`, `Atur`) to remain visible across both the home launcher and sub-pages, so that tapping `Beranda` from any sub-page immediately returns me to the 3x3 grid.
14. As an Owner, I want a `Perlu Tindakan Cepat` section below the 3x3 grid to appear only when there are real pending approvals or operational alerts (missed clock-in / forgot clock-out), with direct shortcut buttons to the relevant sub-page, so that the home screen stays completely clean when everything is handled.
15. As an Owner clicking a push notification deep link (for attendance, kasbon, leave, or SPL), I want the app to open directly into the matching sub-page, so that notifications remain immediately actionable.
16. As an Owner using a 390px mobile screen, I want every tile, back button, and action button to meet at least 44px tap targets with zero horizontal overflow, so that one-handed operation feels native and comfortable.
17. As an Employee or Manager Operasional, I want my portal layout and navigation to remain unchanged, so that my daily workflow is not disrupted by the Owner dashboard redesign.

## Implementation Decisions

- **Owner Home Architecture:** Refactor the Owner Home view into a stateful launcher with an internal active sub-page state (`home`, `attendance`, `reports`, `spl`, `kasbon`, `leaves`, `recap`). Entering `Karyawan`, `Gaji & Slip`, or `Pengaturan` delegates to the existing top-level tab switcher.
- **Navigation Reset:** Tapping the `Beranda` bottom tab while inside any sub-page resets the Owner sub-page back to `home` (the 3x3 grid). Deep-link targets from notifications map directly to the corresponding sub-page (`attendance`, `kasbon`, `leave` -> `leaves`, `spl`, `reports`).
- **3x3 Launcher Grid Contract:** Fixed 3-column grid (`grid-cols-3`) of 9 uniform square/rounded tiles with semantic icon container colors (brand green for operational/attendance, coffee accent for financial/approvals, dark ink/neutral for analytics/settings), concise 1 to 2 word labels, and a high-contrast numeric badge (`> 0` only) anchored to the top-right corner of the tile.
- **Top Summary Card:** Displays 3 real computed metrics side by side: `Hadir` (`presentCount / activeStaffCount`), `Perlu Tinjau` (sum of pending Kasbon + pending SPL + unread Manager Reports + pending Manager personal leaves), and `Est. Gaji` (compact Rupiah total from the monthly payroll burn calculation).
- **Quick Action Feed:** Rendered below the 3x3 grid only when `pendingCount > 0` or `totalAlerts > 0`. Shows concise actionable rows (e.g., pending SPL count, pending Kasbon count, unread Manager Report, or missed clock-in / forgot clock-out alert) that route straight to the matching sub-page or manual attendance modal.
- **Dedicated Sub-Pages:** Each sub-page (`Absensi`, `Laporan`, `SPL Lembur`, `Kasbon`, `Izin & SKD`, `Rekap`) renders a sticky sub-page header with a 44x44px `<` back button, page title, and subtitle, followed by the focused content (both pending items and recent history/empty state so opening a tile with zero pending items is still informative and never looks broken).
- **No Backend or Schema Changes:** All data, permissions, and RPC/API contracts remain identical; this is strictly a presentation and navigation refactoring for the Owner mobile experience.
- **Scope Boundary:** Employee and Manager Operasional portals, as well as the desktop Superadmin dashboard, remain untouched.

## Testing Decisions

- **Testing Philosophy:** Verify external user-visible behavior at the highest seam (the rendered Owner portal in a real 390x844 mobile browser viewport) rather than asserting internal component state or CSS class names.
- **Primary Test Seam (Single High Seam):** End-to-end interactive walkthrough of the Owner portal (`owner` / `owner123`) running against the local SQLite database server, covering:
  1. Initial Owner `Beranda` renders Hero, 3-metric Summary Card, all 9 tiles in a 3x3 grid with accurate live pending badges, and zero horizontal overflow at 390px.
  2. Tapping each of the 6 internal sub-page tiles (`Absensi`, `Laporan`, `SPL Lembur`, `Kasbon`, `Izin & SKD`, `Rekap`) opens its dedicated sub-page with `< Kembali ke Beranda`, displays real data or clean empty states, and returns cleanly to the 3x3 grid via both `<` and the `Beranda` bottom tab.
  3. Performing a real approval/revision action inside a sub-page (e.g., approving/revising an SPL or marking a Manager Report received) immediately decrements the badge count when returning to `Beranda`.
  4. Tapping `Karyawan`, `Gaji & Slip`, and `Pengaturan` tiles switches to those main tabs cleanly.
  5. Production build exits with code 0 and zero console/page errors occur during navigation.

## Out of Scope

- Redesigning Employee, Manager Operasional, or Superadmin UI layouts.
- Adding new backend endpoints, database tables, or changing payroll/SPL/SKD business rules.
- Customizable/draggable tile ordering by the user.
- Dark mode or custom theme switching.

## Further Notes

- Keep all UI copy in natural Indonesian without em dashes, and maintain WCAG AA contrast on all tile icons, labels, and red pending badges.
- Issue tracker note: proyek ini belum dihubungkan ke issue tracker melalui `/setup-matt-pocock-skills`, sehingga spec disimpan secara lokal sebagai dokumen Markdown di repositori.

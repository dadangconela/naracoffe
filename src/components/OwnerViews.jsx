import { useEffect, useState } from 'react';
import {
  calculateDurationMinutes,
  exportRecapCSV,
  formatDateID,
  formatDuration,
  formatLongDateID,
  formatTimeID,
  getTodayKey,
} from '../utils/storage';
import { formatDistance, getCurrentPositionPromise } from '../utils/geo';
import {
  dispatchOwnerNotification,
  isBrowserNotificationSupported,
  requestBrowserNotificationPermission,
} from '../utils/notify';
import {
  isWebPushConfigured,
  subscribeDeviceToWebPush,
  unsubscribeDeviceFromWebPush,
} from '../utils/webPush';
import { dbSendWebPush } from '../services/db';
import {
  formatMonthID,
  formatRupiah,
  getMonthKey,
  isOperationalStaff,
} from '../utils/payroll';
import {
  computeDisciplineReport,
  computeLast7DaysTrend,
  computeMonthlyPayrollBurn,
  computeOwnerAlerts,
  shiftDateKey,
} from '../utils/analytics';
import CurrencyInput from './CurrencyInput';
import ManualAttendanceModal from './ManualAttendanceModal';
import {
  IconAlert,
  IconCheck,
  IconClock,
  IconClose,
  IconDownload,
  IconEdit,
  IconHistory,
  IconLeave,
  IconPin,
  IconRecap,
  IconSettings,
  IconTeam,
  IconWallet,
} from './Icons';

export function OwnerToday({
  users,
  records,
  leaveRequests,
  kasbonRequests = [],
  overtimeRequests = [],
  offDayOverrides = [],
  managerReports = [],
  payrollAdjustments = {},
  shopConfig,
  focusSection = null,
  homeResetSignal = 0,
  onUpdateLeaveStatus,
  onUpdateKasbonStatus,
  onUpdateOvertimeStatus,
  onMarkReportRead,
  onManualAttendance,
  onDeleteAttendance,
  onNavigateTab,
}) {
  const todayKey = getTodayKey();
  const [subPage, setSubPage] = useState('home'); // 'home' | 'attendance' | 'reports' | 'spl' | 'kasbon' | 'leaves' | 'recap'
  const [recapSubTab, setRecapSubTab] = useState('recap'); // 'recap' | 'analytics'
  const [recapMonth, setRecapMonth] = useState(() => getMonthKey());
  const [recapEmployeeId, setRecapEmployeeId] = useState('all');
  const [recapCategory, setRecapCategory] = useState('attendance'); // 'attendance' | 'kasbon' | 'leave'
  const [selectedDateKey, setSelectedDateKey] = useState(() => todayKey);
  const [selectedChartDay, setSelectedChartDay] = useState(() => todayKey);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [manualTarget, setManualTarget] = useState(null); // { emp, dateKey, rec }
  const [editingKasbonId, setEditingKasbonId] = useState(null);
  const [kasbonAdjustAmount, setKasbonAdjustAmount] = useState('');
  const [kasbonOwnerNote, setKasbonOwnerNote] = useState('');
  const [kasbonAdjustError, setKasbonAdjustError] = useState('');
  const [editingSplId, setEditingSplId] = useState(null);
  const [splAdjustHours, setSplAdjustHours] = useState('');
  const [splOwnerNote, setSplOwnerNote] = useState('');
  const [splAdjustError, setSplAdjustError] = useState('');

  useEffect(() => {
    if (homeResetSignal > 0) {
      setSubPage('home');
    }
  }, [homeResetSignal]);

  useEffect(() => {
    if (!focusSection?.section) return;
    const sec = focusSection.section;
    if (sec === 'attendance') setSubPage('attendance');
    else if (sec === 'kasbon') setSubPage('kasbon');
    else if (sec === 'leave') setSubPage('leaves');
    else if (sec === 'spl') setSubPage('spl');
    else if (sec === 'reports') setSubPage('reports');
    else setSubPage('home');
    setSelectedDateKey(getTodayKey());
  }, [focusSection]);

  useEffect(() => {
    if (!photoPreview) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setPhotoPreview(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [photoPreview]);

  const activeEmployees = users.filter(
    (u) => isOperationalStaff(u) && u.isActive !== false
  );
  const selectedDayRecords = records.filter(
    (r) => r.dateKey === selectedDateKey
  );
  const presentCount = activeEmployees.filter((emp) =>
    selectedDayRecords.some((r) => r.userId === emp.id)
  ).length;
  const activeShiftCount = activeEmployees.filter((emp) =>
    selectedDayRecords.some((r) => r.userId === emp.id && !r.clockOutAt)
  ).length;
  const pendingLeaves = leaveRequests.filter((l) => l.status === 'Menunggu');
  const pendingKasbons = kasbonRequests.filter((k) => k.status === 'Menunggu');
  const pendingOvertimes = overtimeRequests.filter((o) => o.status === 'Menunggu');
  const unreadReports = managerReports.filter((r) => r.status !== 'Diterima Owner');
  const totalPendingRequests =
    pendingKasbons.length + pendingOvertimes.length + unreadReports.length;

  // 1. Peringatan Cepat (nyata)
  const alerts = computeOwnerAlerts(
    users,
    records,
    shopConfig,
    new Date(),
    offDayOverrides
  );
  const totalAlerts =
    alerts.missedClockIn.length + alerts.forgotClockOut.length;

  // 2. Analisis 7 Hari Terakhir, Rapor Kedisiplinan & Estimasi Biaya Gaji
  const trend7Days = computeLast7DaysTrend(users, records);
  const activeChartDay =
    trend7Days.find((d) => d.dateKey === selectedChartDay) ||
    trend7Days[trend7Days.length - 1];
  const disciplineReport = computeDisciplineReport(
    users,
    records,
    getMonthKey(),
    overtimeRequests
  );
  const payrollBurn = computeMonthlyPayrollBurn(
    users,
    records,
    payrollAdjustments,
    kasbonRequests,
    getMonthKey(),
    leaveRequests,
    offDayOverrides,
    overtimeRequests
  );

  const isViewingToday = selectedDateKey === todayKey;
  const managerPendingLeaves = pendingLeaves.filter((l) => {
    const emp = users.find((u) => u.id === l.userId);
    return emp?.role === 'manager';
  });
  const totalReviewCount =
    pendingKasbons.length +
    pendingOvertimes.length +
    unreadReports.length +
    managerPendingLeaves.length;

  const formatCompactRp = (val) => {
    const n = Number(val || 0);
    if (n >= 1000000) {
      const jt = (n / 1000000).toFixed(1).replace(/\.0$/, '').replace('.', ',');
      return `Rp ${jt} jt`;
    }
    if (n >= 1000) {
      return `Rp ${Math.round(n / 1000)} rb`;
    }
    return `Rp ${n}`;
  };

  const SUB_PAGE_META = {
    attendance: {
      title: 'Absensi Tim',
      subtitle: 'Pantau kehadiran harian & koreksi jam kerja',
    },
    reports: {
      title: 'Laporan Manager',
      subtitle: 'Laporan operasional bulanan dari Manager Operasional',
    },
    spl: {
      title: 'SPL Lembur',
      subtitle: 'Persetujuan & revisi jam lembur karyawan',
    },
    kasbon: {
      title: 'Kasbon',
      subtitle: 'Persetujuan & revisi nominal kasbon tim',
    },
    leaves: {
      title: 'Izin & SKD',
      subtitle: 'Izin pribadi Manager & pantau status SKD',
    },
    recap: {
      title: 'Rekap & Analisis',
      subtitle: 'Export CSV, tren 7 hari, kedisiplinan & biaya gaji',
    },
  };

  const launcherTiles = [
    {
      id: 'attendance',
      label: 'Absensi',
      Icon: IconClock,
      tone: 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]',
      badge: 0,
      onClick: () => setSubPage('attendance'),
    },
    {
      id: 'reports',
      label: 'Laporan',
      Icon: IconRecap,
      tone: 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]',
      badge: unreadReports.length,
      onClick: () => setSubPage('reports'),
    },
    {
      id: 'spl',
      label: 'SPL Lembur',
      Icon: IconHistory,
      tone: 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]',
      badge: pendingOvertimes.length,
      onClick: () => setSubPage('spl'),
    },
    {
      id: 'kasbon',
      label: 'Kasbon',
      Icon: IconWallet,
      tone: 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]',
      badge: pendingKasbons.length,
      onClick: () => setSubPage('kasbon'),
    },
    {
      id: 'leaves',
      label: 'Izin & SKD',
      Icon: IconLeave,
      tone: 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]',
      badge: managerPendingLeaves.length,
      onClick: () => setSubPage('leaves'),
    },
    {
      id: 'recap',
      label: 'Rekap',
      Icon: IconDownload,
      tone: 'bg-[var(--surface-tint)] text-[var(--ink-primary)]',
      badge: 0,
      onClick: () => setSubPage('recap'),
    },
    {
      id: 'staff',
      label: 'Karyawan',
      Icon: IconTeam,
      tone: 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]',
      badge: 0,
      onClick: () => onNavigateTab('staff'),
    },
    {
      id: 'payroll',
      label: 'Gaji & Slip',
      Icon: IconWallet,
      tone: 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]',
      badge: 0,
      onClick: () => onNavigateTab('payroll'),
    },
  ];

  const recentSpls = [...overtimeRequests].sort((a, b) =>
    String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  );
  const recentKasbons = [...kasbonRequests].sort((a, b) =>
    String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  );
  const recentLeaves = [...leaveRequests].sort((a, b) =>
    String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  );

  return (
    <div className="space-y-4">
      {subPage === 'home' ? (
        <>
          {/* Header Ringkas Beranda Owner */}
          <div className="hero-header-coffee rounded-b-[24px] px-4 pt-2 pb-12 text-white">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-[#F5ECE4]">
                  {formatLongDateID(new Date())}
                </p>
                <h1 className="font-display text-xl font-bold tracking-tight mt-0.5 truncate">
                  Halo, Owner
                </h1>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('settings')}
                className="press-feedback inline-flex items-center gap-1.5 rounded-xl bg-white/15 border border-white/25 px-3 py-2 text-xs font-semibold text-white hover:bg-white/25 min-h-11 shrink-0"
              >
                <IconSettings className="w-3.5 h-3.5" />
                Atur GPS
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-[#F5ECE4] truncate">
              {typeof shopConfig.lat === 'number'
                ? `GPS kedai terkunci (radius ${shopConfig.radiusMeters} m)`
                : 'Titik GPS kedai belum dikunci. Atur di menu Pengaturan.'}
            </p>
          </div>

          {/* Grid 4x2 Ikon Bulat Mungil (Gaya Mobile JKN) + Kartu Ringkasan di Bawah */}
          <div className="px-4 -mt-8 space-y-4">
            {/* Grid Menu 4x2 (8 Ikon Bulat 48px Tanpa Kotak Border) */}
            <section
              aria-label="Menu utama Owner"
              className="card-elevated rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] px-3 py-4"
            >
              <div className="grid grid-cols-4 gap-x-1.5 gap-y-4">
                {launcherTiles.map((tile) => {
                  const TileIcon = tile.Icon;
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={tile.onClick}
                      className="press-feedback group flex flex-col items-center justify-start gap-1.5 rounded-xl py-1 px-0.5 min-h-[76px] text-center hover:bg-[var(--bg-cream)]/60"
                    >
                      <span className="relative inline-flex h-12 w-12 shrink-0 items-center justify-center">
                        <span
                          className={`flex h-12 w-12 items-center justify-center rounded-full ${tile.tone}`}
                        >
                          <TileIcon className="w-5 h-5" />
                        </span>
                        {tile.badge > 0 && (
                          <span
                            aria-label={`${tile.badge} menunggu`}
                            className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center rounded-full bg-[var(--danger)] text-[10px] font-bold text-white tabular-nums ring-2 ring-[var(--surface-white)]"
                          >
                            {tile.badge > 99 ? '99+' : tile.badge}
                          </span>
                        )}
                      </span>
                      <span className="text-[11px] font-semibold leading-tight text-[var(--ink-primary)] line-clamp-2">
                        {tile.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Kartu Ringkasan Kedai (di bawah Grid 4x2 seperti referensi) */}
            <section
              aria-label="Ringkasan kedai hari ini"
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--ink-secondary)]">
                  Ringkasan Hari Ini
                </h2>
                <span className="text-[11px] font-semibold text-[var(--brand-green)]">
                  {formatMonthID(payrollBurn.monthKey)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <button
                  type="button"
                  onClick={() => setSubPage('attendance')}
                  className="press-feedback rounded-xl bg-[var(--brand-green-soft)] p-2.5 min-h-[64px]"
                >
                  <p className="text-[11px] font-medium text-[var(--brand-green)]">
                    Hadir
                  </p>
                  <p className="text-base font-bold text-[var(--brand-green)] tabular-nums mt-0.5">
                    {presentCount}/{activeEmployees.length}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSubPage(
                      pendingOvertimes.length > 0
                        ? 'spl'
                        : pendingKasbons.length > 0
                        ? 'kasbon'
                        : unreadReports.length > 0
                        ? 'reports'
                        : 'leaves'
                    )
                  }
                  className="press-feedback rounded-xl bg-[var(--accent-coffee-soft)] p-2.5 min-h-[64px]"
                >
                  <p className="text-[11px] font-medium text-[var(--accent-coffee)]">
                    Perlu Tinjau
                  </p>
                  <p className="text-base font-bold text-[var(--accent-coffee)] tabular-nums mt-0.5">
                    {totalReviewCount}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('payroll')}
                  className="press-feedback rounded-xl bg-[var(--bg-cream)] p-2.5 min-h-[64px]"
                >
                  <p className="text-[11px] font-medium text-[var(--ink-secondary)]">
                    Est. Gaji
                  </p>
                  <p className="text-sm font-bold text-[var(--ink-primary)] tabular-nums mt-1 truncate">
                    {formatCompactRp(payrollBurn.totalNet)}
                  </p>
                </button>
              </div>
            </section>

            {/* Kartu Perlu Tindakan Cepat (hanya muncul bila ada pending atau peringatan nyata) */}
            {(totalReviewCount > 0 || totalAlerts > 0) && (
              <section
                aria-label="Perlu tindakan cepat"
                className="rounded-2xl border border-[var(--accent-coffee)]/30 bg-[var(--surface-white)] p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--ink-primary)]">
                    <IconAlert className="w-4 h-4 text-[var(--accent-coffee)] shrink-0" />
                    <span>Perlu Tindakan Cepat</span>
                  </div>
                  <span className="rounded-lg bg-[var(--accent-coffee-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent-coffee)] tabular-nums">
                    {totalReviewCount + totalAlerts}
                  </span>
                </div>

                <ul className="space-y-2">
                  {unreadReports.length > 0 && (
                    <li className="flex items-center justify-between gap-2 rounded-xl bg-[var(--brand-green-soft)]/70 px-3 py-2 text-xs">
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {unreadReports.length} Laporan Bulanan baru dari Manager
                      </span>
                      <button
                        type="button"
                        onClick={() => setSubPage('reports')}
                        className="press-feedback shrink-0 min-h-11 rounded-xl bg-[var(--brand-green)] px-3.5 py-2 text-xs font-bold text-white"
                      >
                        Buka
                      </button>
                    </li>
                  )}
                  {pendingOvertimes.length > 0 && (
                    <li className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-cream)] px-3 py-2 text-xs">
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {pendingOvertimes.length} Pengajuan SPL Lembur menunggu
                      </span>
                      <button
                        type="button"
                        onClick={() => setSubPage('spl')}
                        className="press-feedback shrink-0 min-h-11 rounded-xl bg-[var(--accent-coffee)] px-3.5 py-2 text-xs font-bold text-white"
                      >
                        Tinjau
                      </button>
                    </li>
                  )}
                  {pendingKasbons.length > 0 && (
                    <li className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-cream)] px-3 py-2 text-xs">
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {pendingKasbons.length} Pengajuan Kasbon menunggu
                      </span>
                      <button
                        type="button"
                        onClick={() => setSubPage('kasbon')}
                        className="press-feedback shrink-0 min-h-11 rounded-xl bg-[var(--accent-coffee)] px-3.5 py-2 text-xs font-bold text-white"
                      >
                        Tinjau
                      </button>
                    </li>
                  )}
                  {managerPendingLeaves.length > 0 && (
                    <li className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-cream)] px-3 py-2 text-xs">
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {managerPendingLeaves.length} Izin pribadi Manager menunggu
                      </span>
                      <button
                        type="button"
                        onClick={() => setSubPage('leaves')}
                        className="press-feedback shrink-0 min-h-11 rounded-xl bg-[var(--ink-primary)] px-3.5 py-2 text-xs font-bold text-white"
                      >
                        Tinjau
                      </button>
                    </li>
                  )}
                  {alerts.missedClockIn.map((item) => (
                    <li
                      key={`miss-${item.emp.id}`}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[var(--danger-bg)]/70 px-3 py-2 text-xs"
                    >
                      <span className="text-[var(--ink-primary)] font-medium">
                        {item.message}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setManualTarget({
                            emp: item.emp,
                            dateKey: item.dateKey,
                            rec: null,
                          })
                        }
                        className="press-feedback shrink-0 min-h-11 rounded-xl bg-[var(--accent-coffee)] px-3.5 py-2 text-xs font-bold text-white"
                      >
                        Catat
                      </button>
                    </li>
                  ))}
                  {alerts.forgotClockOut.map((item) => (
                    <li
                      key={`forgot-${item.rec.id}`}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[var(--danger-bg)]/70 px-3 py-2 text-xs"
                    >
                      <span className="text-[var(--ink-primary)] font-medium">
                        {item.message}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setManualTarget({
                            emp: item.emp,
                            dateKey: item.dateKey,
                            rec: item.rec,
                          })
                        }
                        className="press-feedback shrink-0 min-h-11 rounded-xl bg-[var(--brand-green)] px-3.5 py-2 text-xs font-bold text-white"
                      >
                        Lengkapi
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </>
      ) : (
        /* HALAMAN SUB-MENU KHUSUS DENGAN TOMBOL KEMBALI KE BERANDA */
        <div className="px-4 pt-4 space-y-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSubPage('home')}
              aria-label="Kembali ke Beranda"
              className="press-feedback flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] text-base font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
            >
              &lt;
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-xl font-bold leading-tight text-[var(--ink-primary)] truncate">
                {SUB_PAGE_META[subPage]?.title || 'Detail'}
              </h1>
              <p className="text-xs text-[var(--ink-secondary)] truncate">
                {SUB_PAGE_META[subPage]?.subtitle || ''}
              </p>
            </div>
          </div>

          {/* SUB-PAGE 1: ABSENSI TIM HARIAN */}
          {subPage === 'attendance' && (
            <>
              <section className="grid grid-cols-3 gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-3 text-center tabular-nums">
                <div className="rounded-xl bg-[var(--brand-green-soft)] p-2">
                  <p className="text-[11px] font-medium text-[var(--brand-green)]">Hadir</p>
                  <p className="text-base font-bold text-[var(--brand-green)]">
                    {presentCount}/{activeEmployees.length}
                  </p>
                </div>
                <div className="rounded-xl bg-[var(--bg-cream)] p-2">
                  <p className="text-[11px] font-medium text-[var(--ink-secondary)]">Sedang Shift</p>
                  <p className="text-base font-bold text-[var(--ink-primary)]">
                    {activeShiftCount}
                  </p>
                </div>
                <div className="rounded-xl bg-[var(--accent-coffee-soft)] p-2">
                  <p className="text-[11px] font-medium text-[var(--accent-coffee)]">Belum Absen</p>
                  <p className="text-base font-bold text-[var(--accent-coffee)]">
                    {Math.max(0, activeEmployees.length - presentCount)}
                  </p>
                </div>
              </section>

              {/* Navigasi Tanggal Sebelumnya / Hari Ini */}
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedDateKey((prev) => shiftDateKey(prev, -1))
                  }
                  aria-label="Tanggal sebelumnya"
                className="press-feedback flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] text-sm font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
              >
                &lt;
              </button>
              <div className="flex-1 text-center min-w-0">
                <p className="text-xs font-bold text-[var(--ink-primary)] truncate">
                  {formatDateID(selectedDateKey)}
                </p>
                {!isViewingToday ? (
                  <button
                    type="button"
                    onClick={() => setSelectedDateKey(todayKey)}
                    className="press-feedback inline-flex min-h-11 items-center justify-center rounded-lg px-3 text-xs font-bold text-[var(--brand-green)] hover:bg-[var(--brand-green-soft)]"
                  >
                    Kembali ke Hari Ini
                  </button>
                ) : (
                  <p className="text-[11px] text-[var(--ink-secondary)]">
                    Hari Ini
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={isViewingToday}
                onClick={() =>
                  setSelectedDateKey((prev) => shiftDateKey(prev, 1))
                }
                aria-label="Tanggal berikutnya"
                className="press-feedback flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] text-sm font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)] disabled:opacity-40"
              >
                &gt;
              </button>
            </section>

            {/* Daftar Karyawan Aktif pada Tanggal Terpilih */}
            <section id="owner-section-attendance" className="scroll-mt-20 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                  Tim Aktif ({activeEmployees.length} Karyawan)
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigateTab('staff')}
                  className="press-feedback inline-flex min-h-11 items-center rounded-lg px-2.5 text-xs font-bold text-[var(--brand-green)] hover:bg-[var(--brand-green-soft)]"
                >
                  Kelola Tim
                </button>
              </div>

              {activeEmployees.length === 0 ? (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 text-center">
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Tidak ada karyawan berstatus aktif saat ini.
                  </p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {activeEmployees.map((emp) => {
                    const rec = selectedDayRecords.find(
                      (r) => r.userId === emp.id
                    );
                    const statusLabel = !rec
                      ? 'Belum Absen'
                      : rec.clockOutAt
                      ? 'Selesai Shift'
                      : 'Sedang Shift';

                    return (
                      <li
                        key={emp.id}
                        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            {emp.photoUrl ? (
                              <img
                                src={emp.photoUrl}
                                alt={`Foto ${emp.name}`}
                                width="40"
                                height="40"
                                className="h-10 w-10 shrink-0 rounded-xl border border-[var(--border-subtle)] object-cover"
                              />
                            ) : (
                              <span
                                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${
                                  rec
                                    ? 'bg-[var(--brand-green)] text-white'
                                    : 'bg-[var(--surface-tint)] text-[var(--ink-primary)]'
                                }`}
                              >
                                {emp.name.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[var(--ink-primary)] truncate">
                                {emp.name}
                              </p>
                              <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                                {emp.position || 'Barista'} | {emp.shiftStart} - {emp.shiftEnd}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`rounded-lg px-2.5 py-1 text-xs font-semibold shrink-0 ${
                              !rec
                                ? 'bg-[var(--surface-tint)] text-[var(--ink-secondary)]'
                                : rec.clockOutAt
                                ? 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]'
                                : 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                            }`}
                          >
                            {statusLabel}
                          </span>
                        </div>

                        {rec && (
                          <div className="ticket-divider pt-3 space-y-2.5">
                            <div className="flex items-center gap-3">
                              {rec.clockInPhoto && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPhotoPreview({
                                      empName: emp.name,
                                      rec,
                                      activeType: 'in',
                                    })
                                  }
                                  aria-label={`Perbesar foto selfie masuk ${emp.name}`}
                                  className="press-feedback group relative h-14 w-16 shrink-0 overflow-hidden rounded-xl border border-[var(--border-control)] bg-[#231A14]"
                                >
                                  <img
                                    src={rec.clockInPhoto}
                                    alt={`Selfie masuk ${emp.name}`}
                                    width="64"
                                    height="56"
                                    className="h-full w-full object-cover"
                                  />
                                  <span className="absolute inset-x-0 bottom-0 bg-[#231A14]/75 py-0.5 text-[9px] font-bold text-white">
                                    Masuk
                                  </span>
                                </button>
                              )}
                              {rec.clockOutPhoto && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPhotoPreview({
                                      empName: emp.name,
                                      rec,
                                      activeType: 'out',
                                    })
                                  }
                                  aria-label={`Perbesar foto selfie pulang ${emp.name}`}
                                  className="press-feedback group relative h-14 w-16 shrink-0 overflow-hidden rounded-xl border border-[var(--border-control)] bg-[#231A14]"
                                >
                                  <img
                                    src={rec.clockOutPhoto}
                                    alt={`Selfie pulang ${emp.name}`}
                                    width="64"
                                    height="56"
                                    className="h-full w-full object-cover"
                                  />
                                  <span className="absolute inset-x-0 bottom-0 bg-[#231A14]/75 py-0.5 text-[9px] font-bold text-white">
                                    Pulang
                                  </span>
                                </button>
                              )}
                              <div className="flex-1 text-xs text-[var(--ink-secondary)] space-y-1 tabular-nums min-w-0">
                                <p>
                                  Masuk:{' '}
                                  <strong className="text-[var(--ink-primary)]">
                                    {formatTimeID(rec.clockInAt)}
                                  </strong>{' '}
                                  {rec.clockInDistance !== undefined
                                    ? `(${formatDistance(rec.clockInDistance)})`
                                    : '(Manual)'}
                                </p>
                                <p>
                                  Pulang:{' '}
                                  <strong className="text-[var(--ink-primary)]">
                                    {formatTimeID(rec.clockOutAt)}
                                  </strong>
                                  {rec.clockOutDistance !== undefined
                                    ? ` (${formatDistance(rec.clockOutDistance)})`
                                    : ''}
                                </p>
                                {rec.clockOutAt && (
                                  <p>
                                    Durasi:{' '}
                                    <strong className="text-[var(--ink-primary)]">
                                      {formatDuration(
                                        calculateDurationMinutes(
                                          rec.clockInAt,
                                          rec.clockOutAt
                                        )
                                      )}
                                    </strong>
                                  </p>
                                )}
                                {rec.lateMinutes > 0 && (
                                  <p className="font-semibold text-[var(--danger)]">
                                    Terlambat {rec.lateMinutes} menit
                                  </p>
                                )}
                                {rec.gpsFlag && (
                                  <p className="font-semibold text-[var(--accent-coffee)]">
                                    {rec.gpsFlag}
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Tombol Koreksi / Catat Manual oleh Owner */}
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] text-[var(--ink-secondary)]">
                            {rec && (rec.clockInPhoto || rec.clockOutPhoto)
                              ? 'Ketuk foto untuk memperbesar.'
                              : 'Butuh penyesuaian jam?'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setManualTarget({
                                emp,
                                dateKey: selectedDateKey,
                                rec: rec || null,
                              })
                            }
                            className="press-feedback min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-3.5 py-2 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
                          >
                            <IconEdit className="w-3.5 h-3.5" />
                            {rec ? 'Koreksi Jam' : 'Catat Manual'}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
            </>
          )}

          {/* SUB-PAGE 2: LAPORAN MANAGER OPERASIONAL */}
          {subPage === 'reports' && (
            <section id="owner-section-reports" className="space-y-3">
              {managerReports.length === 0 ? (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-6 text-center space-y-1.5">
                  <p className="text-sm font-bold text-[var(--ink-primary)]">
                    Belum ada laporan bulanan
                  </p>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Laporan bulanan yang dikirim oleh Manager Operasional akan muncul di sini.
                  </p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {managerReports.map((rep) => (
                    <li
                      key={rep.id}
                      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-[var(--ink-primary)]">
                          {formatMonthID(rep.monthKey)} | {rep.submittedByName}
                        </p>
                        <span
                          className={`rounded-lg px-2 py-0.5 text-[11px] font-bold shrink-0 ${
                            rep.status === 'Diterima Owner'
                              ? 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                              : 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]'
                          }`}
                        >
                          {rep.status}
                        </span>
                      </div>
                      <p className="text-[var(--ink-secondary)] tabular-nums">
                        Tim: {rep.summary?.employeeCount ?? 0} org | Hadir: {rep.summary?.totalPresent ?? 0} hr | SKD Sah: {rep.summary?.totalPaidSick ?? 0} hr | Lembur: {rep.summary?.totalOvertime ?? 0} jam
                      </p>
                      {rep.notes && (
                        <p className="rounded-xl bg-[var(--bg-cream)] px-3 py-2 text-[var(--ink-primary)]">
                          {rep.notes}
                        </p>
                      )}
                      {rep.status !== 'Diterima Owner' && onMarkReportRead && (
                        <button
                          type="button"
                          onClick={() => onMarkReportRead(rep.id)}
                          className="press-feedback w-full min-h-11 rounded-xl bg-[var(--brand-green)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)]"
                        >
                          Tandai Laporan Diterima
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {/* SUB-PAGE 3: PERSERTUJUAN & RIWAYAT SPL LEMBUR */}
          {subPage === 'spl' && (
            <div className="space-y-4">
              {pendingOvertimes.length === 0 ? (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 text-center space-y-1">
                  <p className="text-sm font-bold text-[var(--ink-primary)]">
                    Tidak ada SPL lembur menunggu
                  </p>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Semua pengajuan SPL dari Manager Operasional sudah diproses.
                  </p>
                </div>
              ) : (
                <section id="owner-section-spl" className="scroll-mt-20 space-y-2.5">
                  <div>
                    <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                      Menunggu Persetujuan ({pendingOvertimes.length})
                    </h2>
                    <p className="text-[11px] text-[var(--ink-secondary)]">
                      Hanya lembur dari SPL yang disetujui Owner yang masuk hitungan gaji. Anda bisa merevisi jumlah jam.
                    </p>
                  </div>
                  <ul className="space-y-2.5">
                    {pendingOvertimes.map((spl) => {
                      const emp = users.find((u) => u.id === spl.userId);
                      const isEditing = editingSplId === spl.id;
                    return (
                      <li
                        key={spl.id}
                        className="rounded-2xl border border-[var(--brand-green)]/35 bg-[var(--surface-white)] p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[var(--ink-primary)]">
                              {emp?.name || 'Karyawan'} | SPL Lembur
                            </p>
                            <p className="text-xs text-[var(--ink-secondary)]">
                              {formatDateID(spl.dateKey)} | Diajukan oleh {spl.submittedByName || 'Manager'}
                            </p>
                            <p className="text-xs text-[var(--ink-primary)] mt-1">
                              {spl.reason}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="block text-[10px] font-semibold text-[var(--ink-secondary)]">
                              Diajukan
                            </span>
                            <span className="font-display text-base font-bold text-[var(--brand-green)] tabular-nums">
                              {spl.requestedHours} jam
                            </span>
                          </div>
                        </div>

                        {isEditing ? (
                          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] p-3 space-y-3">
                            <div className="space-y-1">
                              <label
                                htmlFor={`spl-adj-${spl.id}`}
                                className="block text-xs font-semibold text-[var(--ink-primary)]"
                              >
                                Revisi Jam Lembur Disetujui (Jam Penuh)
                              </label>
                              <input
                                id={`spl-adj-${spl.id}`}
                                type="number"
                                min="1"
                                max="12"
                                value={splAdjustHours}
                                onChange={(e) => {
                                  setSplAdjustHours(e.target.value);
                                  setSplAdjustError('');
                                }}
                                className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
                              />
                            </div>
                            <div className="space-y-1">
                              <label
                                htmlFor={`spl-note-${spl.id}`}
                                className="block text-xs font-semibold text-[var(--ink-primary)]"
                              >
                                Catatan Owner (Opsional)
                              </label>
                              <input
                                id={`spl-note-${spl.id}`}
                                type="text"
                                value={splOwnerNote}
                                onChange={(e) => setSplOwnerNote(e.target.value)}
                                placeholder="Misal: Disetujui 1 jam sesuai kebutuhan closing"
                                className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-xs text-[var(--ink-primary)]"
                              />
                            </div>
                            {splAdjustError && (
                              <p role="alert" className="text-xs font-semibold text-[var(--danger)]">
                                {splAdjustError}
                              </p>
                            )}
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSplId(null);
                                  setSplAdjustError('');
                                }}
                                className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 py-2 text-xs font-bold text-[var(--ink-primary)]"
                              >
                                Batal
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const num = Math.round(Number(splAdjustHours || 0));
                                  if (num < 1 || num > 12) {
                                    setSplAdjustError('Masukkan jumlah jam antara 1 sampai 12 jam.');
                                    return;
                                  }
                                  onUpdateOvertimeStatus?.(spl.id, 'Disetujui', {
                                    approvedHours: num,
                                    ownerNote: splOwnerNote.trim(),
                                  });
                                  setEditingSplId(null);
                                  setSplOwnerNote('');
                                  setSplAdjustError('');
                                }}
                                className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)]"
                              >
                                Setujui {Number(splAdjustHours || 0) > 0 ? `${Math.round(Number(splAdjustHours))} jam` : ''}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => onUpdateOvertimeStatus?.(spl.id, 'Ditolak')}
                                className="press-feedback min-h-11 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3 py-2 text-xs font-bold text-[var(--danger)]"
                              >
                                Tolak
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateOvertimeStatus?.(spl.id, 'Disetujui', {
                                    approvedHours: spl.requestedHours,
                                  })
                                }
                                className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)]"
                              >
                                Setujui {spl.requestedHours} Jam
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSplId(spl.id);
                                setSplAdjustHours(String(spl.requestedHours || 1));
                                setSplOwnerNote('');
                                setSplAdjustError('');
                              }}
                              className="press-feedback w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-3 py-2 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
                            >
                              Revisi Jam & Setujui
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                  </ul>
                </section>
              )}

              {recentSpls.length > 0 && (
                <section className="space-y-2.5">
                  <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                    Riwayat SPL ({recentSpls.length})
                  </h2>
                  <ul className="space-y-2">
                    {recentSpls.slice(0, 15).map((spl) => {
                      const emp = users.find((u) => u.id === spl.userId);
                      const hrs =
                        spl.status === 'Disetujui'
                          ? spl.approvedHours ?? spl.requestedHours
                          : spl.requestedHours;
                      return (
                        <li
                          key={`hist-${spl.id}`}
                          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-3.5 space-y-1 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-bold text-[var(--ink-primary)]">
                              {emp?.name || 'Karyawan'} | {hrs} jam
                            </p>
                            <span
                              className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                                spl.status === 'Disetujui'
                                  ? 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                                  : spl.status === 'Ditolak'
                                  ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
                                  : 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]'
                              }`}
                            >
                              {spl.status}
                            </span>
                          </div>
                          <p className="text-[var(--ink-secondary)]">
                            {formatDateID(spl.dateKey)} | {spl.reason}
                          </p>
                          {spl.ownerNote && (
                            <p className="text-[11px] text-[var(--ink-primary)]">
                              Catatan Owner: {spl.ownerNote}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            </div>
          )}

          {/* SUB-PAGE 4: PERSETUJUAN & RIWAYAT KASBON */}
          {subPage === 'kasbon' && (
            <div className="space-y-4">
              {pendingKasbons.length === 0 ? (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 text-center space-y-1">
                  <p className="text-sm font-bold text-[var(--ink-primary)]">
                    Tidak ada kasbon menunggu
                  </p>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Semua pengajuan kasbon karyawan & manager sudah diproses.
                  </p>
                </div>
              ) : (
                <section id="owner-section-kasbon" className="scroll-mt-20 space-y-2.5">
                  <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                    Pengajuan Kasbon ({pendingKasbons.length})
                  </h2>
                <ul className="space-y-2.5">
                  {pendingKasbons.map((k) => {
                    const emp = users.find((u) => u.id === k.userId);
                    const isAdjusting = editingKasbonId === k.id;
                    return (
                      <li
                        key={k.id}
                        className="rounded-2xl border border-[var(--accent-coffee)]/35 bg-[var(--surface-white)] p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[var(--ink-primary)]">
                              {emp?.name || 'Karyawan'} | Kasbon
                            </p>
                            <p className="text-xs text-[var(--ink-secondary)]">
                              Potong gaji {formatMonthID(k.monthKey)} | {k.reason}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="block text-[10px] font-semibold text-[var(--ink-secondary)]">
                              Diajukan
                            </span>
                            <span className="font-display text-base font-bold text-[var(--accent-coffee)] tabular-nums">
                              {formatRupiah(k.amount)}
                            </span>
                          </div>
                        </div>

                        {isAdjusting ? (
                          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] p-3 space-y-3">
                            <div className="space-y-1">
                              <label
                                htmlFor={`kasbon-adj-${k.id}`}
                                className="block text-xs font-semibold text-[var(--ink-primary)]"
                              >
                                Nominal Disetujui Owner
                              </label>
                              <CurrencyInput
                                id={`kasbon-adj-${k.id}`}
                                value={kasbonAdjustAmount}
                                onChange={(val) => {
                                  setKasbonAdjustAmount(val);
                                  setKasbonAdjustError('');
                                }}
                                placeholder="Contoh: 150.000"
                                className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
                              />
                            </div>
                            <div className="space-y-1">
                              <label
                                htmlFor={`kasbon-note-${k.id}`}
                                className="block text-xs font-semibold text-[var(--ink-primary)]"
                              >
                                Catatan Owner (Opsional)
                              </label>
                              <input
                                id={`kasbon-note-${k.id}`}
                                type="text"
                                value={kasbonOwnerNote}
                                onChange={(e) => setKasbonOwnerNote(e.target.value)}
                                placeholder="Misal: Disetujui sebagian sesuai kas toko"
                                className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-xs text-[var(--ink-primary)]"
                              />
                            </div>
                            {kasbonAdjustError && (
                              <p role="alert" className="text-xs font-semibold text-[var(--danger)]">
                                {kasbonAdjustError}
                              </p>
                            )}
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingKasbonId(null);
                                  setKasbonAdjustError('');
                                }}
                                className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 py-2 text-xs font-bold text-[var(--ink-primary)]"
                              >
                                Batal
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const num = Number(kasbonAdjustAmount || 0);
                                  if (num <= 0) {
                                    setKasbonAdjustError('Masukkan nominal yang disetujui (lebih dari Rp 0).');
                                    return;
                                  }
                                  onUpdateKasbonStatus(k.id, 'Disetujui', {
                                    approvedAmount: num,
                                    ownerNote: kasbonOwnerNote.trim(),
                                  });
                                  setEditingKasbonId(null);
                                  setKasbonOwnerNote('');
                                  setKasbonAdjustError('');
                                }}
                                className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)]"
                              >
                                Setujui {Number(kasbonAdjustAmount || 0) > 0 ? formatRupiah(Number(kasbonAdjustAmount)) : ''}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => onUpdateKasbonStatus(k.id, 'Ditolak')}
                                className="press-feedback min-h-11 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3 py-2 text-xs font-bold text-[var(--danger)]"
                              >
                                Tolak
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateKasbonStatus(k.id, 'Disetujui', {
                                    approvedAmount: k.amount,
                                  })
                                }
                                className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)]"
                              >
                                Setujui Penuh
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingKasbonId(k.id);
                                setKasbonAdjustAmount(String(k.amount || ''));
                                setKasbonOwnerNote('');
                                setKasbonAdjustError('');
                              }}
                              className="press-feedback w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-3 py-2 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
                            >
                              Setujui dengan Nominal Berbeda
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                  </ul>
                </section>
              )}

              {recentKasbons.length > 0 && (
                <section className="space-y-2.5">
                  <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                    Riwayat Kasbon ({recentKasbons.length})
                  </h2>
                  <ul className="space-y-2">
                    {recentKasbons.slice(0, 15).map((k) => {
                      const emp = users.find((u) => u.id === k.userId);
                      const amt =
                        k.status === 'Disetujui'
                          ? k.approvedAmount ?? k.amount
                          : k.amount;
                      return (
                        <li
                          key={`khist-${k.id}`}
                          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-3.5 space-y-1 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-bold text-[var(--ink-primary)] tabular-nums">
                              {emp?.name || 'Karyawan'} | {formatRupiah(amt)}
                            </p>
                            <span
                              className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                                k.status === 'Disetujui'
                                  ? 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                                  : k.status === 'Ditolak'
                                  ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
                                  : 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]'
                              }`}
                            >
                              {k.status}
                            </span>
                          </div>
                          <p className="text-[var(--ink-secondary)]">
                            Potong gaji {formatMonthID(k.monthKey)} | {k.reason}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            </div>
          )}

          {/* SUB-PAGE 5: IZIN & SKD (Khusus persetujuan izin pribadi Manager; izin karyawan tampil read-only di riwayat) */}
          {subPage === 'leaves' && (
            <div className="space-y-4">
              {managerPendingLeaves.length === 0 ? (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 text-center space-y-1">
                  <p className="text-sm font-bold text-[var(--ink-primary)]">
                    Tidak ada izin pribadi Manager menunggu
                  </p>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Pengajuan izin, sakit, & tukar shift karyawan diproses oleh Manager Operasional dan dapat dipantau pada riwayat di bawah.
                  </p>
                </div>
              ) : (
                <section id="owner-section-leave" className="scroll-mt-20 space-y-2.5">
                  <div>
                    <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                      Izin Pribadi Manager Menunggu ({managerPendingLeaves.length})
                    </h2>
                    <p className="text-[11px] text-[var(--ink-secondary)]">
                      Pengajuan izin/sakit pribadi Manager Operasional diproses langsung oleh Owner.
                    </p>
                  </div>
                <ul className="space-y-2.5">
                  {managerPendingLeaves.map((req) => {
                    const emp = users.find((u) => u.id === req.userId);
                    const isSick = req.type === 'Sakit';
                    return (
                      <li
                        key={req.id}
                        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-[var(--ink-primary)]">
                              {emp?.name || 'Karyawan'} | {req.type}
                              {emp?.role === 'manager' && (
                                <span className="ml-1.5 rounded bg-[var(--accent-coffee-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-coffee)]">
                                  Manager Ops
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-[var(--ink-secondary)]">
                              {formatDateID(req.dateKey)} | {req.reason}
                            </p>
                            {isSick && req.skdLate && (
                              <p className="text-[11px] font-bold text-[var(--danger)] mt-1">
                                SKD Terlambat (&gt; 2 hari)
                              </p>
                            )}
                          </div>
                        </div>
                        {isSick ? (
                          <div className="space-y-2">
                            {req.skdPhotoUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateLeaveStatus(req.id, 'Disetujui', {
                                    skdStatus: 'verified',
                                    isPaidSick: true,
                                  })
                                }
                                className="press-feedback w-full min-h-11 rounded-xl bg-[var(--brand-green)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)]"
                              >
                                Setujui SKD Sah (Dibayar, Tanpa Transport)
                              </button>
                            )}
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateLeaveStatus(req.id, 'Ditolak', {
                                    skdStatus: req.skdPhotoUrl ? 'rejected' : 'none',
                                    isPaidSick: false,
                                  })
                                }
                                className="press-feedback min-h-11 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3 py-2 text-xs font-bold text-[var(--danger)]"
                              >
                                Tolak
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateLeaveStatus(req.id, 'Disetujui', {
                                    skdStatus: req.skdPhotoUrl ? 'rejected' : 'none',
                                    isPaidSick: false,
                                  })
                                }
                                className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-3 py-2 text-xs font-bold text-[var(--ink-primary)]"
                              >
                                Setujui Tanpa SKD
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => onUpdateLeaveStatus(req.id, 'Ditolak')}
                              className="press-feedback min-h-11 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3 py-2 text-xs font-bold text-[var(--danger)]"
                            >
                              Tolak
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateLeaveStatus(req.id, 'Disetujui')}
                              className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)]"
                            >
                              Setujui
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                  </ul>
                </section>
              )}

              {recentLeaves.length > 0 && (
                <section className="space-y-2.5">
                  <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                    Riwayat Izin & SKD ({recentLeaves.length})
                  </h2>
                  <ul className="space-y-2">
                    {recentLeaves.slice(0, 15).map((req) => {
                      const emp = users.find((u) => u.id === req.userId);
                      return (
                        <li
                          key={`lhist-${req.id}`}
                          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-3.5 space-y-1 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-bold text-[var(--ink-primary)]">
                              {emp?.name || 'Karyawan'} | {req.type}
                            </p>
                            <span
                              className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                                req.status === 'Disetujui'
                                  ? 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                                  : req.status === 'Ditolak'
                                  ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
                                  : 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]'
                              }`}
                            >
                              {req.status}
                            </span>
                          </div>
                          <p className="text-[var(--ink-secondary)]">
                            {formatDateID(req.dateKey)} | {req.reason}
                          </p>
                          {req.type === 'Sakit' && req.skdStatus === 'verified' && (
                            <span className="inline-block rounded-lg bg-[var(--brand-green-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--brand-green)]">
                              SKD Sah (Dibayar, Tanpa Transport)
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            </div>
          )}

          {/* SUB-PAGE 6: REKAP & ANALISIS */}
          {subPage === 'recap' && (
            <div className="space-y-4">
              <div
                role="group"
                aria-label="Pilih Rekap atau Analisis"
                className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-1.5"
              >
                <button
                  type="button"
                  aria-pressed={recapSubTab === 'recap'}
                  onClick={() => setRecapSubTab('recap')}
                  className={`press-feedback min-h-11 rounded-xl px-3 py-2 text-xs font-bold ${
                    recapSubTab === 'recap'
                      ? 'bg-[var(--ink-primary)] text-white shadow-sm'
                      : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-cream)]'
                  }`}
                >
                  Rekap Bulanan
                </button>
                <button
                  type="button"
                  aria-pressed={recapSubTab === 'analytics'}
                  onClick={() => setRecapSubTab('analytics')}
                  className={`press-feedback min-h-11 rounded-xl px-3 py-2 text-xs font-bold ${
                    recapSubTab === 'analytics'
                      ? 'bg-[var(--brand-green)] text-white shadow-sm'
                      : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-cream)]'
                  }`}
                >
                  Analisis & Biaya
                </button>
              </div>

              {recapSubTab === 'recap' ? (
          /* MODE REKAP: Kehadiran, Kasbon, dan Izin/Sakit/Shift */
          (() => {
            const allEmployees = users.filter((u) => isOperationalStaff(u));
            const matchesEmp = (uid) =>
              recapEmployeeId === 'all' || uid === recapEmployeeId;

            const filteredAttendance = records
              .filter(
                (r) =>
                  (!recapMonth || String(r.dateKey || '').startsWith(recapMonth)) &&
                  matchesEmp(r.userId)
              )
              .sort((a, b) => String(b.dateKey).localeCompare(String(a.dateKey)));

            const filteredKasbons = kasbonRequests
              .filter(
                (k) =>
                  (!recapMonth || k.monthKey === recapMonth) && matchesEmp(k.userId)
              )
              .sort((a, b) =>
                String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
              );

            const filteredLeaves = leaveRequests
              .filter(
                (l) =>
                  (!recapMonth || String(l.dateKey || '').startsWith(recapMonth)) &&
                  matchesEmp(l.userId)
              )
              .sort((a, b) =>
                String(b.dateKey || '').localeCompare(String(a.dateKey || ''))
              );

            const lateCount = filteredAttendance.filter((r) => (r.lateMinutes || 0) > 0).length;
            const approvedKasbonSum = filteredKasbons
              .filter((k) => k.status === 'Disetujui')
              .reduce(
                (sum, k) =>
                  sum +
                  Math.max(
                    0,
                    Number(
                      k.approvedAmount !== null && k.approvedAmount !== undefined
                        ? k.approvedAmount
                        : k.amount || 0
                    )
                  ),
                0
              );
            const approvedLeaveCount = filteredLeaves.filter(
              (l) => l.status === 'Disetujui'
            ).length;

            return (
              <div className="space-y-4">
                {/* Filter Bulan, Karyawan & Kategori */}
                <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="min-w-0 space-y-1">
                      <label
                        htmlFor="recap-month"
                        className="block text-[11px] font-semibold text-[var(--ink-secondary)]"
                      >
                        Bulan
                      </label>
                      <input
                        id="recap-month"
                        type="month"
                        value={recapMonth}
                        onChange={(e) => setRecapMonth(e.target.value)}
                        className="w-full min-w-0 min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-2.5 text-xs font-semibold tabular-nums text-[var(--ink-primary)]"
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <label
                        htmlFor="recap-employee"
                        className="block text-[11px] font-semibold text-[var(--ink-secondary)]"
                      >
                        Karyawan
                      </label>
                      <select
                        id="recap-employee"
                        value={recapEmployeeId}
                        onChange={(e) => setRecapEmployeeId(e.target.value)}
                        className="w-full min-w-0 min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-2.5 text-xs font-semibold text-[var(--ink-primary)]"
                      >
                        <option value="all">Semua ({allEmployees.length})</option>
                        {allEmployees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name}
                            {emp.isActive === false ? ' (Nonaktif)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div
                    role="group"
                    aria-label="Kategori Rekap"
                    className="grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--bg-cream)] p-1 border border-[var(--border-subtle)]"
                  >
                    <button
                      type="button"
                      aria-pressed={recapCategory === 'attendance'}
                      onClick={() => setRecapCategory('attendance')}
                      className={`press-feedback min-h-11 rounded-lg px-2 py-1.5 text-xs font-bold tabular-nums ${
                        recapCategory === 'attendance'
                          ? 'bg-[var(--brand-green)] text-white shadow-sm'
                          : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      Hadir ({filteredAttendance.length})
                    </button>
                    <button
                      type="button"
                      aria-pressed={recapCategory === 'kasbon'}
                      onClick={() => setRecapCategory('kasbon')}
                      className={`press-feedback min-h-11 rounded-lg px-2 py-1.5 text-xs font-bold tabular-nums ${
                        recapCategory === 'kasbon'
                          ? 'bg-[var(--accent-coffee)] text-white shadow-sm'
                          : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      Kasbon ({filteredKasbons.length})
                    </button>
                    <button
                      type="button"
                      aria-pressed={recapCategory === 'leave'}
                      onClick={() => setRecapCategory('leave')}
                      className={`press-feedback min-h-11 rounded-lg px-2 py-1.5 text-xs font-bold tabular-nums ${
                        recapCategory === 'leave'
                          ? 'bg-[var(--ink-primary)] text-white shadow-sm'
                          : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      Izin ({filteredLeaves.length})
                    </button>
                  </div>
                </section>

                {/* KATEGORI 1: REKAP KEHADIRAN */}
                {recapCategory === 'attendance' && (
                  <section className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] px-4 py-3">
                      <div className="text-xs tabular-nums">
                        <p className="font-bold text-[var(--ink-primary)]">
                          {filteredAttendance.length} Catatan Hadir
                        </p>
                        <p className="text-[11px] text-[var(--ink-secondary)]">
                          {lateCount > 0
                            ? `${lateCount} kali terlambat di ${formatMonthID(recapMonth)}`
                            : `Semua tepat waktu di ${formatMonthID(recapMonth)}`}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={filteredAttendance.length === 0}
                        onClick={() => exportRecapCSV(users, filteredAttendance)}
                        className="press-feedback min-h-11 shrink-0 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-3.5 py-2 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)] disabled:opacity-45"
                      >
                        Export CSV
                      </button>
                    </div>

                    {filteredAttendance.length === 0 ? (
                      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-6 text-center">
                        <p className="text-xs text-[var(--ink-secondary)]">
                          Belum ada riwayat kehadiran pada bulan dan karyawan yang dipilih.
                        </p>
                      </div>
                    ) : (
                      <ul className="space-y-2.5">
                        {filteredAttendance.map((rec) => {
                          const emp = users.find((u) => u.id === rec.userId);
                          const dur = calculateDurationMinutes(
                            rec.clockInAt,
                            rec.clockOutAt
                          );
                          return (
                            <li
                              key={rec.id}
                              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-2.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-[var(--ink-primary)] truncate">
                                    {emp?.name || 'Karyawan'}
                                  </p>
                                  <p className="text-xs text-[var(--ink-secondary)]">
                                    {formatDateID(rec.dateKey)}
                                  </p>
                                </div>
                                <span
                                  className={`rounded-lg px-2 py-0.5 text-[11px] font-bold shrink-0 ${
                                    rec.lateMinutes > 0
                                      ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
                                      : 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                                  }`}
                                >
                                  {rec.lateMinutes > 0
                                    ? `Telat ${rec.lateMinutes} mnt`
                                    : 'Tepat Waktu'}
                                </span>
                              </div>

                              <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--bg-cream)] p-2.5 text-[11px] tabular-nums">
                                <div className="min-w-0">
                                  <p className="text-[var(--ink-secondary)]">Masuk</p>
                                  <p className="font-bold text-[var(--ink-primary)]">
                                    {formatTimeID(rec.clockInAt)}
                                  </p>
                                </div>
                                <div className="min-w-0">
                                  <p className="text-[var(--ink-secondary)]">Pulang</p>
                                  <p className="font-bold text-[var(--ink-primary)]">
                                    {formatTimeID(rec.clockOutAt)}
                                  </p>
                                </div>
                                <div className="min-w-0">
                                  <p className="text-[var(--ink-secondary)]">Durasi</p>
                                  <p className="font-bold text-[var(--ink-primary)]">
                                    {dur !== null ? formatDuration(dur) : '-'}
                                  </p>
                                </div>
                              </div>

                              {rec.gpsFlag && (
                                <p className="rounded-lg bg-[var(--danger-bg)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--danger)]">
                                  {rec.gpsFlag}
                                </p>
                              )}

                              <div className="flex items-center justify-between gap-2 pt-0.5">
                                <div className="flex items-center gap-2">
                                  {rec.clockInPhoto && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPhotoPreview({
                                          url: rec.clockInPhoto,
                                          title: `${emp?.name || 'Karyawan'} - Masuk (${formatDateID(rec.dateKey)})`,
                                        })
                                      }
                                      className="press-feedback h-11 w-11 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)]"
                                      aria-label="Lihat foto absen masuk"
                                    >
                                      <img
                                        src={rec.clockInPhoto}
                                        alt="Selfie masuk"
                                        width="44"
                                        height="44"
                                        className="h-full w-full object-cover"
                                      />
                                    </button>
                                  )}
                                  {rec.clockOutPhoto && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPhotoPreview({
                                          url: rec.clockOutPhoto,
                                          title: `${emp?.name || 'Karyawan'} - Pulang (${formatDateID(rec.dateKey)})`,
                                        })
                                      }
                                      className="press-feedback h-11 w-11 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)]"
                                      aria-label="Lihat foto absen pulang"
                                    >
                                      <img
                                        src={rec.clockOutPhoto}
                                        alt="Selfie pulang"
                                        width="44"
                                        height="44"
                                        className="h-full w-full object-cover"
                                      />
                                    </button>
                                  )}
                                </div>
                                {emp && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setManualTarget({
                                        emp,
                                        dateKey: rec.dateKey,
                                        rec,
                                      })
                                    }
                                    className="press-feedback min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-3 py-2 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
                                  >
                                    <IconEdit className="w-3.5 h-3.5" />
                                    Koreksi
                                  </button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                )}

                {/* KATEGORI 2: REKAP KASBON */}
                {recapCategory === 'kasbon' && (
                  <section className="space-y-2.5">
                    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] px-4 py-3 flex items-center justify-between gap-2 tabular-nums">
                      <div>
                        <p className="text-[11px] font-medium text-[var(--ink-secondary)]">
                          Total Kasbon Disetujui ({formatMonthID(recapMonth)})
                        </p>
                        <p className="font-display text-lg font-bold text-[var(--accent-coffee)]">
                          {formatRupiah(approvedKasbonSum)}
                        </p>
                      </div>
                      <span className="rounded-lg bg-[var(--bg-cream)] px-2.5 py-1 text-xs font-bold text-[var(--ink-primary)]">
                        {filteredKasbons.length} Pengajuan
                      </span>
                    </div>

                    {filteredKasbons.length === 0 ? (
                      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-6 text-center">
                        <p className="text-xs text-[var(--ink-secondary)]">
                          Belum ada riwayat kasbon pada bulan dan karyawan yang dipilih.
                        </p>
                      </div>
                    ) : (
                      <ul className="space-y-2.5">
                        {filteredKasbons.map((k) => {
                          const emp = users.find((u) => u.id === k.userId);
                          const isAdjusted =
                            k.status === 'Disetujui' &&
                            k.approvedAmount !== null &&
                            k.approvedAmount !== undefined &&
                            k.approvedAmount !== k.amount;
                          const shownAmount = isAdjusted ? k.approvedAmount : k.amount;
                          return (
                            <li
                              key={k.id}
                              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-1.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-[var(--ink-primary)] truncate">
                                    {emp?.name || 'Karyawan'}
                                  </p>
                                  <p className="font-display text-base font-bold text-[var(--accent-coffee)] tabular-nums">
                                    {formatRupiah(shownAmount)}
                                  </p>
                                  {isAdjusted && (
                                    <p className="text-[11px] text-[var(--ink-secondary)] tabular-nums">
                                      Diajukan:{' '}
                                      <span className="line-through">
                                        {formatRupiah(k.amount)}
                                      </span>
                                    </p>
                                  )}
                                </div>
                                <span
                                  className={`rounded-lg px-2 py-0.5 text-xs font-semibold shrink-0 ${
                                    k.status === 'Disetujui'
                                      ? 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                                      : k.status === 'Ditolak'
                                      ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
                                      : 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]'
                                  }`}
                                >
                                  {k.status}
                                </span>
                              </div>
                              <p className="text-xs text-[var(--ink-secondary)]">
                                Potong gaji {formatMonthID(k.monthKey)} | {k.reason}
                              </p>
                              {k.ownerNote && (
                                <p className="rounded-xl bg-[var(--bg-cream)] px-3 py-2 text-xs text-[var(--ink-primary)]">
                                  <strong className="font-semibold">Catatan Owner:</strong>{' '}
                                  {k.ownerNote}
                                </p>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                )}

                {/* KATEGORI 3: REKAP IZIN / SAKIT / TUKAR SHIFT */}
                {recapCategory === 'leave' && (
                  <section className="space-y-2.5">
                    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] px-4 py-3 flex items-center justify-between gap-2 text-xs tabular-nums">
                      <div>
                        <p className="font-bold text-[var(--ink-primary)]">
                          {filteredLeaves.length} Pengajuan Izin / Sakit / Shift
                        </p>
                        <p className="text-[11px] text-[var(--ink-secondary)]">
                          {approvedLeaveCount} disetujui di {formatMonthID(recapMonth)}
                        </p>
                      </div>
                    </div>

                    {filteredLeaves.length === 0 ? (
                      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-6 text-center">
                        <p className="text-xs text-[var(--ink-secondary)]">
                          Belum ada riwayat izin, sakit, atau tukar shift pada filter ini.
                        </p>
                      </div>
                    ) : (
                      <ul className="space-y-2.5">
                        {filteredLeaves.map((req) => {
                          const emp = users.find((u) => u.id === req.userId);
                          return (
                            <li
                              key={req.id}
                              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-1.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-[var(--ink-primary)] truncate">
                                    {emp?.name || 'Karyawan'} | {req.type}
                                  </p>
                                  <p className="text-xs text-[var(--ink-secondary)]">
                                    {formatDateID(req.dateKey)}
                                  </p>
                                </div>
                                <span
                                  className={`rounded-lg px-2 py-0.5 text-xs font-semibold shrink-0 ${
                                    req.status === 'Disetujui'
                                      ? 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                                      : req.status === 'Ditolak'
                                      ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
                                      : 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]'
                                  }`}
                                >
                                  {req.status}
                                </span>
                              </div>
                              <p className="text-xs text-[var(--ink-secondary)]">
                                {req.reason}
                              </p>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                )}
              </div>
            );
          })()
        ) : (
          /* MODE ANALISIS & BIAYA */
          <div className="space-y-4">
            {/* 4. Estimasi Biaya Gaji Berjalan Bulan Ini */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-[var(--ink-secondary)]">
                    Estimasi Biaya Gaji ({formatMonthID(payrollBurn.monthKey)})
                  </p>
                  <p className="font-display text-2xl font-bold text-[var(--brand-green)] tabular-nums mt-0.5">
                    {formatRupiah(payrollBurn.totalNet)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('payroll')}
                  className="press-feedback min-h-11 shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-green-soft)] px-3.5 py-2 text-xs font-bold text-[var(--brand-green)]"
                >
                  <IconWallet className="w-3.5 h-3.5" />
                  Slip Gaji
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--bg-cream)] p-3 text-[11px] tabular-nums">
                <div className="min-w-0">
                  <p className="text-[var(--ink-secondary)] truncate">Gaji Pokok</p>
                  <p className="font-bold text-[var(--ink-primary)] mt-0.5 break-words">
                    {formatRupiah(payrollBurn.totalBase)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[var(--ink-secondary)] truncate">Transport</p>
                  <p className="font-bold text-[var(--ink-primary)] mt-0.5 break-words">
                    {formatRupiah(payrollBurn.totalTransport)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[var(--ink-secondary)] truncate">
                    Lembur ({payrollBurn.overtimeSharePct}%)
                  </p>
                  <p className="font-bold text-[var(--accent-coffee)] mt-0.5 break-words">
                    {formatRupiah(payrollBurn.totalOvertime)}
                  </p>
                </div>
              </div>
            </section>

            {/* 3. Grafik Batang 7 Hari Terakhir */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-3">
              <div>
                <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                  Apakah shift 7 hari terakhir terisi penuh?
                </h2>
                <div className="mt-1 flex items-center gap-3 text-[11px] text-[var(--ink-secondary)]">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[var(--brand-green)]" />
                    Tepat Waktu
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[var(--danger)]" />
                    Terlambat
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1.5 pt-1">
                {trend7Days.map((day) => {
                  const isPicked = day.dateKey === activeChartDay?.dateKey;
                  const onTimePct = Math.round(
                    (day.onTime / day.activeCount) * 100
                  );
                  const latePct = Math.round(
                    (day.late / day.activeCount) * 100
                  );

                  return (
                    <button
                      key={day.dateKey}
                      type="button"
                      aria-pressed={isPicked}
                      aria-label={`Tren ${formatDateID(day.dateKey)}: ${day.total} hadir`}
                      onClick={() => setSelectedChartDay(day.dateKey)}
                      className={`press-feedback flex flex-col items-center gap-1.5 rounded-xl p-1.5 border ${
                        isPicked
                          ? 'border-[var(--brand-green)] bg-[var(--brand-green-soft)]'
                          : 'border-transparent hover:bg-[var(--bg-cream)]'
                      }`}
                    >
                      <span className="text-[10px] font-bold text-[var(--ink-primary)] tabular-nums">
                        {day.total}/{day.activeCount}
                      </span>
                      <div className="flex h-20 w-5 flex-col-reverse overflow-hidden rounded-md bg-[var(--surface-tint)] border border-[var(--border-subtle)]">
                        {day.onTime > 0 && (
                          <div
                            style={{ height: `${onTimePct}%` }}
                            className="w-full bg-[var(--brand-green)]"
                          />
                        )}
                        {day.late > 0 && (
                          <div
                            style={{ height: `${latePct}%` }}
                            className="w-full bg-[var(--danger)]"
                          />
                        )}
                      </div>
                      <span className="text-[10px] font-semibold text-[var(--ink-secondary)]">
                        {day.shortDay}
                      </span>
                    </button>
                  );
                })}
              </div>

              {activeChartDay && (
                <div className="ticket-divider pt-3 flex items-center justify-between gap-2 text-xs">
                  <div className="text-[var(--ink-secondary)] tabular-nums">
                    <strong className="text-[var(--ink-primary)]">
                      {formatDateID(activeChartDay.dateKey)}:
                    </strong>{' '}
                    {activeChartDay.total} hadir ({activeChartDay.onTime} tepat
                    waktu, {activeChartDay.late} telat)
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDateKey(activeChartDay.dateKey);
                      setViewMode('daily');
                    }}
                    className="press-feedback shrink-0 min-h-11 rounded-xl bg-[var(--bg-cream)] border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-bold text-[var(--brand-green)]"
                  >
                    Detail
                  </button>
                </div>
              )}
            </section>

            {/* 2. Rapor Kedisiplinan per Karyawan Bulan Ini */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-3">
              <div>
                <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                  Rapor Kedisiplinan ({formatMonthID(payrollBurn.monthKey)})
                </h2>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Persentase tepat waktu, keterlambatan, dan jam kerja nyata tiap karyawan.
                </p>
              </div>

              {disciplineReport.length === 0 ? (
                <p className="text-xs text-[var(--ink-secondary)]">
                  Belum ada karyawan aktif.
                </p>
              ) : (
                <ul className="space-y-3">
                  {disciplineReport.map((item) => (
                    <li
                      key={item.emp.id}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-[var(--ink-primary)]">
                          {item.emp.name}
                        </p>
                        <span className="text-xs font-bold text-[var(--brand-green)] tabular-nums">
                          {item.onTimeRate !== null
                            ? `${item.onTimeRate}% Tepat Waktu`
                            : 'Belum ada data'}
                        </span>
                      </div>

                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-white)] border border-[var(--border-subtle)]">
                        <div
                          style={{ width: `${item.onTimeRate ?? 0}%` }}
                          className="h-full bg-[var(--brand-green)]"
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 text-[11px] text-[var(--ink-secondary)] tabular-nums">
                        <div>
                          Hadir:{' '}
                          <strong className="text-[var(--ink-primary)]">
                            {item.totalDays} hr
                          </strong>
                        </div>
                        <div>
                          Telat:{' '}
                          <strong
                            className={
                              item.lateDays > 0
                                ? 'text-[var(--danger)]'
                                : 'text-[var(--ink-primary)]'
                            }
                          >
                            {item.lateDays}x ({item.totalLateMinutes} mnt)
                          </strong>
                        </div>
                        <div className="text-right">
                          Lembur:{' '}
                          <strong className="text-[var(--ink-primary)]">
                            {item.overtimeHours} jam
                          </strong>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
            </div>
          )}
        </div>
      )}

      {/* Modal Perbesar Foto Selfie Absensi */}
      {photoPreview && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#231A14]/75 p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="selfie-lightbox-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPhotoPreview(null);
          }}
        >
          <div className="sheet-enter w-full max-w-md max-h-[94dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[var(--surface-white)] border border-[var(--border-subtle)] shadow-2xl safe-bottom">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border-subtle)]">
              <div>
                <h2
                  id="selfie-lightbox-title"
                  className="text-base font-bold text-[var(--ink-primary)]"
                >
                  {photoPreview.activeType === 'in'
                    ? `Selfie Masuk (${photoPreview.empName})`
                    : `Selfie Pulang (${photoPreview.empName})`}
                </h2>
                <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                  {photoPreview.activeType === 'in'
                    ? `Pukul ${formatTimeID(photoPreview.rec.clockInAt)} | Jarak ${formatDistance(photoPreview.rec.clockInDistance)}`
                    : `Pukul ${formatTimeID(photoPreview.rec.clockOutAt)} | Jarak ${formatDistance(photoPreview.rec.clockOutDistance)}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPhotoPreview(null)}
                aria-label="Tutup pratinjau foto selfie"
                className="press-feedback flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--ink-primary)]"
              >
                <IconClose className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[#231A14]">
                <img
                  src={
                    photoPreview.activeType === 'in'
                      ? photoPreview.rec.clockInPhoto
                      : photoPreview.rec.clockOutPhoto
                  }
                  alt={`Foto selfie besar ${photoPreview.empName}`}
                  width="640"
                  height="640"
                  className="w-full max-h-[62dvh] object-contain"
                />
              </div>

              {photoPreview.rec.clockInPhoto && photoPreview.rec.clockOutPhoto && (
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--bg-cream)] p-1.5 border border-[var(--border-subtle)]">
                  <button
                    type="button"
                    aria-pressed={photoPreview.activeType === 'in'}
                    onClick={() =>
                      setPhotoPreview((prev) => ({ ...prev, activeType: 'in' }))
                    }
                    className={`press-feedback min-h-11 rounded-lg px-3 py-2 text-xs font-bold ${
                      photoPreview.activeType === 'in'
                        ? 'bg-[var(--brand-green)] text-white'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-white)]'
                    }`}
                  >
                    Foto Masuk ({formatTimeID(photoPreview.rec.clockInAt)})
                  </button>
                  <button
                    type="button"
                    aria-pressed={photoPreview.activeType === 'out'}
                    onClick={() =>
                      setPhotoPreview((prev) => ({ ...prev, activeType: 'out' }))
                    }
                    className={`press-feedback min-h-11 rounded-lg px-3 py-2 text-xs font-bold ${
                      photoPreview.activeType === 'out'
                        ? 'bg-[var(--accent-coffee)] text-white'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-white)]'
                    }`}
                  >
                    Foto Pulang ({formatTimeID(photoPreview.rec.clockOutAt)})
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Koreksi Absen Manual oleh Owner */}
      {manualTarget && (
        <ManualAttendanceModal
          employee={manualTarget.emp}
          dateKey={manualTarget.dateKey}
          existingRecord={manualTarget.rec}
          onSave={onManualAttendance}
          onDelete={onDeleteAttendance}
          onClose={() => setManualTarget(null)}
        />
      )}
    </div>
  );
}

export function OwnerSettings({
  ownerUser,
  shopConfig,
  onSaveShopConfig,
  onUpdateOwnerAccount,
}) {
  const [ownerName, setOwnerName] = useState(ownerUser?.name || 'Owner');
  const [ownerUsername, setOwnerUsername] = useState(ownerUser?.username || 'owner');
  const [ownerNewPassword, setOwnerNewPassword] = useState('');
  const [ownerConfirmPassword, setOwnerConfirmPassword] = useState('');
  const [showOwnerPw, setShowOwnerPw] = useState(false);
  const [ownerSaving, setOwnerSaving] = useState(false);
  const [ownerError, setOwnerError] = useState('');
  const [ownerSaved, setOwnerSaved] = useState('');

  const [latInput, setLatInput] = useState(
    shopConfig.lat !== null && shopConfig.lat !== undefined ? String(shopConfig.lat) : ''
  );
  const [lngInput, setLngInput] = useState(
    shopConfig.lng !== null && shopConfig.lng !== undefined ? String(shopConfig.lng) : ''
  );
  const [radius, setRadius] = useState(String(shopConfig.radiusMeters || 50));
  const [tolerance, setTolerance] = useState(String(shopConfig.lateToleranceMinutes || 10));

  const [defBase, setDefBase] = useState(String(shopConfig.defaultBaseSalary ?? 2000000));
  const [defTrans, setDefTrans] = useState(String(shopConfig.defaultTransportPerDay ?? 10000));
  const [defOt, setDefOt] = useState(String(shopConfig.defaultOvertimePerHour ?? 8000));

  const [enableBrowserNotif, setEnableBrowserNotif] = useState(
    Boolean(shopConfig.enableBrowserNotif)
  );
  const [notifStatus, setNotifStatus] = useState('');
  const [notifTesting, setNotifTesting] = useState(false);

  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsMessage, setGpsMessage] = useState('');
  const [gpsError, setGpsError] = useState('');
  const [rateSaved, setRateSaved] = useState('');

  const handleToggleBrowserNotif = async () => {
    if (enableBrowserNotif) {
      await unsubscribeDeviceFromWebPush();
      setEnableBrowserNotif(false);
      onSaveShopConfig({ ...shopConfig, enableBrowserNotif: false });
      setNotifStatus('Notifikasi push di perangkat ini dimatikan.');
      return;
    }

    if (isWebPushConfigured()) {
      try {
        const res = await subscribeDeviceToWebPush();
        if (res.ok) {
          setEnableBrowserNotif(true);
          onSaveShopConfig({ ...shopConfig, enableBrowserNotif: true });
          setNotifStatus(
            'Web Push PWA aktif! Notifikasi akan tetap masuk meski aplikasi ditutup.'
          );
          return;
        }
        if (res.reason === 'denied') {
          setNotifStatus('Izin notifikasi ditolak browser. Aktifkan di pengaturan situs.');
          return;
        }
      } catch (err) {
        setNotifStatus(err?.message || 'Gagal mengaktifkan Web Push di perangkat ini.');
        return;
      }
    }

    const perm = await requestBrowserNotificationPermission();
    if (perm === 'granted') {
      setEnableBrowserNotif(true);
      onSaveShopConfig({ ...shopConfig, enableBrowserNotif: true });
      setNotifStatus('Notifikasi browser aktif di perangkat ini.');
    } else if (perm === 'unsupported') {
      setNotifStatus('Browser ini belum mendukung Notifikasi Web.');
    } else {
      setNotifStatus('Izin notifikasi ditolak browser. Aktifkan di pengaturan situs.');
    }
  };

  const handleTestNotif = async () => {
    setNotifTesting(true);
    setNotifStatus('');
    const testCfg = {
      ...shopConfig,
      enableBrowserNotif,
    };
    const channels = await dispatchOwnerNotification(testCfg, {
      title: `${shopConfig.shopName} | Tes Notifikasi`,
      message: 'Notifikasi otomatis absensi & izin sudah terhubung ke HP Owner.',
    });
    const pushRes = await dbSendWebPush({
      target: 'self',
      title: `${shopConfig.shopName} | Tes Web Push`,
      body: 'Web Push PWA aktif! Notifikasi ini tetap masuk meski aplikasi ditutup.',
      tag: 'test-web-push',
      url: '/?tab=settings',
    });
    if (pushRes?.sent > 0) {
      channels.push(`web-push (${pushRes.sent} perangkat)`);
    }
    setNotifTesting(false);
    const firstFail = Array.isArray(pushRes?.failed) && pushRes.failed[0];
    const pushNote =
      pushRes?.error
        ? ` | Info Web Push: ${pushRes.error}`
        : firstFail
        ? ` | Web Push gagal (${firstFail.statusCode || 'err'}): ${firstFail.message}`
        : pushRes?.ok && pushRes.sent === 0
        ? ' | Info Web Push: belum ada perangkat Owner terdaftar di push_subscriptions.'
        : '';
    if (channels.length > 0) {
      setNotifStatus(`Tes notifikasi terkirim via: ${channels.join(', ')}.${pushNote}`);
    } else {
      setNotifStatus(
        `Aktifkan Notifikasi Browser atau isi Telegram/Webhook terlebih dahulu.${pushNote}`
      );
    }
  };

  const handleUseCurrentGps = async () => {
    setGpsLoading(true);
    setGpsError('');
    setGpsMessage('');
    try {
      const pos = await getCurrentPositionPromise();
      setLatInput(pos.lat.toFixed(6));
      setLngInput(pos.lng.toFixed(6));
      onSaveShopConfig({
        ...shopConfig,
        lat: pos.lat,
        lng: pos.lng,
        radiusMeters: Math.max(10, Number(radius) || 50),
        lateToleranceMinutes: Math.max(0, Number(tolerance) || 10),
      });
      setGpsMessage(`Titik GPS kedai tersimpan (akurasi sekitar ${pos.accuracy} m).`);
    } catch (err) {
      setGpsError(err.message || 'Gagal mengambil lokasi GPS.');
    } finally {
      setGpsLoading(false);
    }
  };

  const handleSaveShopForm = (e) => {
    e.preventDefault();
    setGpsError('');
    setGpsMessage('');
    const parsedLat = latInput.trim() === '' ? null : Number(latInput);
    const parsedLng = lngInput.trim() === '' ? null : Number(lngInput);
    if (
      (parsedLat !== null && Number.isNaN(parsedLat)) ||
      (parsedLng !== null && Number.isNaN(parsedLng))
    ) {
      setGpsError('Koordinat Latitude dan Longitude harus berupa angka yang valid.');
      return;
    }
    onSaveShopConfig({
      ...shopConfig,
      lat: parsedLat,
      lng: parsedLng,
      radiusMeters: Math.max(10, Number(radius) || 50),
      lateToleranceMinutes: Math.max(0, Number(tolerance) || 10),
    });
    setGpsMessage('Pengaturan lokasi dan aturan absen tersimpan.');
  };

  const handleSaveRates = (e) => {
    e.preventDefault();
    onSaveShopConfig({
      ...shopConfig,
      defaultBaseSalary: Math.max(0, Number(defBase) || 0),
      defaultTransportPerDay: Math.max(0, Number(defTrans) || 0),
      defaultOvertimePerHour: Math.max(0, Number(defOt) || 0),
    });
    setRateSaved('Tarif gaji default untuk karyawan baru tersimpan.');
    setTimeout(() => setRateSaved(''), 3000);
  };

  const handleSaveOwnerAccount = async (e) => {
    e.preventDefault();
    setOwnerError('');
    setOwnerSaved('');

    const cleanName = ownerName.trim();
    const cleanUsername = ownerUsername.trim().toLowerCase().replace(/\s+/g, '');
    const cleanPw = ownerNewPassword.trim();

    if (!cleanName) {
      setOwnerError('Nama Owner wajib diisi.');
      return;
    }
    if (!cleanUsername) {
      setOwnerError('Username Owner wajib diisi.');
      return;
    }
    if (cleanPw && cleanPw.length < 6) {
      setOwnerError('Password baru minimal 6 karakter.');
      return;
    }
    if (cleanPw && cleanPw !== ownerConfirmPassword.trim()) {
      setOwnerError('Konfirmasi password baru tidak cocok.');
      return;
    }

    setOwnerSaving(true);
    try {
      await onUpdateOwnerAccount({
        name: cleanName,
        username: cleanUsername,
        password: cleanPw,
      });
      setOwnerNewPassword('');
      setOwnerConfirmPassword('');
      setOwnerSaved(
        cleanPw
          ? 'Nama, username, dan password baru Owner tersimpan.'
          : 'Profil akun Owner tersimpan.'
      );
      setTimeout(() => setOwnerSaved(''), 3500);
    } catch (err) {
      setOwnerError(err?.message || 'Gagal memperbarui akun Owner.');
    } finally {
      setOwnerSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <h1 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
        Pengaturan Kedai
      </h1>

      {/* Akun Owner (Ubah Nama, Username & Password) */}
      {onUpdateOwnerAccount && (
        <form
          onSubmit={handleSaveOwnerAccount}
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4"
          noValidate
        >
          <div>
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">
              Akun Owner
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
              Ubah nama tampilan, username, atau ganti password login Owner.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0 space-y-1">
              <label
                htmlFor="owner-name"
                className="block text-xs font-semibold text-[var(--ink-primary)]"
              >
                Nama Owner
              </label>
              <input
                id="owner-name"
                type="text"
                value={ownerName}
                onChange={(e) => {
                  setOwnerName(e.target.value);
                  setOwnerError('');
                }}
                placeholder="Nama Anda"
                className="w-full min-w-0 min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm text-[var(--ink-primary)]"
              />
            </div>
            <div className="min-w-0 space-y-1">
              <label
                htmlFor="owner-username"
                className="block text-xs font-semibold text-[var(--ink-primary)]"
              >
                Username Login
              </label>
              <input
                id="owner-username"
                type="text"
                autoCapitalize="none"
                value={ownerUsername}
                onChange={(e) => {
                  setOwnerUsername(e.target.value.toLowerCase().replace(/\s+/g, ''));
                  setOwnerError('');
                }}
                placeholder="owner"
                className="w-full min-w-0 min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm text-[var(--ink-primary)]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="owner-new-pw"
              className="block text-xs font-semibold text-[var(--ink-primary)]"
            >
              Password Baru (Opsional)
            </label>
            <div className="flex min-h-11 items-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] pl-3 pr-1 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--brand-green)]">
              <input
                id="owner-new-pw"
                type={showOwnerPw ? 'text' : 'password'}
                autoComplete="new-password"
                value={ownerNewPassword}
                onChange={(e) => {
                  setOwnerNewPassword(e.target.value);
                  setOwnerError('');
                }}
                placeholder="Kosongkan jika tidak ingin ganti password"
                className="w-full min-w-0 bg-transparent py-2 text-sm text-[var(--ink-primary)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowOwnerPw((prev) => !prev)}
                className="press-feedback min-h-11 min-w-11 shrink-0 rounded-lg px-2.5 text-xs font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-cream)] hover:text-[var(--ink-primary)]"
              >
                {showOwnerPw ? 'Sembunyi' : 'Lihat'}
              </button>
            </div>
          </div>

          {ownerNewPassword.trim().length > 0 && (
            <div className="space-y-1">
              <label
                htmlFor="owner-confirm-pw"
                className="block text-xs font-semibold text-[var(--ink-primary)]"
              >
                Konfirmasi Password Baru
              </label>
              <input
                id="owner-confirm-pw"
                type={showOwnerPw ? 'text' : 'password'}
                autoComplete="new-password"
                value={ownerConfirmPassword}
                onChange={(e) => {
                  setOwnerConfirmPassword(e.target.value);
                  setOwnerError('');
                }}
                placeholder="Ulangi password baru"
                className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm text-[var(--ink-primary)]"
              />
            </div>
          )}

          {ownerError && (
            <p
              role="alert"
              className="rounded-xl bg-[var(--danger-bg)] px-3 py-2 text-xs font-semibold text-[var(--danger)]"
            >
              {ownerError}
            </p>
          )}
          {ownerSaved && (
            <p
              role="status"
              className="rounded-xl bg-[var(--brand-green-soft)] px-3 py-2 text-xs font-semibold text-[var(--brand-green)]"
            >
              {ownerSaved}
            </p>
          )}

          <button
            type="submit"
            disabled={ownerSaving}
            className="press-feedback w-full min-h-11 rounded-xl bg-[var(--accent-coffee)] px-4 py-2.5 text-sm font-bold text-white hover:bg-[var(--accent-coffee-dark)] disabled:opacity-50"
          >
            {ownerSaving ? 'Menyimpan...' : 'Simpan Akun Owner'}
          </button>
        </form>
      )}

      {/* Lokasi GPS Nara Coffe */}
      <form
        onSubmit={handleSaveShopForm}
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4"
      >
        <div>
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            Titik GPS & Radius {shopConfig.shopName}
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
            Berdiri di dalam kedai lalu ketuk tombol di bawah untuk mengunci koordinat GPS.
          </p>
        </div>

        <button
          type="button"
          onClick={handleUseCurrentGps}
          disabled={gpsLoading}
          className="press-feedback w-full min-h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--brand-green)] px-4 py-3 text-sm font-bold text-white hover:bg-[var(--brand-green-dark)] disabled:opacity-50"
        >
          <IconPin className="w-4 h-4" />
          {gpsLoading ? 'Membaca GPS...' : 'Pakai Lokasi Saya Sekarang'}
        </button>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="shop-lat" className="block text-xs font-semibold text-[var(--ink-primary)]">
              Latitude
            </label>
            <input
              id="shop-lat"
              type="text"
              inputMode="decimal"
              value={latInput}
              onChange={(e) => setLatInput(e.target.value)}
              placeholder="-6.200000"
              className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="shop-lng" className="block text-xs font-semibold text-[var(--ink-primary)]">
              Longitude
            </label>
            <input
              id="shop-lng"
              type="text"
              inputMode="decimal"
              value={lngInput}
              onChange={(e) => setLngInput(e.target.value)}
              placeholder="106.816666"
              className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="shop-radius" className="block text-xs font-semibold text-[var(--ink-primary)]">
              Radius Maksimal (m)
            </label>
            <input
              id="shop-radius"
              type="number"
              min="10"
              max="500"
              value={radius}
              onChange={(e) => setRadius(e.target.value)}
              className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="shop-tol" className="block text-xs font-semibold text-[var(--ink-primary)]">
              Toleransi Telat (mnt)
            </label>
            <input
              id="shop-tol"
              type="number"
              min="0"
              max="60"
              value={tolerance}
              onChange={(e) => setTolerance(e.target.value)}
              className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
            />
          </div>
        </div>

        {gpsError && (
          <p role="alert" className="rounded-xl bg-[var(--danger-bg)] px-3 py-2 text-xs font-semibold text-[var(--danger)]">
            {gpsError}
          </p>
        )}
        {gpsMessage && (
          <p role="status" className="rounded-xl bg-[var(--brand-green-soft)] px-3 py-2 text-xs font-semibold text-[var(--brand-green)]">
            {gpsMessage}
          </p>
        )}

        <button
          type="submit"
          className="press-feedback w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-4 py-2.5 text-sm font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
        >
          Simpan Pengaturan Lokasi
        </button>
      </form>

      {/* Tarif Gaji Default Global */}
      <form
        onSubmit={handleSaveRates}
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4"
      >
        <div>
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            Tarif Gaji Default {shopConfig.shopName}
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
            Otomatis terisi saat menambah karyawan baru. Tarif per karyawan tetap bisa diubah di tab Karyawan.
          </p>
        </div>

        <div className="space-y-1">
          <label htmlFor="def-base" className="block text-xs font-semibold text-[var(--ink-primary)]">
            Gaji Pokok Default (per bulan)
          </label>
          <CurrencyInput
            id="def-base"
            value={defBase}
            onChange={(val) => setDefBase(val)}
            placeholder="2.000.000"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="def-trans" className="block text-xs font-semibold text-[var(--ink-primary)]">
              Transport (per hari)
            </label>
            <CurrencyInput
              id="def-trans"
              value={defTrans}
              onChange={(val) => setDefTrans(val)}
              placeholder="10.000"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="def-ot" className="block text-xs font-semibold text-[var(--ink-primary)]">
              Lembur (per jam)
            </label>
            <CurrencyInput
              id="def-ot"
              value={defOt}
              onChange={(val) => setDefOt(val)}
              placeholder="8.000"
            />
          </div>
        </div>

        {rateSaved && (
          <p role="status" className="inline-flex w-full items-center gap-2 rounded-xl bg-[var(--brand-green-soft)] px-3 py-2 text-xs font-semibold text-[var(--brand-green)]">
            <IconCheck className="w-4 h-4" />
            {rateSaved}
          </p>
        )}

        <button
          type="submit"
          className="press-feedback w-full min-h-12 rounded-xl bg-[var(--accent-coffee)] px-4 py-3 text-sm font-bold text-white hover:bg-[var(--accent-coffee-dark)]"
        >
          Simpan Tarif Default
        </button>
      </form>

      {/* Notifikasi Otomatis ke HP Owner */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            Notifikasi Otomatis ke Owner
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
            Terima info langsung saat karyawan absen masuk, pulang, atau mengajukan izin.
          </p>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--bg-cream)] p-3">
          <div>
            <p className="text-xs font-bold text-[var(--ink-primary)]">
              Notifikasi Browser / HP
            </p>
            <p className="text-[11px] text-[var(--ink-secondary)]">
              {isBrowserNotificationSupported()
                ? 'Muncul otomatis saat aplikasi Owner dibuka'
                : 'Tidak didukung browser ini'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleToggleBrowserNotif}
            aria-pressed={enableBrowserNotif}
            className={`press-feedback min-h-11 shrink-0 rounded-xl px-4 py-2 text-xs font-bold ${
              enableBrowserNotif
                ? 'bg-[var(--brand-green)] text-white'
                : 'border border-[var(--border-control)] bg-[var(--surface-white)] text-[var(--ink-primary)]'
            }`}
          >
            {enableBrowserNotif ? 'Aktif' : 'Aktifkan'}
          </button>
        </div>

        {notifStatus && (
          <p role="status" className="rounded-xl bg-[var(--brand-green-soft)] px-3 py-2 text-xs font-semibold text-[var(--brand-green)]">
            {notifStatus}
          </p>
        )}

        <button
          type="button"
          onClick={handleTestNotif}
          disabled={notifTesting}
          className="press-feedback w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 py-2.5 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)] disabled:opacity-50"
        >
          {notifTesting ? 'Mengirim...' : 'Tes Notifikasi HP'}
        </button>

        <p className="text-[11px] text-[var(--ink-secondary)]">
          Pengaturan lanjutan (Telegram, Webhook, Retensi Foto, Backup, dan Reset Data) dikelola melalui Konsol Superadmin versi desktop.
        </p>
      </section>
    </div>
  );
}

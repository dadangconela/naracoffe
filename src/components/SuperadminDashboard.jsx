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
import { formatMonthID, formatRupiah, getMonthKey } from '../utils/payroll';
import {
  computeDisciplineReport,
  computeLast7DaysTrend,
  computeMonthlyPayrollBurn,
} from '../utils/analytics';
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
import {
  dbAdminDeletePushSubscription,
  dbCleanupOldPhotos,
  dbFetchSuperadminMeta,
  dbResetOperationalData,
  dbRevokeSession,
  dbSendWebPush,
  fetchAllFromSupabase,
} from '../services/db';
import CurrencyInput from './CurrencyInput';
import ManualAttendanceModal from './ManualAttendanceModal';
import OwnerPayrollView from './OwnerPayrollView';
import OwnerStaffView from './OwnerStaffView';
import {
  IconClose,
  IconEdit,
  IconRefresh,
  IconSettings,
  IconTeam,
  IconWallet,
} from './Icons';

const NAV_GROUPS = [
  {
    heading: 'Operasional & Analisis',
    items: [
      { id: 'overview', label: 'Ringkasan & Analisis' },
      { id: 'operations', label: 'Rekap & Persetujuan' },
      { id: 'payroll', label: 'Gaji & Slip' },
    ],
  },
  {
    heading: 'Sistem & Keamanan',
    items: [
      { id: 'accounts', label: 'Akun & Sesi' },
      { id: 'notifications', label: 'Notifikasi & Push' },
      { id: 'backup', label: 'Backup & Storage' },
      { id: 'audit', label: 'Audit Log' },
    ],
  },
];

function formatDateTimeID(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  return `${d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })} ${d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })}`;
}

export default function SuperadminDashboard({
  activeUser,
  state,
  toast,
  onShowToast,
  onSyncAll,
  onLogout,
  onSaveShopConfig,
  onAddEmployee,
  onUpdateEmployee,
  onToggleEmployeeActive,
  onDeleteEmployee,
  onUpdateLeaveStatus,
  onUpdateKasbonStatus,
  onManualAttendance,
  onDeleteAttendance,
  onSaveAdjustment,
  onPublishPayslip,
}) {
  const [section, setSection] = useState('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Metadata khusus Superadmin (stats, sessions, pushDevices, auditLogs)
  const [meta, setMeta] = useState(null);
  const [metaLoading, setMetaLoading] = useState(false);
  const [metaError, setMetaError] = useState('');

  // Rekap & Persetujuan state
  const [recapMonth, setRecapMonth] = useState(() => getMonthKey());
  const [recapEmpId, setRecapEmpId] = useState('all');
  const [recapTab, setRecapTab] = useState('attendance');
  const [manualTarget, setManualTarget] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [editingKasbonId, setEditingKasbonId] = useState(null);
  const [kasbonAdjustAmount, setKasbonAdjustAmount] = useState('');
  const [kasbonOwnerNote, setKasbonOwnerNote] = useState('');
  const [kasbonAdjustError, setKasbonAdjustError] = useState('');

  // Pengaturan Akun Admin (Owner & Superadmin)
  const [editingAdminId, setEditingAdminId] = useState(null);
  const [adminName, setAdminName] = useState('');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminFormStatus, setAdminFormStatus] = useState('');

  // Notifikasi & Integrasi state
  const [tgToken, setTgToken] = useState(state.shopConfig.telegramBotToken || '');
  const [tgChatId, setTgChatId] = useState(state.shopConfig.telegramChatId || '');
  const [webhookUrl, setWebhookUrl] = useState(state.shopConfig.notifyWebhookUrl || '');
  const [enableBrowserNotif, setEnableBrowserNotif] = useState(
    Boolean(state.shopConfig.enableBrowserNotif)
  );
  const [notifStatus, setNotifStatus] = useState('');
  const [notifTesting, setNotifTesting] = useState(false);

  // Backup, Storage & Reset state
  const [cleanupDays, setCleanupDays] = useState(90);
  const [cleaningPhotos, setCleaningPhotos] = useState(false);
  const [cleanupStatus, setCleanupStatus] = useState('');
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);

  // Audit Log filter
  const [auditFilter, setAuditFilter] = useState('ALL');

  const loadMeta = async () => {
    setMetaLoading(true);
    setMetaError('');
    try {
      const res = await dbFetchSuperadminMeta();
      if (res) setMeta(res);
    } catch (err) {
      setMetaError(err?.message || 'Gagal memuat metadata sistem.');
    } finally {
      setMetaLoading(false);
    }
  };

  useEffect(() => {
    loadMeta();
  }, []);

  useEffect(() => {
    setTgToken(state.shopConfig.telegramBotToken || '');
    setTgChatId(state.shopConfig.telegramChatId || '');
    setWebhookUrl(state.shopConfig.notifyWebhookUrl || '');
    setEnableBrowserNotif(Boolean(state.shopConfig.enableBrowserNotif));
  }, [state.shopConfig]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setPhotoPreview(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const todayKey = getTodayKey();
  const currentMonthKey = getMonthKey();
  const allEmployees = state.users.filter((u) => u.role === 'employee');
  const adminAccounts = state.users.filter((u) => u.role === 'owner' || u.role === 'superadmin');
  const pendingKasbons = (state.kasbonRequests || []).filter((k) => k.status === 'Menunggu');
  const pendingLeaves = state.leaveRequests.filter((l) => l.status === 'Menunggu');
  const totalPending = pendingKasbons.length + pendingLeaves.length;

  const payrollBurn = computeMonthlyPayrollBurn(
    state.users,
    state.records,
    state.payrollAdjustments,
    state.kasbonRequests || [],
    currentMonthKey
  );
  const trend7Days = computeLast7DaysTrend(state.users, state.records);
  const disciplineList = computeDisciplineReport(state.users, state.records, currentMonthKey);

  const handleDownloadBackupJson = async () => {
    try {
      const fullData = (await fetchAllFromSupabase({ monthsBack: 0 })) || state;
      const payload = {
        exportedAt: new Date().toISOString(),
        exportedBy: activeUser.username,
        shopConfig: fullData.shopConfig,
        users: fullData.users,
        records: fullData.records,
        leaveRequests: fullData.leaveRequests,
        kasbonRequests: fullData.kasbonRequests,
        payrollAdjustments: fullData.payrollAdjustments,
        payslips: fullData.payslips,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup-nara-coffe-${todayKey}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onShowToast('File backup JSON penuh berhasil diunduh.');
    } catch (err) {
      onShowToast(err?.message || 'Gagal mengunduh backup JSON.');
    }
  };

  const handleRefreshAll = async () => {
    await Promise.all([onSyncAll({ silent: true }), loadMeta()]);
    onShowToast('Data sistem diperbarui.');
  };

  const handleSaveAdminForm = async (e) => {
    e.preventDefault();
    if (!editingAdminId) return;
    const target = adminAccounts.find((u) => u.id === editingAdminId);
    if (!target) return;

    const cleanName = adminName.trim();
    const cleanUsername = adminUsername.trim().toLowerCase().replace(/\s+/g, '');
    const cleanPw = adminPassword.trim();
    if (!cleanName || !cleanUsername) {
      setAdminFormStatus('Nama dan username wajib diisi.');
      return;
    }
    if (cleanPw && cleanPw.length < 6) {
      setAdminFormStatus('Password baru minimal 6 karakter.');
      return;
    }

    await onUpdateEmployee(target.id, {
      name: cleanName,
      username: cleanUsername,
      password: cleanPw,
      role: target.role,
      isActive: true,
    });
    setEditingAdminId(null);
    setAdminPassword('');
    setAdminFormStatus('');
    loadMeta();
  };

  const handleTogglePush = async () => {
    if (enableBrowserNotif) {
      await unsubscribeDeviceFromWebPush();
      setEnableBrowserNotif(false);
      await onSaveShopConfig({ ...state.shopConfig, enableBrowserNotif: false });
      setNotifStatus('Web Push pada perangkat ini dimatikan.');
      loadMeta();
      return;
    }
    if (isWebPushConfigured()) {
      const res = await subscribeDeviceToWebPush();
      if (res.ok) {
        setEnableBrowserNotif(true);
        await onSaveShopConfig({ ...state.shopConfig, enableBrowserNotif: true });
        setNotifStatus('Web Push PWA aktif untuk perangkat ini.');
        loadMeta();
        return;
      }
    }
    const perm = await requestBrowserNotificationPermission();
    if (perm === 'granted') {
      setEnableBrowserNotif(true);
      await onSaveShopConfig({ ...state.shopConfig, enableBrowserNotif: true });
      setNotifStatus('Notifikasi browser diaktifkan.');
    } else {
      setNotifStatus('Izin notifikasi ditolak atau belum didukung browser.');
    }
  };

  const handleSaveIntegrations = async (e) => {
    e.preventDefault();
    await onSaveShopConfig({
      ...state.shopConfig,
      enableBrowserNotif,
      telegramBotToken: tgToken.trim(),
      telegramChatId: tgChatId.trim(),
      notifyWebhookUrl: webhookUrl.trim(),
    });
    setNotifStatus('Pengaturan Telegram & Webhook tersimpan.');
    loadMeta();
  };

  const handleTestIntegrations = async () => {
    setNotifTesting(true);
    setNotifStatus('');
    const channels = await dispatchOwnerNotification(
      {
        ...state.shopConfig,
        enableBrowserNotif,
        telegramBotToken: tgToken.trim(),
        telegramChatId: tgChatId.trim(),
        notifyWebhookUrl: webhookUrl.trim(),
      },
      {
        title: `${state.shopConfig.shopName} | Tes Superadmin`,
        message: 'Tes koneksi notifikasi dari Konsol Superadmin Nara Coffe.',
      }
    );
    const pushRes = await dbSendWebPush({
      target: 'self',
      title: `${state.shopConfig.shopName} | Tes Web Push`,
      body: 'Web Push dari Konsol Superadmin berhasil terkirim.',
      tag: 'superadmin-test',
      url: '/',
    });
    if (pushRes?.sent > 0) channels.push(`web-push (${pushRes.sent})`);
    setNotifTesting(false);
    const errNote = pushRes?.error ? ` | Web Push: ${pushRes.error}` : '';
    setNotifStatus(
      channels.length > 0
        ? `Tes terkirim via: ${channels.join(', ')}.${errNote}`
        : `Belum ada kanal aktif.${errNote}`
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#231A14] text-[#F7F3EC]">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/logo.png"
            alt="Logo Nara Coffe"
            width="40"
            height="40"
            className="h-10 w-10 shrink-0 rounded-full border-2 border-white/80 bg-white object-contain p-0.5"
          />
          <div className="min-w-0">
            <p className="font-display text-base font-bold leading-tight truncate">
              {state.shopConfig.shopName}
            </p>
            <p className="text-[11px] text-[#D7F5DF] font-semibold">
              Konsol Superadmin
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Tutup menu navigasi"
          className="lg:hidden press-feedback flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 text-white hover:bg-white/10"
        >
          <IconClose className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Menu Superadmin" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.heading} className="space-y-1">
            <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-white/55">
              {group.heading}
            </p>
            {group.items.map((item) => {
              const isActive = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    setSection(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`press-feedback w-full min-h-11 flex items-center justify-between rounded-xl px-3.5 py-2 text-left text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-[var(--brand-green)] text-white'
                      : 'text-[#EFE9DF] hover:bg-white/10'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'operations' && totalPending > 0 && (
                    <span className="rounded-lg bg-[var(--accent-coffee)] px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
                      {totalPending}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-4 space-y-2.5">
        <div className="rounded-xl bg-white/5 px-3 py-2.5">
          <p className="text-xs font-bold text-white truncate">{activeUser.name}</p>
          <p className="text-[11px] text-white/65 truncate">@{activeUser.username} | Superadmin</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="press-feedback w-full min-h-11 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20"
        >
          Keluar dari Konsol
        </button>
      </div>
    </div>
  );

  // Filter data untuk tab Rekap & Persetujuan
  const matchesEmp = (uid) => recapEmpId === 'all' || uid === recapEmpId;
  const filteredAttendance = state.records
    .filter(
      (r) =>
        (!recapMonth || String(r.dateKey || '').startsWith(recapMonth)) &&
        matchesEmp(r.userId)
    )
    .sort((a, b) => String(b.dateKey).localeCompare(String(a.dateKey)));
  const filteredKasbons = (state.kasbonRequests || [])
    .filter((k) => (!recapMonth || k.monthKey === recapMonth) && matchesEmp(k.userId))
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const filteredLeaves = state.leaveRequests
    .filter(
      (l) =>
        (!recapMonth || String(l.dateKey || '').startsWith(recapMonth)) &&
        matchesEmp(l.userId)
    )
    .sort((a, b) => String(b.dateKey).localeCompare(String(a.dateKey)));

  const auditLogs = meta?.auditLogs || [];
  const filteredAuditLogs =
    auditFilter === 'ALL'
      ? auditLogs
      : auditLogs.filter((a) => a.action === auditFilter);

  const activeNavLabel =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === section)?.label ||
    'Ringkasan & Analisis';

  return (
    <div className="min-h-[100dvh] flex bg-[var(--bg-cream)] text-[var(--ink-primary)]">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 sticky top-0 h-[100dvh]">
        {sidebarContent}
      </aside>

      {/* Drawer Mobile/Tablet */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden bg-[#231A14]/60"
          role="dialog"
          aria-modal="true"
          aria-label="Menu Superadmin"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="w-72 max-w-[85vw] h-full shadow-2xl">{sidebarContent}</div>
        </div>
      )}

      {/* Main Desktop Canvas */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--surface-white)]/95 backdrop-blur-sm px-4 lg:px-8 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-3.5 py-2 text-xs font-bold text-[var(--ink-primary)]"
            >
              Menu
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-xl lg:text-2xl font-bold text-[var(--ink-primary)] truncate">
                {activeNavLabel}
              </h1>
              <p className="text-xs text-[var(--ink-secondary)] truncate">
                {formatLongDateID(new Date())} | {state.shopConfig.shopName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={metaLoading}
            className="press-feedback min-h-11 inline-flex items-center gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-4 py-2 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)] disabled:opacity-50 shrink-0"
          >
            <IconRefresh className="w-4 h-4" />
            {metaLoading ? 'Memuat...' : 'Segarkan'}
          </button>
        </header>

        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-6 right-6 z-40 max-w-sm rounded-xl bg-[var(--ink-primary)] px-4 py-3 text-xs font-semibold text-white shadow-xl"
          >
            {toast}
          </div>
        )}

        <main className="flex-1 p-4 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {metaError && (
            <div
              role="alert"
              className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger-bg)] px-4 py-3 text-xs font-semibold text-[var(--danger)]"
            >
              {metaError}
            </div>
          )}

          {/* 1. RINGKASAN & ANALISIS */}
          {section === 'overview' && (
            <div className="space-y-6">
              {/* Baris KPI Utama */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 tabular-nums">
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5">
                  <p className="text-xs font-semibold text-[var(--ink-secondary)]">
                    Estimasi Biaya Gaji ({formatMonthID(currentMonthKey)})
                  </p>
                  <p className="text-2xl font-bold text-[var(--brand-green)] mt-1">
                    {formatRupiah(payrollBurn.totalNet)}
                  </p>
                  <p className="text-[11px] text-[var(--ink-secondary)] mt-1">
                    Lembur: {formatRupiah(payrollBurn.totalOvertime)} ({payrollBurn.overtimeSharePct}%)
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5">
                  <p className="text-xs font-semibold text-[var(--ink-secondary)]">
                    Karyawan & Pengajuan Pending
                  </p>
                  <p className="text-2xl font-bold text-[var(--ink-primary)] mt-1">
                    {allEmployees.filter((e) => e.isActive !== false).length} Aktif
                  </p>
                  <p className="text-[11px] text-[var(--accent-coffee)] font-semibold mt-1">
                    {pendingKasbons.length} kasbon, {pendingLeaves.length} izin menunggu
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5">
                  <p className="text-xs font-semibold text-[var(--ink-secondary)]">
                    Sesi Aktif & Perangkat Push
                  </p>
                  <p className="text-2xl font-bold text-[var(--ink-primary)] mt-1">
                    {meta?.stats?.activeSessionsCount ?? '-'} Sesi
                  </p>
                  <p className="text-[11px] text-[var(--ink-secondary)] mt-1">
                    {meta?.stats?.pushDevicesCount ?? '-'} perangkat terdaftar Web Push
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5">
                  <p className="text-xs font-semibold text-[var(--ink-secondary)]">
                    Kesehatan Database & Foto
                  </p>
                  <p className="text-2xl font-bold text-[var(--ink-primary)] mt-1">
                    {meta?.stats?.photosCount ?? '-'} Foto
                  </p>
                  <p className="text-[11px] text-[var(--ink-secondary)] mt-1">
                    {meta?.stats?.attendanceCount ?? state.records.length} absen, {meta?.stats?.leavesCount ?? state.leaveRequests.length} izin, {meta?.stats?.kasbonsCount ?? (state.kasbonRequests || []).length} kasbon, {meta?.stats?.payslipsCount ?? state.payslips.length} slip
                  </p>
                </div>
              </div>

              {/* Grafik 7 Hari + Rapor Kedisiplinan (2 Kolom Desktop) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                        Tren Kehadiran 7 Hari Terakhir
                      </h2>
                      <p className="text-xs text-[var(--ink-secondary)]">
                        Hijau = tepat waktu, merah = terlambat
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSection('operations')}
                      className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-3 py-2 text-xs font-bold text-[var(--ink-primary)]"
                    >
                      Buka Rekap
                    </button>
                  </div>
                  <div className="grid grid-cols-7 gap-2 pt-2">
                    {trend7Days.map((day) => {
                      const onTimePct = Math.round((day.onTime / day.activeCount) * 100);
                      const latePct = Math.round((day.late / day.activeCount) * 100);
                      return (
                        <div key={day.dateKey} className="flex flex-col items-center gap-1.5">
                          <span className="text-xs font-bold tabular-nums text-[var(--ink-primary)]">
                            {day.total}/{day.activeCount}
                          </span>
                          <div className="flex h-28 w-7 flex-col-reverse overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-tint)]">
                            {day.onTime > 0 && (
                              <div style={{ height: `${onTimePct}%` }} className="w-full bg-[var(--brand-green)]" />
                            )}
                            {day.late > 0 && (
                              <div style={{ height: `${latePct}%` }} className="w-full bg-[var(--danger)]" />
                            )}
                          </div>
                          <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                            {day.shortDay}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                        Rapor Kedisiplinan ({formatMonthID(currentMonthKey)})
                      </h2>
                      <p className="text-xs text-[var(--ink-secondary)]">
                        Ringkasan ketepatan waktu & keterlambatan per karyawan
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSection('payroll')}
                      className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green-soft)] px-3 py-2 text-xs font-bold text-[var(--brand-green)]"
                    >
                      Kelola Gaji
                    </button>
                  </div>
                  {disciplineList.length === 0 ? (
                    <p className="text-xs text-[var(--ink-secondary)] py-6 text-center">
                      Belum ada data karyawan aktif.
                    </p>
                  ) : (
                    <ul className="space-y-2.5">
                      {disciplineList.map((item) => (
                        <li
                          key={item.emp.id}
                          className="rounded-xl bg-[var(--bg-cream)] p-3 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-[var(--ink-primary)]">
                              {item.emp.name}
                            </span>
                            <span className="font-bold tabular-nums text-[var(--brand-green)]">
                              {item.onTimeRate !== null
                                ? `${item.onTimeRate}% Tepat Waktu`
                                : 'Belum ada absen'}
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-white)] border border-[var(--border-subtle)]">
                            <div
                              style={{ width: `${item.onTimeRate ?? 0}%` }}
                              className="h-full bg-[var(--brand-green)]"
                            />
                          </div>
                          <p className="text-[11px] text-[var(--ink-secondary)] tabular-nums">
                            {item.totalDays} hari hadir | {item.lateDays} kali telat ({item.totalLateMinutes} mnt total)
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* 2. REKAP & PERSETUJUAN */}
          {section === 'operations' && (
            <div className="space-y-6">
              {/* Persetujuan Kasbon & Izin Tertunda */}
              {(pendingKasbons.length > 0 || pendingLeaves.length > 0) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {pendingKasbons.length > 0 && (
                    <section className="rounded-2xl border border-[var(--accent-coffee)]/40 bg-[var(--surface-white)] p-5 space-y-3">
                      <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                        Pengajuan Kasbon Menunggu ({pendingKasbons.length})
                      </h2>
                      <ul className="space-y-3">
                        {pendingKasbons.map((k) => {
                          const emp = state.users.find((u) => u.id === k.userId);
                          const isAdj = editingKasbonId === k.id;
                          return (
                            <li
                              key={k.id}
                              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] p-3.5 space-y-2.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="text-sm font-bold text-[var(--ink-primary)]">
                                    {emp?.name || 'Karyawan'}
                                  </p>
                                  <p className="text-xs text-[var(--ink-secondary)]">
                                    {formatMonthID(k.monthKey)} | {k.reason}
                                  </p>
                                </div>
                                <span className="font-display text-base font-bold text-[var(--accent-coffee)] tabular-nums">
                                  {formatRupiah(k.amount)}
                                </span>
                              </div>
                              {isAdj ? (
                                <div className="space-y-2 rounded-xl bg-[var(--surface-white)] p-3 border border-[var(--border-subtle)]">
                                  <CurrencyInput
                                    id={`sa-k-${k.id}`}
                                    value={kasbonAdjustAmount}
                                    onChange={(v) => {
                                      setKasbonAdjustAmount(v);
                                      setKasbonAdjustError('');
                                    }}
                                    placeholder="Nominal disetujui"
                                    className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm tabular-nums"
                                  />
                                  <input
                                    type="text"
                                    value={kasbonOwnerNote}
                                    onChange={(e) => setKasbonOwnerNote(e.target.value)}
                                    placeholder="Catatan (opsional)"
                                    className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-xs"
                                  />
                                  {kasbonAdjustError && (
                                    <p role="alert" className="text-xs font-semibold text-[var(--danger)]">
                                      {kasbonAdjustError}
                                    </p>
                                  )}
                                  <div className="grid grid-cols-2 gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setEditingKasbonId(null)}
                                      className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-xs font-bold"
                                    >
                                      Batal
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const num = Number(kasbonAdjustAmount || 0);
                                        if (num <= 0) {
                                          setKasbonAdjustError('Nominal harus lebih dari Rp 0.');
                                          return;
                                        }
                                        await onUpdateKasbonStatus(k.id, 'Disetujui', {
                                          approvedAmount: num,
                                          ownerNote: kasbonOwnerNote.trim(),
                                        });
                                        setEditingKasbonId(null);
                                        loadMeta();
                                      }}
                                      className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-3 text-xs font-bold text-white"
                                    >
                                      Setujui Nominal Ini
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await onUpdateKasbonStatus(k.id, 'Ditolak');
                                      loadMeta();
                                    }}
                                    className="press-feedback min-h-11 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3.5 text-xs font-bold text-[var(--danger)]"
                                  >
                                    Tolak
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await onUpdateKasbonStatus(k.id, 'Disetujui', {
                                        approvedAmount: k.amount,
                                      });
                                      loadMeta();
                                    }}
                                    className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-3.5 text-xs font-bold text-white"
                                  >
                                    Setujui Penuh
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingKasbonId(k.id);
                                      setKasbonAdjustAmount(String(k.amount || ''));
                                      setKasbonOwnerNote('');
                                    }}
                                    className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3.5 text-xs font-bold text-[var(--ink-primary)]"
                                  >
                                    Ubah Nominal
                                  </button>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  )}

                  {pendingLeaves.length > 0 && (
                    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-3">
                      <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                        Pengajuan Izin / Sakit Menunggu ({pendingLeaves.length})
                      </h2>
                      <ul className="space-y-3">
                        {pendingLeaves.map((req) => {
                          const emp = state.users.find((u) => u.id === req.userId);
                          return (
                            <li
                              key={req.id}
                              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] p-3.5 space-y-2.5"
                            >
                              <div>
                                <p className="text-sm font-bold text-[var(--ink-primary)]">
                                  {emp?.name || 'Karyawan'} | {req.type}
                                </p>
                                <p className="text-xs text-[var(--ink-secondary)]">
                                  {formatDateID(req.dateKey)} | {req.reason}
                                </p>
                              </div>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onUpdateLeaveStatus(req.id, 'Ditolak');
                                    loadMeta();
                                  }}
                                  className="press-feedback min-h-11 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-4 text-xs font-bold text-[var(--danger)]"
                                >
                                  Tolak
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onUpdateLeaveStatus(req.id, 'Disetujui');
                                    loadMeta();
                                  }}
                                  className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-4 text-xs font-bold text-white"
                                >
                                  Setujui
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  )}
                </div>
              )}

              {/* Filter & Tabel Rekap */}
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="space-y-1">
                      <label htmlFor="sa-recap-month" className="block text-xs font-semibold text-[var(--ink-secondary)]">
                        Bulan
                      </label>
                      <input
                        id="sa-recap-month"
                        type="month"
                        value={recapMonth}
                        onChange={(e) => setRecapMonth(e.target.value)}
                        className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-xs font-semibold tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="sa-recap-emp" className="block text-xs font-semibold text-[var(--ink-secondary)]">
                        Karyawan
                      </label>
                      <select
                        id="sa-recap-emp"
                        value={recapEmpId}
                        onChange={(e) => setRecapEmpId(e.target.value)}
                        className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-xs font-semibold"
                      >
                        <option value="all">Semua Karyawan</option>
                        {allEmployees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex gap-1.5 rounded-xl bg-[var(--bg-cream)] p-1 border border-[var(--border-subtle)]">
                      {[
                        ['attendance', `Kehadiran (${filteredAttendance.length})`],
                        ['kasbon', `Kasbon (${filteredKasbons.length})`],
                        ['leave', `Izin (${filteredLeaves.length})`],
                      ].map(([id, lbl]) => (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={recapTab === id}
                          onClick={() => setRecapTab(id)}
                          className={`press-feedback min-h-11 rounded-lg px-3.5 text-xs font-bold ${
                            recapTab === id
                              ? 'bg-[var(--brand-green)] text-white'
                              : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  {recapTab === 'attendance' && (
                    <button
                      type="button"
                      disabled={filteredAttendance.length === 0}
                      onClick={() => exportRecapCSV(state.users, filteredAttendance)}
                      className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-4 text-xs font-bold text-[var(--ink-primary)] disabled:opacity-45"
                    >
                      Export CSV
                    </button>
                  )}
                </div>

                {recapTab === 'attendance' && (
                  <div className="overflow-x-auto">
                    {filteredAttendance.length === 0 ? (
                      <p className="py-8 text-center text-xs text-[var(--ink-secondary)]">
                        Belum ada data kehadiran pada filter ini.
                      </p>
                    ) : (
                      <table className="w-full text-left text-xs border-collapse tabular-nums">
                        <thead>
                          <tr className="border-b border-[var(--border-subtle)] text-[var(--ink-secondary)]">
                            <th className="py-2.5 pr-3">Tanggal</th>
                            <th className="py-2.5 pr-3">Karyawan</th>
                            <th className="py-2.5 pr-3">Masuk</th>
                            <th className="py-2.5 pr-3">Pulang</th>
                            <th className="py-2.5 pr-3">Durasi</th>
                            <th className="py-2.5 pr-3">Status</th>
                            <th className="py-2.5 pr-3">Foto</th>
                            <th className="py-2.5 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]/70">
                          {filteredAttendance.map((rec) => {
                            const emp = state.users.find((u) => u.id === rec.userId);
                            const dur = calculateDurationMinutes(rec.clockInAt, rec.clockOutAt);
                            return (
                              <tr key={rec.id} className="hover:bg-[var(--bg-cream)]/60">
                                <td className="py-3 pr-3 font-medium">{formatDateID(rec.dateKey)}</td>
                                <td className="py-3 pr-3 font-bold">{emp?.name || rec.userId}</td>
                                <td className="py-3 pr-3">{formatTimeID(rec.clockInAt)}</td>
                                <td className="py-3 pr-3">{formatTimeID(rec.clockOutAt)}</td>
                                <td className="py-3 pr-3">{dur !== null ? formatDuration(dur) : '-'}</td>
                                <td className="py-3 pr-3">
                                  <span
                                    className={`inline-block rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                                      rec.lateMinutes > 0
                                        ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
                                        : 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                                    }`}
                                  >
                                    {rec.lateMinutes > 0 ? `Telat ${rec.lateMinutes} mnt` : 'Tepat Waktu'}
                                  </span>
                                </td>
                                <td className="py-3 pr-3">
                                  <div className="flex items-center gap-1.5">
                                    {rec.clockInPhoto && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPhotoPreview({
                                            url: rec.clockInPhoto,
                                            title: `${emp?.name || ''} - Masuk (${rec.dateKey})`,
                                          })
                                        }
                                        className="press-feedback h-11 w-11 overflow-hidden rounded-xl border border-[var(--border-subtle)]"
                                        aria-label="Foto masuk"
                                      >
                                        <img src={rec.clockInPhoto} alt="Masuk" width="44" height="44" className="h-full w-full object-cover" />
                                      </button>
                                    )}
                                    {rec.clockOutPhoto && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPhotoPreview({
                                            url: rec.clockOutPhoto,
                                            title: `${emp?.name || ''} - Pulang (${rec.dateKey})`,
                                          })
                                        }
                                        className="press-feedback h-11 w-11 overflow-hidden rounded-xl border border-[var(--border-subtle)]"
                                        aria-label="Foto pulang"
                                      >
                                        <img src={rec.clockOutPhoto} alt="Pulang" width="44" height="44" className="h-full w-full object-cover" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 text-right">
                                  {emp && (
                                    <button
                                      type="button"
                                      onClick={() => setManualTarget({ emp, dateKey: rec.dateKey, rec })}
                                      className="press-feedback min-h-11 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-xs font-bold"
                                    >
                                      <IconEdit className="w-3.5 h-3.5" />
                                      Koreksi
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}

                {recapTab === 'kasbon' && (
                  <div className="overflow-x-auto">
                    {filteredKasbons.length === 0 ? (
                      <p className="py-8 text-center text-xs text-[var(--ink-secondary)]">
                        Belum ada data kasbon pada filter ini.
                      </p>
                    ) : (
                      <table className="w-full text-left text-xs border-collapse tabular-nums">
                        <thead>
                          <tr className="border-b border-[var(--border-subtle)] text-[var(--ink-secondary)]">
                            <th className="py-2.5 pr-3">Karyawan</th>
                            <th className="py-2.5 pr-3">Bulan Potong</th>
                            <th className="py-2.5 pr-3">Diajukan</th>
                            <th className="py-2.5 pr-3">Disetujui</th>
                            <th className="py-2.5 pr-3">Alasan & Catatan</th>
                            <th className="py-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]/70">
                          {filteredKasbons.map((k) => {
                            const emp = state.users.find((u) => u.id === k.userId);
                            return (
                              <tr key={k.id} className="hover:bg-[var(--bg-cream)]/60">
                                <td className="py-3 pr-3 font-bold">{emp?.name || k.userId}</td>
                                <td className="py-3 pr-3">{formatMonthID(k.monthKey)}</td>
                                <td className="py-3 pr-3">{formatRupiah(k.amount)}</td>
                                <td className="py-3 pr-3 font-bold text-[var(--accent-coffee)]">
                                  {k.status === 'Disetujui'
                                    ? formatRupiah(k.approvedAmount ?? k.amount)
                                    : '-'}
                                </td>
                                <td className="py-3 pr-3">
                                  <p>{k.reason}</p>
                                  {k.ownerNote && (
                                    <p className="text-[11px] text-[var(--ink-secondary)]">
                                      Catatan: {k.ownerNote}
                                    </p>
                                  )}
                                </td>
                                <td className="py-3 font-bold">{k.status}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}

                {recapTab === 'leave' && (
                  <div className="overflow-x-auto">
                    {filteredLeaves.length === 0 ? (
                      <p className="py-8 text-center text-xs text-[var(--ink-secondary)]">
                        Belum ada data izin/sakit pada filter ini.
                      </p>
                    ) : (
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-[var(--border-subtle)] text-[var(--ink-secondary)]">
                            <th className="py-2.5 pr-3">Tanggal</th>
                            <th className="py-2.5 pr-3">Karyawan</th>
                            <th className="py-2.5 pr-3">Jenis</th>
                            <th className="py-2.5 pr-3">Alasan</th>
                            <th className="py-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]/70">
                          {filteredLeaves.map((l) => {
                            const emp = state.users.find((u) => u.id === l.userId);
                            return (
                              <tr key={l.id} className="hover:bg-[var(--bg-cream)]/60">
                                <td className="py-3 pr-3">{formatDateID(l.dateKey)}</td>
                                <td className="py-3 pr-3 font-bold">{emp?.name || l.userId}</td>
                                <td className="py-3 pr-3">{l.type}</td>
                                <td className="py-3 pr-3">{l.reason}</td>
                                <td className="py-3 font-bold">{l.status}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 3. GAJI & SLIP */}
          {section === 'payroll' && (
            <div className="max-w-3xl">
              <OwnerPayrollView
                users={state.users}
                records={state.records}
                shopConfig={state.shopConfig}
                payrollAdjustments={state.payrollAdjustments}
                kasbonRequests={state.kasbonRequests || []}
                payslips={state.payslips}
                onSaveAdjustment={onSaveAdjustment}
                onPublishPayslip={onPublishPayslip}
              />
            </div>
          )}

          {/* 4. AKUN & SESI AKTIF */}
          {section === 'accounts' && (
            <div className="space-y-6">
              {/* Akun Admin (Owner & Superadmin) */}
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                    Akun Owner & Superadmin
                  </h2>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Reset password darurat atau ubah nama/username Owner dan Superadmin.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {adminAccounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] p-4 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--ink-primary)] truncate">
                          {acc.name}
                        </p>
                        <p className="text-xs text-[var(--ink-secondary)] truncate">
                          @{acc.username} | {acc.role === 'superadmin' ? 'Superadmin' : 'Owner'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAdminId(acc.id);
                          setAdminName(acc.name);
                          setAdminUsername(acc.username);
                          setAdminPassword('');
                          setAdminFormStatus('');
                        }}
                        className="press-feedback min-h-11 shrink-0 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3.5 text-xs font-bold"
                      >
                        Edit / Reset PW
                      </button>
                    </div>
                  ))}
                </div>

                {editingAdminId && (
                  <form
                    onSubmit={handleSaveAdminForm}
                    className="rounded-xl border border-[var(--brand-green)]/35 bg-[var(--brand-green-soft)]/50 p-4 space-y-3"
                  >
                    <p className="text-xs font-bold text-[var(--ink-primary)]">
                      Edit Akun: {adminAccounts.find((a) => a.id === editingAdminId)?.name}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        value={adminName}
                        onChange={(e) => setAdminName(e.target.value)}
                        placeholder="Nama"
                        className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm"
                      />
                      <input
                        type="text"
                        value={adminUsername}
                        onChange={(e) =>
                          setAdminUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))
                        }
                        placeholder="Username"
                        className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm"
                      />
                      <input
                        type="password"
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        placeholder="Password baru (kosongkan jika tetap)"
                        className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm"
                      />
                    </div>
                    {adminFormStatus && (
                      <p role="alert" className="text-xs font-semibold text-[var(--danger)]">
                        {adminFormStatus}
                      </p>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingAdminId(null)}
                        className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-4 text-xs font-bold"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-4 text-xs font-bold text-white"
                      >
                        Simpan Perubahan
                      </button>
                    </div>
                  </form>
                )}
              </section>

              {/* Kelola Karyawan */}
              <div className="max-w-3xl">
                <OwnerStaffView
                  users={state.users}
                  shopConfig={state.shopConfig}
                  onAddEmployee={onAddEmployee}
                  onUpdateEmployee={onUpdateEmployee}
                  onToggleEmployeeActive={onToggleEmployeeActive}
                  onDeleteEmployee={onDeleteEmployee}
                />
              </div>

              {/* Daftar Sesi Login Aktif */}
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-3">
                <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                  Sesi Login Aktif ({meta?.sessions?.length || 0})
                </h2>
                {!meta?.sessions?.length ? (
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Belum ada sesi aktif tercatat.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)] text-[var(--ink-secondary)]">
                          <th className="py-2 pr-3">Akun</th>
                          <th className="py-2 pr-3">Role</th>
                          <th className="py-2 pr-3">Masuk Pada</th>
                          <th className="py-2 pr-3">Kedaluwarsa</th>
                          <th className="py-2 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]/70">
                        {meta.sessions.map((s) => (
                          <tr key={s.tokenHash}>
                            <td className="py-2.5 pr-3 font-bold">
                              {s.userName} {s.isCurrent ? '(Perangkat Ini)' : ''}
                            </td>
                            <td className="py-2.5 pr-3">{s.userRole}</td>
                            <td className="py-2.5 pr-3 tabular-nums">{formatDateTimeID(s.createdAt)}</td>
                            <td className="py-2.5 pr-3 tabular-nums">{formatDateTimeID(s.expiresAt)}</td>
                            <td className="py-2.5 text-right">
                              {!s.isCurrent && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await dbRevokeSession(s.tokenHash);
                                    onShowToast(`Sesi ${s.userName} telah dicabut.`);
                                    loadMeta();
                                  }}
                                  className="press-feedback min-h-11 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3 text-xs font-bold text-[var(--danger)]"
                                >
                                  Paksa Logout
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 5. NOTIFIKASI & PUSH */}
          {section === 'notifications' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form
                onSubmit={handleSaveIntegrations}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4"
              >
                <div>
                  <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                    Integrasi Telegram, Webhook & Web Push
                  </h2>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                    Token Telegram dan Webhook dikelola khusus Superadmin agar aman dari sisi karyawan.
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--bg-cream)] p-3.5">
                  <div>
                    <p className="text-xs font-bold text-[var(--ink-primary)]">
                      Web Push di Perangkat Ini
                    </p>
                    <p className="text-[11px] text-[var(--ink-secondary)]">
                      {isBrowserNotificationSupported()
                        ? 'Menerima notifikasi push di konsol ini'
                        : 'Tidak didukung browser ini'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleTogglePush}
                    className={`press-feedback min-h-11 shrink-0 rounded-xl px-4 text-xs font-bold ${
                      enableBrowserNotif
                        ? 'bg-[var(--brand-green)] text-white'
                        : 'border border-[var(--border-control)] bg-[var(--surface-white)] text-[var(--ink-primary)]'
                    }`}
                  >
                    {enableBrowserNotif ? 'Aktif' : 'Aktifkan'}
                  </button>
                </div>

                <div className="space-y-1">
                  <label htmlFor="sa-tg-token" className="block text-xs font-semibold">
                    Telegram Bot Token
                  </label>
                  <input
                    id="sa-tg-token"
                    type="password"
                    value={tgToken}
                    onChange={(e) => setTgToken(e.target.value)}
                    placeholder="123456789:AAH..."
                    className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="sa-tg-chat" className="block text-xs font-semibold">
                    Telegram Chat ID Owner
                  </label>
                  <input
                    id="sa-tg-chat"
                    type="text"
                    value={tgChatId}
                    onChange={(e) => setTgChatId(e.target.value)}
                    placeholder="Contoh: 987654321"
                    className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-xs tabular-nums"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="sa-webhook" className="block text-xs font-semibold">
                    Webhook URL (Opsional)
                  </label>
                  <input
                    id="sa-webhook"
                    type="url"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-xs"
                  />
                </div>

                {notifStatus && (
                  <p role="status" className="rounded-xl bg-[var(--brand-green-soft)] px-3 py-2 text-xs font-semibold text-[var(--brand-green)]">
                    {notifStatus}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={notifTesting}
                    onClick={handleTestIntegrations}
                    className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-xs font-bold"
                  >
                    {notifTesting ? 'Mengirim...' : 'Tes Notifikasi'}
                  </button>
                  <button
                    type="submit"
                    className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-3 text-xs font-bold text-white"
                  >
                    Simpan Integrasi
                  </button>
                </div>
              </form>

              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-3">
                <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                  Perangkat Web Push Terdaftar ({meta?.pushDevices?.length || 0})
                </h2>
                {!meta?.pushDevices?.length ? (
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Belum ada perangkat terdaftar di tabel push_subscriptions.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {meta.pushDevices.map((d) => (
                      <li
                        key={d.endpoint}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[var(--ink-primary)] truncate">
                            {d.userName} ({d.userRole})
                          </p>
                          <p className="text-[11px] text-[var(--ink-secondary)] truncate">
                            {d.userAgent || d.endpoint}
                          </p>
                          <p className="text-[11px] text-[var(--ink-secondary)] tabular-nums">
                            Diperbarui: {formatDateTimeID(d.updatedAt)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await dbAdminDeletePushSubscription(d.endpoint);
                            onShowToast('Perangkat push dihapus.');
                            loadMeta();
                          }}
                          className="press-feedback min-h-11 shrink-0 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3 text-xs font-bold text-[var(--danger)]"
                        >
                          Hapus
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}

          {/* 6. BACKUP & STORAGE */}
          {section === 'backup' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                    Backup & Export Data
                  </h2>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                    Unduh salinan lengkap database (JSON) atau rekap absensi (CSV) sebagai arsip berkala.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={handleDownloadBackupJson}
                    className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-4 text-xs font-bold text-white"
                  >
                    Download Backup JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => exportRecapCSV(state.users, state.records)}
                    className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-4 text-xs font-bold text-[var(--ink-primary)]"
                  >
                    Export CSV Absensi
                  </button>
                </div>

                <div className="ticket-divider pt-4 space-y-3">
                  <div>
                    <h3 className="text-xs font-bold text-[var(--ink-primary)]">
                      Retensi Foto Selfie (Hemat Storage 1 GB)
                    </h3>
                    <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                      Menghapus file foto lama dari Storage. Jam masuk, pulang, dan slip gaji tetap aman.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {[30, 60, 90].map((d) => (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={cleanupDays === d}
                        onClick={() => setCleanupDays(d)}
                        className={`press-feedback min-h-11 rounded-xl px-3.5 text-xs font-bold ${
                          cleanupDays === d
                            ? 'bg-[var(--accent-coffee)] text-white'
                            : 'border border-[var(--border-control)] bg-[var(--surface-white)]'
                        }`}
                      >
                        &gt; {d} Hari
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={cleaningPhotos}
                      onClick={async () => {
                        setCleaningPhotos(true);
                        setCleanupStatus('');
                        try {
                          const res = await dbCleanupOldPhotos(cleanupDays);
                          setCleanupStatus(
                            res.recordsCleaned > 0
                              ? `${res.recordsCleaned} catatan dibersihkan (${res.filesDeleted || 0} file foto dihapus).`
                              : `Tidak ada foto yang lebih tua dari ${cleanupDays} hari.`
                          );
                          await Promise.all([onSyncAll({ silent: true }), loadMeta()]);
                        } catch (err) {
                          setCleanupStatus(err?.message || 'Gagal membersihkan foto lama.');
                        } finally {
                          setCleaningPhotos(false);
                        }
                      }}
                      className="press-feedback min-h-11 rounded-xl bg-[var(--ink-primary)] px-4 text-xs font-bold text-white disabled:opacity-50"
                    >
                      {cleaningPhotos ? 'Menghapus...' : `Bersihkan Foto >${cleanupDays} Hr`}
                    </button>
                  </div>
                  {cleanupStatus && (
                    <p role="status" className="rounded-xl bg-[var(--brand-green-soft)] px-3 py-2 text-xs font-semibold text-[var(--brand-green)]">
                      {cleanupStatus}
                    </p>
                  )}
                </div>
              </section>

              {/* Zona Berbahaya: Reset Data Operasional */}
              <section className="rounded-2xl border border-[var(--danger)]/35 bg-[var(--surface-white)] p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-[var(--danger)]">
                    Reset Data Operasional
                  </h2>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                    Menghapus seluruh catatan absensi, izin, kasbon, penyesuaian, dan slip gaji. Akun karyawan, Owner, Superadmin, dan pengaturan kedai tetap dipertahankan.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="sa-reset-confirm" className="block text-xs font-semibold text-[var(--ink-primary)]">
                    Ketik RESET untuk konfirmasi
                  </label>
                  <input
                    id="sa-reset-confirm"
                    type="text"
                    value={resetConfirmText}
                    onChange={(e) => setResetConfirmText(e.target.value)}
                    placeholder="RESET"
                    className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm"
                  />
                </div>
                <button
                  type="button"
                  disabled={resetting || resetConfirmText.trim() !== 'RESET'}
                  onClick={async () => {
                    setResetting(true);
                    try {
                      await dbResetOperationalData();
                      setResetConfirmText('');
                      await Promise.all([onSyncAll({ silent: true }), loadMeta()]);
                      onShowToast('Seluruh data operasional berhasil di-reset.');
                    } catch (err) {
                      onShowToast(err?.message || 'Gagal mereset data.');
                    } finally {
                      setResetting(false);
                    }
                  }}
                  className="press-feedback min-h-11 rounded-xl bg-[var(--danger)] px-4 text-xs font-bold text-white disabled:opacity-40"
                >
                  {resetting ? 'Mereset...' : 'Hapus Semua Data Operasional'}
                </button>
              </section>
            </div>
          )}

          {/* 7. AUDIT LOG */}
          {section === 'audit' && (
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                    Audit Log Aktivitas ({filteredAuditLogs.length})
                  </h2>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Rekam jejak otomatis 150 aksi sensitif terakhir di sistem.
                  </p>
                </div>
                <select
                  aria-label="Filter aksi audit"
                  value={auditFilter}
                  onChange={(e) => setAuditFilter(e.target.value)}
                  className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-xs font-semibold"
                >
                  <option value="ALL">Semua Aksi</option>
                  <option value="LOGIN">Login</option>
                  <option value="UPSERT_ATTENDANCE">Koreksi Absen</option>
                  <option value="DELETE_ATTENDANCE">Hapus Absen</option>
                  <option value="UPDATE_KASBON">Kasbon</option>
                  <option value="UPDATE_LEAVE">Izin / Sakit</option>
                  <option value="UPSERT_ACCOUNT">Ubah / Tambah Akun</option>
                  <option value="DELETE_ACCOUNT">Hapus Akun</option>
                  <option value="UPDATE_SHOP_CONFIG">Pengaturan Kedai</option>
                  <option value="CLEANUP_PHOTOS">Bersihkan Foto</option>
                  <option value="DELETE_PUSH_DEVICE">Hapus Perangkat Push</option>
                  <option value="REVOKE_SESSION">Paksa Logout</option>
                  <option value="RESET_DATA">Reset Data</option>
                </select>
              </div>

              {filteredAuditLogs.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--ink-secondary)]">
                  Belum ada log aktivitas tercatat.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[var(--ink-secondary)]">
                        <th className="py-2 pr-3">Waktu</th>
                        <th className="py-2 pr-3">Pelaku</th>
                        <th className="py-2 pr-3">Aksi</th>
                        <th className="py-2">Detail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]/70">
                      {filteredAuditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-[var(--bg-cream)]/60">
                          <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums text-[var(--ink-secondary)]">
                            {formatDateTimeID(log.createdAt)}
                          </td>
                          <td className="py-2.5 pr-3 font-bold">
                            {log.actorName}{' '}
                            <span className="font-normal text-[var(--ink-secondary)]">
                              ({log.actorRole})
                            </span>
                          </td>
                          <td className="py-2.5 pr-3">
                            <span className="rounded-lg bg-[var(--bg-cream)] px-2 py-0.5 text-[11px] font-bold">
                              {log.action}
                            </span>
                          </td>
                          <td className="py-2.5 text-[var(--ink-secondary)]">{log.detail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </main>
      </div>

      {/* Modal Koreksi Absen Manual */}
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

      {/* Lightbox Preview Foto Selfie */}
      {photoPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#231A14]/75 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPhotoPreview(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--surface-white)] p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[var(--ink-primary)] truncate">
                {photoPreview.title}
              </p>
              <button
                type="button"
                onClick={() => setPhotoPreview(null)}
                aria-label="Tutup foto"
                className="press-feedback flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)]"
              >
                <IconClose className="w-5 h-5" />
              </button>
            </div>
            <img
              src={photoPreview.url}
              alt={photoPreview.title}
              className="w-full rounded-xl object-cover max-h-[70dvh]"
            />
          </div>
        </div>
      )}
    </div>
  );
}

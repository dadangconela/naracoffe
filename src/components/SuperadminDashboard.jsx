import { useEffect, useState } from 'react';
import {
  calculateDurationMinutes,
  exportAuditLogCSV,
  exportKasbonCSV,
  exportLeaveCSV,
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
  computeOwnerAlerts,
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
import { ConfirmDialog, Modal, SelectControl, StatusBadge } from './Modal';
import {
  IconAlert,
  IconAudit,
  IconBell,
  IconCheck,
  IconClose,
  IconDashboard,
  IconDatabase,
  IconDownload,
  IconEdit,
  IconEye,
  IconEyeOff,
  IconHistory,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTeam,
  IconWallet,
} from './Icons';

const NAV_GROUPS = [
  {
    heading: 'Operasional & Analisis',
    items: [
      { id: 'overview', label: 'Ringkasan & Analisis', Icon: IconDashboard },
      { id: 'operations', label: 'Rekap & Persetujuan', Icon: IconHistory },
      { id: 'payroll', label: 'Gaji & Slip', Icon: IconWallet },
    ],
  },
  {
    heading: 'Sistem & Keamanan',
    items: [
      { id: 'accounts', label: 'Akun & Sesi', Icon: IconTeam },
      { id: 'notifications', label: 'Notifikasi & Push', Icon: IconBell },
      { id: 'backup', label: 'Backup & Storage', Icon: IconDatabase },
      { id: 'audit', label: 'Audit Log', Icon: IconAudit },
    ],
  },
];

const VALID_SECTIONS = new Set(NAV_GROUPS.flatMap((g) => g.items.map((i) => i.id)));

const AUDIT_ACTION_META = {
  LOGIN: { label: 'Login', tone: 'neutral' },
  UPSERT_ATTENDANCE: { label: 'Koreksi Absen', tone: 'operational' },
  DELETE_ATTENDANCE: { label: 'Hapus Absen', tone: 'danger' },
  UPDATE_KASBON: { label: 'Persetujuan Kasbon', tone: 'operational' },
  UPDATE_LEAVE: { label: 'Persetujuan Izin', tone: 'operational' },
  UPSERT_ACCOUNT: { label: 'Ubah / Tambah Akun', tone: 'warning' },
  DELETE_ACCOUNT: { label: 'Hapus Akun', tone: 'danger' },
  UPDATE_SHOP_CONFIG: { label: 'Pengaturan Kedai', tone: 'warning' },
  CLEANUP_PHOTOS: { label: 'Bersihkan Foto', tone: 'warning' },
  DELETE_PUSH_DEVICE: { label: 'Hapus Perangkat Push', tone: 'danger' },
  REVOKE_SESSION: { label: 'Paksa Logout', tone: 'danger' },
  RESET_DATA: { label: 'Reset Data', tone: 'danger' },
};

function getInitialMenuFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const menu = params.get('menu');
    return menu && VALID_SECTIONS.has(menu) ? menu : 'overview';
  } catch {
    return 'overview';
  }
}

function formatRoleLabel(role) {
  if (role === 'superadmin') return 'Superadmin';
  if (role === 'owner') return 'Owner';
  if (role === 'employee') return 'Karyawan';
  return role || '-';
}

function parseUserAgent(ua) {
  const raw = String(ua || '').trim();
  if (!raw) return 'Perangkat Web Push';
  let os = 'Perangkat';
  if (/iPhone/i.test(raw)) os = 'iPhone';
  else if (/iPad/i.test(raw)) os = 'iPad';
  else if (/Android/i.test(raw)) os = 'Android';
  else if (/Windows/i.test(raw)) os = 'Windows';
  else if (/Macintosh|Mac OS X/i.test(raw)) os = 'Mac';
  else if (/Linux/i.test(raw)) os = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(raw)) browser = 'Edge';
  else if (/Chrome\//i.test(raw) && !/Edg\//i.test(raw)) browser = 'Chrome';
  else if (/Firefox\//i.test(raw)) browser = 'Firefox';
  else if (/Safari\//i.test(raw) && !/Chrome\//i.test(raw)) browser = 'Safari';

  return `${os} · ${browser}`;
}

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

function getAuditPillClasses(tone) {
  if (tone === 'danger') return 'bg-[var(--danger-bg)] text-[var(--danger)]';
  if (tone === 'operational') return 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]';
  if (tone === 'warning') return 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]';
  return 'bg-[var(--surface-tint)] text-[var(--ink-secondary)]';
}

function getToastText(toast) {
  if (!toast) return '';
  return typeof toast === 'string' ? toast : toast.text || '';
}

function getToastTone(toast) {
  if (!toast || typeof toast === 'string') return 'info';
  return toast.tone || 'info';
}

export default function SuperadminDashboard({
  activeUser,
  state,
  toast,
  onShowToast,
  onDismissToast,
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
  const [section, setSection] = useState(getInitialMenuFromUrl);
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
  const [processingApprovalId, setProcessingApprovalId] = useState(null);

  // Sub-tab Akun & Sesi + Pengaturan Akun Admin
  const [accountsTab, setAccountsTab] = useState('staff'); // 'staff' | 'admins' | 'sessions'
  const [editingAdminId, setEditingAdminId] = useState(null);
  const [adminName, setAdminName] = useState('');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPw, setShowAdminPw] = useState(false);
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [adminFormStatus, setAdminFormStatus] = useState('');
  const [revokingHash, setRevokingHash] = useState(null);

  // Notifikasi & Integrasi state
  const [tgToken, setTgToken] = useState(state.shopConfig.telegramBotToken || '');
  const [showTgToken, setShowTgToken] = useState(false);
  const [tgChatId, setTgChatId] = useState(state.shopConfig.telegramChatId || '');
  const [webhookUrl, setWebhookUrl] = useState(state.shopConfig.notifyWebhookUrl || '');
  const [enableBrowserNotif, setEnableBrowserNotif] = useState(
    Boolean(state.shopConfig.enableBrowserNotif)
  );
  const [notifStatus, setNotifStatus] = useState(null); // null | { tone, text }
  const [notifTesting, setNotifTesting] = useState(false);
  const [savingIntegrations, setSavingIntegrations] = useState(false);
  const [deletingEndpoint, setDeletingEndpoint] = useState(null);

  // Backup, Storage & Reset state
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [cleanupDays, setCleanupDays] = useState(90);
  const [cleaningPhotos, setCleaningPhotos] = useState(false);
  const [cleanupStatus, setCleanupStatus] = useState(null); // null | { tone, text }
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);

  // Audit Log filter & search
  const [auditFilter, setAuditFilter] = useState('ALL');
  const [auditSearch, setAuditSearch] = useState('');

  // Dialog konfirmasi aksi berisiko / destruktif
  const [confirmDialog, setConfirmDialog] = useState(null);

  const navigateSection = (nextSection, nextSubTab = null) => {
    if (!VALID_SECTIONS.has(nextSection)) return;
    setSection(nextSection);
    setMobileMenuOpen(false);
    if (nextSection === 'accounts' && nextSubTab) {
      setAccountsTab(nextSubTab);
    }
    if (nextSection === 'operations' && nextSubTab) {
      setRecapTab(nextSubTab);
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('menu', nextSection);
      window.history.pushState({ menu: nextSection }, '', url.toString());
    } catch {
      // Abaikan bila history API dibatasi
    }
  };

  useEffect(() => {
    const onPopState = () => {
      setSection(getInitialMenuFromUrl());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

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
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const todayKey = getTodayKey();
  const currentMonthKey = getMonthKey();
  const allEmployees = state.users.filter((u) => u.role === 'employee');
  const activeEmployeesCount = allEmployees.filter((e) => e.isActive !== false).length;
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
  const ownerAlerts = computeOwnerAlerts(state.users, state.records, state.shopConfig);
  const allAlerts = [...ownerAlerts.missedClockIn, ...ownerAlerts.forgotClockOut];

  const photosCount = meta?.stats?.photosCount;
  const approxStorageMb =
    typeof photosCount === 'number' ? ((photosCount * 45) / 1024).toFixed(1) : null;

  const handleDownloadBackupJson = async () => {
    if (downloadingBackup) return;
    setDownloadingBackup(true);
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
      onShowToast('File backup JSON penuh berhasil diunduh.', 'success');
    } catch (err) {
      onShowToast(err?.message || 'Gagal mengunduh backup JSON.', 'error');
    } finally {
      setDownloadingBackup(false);
    }
  };

  const handleRefreshAll = async () => {
    await Promise.all([onSyncAll({ silent: true }), loadMeta()]);
    onShowToast('Data sistem diperbarui.', 'success');
  };

  const handleSaveAdminForm = async (e) => {
    e.preventDefault();
    if (!editingAdminId || savingAdmin) return;
    const target = adminAccounts.find((u) => u.id === editingAdminId);
    if (!target) return;

    const cleanName = adminName.trim();
    const cleanUsername = adminUsername.trim().toLowerCase().replace(/\s+/g, '');
    const cleanPw = adminPassword.trim();
    if (!cleanName || !cleanUsername) {
      setAdminFormStatus('Nama tampilan dan username login wajib diisi.');
      return;
    }
    if (cleanPw && cleanPw.length < 6) {
      setAdminFormStatus('Password baru minimal 6 karakter.');
      return;
    }

    setSavingAdmin(true);
    try {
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
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleTogglePush = async () => {
    if (enableBrowserNotif) {
      await unsubscribeDeviceFromWebPush();
      setEnableBrowserNotif(false);
      await onSaveShopConfig({ ...state.shopConfig, enableBrowserNotif: false });
      setNotifStatus({ tone: 'info', text: 'Web Push pada perangkat ini dimatikan.' });
      loadMeta();
      return;
    }
    if (isWebPushConfigured()) {
      const res = await subscribeDeviceToWebPush();
      if (res.ok) {
        setEnableBrowserNotif(true);
        await onSaveShopConfig({ ...state.shopConfig, enableBrowserNotif: true });
        setNotifStatus({ tone: 'success', text: 'Web Push PWA aktif untuk perangkat ini.' });
        loadMeta();
        return;
      }
    }
    const perm = await requestBrowserNotificationPermission();
    if (perm === 'granted') {
      setEnableBrowserNotif(true);
      await onSaveShopConfig({ ...state.shopConfig, enableBrowserNotif: true });
      setNotifStatus({ tone: 'success', text: 'Notifikasi browser diaktifkan.' });
    } else {
      setNotifStatus({
        tone: 'error',
        text: 'Izin notifikasi ditolak atau belum didukung browser ini.',
      });
    }
  };

  const handleSaveIntegrations = async (e) => {
    e.preventDefault();
    if (savingIntegrations) return;
    setSavingIntegrations(true);
    try {
      await onSaveShopConfig({
        ...state.shopConfig,
        enableBrowserNotif,
        telegramBotToken: tgToken.trim(),
        telegramChatId: tgChatId.trim(),
        notifyWebhookUrl: webhookUrl.trim(),
      });
      setNotifStatus({ tone: 'success', text: 'Pengaturan Telegram & Webhook tersimpan.' });
      loadMeta();
    } catch (err) {
      setNotifStatus({
        tone: 'error',
        text: err?.message || 'Gagal menyimpan integrasi notifikasi.',
      });
    } finally {
      setSavingIntegrations(false);
    }
  };

  const handleTestIntegrations = async () => {
    setNotifTesting(true);
    setNotifStatus(null);
    try {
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
      if (pushRes?.sent > 0) channels.push(`Web Push (${pushRes.sent})`);
      const errNote = pushRes?.error ? ` Web Push: ${pushRes.error}` : '';
      if (channels.length > 0 && !pushRes?.error) {
        setNotifStatus({
          tone: 'success',
          text: `Tes berhasil terkirim via: ${channels.join(', ')}.`,
        });
      } else if (channels.length > 0) {
        setNotifStatus({
          tone: 'error',
          text: `Sebagian terkirim (${channels.join(', ')}), kendala:${errNote}`,
        });
      } else {
        setNotifStatus({
          tone: 'error',
          text: `Belum ada kanal notifikasi yang aktif atau berhasil.${errNote}`,
        });
      }
    } finally {
      setNotifTesting(false);
    }
  };

  const handleCleanupPhotos = async () => {
    setCleaningPhotos(true);
    setCleanupStatus(null);
    try {
      const res = await dbCleanupOldPhotos(cleanupDays);
      setCleanupStatus({
        tone: 'success',
        text:
          res.recordsCleaned > 0
            ? `${res.recordsCleaned} catatan dibersihkan (${res.filesDeleted || 0} file foto dihapus).`
            : `Tidak ada foto yang lebih tua dari ${cleanupDays} hari.`,
      });
      await Promise.all([onSyncAll({ silent: true }), loadMeta()]);
    } catch (err) {
      setCleanupStatus({
        tone: 'error',
        text: err?.message || 'Gagal membersihkan foto lama.',
      });
    } finally {
      setCleaningPhotos(false);
      setConfirmDialog(null);
    }
  };

  const handleRevokeSessionConfirmed = async (session) => {
    setRevokingHash(session.tokenHash);
    try {
      await dbRevokeSession(session.tokenHash);
      onShowToast(`Sesi ${session.userName} telah dicabut.`, 'success');
      await loadMeta();
    } catch (err) {
      onShowToast(err?.message || 'Gagal mencabut sesi login.', 'error');
    } finally {
      setRevokingHash(null);
      setConfirmDialog(null);
    }
  };

  const handleDeletePushConfirmed = async (device) => {
    setDeletingEndpoint(device.endpoint);
    try {
      await dbAdminDeletePushSubscription(device.endpoint);
      onShowToast('Perangkat Web Push dihapus.', 'success');
      await loadMeta();
    } catch (err) {
      onShowToast(err?.message || 'Gagal menghapus perangkat push.', 'error');
    } finally {
      setDeletingEndpoint(null);
      setConfirmDialog(null);
    }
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
            <p className="text-xs text-[#D7F5DF] font-semibold">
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
            <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-white/60">
              {group.heading}
            </p>
            {group.items.map((item) => {
              const isActive = section === item.id;
              const ItemIcon = item.Icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => navigateSection(item.id)}
                  className={`press-feedback w-full min-h-11 flex items-center justify-between gap-2.5 rounded-xl px-3.5 py-2 text-left text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-[var(--brand-green)] text-white'
                      : 'text-[#EFE9DF] hover:bg-white/10'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ItemIcon className="w-[18px] h-[18px] shrink-0 opacity-90" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'operations' && totalPending > 0 && (
                    <span className="rounded-lg bg-[var(--accent-coffee)] px-2 py-0.5 text-xs font-bold text-white tabular-nums shrink-0">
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
          <p className="text-xs text-white/70 truncate">@{activeUser.username} &middot; Superadmin</p>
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

  const hasRecapFilterChanges = recapEmpId !== 'all' || recapMonth !== currentMonthKey;

  const auditLogs = meta?.auditLogs || [];
  const searchTerm = auditSearch.trim().toLowerCase();
  const filteredAuditLogs = auditLogs.filter((a) => {
    if (auditFilter !== 'ALL' && a.action !== auditFilter) return false;
    if (!searchTerm) return true;
    const actionLabel = (AUDIT_ACTION_META[a.action]?.label || a.action || '').toLowerCase();
    return (
      String(a.actorName || '').toLowerCase().includes(searchTerm) ||
      String(a.detail || '').toLowerCase().includes(searchTerm) ||
      actionLabel.includes(searchTerm)
    );
  });

  const activeNavLabel =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === section)?.label ||
    'Ringkasan & Analisis';

  const toastText = getToastText(toast);
  const toastTone = getToastTone(toast);

  const renderActiveTabExport = () => {
    if (recapTab === 'attendance') {
      exportRecapCSV(state.users, filteredAttendance);
    } else if (recapTab === 'kasbon') {
      exportKasbonCSV(state.users, filteredKasbons, recapMonth);
    } else {
      exportLeaveCSV(state.users, filteredLeaves, recapMonth);
    }
  };

  const activeTabExportDisabled =
    recapTab === 'attendance'
      ? filteredAttendance.length === 0
      : recapTab === 'kasbon'
        ? filteredKasbons.length === 0
        : filteredLeaves.length === 0;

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
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[var(--ink-primary)] truncate">
                {activeNavLabel}
              </h1>
              <p className="text-xs text-[var(--ink-secondary)] truncate">
                {formatLongDateID(new Date())} &middot; {state.shopConfig.shopName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={metaLoading}
            className="press-feedback min-h-11 inline-flex items-center gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-4 py-2 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)] disabled:opacity-50 shrink-0 whitespace-nowrap"
          >
            <IconRefresh className={`w-4 h-4 ${metaLoading ? 'animate-spin' : ''}`} />
            {metaLoading ? 'Memuat...' : 'Segarkan'}
          </button>
        </header>

        {toastText && (
          <div
            role={toastTone === 'error' ? 'alert' : 'status'}
            aria-live={toastTone === 'error' ? 'assertive' : 'polite'}
            className={`fixed bottom-6 right-6 z-40 max-w-sm flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs font-semibold shadow-xl ${
              toastTone === 'error'
                ? 'border border-[var(--danger)]/40 bg-[var(--danger-bg)] text-[var(--danger)]'
                : 'bg-[var(--ink-primary)] text-white'
            }`}
          >
            <span>{toastText}</span>
            {onDismissToast && (
              <button
                type="button"
                onClick={onDismissToast}
                aria-label="Tutup notifikasi"
                className="shrink-0 rounded-lg p-1 opacity-80 hover:opacity-100"
              >
                <IconClose className="w-3.5 h-3.5" />
              </button>
            )}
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
              {/* Baris KPI Utama (4 kartu clickable, baseline sejajar) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 tabular-nums">
                <button
                  type="button"
                  onClick={() => navigateSection('payroll')}
                  className="press-feedback flex flex-col justify-between text-left rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 hover:border-[var(--brand-green)]/50"
                >
                  <p className="text-xs font-semibold text-[var(--ink-secondary)] truncate w-full">
                    Estimasi Gaji &middot; {formatMonthID(currentMonthKey)}
                  </p>
                  <p className="text-2xl font-bold text-[var(--brand-green)] mt-2">
                    {formatRupiah(payrollBurn.totalNet)}
                  </p>
                  <p className="text-xs text-[var(--ink-secondary)] mt-2">
                    Lembur: {formatRupiah(payrollBurn.totalOvertime)} ({payrollBurn.overtimeSharePct}%)
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => navigateSection('operations')}
                  className="press-feedback flex flex-col justify-between text-left rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 hover:border-[var(--brand-green)]/50"
                >
                  <p className="text-xs font-semibold text-[var(--ink-secondary)] truncate w-full">
                    Karyawan &amp; Antrean Izin
                  </p>
                  <p className="text-2xl font-bold text-[var(--ink-primary)] mt-2">
                    {activeEmployeesCount} Aktif
                  </p>
                  <p
                    className={`text-xs font-semibold mt-2 ${
                      totalPending > 0 ? 'text-[var(--accent-coffee)]' : 'text-[var(--brand-green)]'
                    }`}
                  >
                    {totalPending > 0
                      ? `${pendingKasbons.length} kasbon, ${pendingLeaves.length} izin menunggu`
                      : 'Semua pengajuan selesai'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => navigateSection('accounts', 'sessions')}
                  className="press-feedback flex flex-col justify-between text-left rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 hover:border-[var(--brand-green)]/50"
                >
                  <p className="text-xs font-semibold text-[var(--ink-secondary)] truncate w-full">
                    Sesi Aktif &amp; Web Push
                  </p>
                  {metaLoading && !meta ? (
                    <div className="h-8 w-24 animate-pulse rounded-lg bg-[var(--surface-tint)] mt-2" />
                  ) : (
                    <p className="text-2xl font-bold text-[var(--ink-primary)] mt-2">
                      {meta?.stats?.activeSessionsCount ?? 0} Sesi
                    </p>
                  )}
                  <p className="text-xs text-[var(--ink-secondary)] mt-2">
                    {meta?.stats?.pushDevicesCount ?? 0} perangkat terdaftar Web Push
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => navigateSection('backup')}
                  className="press-feedback flex flex-col justify-between text-left rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 hover:border-[var(--brand-green)]/50"
                >
                  <p className="text-xs font-semibold text-[var(--ink-secondary)] truncate w-full">
                    Storage Foto &amp; Database
                  </p>
                  {metaLoading && !meta ? (
                    <div className="h-8 w-24 animate-pulse rounded-lg bg-[var(--surface-tint)] mt-2" />
                  ) : (
                    <p className="text-2xl font-bold text-[var(--ink-primary)] mt-2">
                      {photosCount ?? 0} Foto
                    </p>
                  )}
                  <p className="text-xs text-[var(--ink-secondary)] mt-2">
                    {approxStorageMb !== null ? `~${approxStorageMb} MB / 1 GB · ` : ''}
                    {meta?.stats?.attendanceCount ?? state.records.length} absen &middot;{' '}
                    {meta?.stats?.payslipsCount ?? state.payslips.length} slip
                  </p>
                </button>
              </div>

              {/* Strip Perhatian Hari Ini (dari computeOwnerAlerts) */}
              {allAlerts.length > 0 && (
                <section
                  aria-label="Perlu Perhatian Hari Ini"
                  className="rounded-2xl border border-[var(--accent-coffee)]/40 bg-[var(--surface-white)] p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[var(--accent-coffee)]">
                      <IconAlert className="w-4 h-4 shrink-0" />
                      <span>Perlu Perhatian Hari Ini ({allAlerts.length})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateSection('operations')}
                      className="text-xs font-bold text-[var(--brand-green)] hover:underline whitespace-nowrap"
                    >
                      Lihat Rekap
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {allAlerts.slice(0, 4).map((alert, idx) => (
                      <div
                        key={`${alert.type}-${alert.emp.id}-${alert.dateKey}-${idx}`}
                        className="flex items-center justify-between gap-3 rounded-xl bg-[var(--bg-cream)] px-3.5 py-2.5 text-xs"
                      >
                        <span className="font-medium text-[var(--ink-primary)]">
                          {alert.message}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setManualTarget({
                              emp: alert.emp,
                              dateKey: alert.dateKey,
                              rec: alert.rec || null,
                            })
                          }
                          className="press-feedback min-h-10 rounded-lg border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)] shrink-0 whitespace-nowrap"
                        >
                          {alert.type === 'missed_in' ? 'Catat Masuk' : 'Koreksi'}
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Grafik 7 Hari + Rapor Kedisiplinan (2 Kolom Desktop) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                        Tren Kehadiran 7 Hari Terakhir
                      </h2>
                      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-[var(--ink-secondary)]">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-sm bg-[var(--brand-green)]" aria-hidden="true" />
                          Tepat waktu
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-sm bg-[var(--danger)]" aria-hidden="true" />
                          Terlambat
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateSection('operations')}
                      className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-3.5 py-2 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)] whitespace-nowrap shrink-0"
                    >
                      Buka Rekap
                    </button>
                  </div>
                  <div className="grid grid-cols-7 gap-2 pt-2">
                    {trend7Days.map((day) => {
                      const onTimePct = Math.round((day.onTime / day.activeCount) * 100);
                      const latePct = Math.round((day.late / day.activeCount) * 100);
                      const tooltip = `${day.shortDay} ${day.dayNum}: ${day.onTime} tepat waktu, ${day.late} terlambat (dari ${day.activeCount} aktif)`;
                      return (
                        <div
                          key={day.dateKey}
                          title={tooltip}
                          aria-label={tooltip}
                          className="flex flex-col items-center gap-1.5"
                        >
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
                          <span className="text-xs font-semibold text-[var(--ink-secondary)] tabular-nums text-center leading-tight">
                            {day.shortDay}
                            <span className="block text-[11px] font-medium text-[var(--ink-secondary)]/85">
                              {day.dayNum}
                            </span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                        Rapor Kedisiplinan ({formatMonthID(currentMonthKey)})
                      </h2>
                      <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                        Ringkasan ketepatan waktu &amp; keterlambatan per karyawan
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateSection('payroll')}
                      className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-3.5 py-2 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)] whitespace-nowrap shrink-0"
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
                      {disciplineList.map((item) => {
                        let rateTextClass = 'text-[var(--ink-secondary)]';
                        let barFillClass = 'bg-[var(--border-subtle)]';
                        if (item.onTimeRate !== null) {
                          if (item.onTimeRate >= 90) {
                            rateTextClass = 'text-[var(--brand-green)]';
                            barFillClass = 'bg-[var(--brand-green)]';
                          } else if (item.onTimeRate >= 70) {
                            rateTextClass = 'text-[var(--accent-coffee)]';
                            barFillClass = 'bg-[var(--accent-coffee)]';
                          } else {
                            rateTextClass = 'text-[var(--danger)]';
                            barFillClass = 'bg-[var(--danger)]';
                          }
                        }
                        return (
                          <li
                            key={item.emp.id}
                            className="rounded-xl bg-[var(--bg-cream)] p-3 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-bold text-[var(--ink-primary)]">
                                {item.emp.name}
                              </span>
                              <span className={`font-bold tabular-nums ${rateTextClass}`}>
                                {item.onTimeRate !== null
                                  ? `${item.onTimeRate}% Tepat Waktu`
                                  : 'Belum ada absen'}
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-white)] border border-[var(--border-subtle)]">
                              <div
                                style={{ width: `${item.onTimeRate ?? 0}%` }}
                                className={`h-full ${barFillClass}`}
                              />
                            </div>
                            <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                              {item.totalDays} hari hadir &middot; {item.lateDays} kali telat ({item.totalLateMinutes} mnt total)
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* 2. REKAP & PERSETUJUAN */}
          {section === 'operations' && (
            <div className="space-y-6">
              {totalPending === 0 ? (
                <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--brand-green)]/25 bg-[var(--brand-green-soft)] px-4 py-2.5 text-xs font-semibold text-[var(--brand-green)]">
                  <IconCheck className="w-4 h-4 shrink-0" />
                  Semua pengajuan kasbon dan izin sudah diproses.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                  {pendingKasbons.length > 0 && (
                    <section className="rounded-2xl border border-[var(--accent-coffee)]/40 bg-[var(--surface-white)] p-5 space-y-3">
                      <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                        Pengajuan Kasbon Menunggu ({pendingKasbons.length})
                      </h2>
                      <ul className="space-y-3">
                        {pendingKasbons.map((k) => {
                          const emp = state.users.find((u) => u.id === k.userId);
                          const isAdj = editingKasbonId === k.id;
                          const isBusy = processingApprovalId === k.id;
                          const isHigherThanRequested =
                            isAdj && Number(kasbonAdjustAmount || 0) > Number(k.amount || 0);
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
                                    {formatMonthID(k.monthKey)} &middot; {k.reason}
                                  </p>
                                </div>
                                <span className="text-base font-bold text-[var(--accent-coffee)] tabular-nums">
                                  {formatRupiah(k.amount)}
                                </span>
                              </div>
                              {isAdj ? (
                                <div className="space-y-2 rounded-xl bg-[var(--surface-white)] p-3 border border-[var(--border-subtle)]">
                                  <CurrencyInput
                                    id={`sa-k-${k.id}`}
                                    value={kasbonAdjustAmount}
                                    disabled={isBusy}
                                    onChange={(v) => {
                                      setKasbonAdjustAmount(v);
                                      setKasbonAdjustError('');
                                    }}
                                    placeholder="Nominal disetujui"
                                    className="w-full"
                                  />
                                  {isHigherThanRequested && (
                                    <p className="rounded-lg bg-[var(--accent-coffee-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-coffee)]">
                                      Perhatian: nominal disetujui lebih besar dari pengajuan awal ({formatRupiah(k.amount)}).
                                    </p>
                                  )}
                                  <input
                                    type="text"
                                    value={kasbonOwnerNote}
                                    disabled={isBusy}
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
                                      disabled={isBusy}
                                      onClick={() => setEditingKasbonId(null)}
                                      className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-xs font-bold disabled:opacity-50"
                                    >
                                      Batal
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={async () => {
                                        const num = Number(kasbonAdjustAmount || 0);
                                        if (num <= 0) {
                                          setKasbonAdjustError('Nominal harus lebih dari Rp 0.');
                                          return;
                                        }
                                        setProcessingApprovalId(k.id);
                                        try {
                                          await onUpdateKasbonStatus(k.id, 'Disetujui', {
                                            approvedAmount: num,
                                            ownerNote: kasbonOwnerNote.trim(),
                                          });
                                          setEditingKasbonId(null);
                                          loadMeta();
                                        } finally {
                                          setProcessingApprovalId(null);
                                        }
                                      }}
                                      className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-3 text-xs font-bold text-white disabled:opacity-50"
                                    >
                                      {isBusy ? 'Menyimpan...' : 'Setujui Nominal Ini'}
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      setConfirmDialog({
                                        title: `Tolak kasbon ${emp?.name || 'karyawan'}?`,
                                        description: `Pengajuan kasbon sebesar ${formatRupiah(k.amount)} akan ditandai Ditolak.`,
                                        confirmLabel: 'Ya, Tolak',
                                        tone: 'danger',
                                        onConfirm: async () => {
                                          setProcessingApprovalId(k.id);
                                          try {
                                            await onUpdateKasbonStatus(k.id, 'Ditolak');
                                            loadMeta();
                                          } finally {
                                            setProcessingApprovalId(null);
                                            setConfirmDialog(null);
                                          }
                                        },
                                      })
                                    }
                                    className="press-feedback min-h-11 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3.5 text-xs font-bold text-[var(--danger)] disabled:opacity-50"
                                  >
                                    Tolak
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={async () => {
                                      setProcessingApprovalId(k.id);
                                      try {
                                        await onUpdateKasbonStatus(k.id, 'Disetujui', {
                                          approvedAmount: k.amount,
                                        });
                                        loadMeta();
                                      } finally {
                                        setProcessingApprovalId(null);
                                      }
                                    }}
                                    className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-3.5 text-xs font-bold text-white disabled:opacity-50"
                                  >
                                    {isBusy ? 'Memproses...' : 'Setujui Penuh'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => {
                                      setEditingKasbonId(k.id);
                                      setKasbonAdjustAmount(String(k.amount || ''));
                                      setKasbonOwnerNote('');
                                      setKasbonAdjustError('');
                                    }}
                                    className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3.5 text-xs font-bold text-[var(--ink-primary)] disabled:opacity-50"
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
                          const isBusy = processingApprovalId === req.id;
                          return (
                            <li
                              key={req.id}
                              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] p-3.5 space-y-2.5"
                            >
                              <div>
                                <p className="text-sm font-bold text-[var(--ink-primary)]">
                                  {emp?.name || 'Karyawan'} &middot; {req.type}
                                </p>
                                <p className="text-xs text-[var(--ink-secondary)]">
                                  {formatDateID(req.dateKey)} &middot; {req.reason}
                                </p>
                              </div>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    setConfirmDialog({
                                      title: `Tolak izin ${emp?.name || 'karyawan'}?`,
                                      description: `Pengajuan ${req.type} pada ${formatDateID(req.dateKey)} akan ditandai Ditolak.`,
                                      confirmLabel: 'Ya, Tolak',
                                      tone: 'danger',
                                      onConfirm: async () => {
                                        setProcessingApprovalId(req.id);
                                        try {
                                          await onUpdateLeaveStatus(req.id, 'Ditolak');
                                          loadMeta();
                                        } finally {
                                          setProcessingApprovalId(null);
                                          setConfirmDialog(null);
                                        }
                                      },
                                    })
                                  }
                                  className="press-feedback min-h-11 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-4 text-xs font-bold text-[var(--danger)] disabled:opacity-50"
                                >
                                  Tolak
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={async () => {
                                    setProcessingApprovalId(req.id);
                                    try {
                                      await onUpdateLeaveStatus(req.id, 'Disetujui');
                                      loadMeta();
                                    } finally {
                                      setProcessingApprovalId(null);
                                    }
                                  }}
                                  className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-4 text-xs font-bold text-white disabled:opacity-50"
                                >
                                  {isBusy ? 'Memproses...' : 'Setujui'}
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

              {/* Filter & Tabel Rekap (Toolbar 2 baris terstruktur) */}
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4">
                <div className="space-y-3 border-b border-[var(--border-subtle)] pb-4">
                  {/* Baris 1: Tab + Tombol Aksi */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-1 rounded-xl bg-[var(--bg-cream)] p-1 border border-[var(--border-subtle)]">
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
                          className={`press-feedback min-h-10 rounded-lg px-3.5 text-xs font-bold whitespace-nowrap ${
                            recapTab === id
                              ? 'bg-[var(--brand-green)] text-white'
                              : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {recapTab === 'attendance' && (
                        <button
                          type="button"
                          disabled={allEmployees.length === 0}
                          onClick={() =>
                            setManualTarget({
                              emp: null,
                              dateKey: todayKey,
                              rec: null,
                            })
                          }
                          className="press-feedback min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-green)] px-3.5 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)] disabled:opacity-45 whitespace-nowrap"
                        >
                          <IconPlus className="w-4 h-4" />
                          Tambah Absen Manual
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={activeTabExportDisabled}
                        onClick={renderActiveTabExport}
                        className="press-feedback min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-3.5 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)] disabled:opacity-45 whitespace-nowrap"
                      >
                        <IconDownload className="w-4 h-4" />
                        Export CSV
                      </button>
                    </div>
                  </div>

                  {/* Baris 2: Filter Bulan & Karyawan Sejajar */}
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                      <label htmlFor="sa-recap-month" className="text-xs font-semibold text-[var(--ink-secondary)] whitespace-nowrap">
                        Bulan
                      </label>
                      <input
                        id="sa-recap-month"
                        type="month"
                        value={recapMonth}
                        onChange={(e) => setRecapMonth(e.target.value)}
                        className="h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-xs font-semibold tabular-nums text-[var(--ink-primary)]"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <label htmlFor="sa-recap-emp" className="text-xs font-semibold text-[var(--ink-secondary)] whitespace-nowrap">
                        Karyawan
                      </label>
                      <SelectControl
                        id="sa-recap-emp"
                        value={recapEmpId}
                        onChange={(e) => setRecapEmpId(e.target.value)}
                        className="min-w-[176px]"
                      >
                        <option value="all">Semua Karyawan</option>
                        {allEmployees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name}
                          </option>
                        ))}
                      </SelectControl>
                    </div>
                    {hasRecapFilterChanges && (
                      <button
                        type="button"
                        onClick={() => {
                          setRecapMonth(currentMonthKey);
                          setRecapEmpId('all');
                        }}
                        className="press-feedback min-h-11 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] px-3 text-xs font-bold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] whitespace-nowrap"
                      >
                        Reset Filter
                      </button>
                    )}
                  </div>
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
                                <td className="py-3 pr-3 font-medium whitespace-nowrap">{formatDateID(rec.dateKey)}</td>
                                <td className="py-3 pr-3 font-bold">{emp?.name || rec.userId}</td>
                                <td className="py-3 pr-3">
                                  <span className="font-semibold">{formatTimeID(rec.clockInAt)}</span>
                                  {rec.clockInDistance != null && (
                                    <span className="block text-[11px] text-[var(--ink-secondary)]">
                                      GPS {Math.round(rec.clockInDistance)} m
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 pr-3">
                                  <span className="font-semibold">{formatTimeID(rec.clockOutAt)}</span>
                                  {rec.clockOutDistance != null && (
                                    <span className="block text-[11px] text-[var(--ink-secondary)]">
                                      GPS {Math.round(rec.clockOutDistance)} m
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 pr-3 whitespace-nowrap">{dur !== null ? formatDuration(dur) : '-'}</td>
                                <td className="py-3 pr-3">
                                  <StatusBadge
                                    status={rec.lateMinutes > 0 ? 'Telat' : 'Tepat Waktu'}
                                    label={rec.lateMinutes > 0 ? `Telat ${rec.lateMinutes} mnt` : 'Tepat Waktu'}
                                  />
                                </td>
                                <td className="py-3 pr-3">
                                  <div className="flex items-center gap-1.5">
                                    {rec.clockInPhoto && (
                                      <button
                                        type="button"
                                        title="Lihat foto masuk"
                                        onClick={() =>
                                          setPhotoPreview({
                                            url: rec.clockInPhoto,
                                            title: `${emp?.name || ''} - Masuk (${rec.dateKey})`,
                                          })
                                        }
                                        className="press-feedback relative h-11 w-11 overflow-hidden rounded-xl border border-[var(--border-subtle)] shrink-0"
                                        aria-label={`Foto masuk ${emp?.name || ''}`}
                                      >
                                        <img src={rec.clockInPhoto} alt="Masuk" width="44" height="44" className="h-full w-full object-cover" />
                                        <span className="absolute bottom-0.5 right-0.5 rounded bg-[#231A14]/80 px-1 text-[9px] font-bold text-white">
                                          IN
                                        </span>
                                      </button>
                                    )}
                                    {rec.clockOutPhoto && (
                                      <button
                                        type="button"
                                        title="Lihat foto pulang"
                                        onClick={() =>
                                          setPhotoPreview({
                                            url: rec.clockOutPhoto,
                                            title: `${emp?.name || ''} - Pulang (${rec.dateKey})`,
                                          })
                                        }
                                        className="press-feedback relative h-11 w-11 overflow-hidden rounded-xl border border-[var(--border-subtle)] shrink-0"
                                        aria-label={`Foto pulang ${emp?.name || ''}`}
                                      >
                                        <img src={rec.clockOutPhoto} alt="Pulang" width="44" height="44" className="h-full w-full object-cover" />
                                        <span className="absolute bottom-0.5 right-0.5 rounded bg-[#231A14]/80 px-1 text-[9px] font-bold text-white">
                                          OUT
                                        </span>
                                      </button>
                                    )}
                                    {!rec.clockInPhoto && !rec.clockOutPhoto && (
                                      <span className="text-[var(--ink-secondary)]">-</span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 text-right">
                                  {emp && (
                                    <button
                                      type="button"
                                      onClick={() => setManualTarget({ emp, dateKey: rec.dateKey, rec })}
                                      className="press-feedback min-h-11 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-xs font-bold whitespace-nowrap"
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
                            <th className="py-2.5 pr-3">Tgl Ajuan</th>
                            <th className="py-2.5 pr-3">Karyawan</th>
                            <th className="py-2.5 pr-3">Bulan Potong</th>
                            <th className="py-2.5 pr-3">Diajukan</th>
                            <th className="py-2.5 pr-3">Disetujui</th>
                            <th className="py-2.5 pr-3">Alasan &amp; Catatan</th>
                            <th className="py-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]/70">
                          {filteredKasbons.map((k) => {
                            const emp = state.users.find((u) => u.id === k.userId);
                            const approvedVal = k.approvedAmount ?? k.amount;
                            const isAdjusted =
                              k.status === 'Disetujui' &&
                              k.approvedAmount != null &&
                              k.approvedAmount !== k.amount;
                            return (
                              <tr key={k.id} className="hover:bg-[var(--bg-cream)]/60">
                                <td className="py-3 pr-3 whitespace-nowrap text-[var(--ink-secondary)]">
                                  {k.createdAt ? formatDateID(k.createdAt.slice(0, 10)) : '-'}
                                </td>
                                <td className="py-3 pr-3 font-bold">{emp?.name || k.userId}</td>
                                <td className="py-3 pr-3 whitespace-nowrap">{formatMonthID(k.monthKey)}</td>
                                <td className="py-3 pr-3 whitespace-nowrap">{formatRupiah(k.amount)}</td>
                                <td className="py-3 pr-3 font-bold text-[var(--accent-coffee)] whitespace-nowrap">
                                  {k.status === 'Disetujui' ? (
                                    <span className="inline-flex items-center gap-1.5">
                                      {formatRupiah(approvedVal)}
                                      {isAdjusted && (
                                        <span className="rounded bg-[var(--accent-coffee-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-coffee)]">
                                          Disesuaikan
                                        </span>
                                      )}
                                    </span>
                                  ) : (
                                    '-'
                                  )}
                                </td>
                                <td className="py-3 pr-3">
                                  <p>{k.reason}</p>
                                  {k.ownerNote && (
                                    <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                                      Catatan: {k.ownerNote}
                                    </p>
                                  )}
                                </td>
                                <td className="py-3">
                                  <StatusBadge status={k.status} />
                                </td>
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
                                <td className="py-3 pr-3 whitespace-nowrap">{formatDateID(l.dateKey)}</td>
                                <td className="py-3 pr-3 font-bold">{emp?.name || l.userId}</td>
                                <td className="py-3 pr-3">{l.type}</td>
                                <td className="py-3 pr-3">{l.reason}</td>
                                <td className="py-3">
                                  <StatusBadge status={l.status} />
                                </td>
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

          {/* 3. GAJI & SLIP (Full-width Desktop) */}
          {section === 'payroll' && (
            <OwnerPayrollView
              layout="desktop"
              embedded
              users={state.users}
              records={state.records}
              shopConfig={state.shopConfig}
              payrollAdjustments={state.payrollAdjustments}
              kasbonRequests={state.kasbonRequests || []}
              payslips={state.payslips}
              onSaveAdjustment={onSaveAdjustment}
              onPublishPayslip={onPublishPayslip}
            />
          )}

          {/* 4. AKUN & SESI AKTIF (Segmented Sub-Tabs) */}
          {section === 'accounts' && (
            <div className="space-y-5">
              {/* Bar Sub-Tab Akun & Sesi */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex flex-wrap gap-1 rounded-xl bg-[var(--surface-white)] p-1 border border-[var(--border-subtle)]">
                  {[
                    ['staff', `Karyawan (${allEmployees.length})`],
                    ['admins', `Akun Admin (${adminAccounts.length})`],
                    ['sessions', `Sesi Aktif (${meta?.sessions?.length || 0})`],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={accountsTab === id}
                      onClick={() => setAccountsTab(id)}
                      className={`press-feedback min-h-10 rounded-lg px-4 text-xs font-bold whitespace-nowrap ${
                        accountsTab === id
                          ? 'bg-[var(--brand-green)] text-white'
                          : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {accountsTab === 'staff' && (
                <OwnerStaffView
                  layout="desktop"
                  embedded
                  users={state.users}
                  shopConfig={state.shopConfig}
                  onAddEmployee={onAddEmployee}
                  onUpdateEmployee={onUpdateEmployee}
                  onToggleEmployeeActive={onToggleEmployeeActive}
                  onDeleteEmployee={onDeleteEmployee}
                />
              )}

              {accountsTab === 'admins' && (
                <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4">
                  <div>
                    <h2 className="text-base font-bold text-[var(--ink-primary)]">
                      Akun Owner &amp; Superadmin
                    </h2>
                    <p className="text-xs text-[var(--ink-secondary)]">
                      Reset password darurat atau ubah nama dan username pengelola kedai.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {adminAccounts.map((acc) => (
                      <div
                        key={acc.id}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] p-4 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <p className="text-sm font-bold text-[var(--ink-primary)] truncate">
                            {acc.name}
                          </p>
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs text-[var(--ink-secondary)] truncate">
                              @{acc.username}
                            </span>
                            <StatusBadge
                              status={acc.role === 'superadmin' ? 'warning' : 'Disetujui'}
                              label={formatRoleLabel(acc.role)}
                              className="shrink-0"
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAdminId(acc.id);
                            setAdminName(acc.name);
                            setAdminUsername(acc.username);
                            setAdminPassword('');
                            setShowAdminPw(false);
                            setAdminFormStatus('');
                          }}
                          className="press-feedback min-h-11 shrink-0 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3.5 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)] whitespace-nowrap"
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
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <label htmlFor="sa-admin-name" className="block text-xs font-semibold text-[var(--ink-primary)]">
                            Nama Tampilan
                          </label>
                          <input
                            id="sa-admin-name"
                            type="text"
                            value={adminName}
                            onChange={(e) => setAdminName(e.target.value)}
                            placeholder="Nama pengelola"
                            className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm text-[var(--ink-primary)]"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="sa-admin-username" className="block text-xs font-semibold text-[var(--ink-primary)]">
                            Username Login
                          </label>
                          <input
                            id="sa-admin-username"
                            type="text"
                            autoCapitalize="none"
                            value={adminUsername}
                            onChange={(e) =>
                              setAdminUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))
                            }
                            placeholder="username"
                            className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm text-[var(--ink-primary)]"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="sa-admin-pw" className="block text-xs font-semibold text-[var(--ink-primary)]">
                            Password Baru (Opsional, min. 6)
                          </label>
                          <div className="relative">
                            <input
                              id="sa-admin-pw"
                              type={showAdminPw ? 'text' : 'password'}
                              autoComplete="new-password"
                              value={adminPassword}
                              onChange={(e) => setAdminPassword(e.target.value)}
                              placeholder="Kosongkan jika tidak diubah"
                              className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] pl-3 pr-11 text-sm text-[var(--ink-primary)]"
                            />
                            <button
                              type="button"
                              onClick={() => setShowAdminPw((v) => !v)}
                              aria-label={showAdminPw ? 'Sembunyikan password' : 'Lihat password'}
                              className="absolute right-1 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                            >
                              {showAdminPw ? <IconEyeOff className="w-4 h-4" /> : <IconEye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>
                      </div>
                      {adminFormStatus && (
                        <p role="alert" className="text-xs font-semibold text-[var(--danger)]">
                          {adminFormStatus}
                        </p>
                      )}
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={savingAdmin}
                          onClick={() => setEditingAdminId(null)}
                          className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-4 text-xs font-bold disabled:opacity-50"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          disabled={savingAdmin}
                          className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-4 text-xs font-bold text-white disabled:opacity-50"
                        >
                          {savingAdmin ? 'Menyimpan...' : 'Simpan Perubahan'}
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              )}

              {accountsTab === 'sessions' && (
                <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-3">
                  <div>
                    <h2 className="text-base font-bold text-[var(--ink-primary)]">
                      Sesi Login Aktif ({meta?.sessions?.length || 0})
                    </h2>
                    <p className="text-xs text-[var(--ink-secondary)]">
                      Cabut akses sesi perangkat lain jika akun dibuka di perangkat bersama atau mencurigakan.
                    </p>
                  </div>
                  {metaLoading && !meta ? (
                    <div className="space-y-2 py-2">
                      <div className="h-10 animate-pulse rounded-xl bg-[var(--surface-tint)]" />
                      <div className="h-10 animate-pulse rounded-xl bg-[var(--surface-tint)]" />
                    </div>
                  ) : !meta?.sessions?.length ? (
                    <p className="text-xs text-[var(--ink-secondary)] py-4">
                      Belum ada sesi aktif tercatat.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-[var(--border-subtle)] text-[var(--ink-secondary)]">
                            <th className="py-2.5 pr-3">Akun</th>
                            <th className="py-2.5 pr-3">Peran</th>
                            <th className="py-2.5 pr-3">ID Sesi</th>
                            <th className="py-2.5 pr-3">Masuk Pada</th>
                            <th className="py-2.5 pr-3">Kedaluwarsa</th>
                            <th className="py-2.5 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]/70">
                          {meta.sessions.map((s) => (
                            <tr key={s.tokenHash} className="hover:bg-[var(--bg-cream)]/50">
                              <td className="py-3 pr-3 font-bold text-[var(--ink-primary)]">
                                {s.userName}{' '}
                                {s.isCurrent && (
                                  <span className="ml-1 rounded bg-[var(--brand-green-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--brand-green)]">
                                    Perangkat Ini
                                  </span>
                                )}
                              </td>
                              <td className="py-3 pr-3">
                                <StatusBadge
                                  status={s.userRole === 'superadmin' ? 'warning' : s.userRole === 'owner' ? 'Disetujui' : 'neutral'}
                                  label={formatRoleLabel(s.userRole)}
                                />
                              </td>
                              <td className="py-3 pr-3 font-mono text-xs text-[var(--ink-secondary)]">
                                #{String(s.tokenHash || '').slice(0, 8)}
                              </td>
                              <td className="py-3 pr-3 tabular-nums whitespace-nowrap">{formatDateTimeID(s.createdAt)}</td>
                              <td className="py-3 pr-3 tabular-nums whitespace-nowrap">{formatDateTimeID(s.expiresAt)}</td>
                              <td className="py-3 text-right">
                                {!s.isCurrent && (
                                  <button
                                    type="button"
                                    disabled={revokingHash === s.tokenHash}
                                    onClick={() =>
                                      setConfirmDialog({
                                        title: `Paksa logout sesi ${s.userName}?`,
                                        description: `Sesi #${String(s.tokenHash || '').slice(0, 8)} (${formatRoleLabel(s.userRole)}) akan segera keluar dan perlu login ulang.`,
                                        confirmLabel: 'Ya, Paksa Logout',
                                        tone: 'danger',
                                        onConfirm: () => handleRevokeSessionConfirmed(s),
                                      })
                                    }
                                    className="press-feedback min-h-11 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3 text-xs font-bold text-[var(--danger)] disabled:opacity-50 whitespace-nowrap"
                                  >
                                    {revokingHash === s.tokenHash ? 'Mencabut...' : 'Paksa Logout'}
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
              )}
            </div>
          )}

          {/* 5. NOTIFIKASI & PUSH */}
          {section === 'notifications' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <form
                onSubmit={handleSaveIntegrations}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4"
              >
                <div>
                  <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                    Integrasi Telegram, Webhook &amp; Web Push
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
                    <p className="text-xs text-[var(--ink-secondary)]">
                      {isBrowserNotificationSupported()
                        ? enableBrowserNotif
                          ? 'Aktif — konsol ini siap menerima notifikasi'
                          : 'Nonaktif — aktifkan untuk terima notif absen'
                        : 'Tidak didukung browser ini'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enableBrowserNotif}
                    aria-label="Aktifkan Web Push di perangkat ini"
                    onClick={handleTogglePush}
                    className={`press-feedback min-h-11 shrink-0 inline-flex items-center gap-2 rounded-xl px-3.5 text-xs font-bold whitespace-nowrap ${
                      enableBrowserNotif
                        ? 'bg-[var(--brand-green)] text-white hover:bg-[var(--brand-green-dark)]'
                        : 'border border-[var(--border-control)] bg-[var(--surface-white)] text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block h-2.5 w-2.5 rounded-full ${
                        enableBrowserNotif ? 'bg-[#D7F5DF]' : 'bg-[var(--border-control)]'
                      }`}
                    />
                    {enableBrowserNotif ? 'Aktif' : 'Nonaktif'}
                  </button>
                </div>

                <div className="space-y-1">
                  <label htmlFor="sa-tg-token" className="block text-xs font-semibold text-[var(--ink-primary)]">
                    Telegram Bot Token
                  </label>
                  <div className="relative">
                    <input
                      id="sa-tg-token"
                      type={showTgToken ? 'text' : 'password'}
                      value={tgToken}
                      onChange={(e) => setTgToken(e.target.value)}
                      placeholder="123456789:AAH..."
                      className="w-full min-h-11 rounded-xl border border-[var(--border-control)] pl-3 pr-11 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTgToken((v) => !v)}
                      aria-label={showTgToken ? 'Sembunyikan token bot' : 'Tampilkan token bot'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    >
                      {showTgToken ? <IconEyeOff className="w-4 h-4" /> : <IconEye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Buat bot lewat @BotFather di Telegram, lalu cek Chat ID lewat @userinfobot.
                  </p>
                </div>

                <div className="space-y-1">
                  <label htmlFor="sa-tg-chat" className="block text-xs font-semibold text-[var(--ink-primary)]">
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
                  <label htmlFor="sa-webhook" className="block text-xs font-semibold text-[var(--ink-primary)]">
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

                {notifStatus?.text && (
                  <p
                    role={notifStatus.tone === 'error' ? 'alert' : 'status'}
                    className={`rounded-xl px-3 py-2.5 text-xs font-semibold ${
                      notifStatus.tone === 'error'
                        ? 'bg-[var(--danger-bg)] text-[var(--danger)] border border-[var(--danger)]/30'
                        : 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                    }`}
                  >
                    {notifStatus.text}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={notifTesting || savingIntegrations}
                    onClick={handleTestIntegrations}
                    className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-xs font-bold hover:bg-[var(--surface-tint)] disabled:opacity-50"
                  >
                    {notifTesting ? 'Mengirim...' : 'Tes Notifikasi'}
                  </button>
                  <button
                    type="submit"
                    disabled={savingIntegrations || notifTesting}
                    className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-3 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)] disabled:opacity-50"
                  >
                    {savingIntegrations ? 'Menyimpan...' : 'Simpan Integrasi'}
                  </button>
                </div>
              </form>

              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-3">
                <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                  Perangkat Web Push Terdaftar ({meta?.pushDevices?.length || 0})
                </h2>
                {metaLoading && !meta ? (
                  <div className="space-y-2 py-2">
                    <div className="h-14 animate-pulse rounded-xl bg-[var(--surface-tint)]" />
                  </div>
                ) : !meta?.pushDevices?.length ? (
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Belum ada perangkat yang mengaktifkan notifikasi Web Push.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {meta.pushDevices.map((d) => (
                      <li
                        key={d.endpoint}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-xs font-bold text-[var(--ink-primary)] truncate">
                              {d.userName}
                            </p>
                            <StatusBadge
                              status={d.userRole === 'superadmin' ? 'warning' : d.userRole === 'owner' ? 'Disetujui' : 'neutral'}
                              label={formatRoleLabel(d.userRole)}
                            />
                          </div>
                          <p
                            title={d.userAgent || d.endpoint}
                            className="text-xs font-medium text-[var(--ink-primary)] truncate"
                          >
                            {parseUserAgent(d.userAgent)}
                          </p>
                          <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                            Diperbarui: {formatDateTimeID(d.updatedAt)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={deletingEndpoint === d.endpoint}
                          onClick={() =>
                            setConfirmDialog({
                              title: `Hapus perangkat Web Push ${d.userName}?`,
                              description: `${parseUserAgent(d.userAgent)} tidak akan lagi menerima notifikasi push dari Nara Coffe sampai pengguna mengaktifkannya lagi.`,
                              confirmLabel: 'Ya, Hapus',
                              tone: 'danger',
                              onConfirm: () => handleDeletePushConfirmed(d),
                            })
                          }
                          className="press-feedback min-h-11 shrink-0 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3 text-xs font-bold text-[var(--danger)] disabled:opacity-50"
                        >
                          {deletingEndpoint === d.endpoint ? 'Menghapus...' : 'Hapus'}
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
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                    Backup &amp; Export Data
                  </h2>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                    Unduh salinan lengkap database (JSON) atau rekap absensi (CSV) sebagai arsip berkala.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={downloadingBackup}
                    onClick={handleDownloadBackupJson}
                    className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-4 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)] disabled:opacity-50"
                  >
                    {downloadingBackup ? 'Menyiapkan Backup...' : 'Download Backup JSON'}
                  </button>
                  <button
                    type="button"
                    disabled={state.records.length === 0}
                    onClick={() => exportRecapCSV(state.users, state.records)}
                    className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-4 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)] disabled:opacity-45"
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

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[var(--ink-secondary)]">
                      Pilih batas usia foto yang akan dihapus:
                    </p>
                    <div className="inline-flex flex-wrap gap-1 rounded-xl bg-[var(--bg-cream)] p-1 border border-[var(--border-subtle)]">
                      {[30, 60, 90].map((d) => (
                        <button
                          key={d}
                          type="button"
                          aria-pressed={cleanupDays === d}
                          onClick={() => setCleanupDays(d)}
                          className={`press-feedback min-h-10 rounded-lg px-3.5 text-xs font-bold ${
                            cleanupDays === d
                              ? 'bg-[var(--accent-coffee)] text-white'
                              : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          &gt; {d} Hari
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <button
                      type="button"
                      disabled={cleaningPhotos}
                      onClick={() =>
                        setConfirmDialog({
                          title: `Hapus foto selfie lebih tua dari ${cleanupDays} hari?`,
                          description: `Semua file foto absensi yang berusia lebih dari ${cleanupDays} hari akan dihapus permanen dari Storage. Catatan jam masuk/pulang dan data gaji tetap aman.`,
                          confirmLabel: `Ya, Bersihkan Foto >${cleanupDays} Hr`,
                          tone: 'danger',
                          onConfirm: handleCleanupPhotos,
                        })
                      }
                      className="press-feedback min-h-11 rounded-xl bg-[var(--ink-primary)] px-4 text-xs font-bold text-white hover:bg-[#3A2B21] disabled:opacity-50"
                    >
                      {cleaningPhotos ? 'Membersihkan...' : `Bersihkan Foto >${cleanupDays} Hari`}
                    </button>
                  </div>

                  {cleanupStatus?.text && (
                    <p
                      role={cleanupStatus.tone === 'error' ? 'alert' : 'status'}
                      className={`rounded-xl px-3 py-2.5 text-xs font-semibold ${
                        cleanupStatus.tone === 'error'
                          ? 'bg-[var(--danger-bg)] text-[var(--danger)] border border-[var(--danger)]/30'
                          : 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                      }`}
                    >
                      {cleanupStatus.text}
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
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5 leading-relaxed">
                    Menghapus seluruh catatan absensi, izin, kasbon, penyesuaian, dan slip gaji secara permanen. Akun karyawan, Owner, Superadmin, dan pengaturan kedai tetap dipertahankan.
                  </p>
                </div>

                <div className="rounded-xl bg-[var(--danger-bg)] border border-[var(--danger)]/25 p-3.5 space-y-2 text-xs">
                  <p className="font-bold text-[var(--danger)] tabular-nums">
                    Akan menghapus permanen: {meta?.stats?.attendanceCount ?? state.records.length} absen,{' '}
                    {meta?.stats?.leavesCount ?? state.leaveRequests.length} izin,{' '}
                    {meta?.stats?.kasbonsCount ?? (state.kasbonRequests || []).length} kasbon,{' '}
                    {meta?.stats?.payslipsCount ?? state.payslips.length} slip gaji.
                  </p>
                  <button
                    type="button"
                    disabled={downloadingBackup}
                    onClick={handleDownloadBackupJson}
                    className="font-bold text-[var(--ink-primary)] underline hover:text-[var(--brand-green)] disabled:opacity-50"
                  >
                    {downloadingBackup ? 'Menyiapkan Backup JSON...' : 'Download Backup JSON Dulu sebelum Reset'}
                  </button>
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
                      onShowToast('Seluruh data operasional berhasil di-reset.', 'success');
                    } catch (err) {
                      onShowToast(err?.message || 'Gagal mereset data.', 'error');
                    } finally {
                      setResetting(false);
                    }
                  }}
                  className="press-feedback min-h-11 rounded-xl bg-[var(--danger)] px-4 text-xs font-bold text-white hover:bg-[#911B12] disabled:bg-[var(--surface-tint)] disabled:text-[var(--ink-secondary)] disabled:border disabled:border-[var(--border-subtle)] disabled:opacity-100"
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

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <IconSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--ink-secondary)]" />
                    <input
                      type="search"
                      aria-label="Cari pelaku atau detail audit"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Cari pelaku atau detail..."
                      className="h-11 w-52 sm:w-60 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] pl-9 pr-3 text-xs text-[var(--ink-primary)]"
                    />
                  </div>

                  <SelectControl
                    ariaLabel="Filter aksi audit"
                    value={auditFilter}
                    onChange={(e) => setAuditFilter(e.target.value)}
                    className="min-w-[180px]"
                  >
                    <option value="ALL">Semua Aksi</option>
                    <optgroup label="Autentikasi & Sesi">
                      <option value="LOGIN">Login</option>
                      <option value="REVOKE_SESSION">Paksa Logout</option>
                    </optgroup>
                    <optgroup label="Operasional">
                      <option value="UPSERT_ATTENDANCE">Koreksi Absen</option>
                      <option value="DELETE_ATTENDANCE">Hapus Absen</option>
                      <option value="UPDATE_KASBON">Persetujuan Kasbon</option>
                      <option value="UPDATE_LEAVE">Persetujuan Izin</option>
                    </optgroup>
                    <optgroup label="Sistem & Data">
                      <option value="UPSERT_ACCOUNT">Ubah / Tambah Akun</option>
                      <option value="DELETE_ACCOUNT">Hapus Akun</option>
                      <option value="UPDATE_SHOP_CONFIG">Pengaturan Kedai</option>
                      <option value="CLEANUP_PHOTOS">Bersihkan Foto</option>
                      <option value="DELETE_PUSH_DEVICE">Hapus Perangkat Push</option>
                      <option value="RESET_DATA">Reset Data</option>
                    </optgroup>
                  </SelectControl>

                  <button
                    type="button"
                    disabled={filteredAuditLogs.length === 0}
                    onClick={() => exportAuditLogCSV(filteredAuditLogs, AUDIT_ACTION_META)}
                    className="press-feedback min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-3.5 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)] disabled:opacity-45 whitespace-nowrap"
                  >
                    <IconDownload className="w-4 h-4" />
                    Export Log CSV
                  </button>
                </div>
              </div>

              {metaLoading && !meta ? (
                <div className="space-y-2 py-2">
                  <div className="h-10 animate-pulse rounded-xl bg-[var(--surface-tint)]" />
                  <div className="h-10 animate-pulse rounded-xl bg-[var(--surface-tint)]" />
                  <div className="h-10 animate-pulse rounded-xl bg-[var(--surface-tint)]" />
                </div>
              ) : filteredAuditLogs.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--ink-secondary)]">
                  Tidak ada log aktivitas yang cocok dengan filter saat ini.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[var(--ink-secondary)]">
                        <th className="py-2.5 pr-3">Waktu</th>
                        <th className="py-2.5 pr-3">Pelaku</th>
                        <th className="py-2.5 pr-3">Aksi</th>
                        <th className="py-2.5">Detail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]/70">
                      {filteredAuditLogs.map((log) => {
                        const actionMeta = AUDIT_ACTION_META[log.action] || {
                          label: log.action,
                          tone: 'neutral',
                        };
                        return (
                          <tr key={log.id} className="hover:bg-[var(--bg-cream)]/60">
                            <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums text-[var(--ink-secondary)]">
                              {formatDateTimeID(log.createdAt)}
                            </td>
                            <td className="py-2.5 pr-3">
                              <span className="font-bold text-[var(--ink-primary)]">
                                {log.actorName}
                              </span>{' '}
                              <span className="text-[var(--ink-secondary)]">
                                &middot; {formatRoleLabel(log.actorRole)}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-bold ${getAuditPillClasses(
                                  actionMeta.tone
                                )}`}
                              >
                                {actionMeta.label}
                              </span>
                            </td>
                            <td className="py-2.5 text-[var(--ink-secondary)]">{log.detail}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </main>
      </div>

      {/* Modal Tambah / Koreksi Absen Manual */}
      {manualTarget && (
        <ManualAttendanceModal
          employee={manualTarget.emp}
          employees={state.users}
          dateKey={manualTarget.dateKey}
          existingRecord={manualTarget.rec}
          onSave={onManualAttendance}
          onDelete={onDeleteAttendance}
          onClose={() => setManualTarget(null)}
        />
      )}

      {/* Lightbox Preview Foto Selfie */}
      {photoPreview && (
        <Modal
          open={Boolean(photoPreview)}
          onClose={() => setPhotoPreview(null)}
          titleId="photo-preview-title"
          panelClassName="p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <p
              id="photo-preview-title"
              className="text-xs font-bold text-[var(--ink-primary)] truncate"
            >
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
        </Modal>
      )}

      {/* Dialog Konfirmasi Aksi Destruktif / Sensitif */}
      <ConfirmDialog
        open={Boolean(confirmDialog)}
        title={confirmDialog?.title || ''}
        description={confirmDialog?.description || ''}
        confirmLabel={confirmDialog?.confirmLabel || 'Ya, Lanjutkan'}
        tone={confirmDialog?.tone || 'danger'}
        loading={Boolean(
          cleaningPhotos || revokingHash || deletingEndpoint || processingApprovalId
        )}
        onCancel={() => setConfirmDialog(null)}
        onConfirm={() => confirmDialog?.onConfirm?.()}
      />
    </div>
  );
}

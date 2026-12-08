import { useEffect, useRef, useState } from 'react';
import {
  calculateLateMinutes,
  DEFAULT_SHOP_CONFIG,
  DEFAULT_USERS,
  formatTimeID,
  getTodayKey,
  loadAppState,
  saveAppState,
} from './utils/storage';
import { formatDistance } from './utils/geo';
import { formatMonthID, formatRupiah } from './utils/payroll';
import {
  dispatchOwnerNotification,
  evaluateGpsQuality,
  showLocalBrowserNotification,
} from './utils/notify';
import {
  syncExistingWebPushSubscription,
  unsubscribeDeviceFromWebPush,
} from './utils/webPush';
import { isDatabaseConnected, isLocalDbEnabled } from './lib/supabase';
import {
  clearSessionToken,
  dbCleanupOldPhotos,
  dbDeleteAttendance,
  dbDeleteEmployee,
  dbDeleteOffDayOverride,
  dbInsertKasbon,
  dbInsertLeave,
  dbInsertOvertimeBatch,
  dbLogin,
  dbLogout,
  dbMarkManagerReportRead,
  dbRecordAttendanceServer,
  dbSaveShopConfig,
  dbSendWebPush,
  dbSubmitManagerReport,
  dbUpdateEmployeeSchedule,
  dbUpdateKasbonStatus,
  dbUpdateLeaveStatus,
  dbUpdateOvertimeStatus,
  dbUploadLeaveSkd,
  dbUpsertAdjustment,
  dbUpsertAttendance,
  dbUpsertEmployee,
  dbUpsertOffDayOverride,
  dbUpsertPayslip,
  fetchAllFromSupabase,
  getSessionToken,
  subscribeRealtimeSignals,
  uploadCompressedPhoto,
} from './services/db';
import {
  IconClock,
  IconHistory,
  IconLeave,
  IconRecap,
  IconSettings,
  IconSwitch,
  IconTeam,
  IconWallet,
} from './components/Icons';
import AttendanceSheet from './components/AttendanceSheet';
import AccountSwitcherSheet from './components/AccountSwitcherSheet';
import LoginScreen from './components/LoginScreen';
import {
  EmployeeHistory,
  EmployeeHome,
  EmployeeLeave,
  EmployeePayslips,
} from './components/EmployeeViews';
import {
  ManagerLeavesTab,
  ManagerPersonalTab,
  ManagerReportTab,
  ManagerScheduleTab,
  ManagerTeamTab,
} from './components/ManagerViews';
import { OwnerSettings, OwnerToday } from './components/OwnerViews';
import OwnerStaffView from './components/OwnerStaffView';
import OwnerPayrollView from './components/OwnerPayrollView';
import SuperadminDashboard from './components/SuperadminDashboard';

const LEGACY_AUTH_SESSION_KEY = 'nara_coffe_logged_in_user_id';
const LEGACY_APP_STATE_KEY = 'nara_coffe_attendance_v1';

const EMPTY_CONNECTED_STATE = {
  users: [],
  shopConfig: DEFAULT_SHOP_CONFIG,
  records: [],
  leaveRequests: [],
  kasbonRequests: [],
  overtimeRequests: [],
  offDayOverrides: [],
  managerReports: [],
  payrollAdjustments: {},
  payslips: [],
  activeUserId: null,
};

export default function App() {
  const [state, setState] = useState(() =>
    isDatabaseConnected ? EMPTY_CONNECTED_STATE : loadAppState()
  );
  const [activeTab, setActiveTab] = useState('home');
  const [ownerHomeResetSignal, setOwnerHomeResetSignal] = useState(0);
  const [managerHomeResetSignal, setManagerHomeResetSignal] = useState(0);
  const [deepLinkTarget, setDeepLinkTarget] = useState(null); // { section, subtab, ts }
  const [attendanceMode, setAttendanceMode] = useState(null);
  const [showAccountSwitcher, setShowAccountSwitcher] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const [hasSession, setHasSession] = useState(() =>
    isDatabaseConnected ? Boolean(getSessionToken()) : false
  );
  const [dbLoading, setDbLoading] = useState(() =>
    isDatabaseConnected ? Boolean(getSessionToken()) : false
  );
  const [dbError, setDbError] = useState('');
  const [loggedInUserId, setLoggedInUserId] = useState(null);

  useEffect(() => {
    if (!isDatabaseConnected) {
      saveAppState(state);
      return;
    }
    try {
      localStorage.removeItem(LEGACY_AUTH_SESSION_KEY);
      localStorage.removeItem(LEGACY_APP_STATE_KEY);
    } catch {
      // Abaikan
    }
  }, [state]);

  const syncFromSupabase = async ({ silent = false } = {}) => {
    if (!isDatabaseConnected || !getSessionToken()) return;
    if (!silent) {
      setDbLoading(true);
      setDbError('');
    }
    try {
      const remote = await fetchAllFromSupabase();
      if (remote) {
        setLoggedInUserId(remote.currentUserId);
        setHasSession(true);
        setState((prev) => {
          // Pada silent refresh untuk Owner, deteksi absen/izin/kasbon baru untuk notifikasi browser
          if (silent && prev.users.length > 0) {
            const me = remote.users.find((u) => u.id === remote.currentUserId);
            if (me?.role === 'owner') {
              const prevRecMap = new Map(prev.records.map((r) => [r.id, r]));
              for (const rec of remote.records) {
                const old = prevRecMap.get(rec.id);
                const isNewIn = !old && rec.clockInAt;
                const isNewOut = old && !old.clockOutAt && rec.clockOutAt;
                if (isNewIn || isNewOut) {
                  const emp = remote.users.find((u) => u.id === rec.userId);
                  const empName = emp?.name || 'Karyawan';
                  const actionText = isNewOut
                    ? `Absen Pulang pukul ${formatTimeID(rec.clockOutAt)}`
                    : `Absen Masuk pukul ${formatTimeID(rec.clockInAt)}`;
                  showToast(`${empName}: ${actionText}`);
                  if (remote.shopConfig.enableBrowserNotif) {
                    showLocalBrowserNotification(
                      `${remote.shopConfig.shopName} | Absensi Baru`,
                      `${empName} baru saja ${actionText}`,
                      { onClick: () => applyNotificationRoute('/?tab=home&section=attendance') }
                    );
                  }
                }
              }

              const prevLeaveIds = new Set(prev.leaveRequests.map((l) => l.id));
              for (const req of remote.leaveRequests) {
                if (!prevLeaveIds.has(req.id)) {
                  const emp = remote.users.find((u) => u.id === req.userId);
                  const empName = emp?.name || 'Karyawan';
                  showToast(`Pengajuan ${req.type} baru dari ${empName}`);
                  if (remote.shopConfig.enableBrowserNotif) {
                    showLocalBrowserNotification(
                      `${remote.shopConfig.shopName} | Pengajuan ${req.type}`,
                      `${empName}: ${req.reason}`,
                      { onClick: () => applyNotificationRoute('/?tab=home&section=leave') }
                    );
                  }
                }
              }

              const prevKasbonIds = new Set((prev.kasbonRequests || []).map((k) => k.id));
              for (const req of remote.kasbonRequests || []) {
                if (!prevKasbonIds.has(req.id)) {
                  const emp = remote.users.find((u) => u.id === req.userId);
                  const empName = emp?.name || 'Karyawan';
                  showToast(`Pengajuan kasbon ${formatRupiah(req.amount)} dari ${empName}`);
                  if (remote.shopConfig.enableBrowserNotif) {
                    showLocalBrowserNotification(
                      `${remote.shopConfig.shopName} | Pengajuan Kasbon`,
                      `${empName} mengajukan kasbon ${formatRupiah(req.amount)} (${req.reason})`,
                      { onClick: () => applyNotificationRoute('/?tab=home&section=kasbon') }
                    );
                  }
                }
              }
            } else if (me) {
              // Notifikasi realtime ke Karyawan (Slip Gaji terbit, status Izin & Kasbon berubah)
              const prevSlipIds = new Set((prev.payslips || []).map((p) => p.id));
              for (const slip of remote.payslips || []) {
                if (!prevSlipIds.has(slip.id)) {
                  const msg = `Slip gaji ${formatMonthID(slip.monthKey)} telah diterbitkan oleh Owner.`;
                  showToast(msg);
                  showLocalBrowserNotification(
                    `${remote.shopConfig.shopName} | Slip Gaji Terbit`,
                    msg,
                    { onClick: () => applyNotificationRoute('/?tab=payslip') }
                  );
                }
              }

              const prevLeaveMap = new Map(prev.leaveRequests.map((l) => [l.id, l]));
              for (const req of remote.leaveRequests) {
                const old = prevLeaveMap.get(req.id);
                if (old && old.status !== req.status) {
                  const msg = `Pengajuan ${req.type} (${req.dateKey}) Anda: ${req.status}.`;
                  showToast(msg);
                  showLocalBrowserNotification(
                    `${remote.shopConfig.shopName} | Status Pengajuan`,
                    msg,
                    { onClick: () => applyNotificationRoute('/?tab=leave&subtab=leave') }
                  );
                }
              }

              const prevKasbonMap = new Map((prev.kasbonRequests || []).map((k) => [k.id, k]));
              for (const req of remote.kasbonRequests || []) {
                const old = prevKasbonMap.get(req.id);
                if (old && old.status !== req.status) {
                  const hasCustomAmount =
                    req.status === 'Disetujui' &&
                    req.approvedAmount !== null &&
                    req.approvedAmount !== undefined &&
                    req.approvedAmount !== req.amount;
                  const msg = hasCustomAmount
                    ? `Kasbon Anda disetujui sebesar ${formatRupiah(req.approvedAmount)} (dari pengajuan ${formatRupiah(req.amount)}).`
                    : `Pengajuan kasbon ${formatRupiah(req.amount)} Anda: ${req.status}.`;
                  showToast(msg);
                  showLocalBrowserNotification(
                    `${remote.shopConfig.shopName} | Status Kasbon`,
                    msg,
                    { onClick: () => applyNotificationRoute('/?tab=leave&subtab=kasbon') }
                  );
                }
              }
            }
          }

          return {
            ...prev,
            ...remote,
            activeUserId: remote.currentUserId || prev.activeUserId,
          };
        });
      }
    } catch (err) {
      if (err?.isAuthError) {
        clearSessionToken();
        setHasSession(false);
        setLoggedInUserId(null);
        setState(EMPTY_CONNECTED_STATE);
        setDbError('');
      } else if (!silent) {
        setDbError(
          err.message ||
            (isLocalDbEnabled
              ? 'Gagal menyambung ke database lokal.'
              : 'Gagal menyambung ke database Supabase.')
        );
      }
    } finally {
      if (!silent) setDbLoading(false);
    }
  };

  const applyNotificationRoute = (rawUrl) => {
    try {
      const parsed = new URL(rawUrl, window.location.origin);
      const tab = parsed.searchParams.get('tab');
      const section = parsed.searchParams.get('section');
      const subtab = parsed.searchParams.get('subtab');
      const allowedTabs = new Set([
        'home',
        'history',
        'payslip',
        'leave',
        'staff',
        'payroll',
        'settings',
      ]);
      if (tab && allowedTabs.has(tab)) {
        setActiveTab(tab);
      }
      if (section || subtab) {
        setDeepLinkTarget({ section: section || '', subtab: subtab || '', ts: Date.now() });
      }
      if (parsed.search) {
        window.history.replaceState({}, '', '/');
      }
    } catch {
      // Abaikan URL tidak valid
    }
  };

  useEffect(() => {
    if (window.location.search) {
      applyNotificationRoute(window.location.href);
    }
    if (!('serviceWorker' in navigator)) return undefined;
    const onSwMessage = (event) => {
      if (event.data?.type === 'NARA_NAVIGATE' && event.data?.url) {
        applyNotificationRoute(event.data.url);
        syncFromSupabase({ silent: true });
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, []);

  useEffect(() => {
    if (isDatabaseConnected && getSessionToken()) {
      syncFromSupabase();
    }
  }, []);

  // Realtime Broadcast 2 arah (Owner & Karyawan) + sinkronisasi saat tab dibuka kembali
  useEffect(() => {
    if (!isDatabaseConnected || !loggedInUserId) return;

    syncExistingWebPushSubscription();

    let debounceTimer = null;
    const triggerSilentSync = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        syncFromSupabase({ silent: true });
      }, 250);
    };

    const unsubscribe = subscribeRealtimeSignals(() => {
      triggerSilentSync();
    });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncFromSupabase({ silent: true });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibility);
      if (debounceTimer) clearTimeout(debounceTimer);
    };
  }, [loggedInUserId]);

  const showToast = (msg, explicitTone) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    if (!msg) {
      setToast(null);
      return;
    }
    const text = typeof msg === 'string' ? msg : msg.text || '';
    const tone =
      explicitTone ||
      (typeof msg === 'object' && msg.tone) ||
      (/^(gagal|error|tidak )/i.test(text) ? 'error' : 'info');
    setToast({ text, tone });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3600);
  };

  useEffect(
    () => () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    },
    []
  );

  const handleLogin = async (username, password) => {
    const result = await dbLogin(username, password);
    setHasSession(true);
    setLoggedInUserId(result.user.id);
    setActiveTab('home');
    await syncFromSupabase();
    showToast(`Selamat datang, ${result.user.name}.`);
  };

  const handleLogout = async () => {
    await unsubscribeDeviceFromWebPush();
    await dbLogout();
    setHasSession(false);
    setLoggedInUserId(null);
    setState(EMPTY_CONNECTED_STATE);
    setActiveTab('home');
  };

  // Loading & Error state saat menyambung ke Supabase (R-27)
  if (isDatabaseConnected && dbLoading) {
    return (
      <div className="app-shell mx-auto w-full max-w-md flex flex-col items-center justify-center p-6 text-center space-y-3">
        <img
          src="/logo.png"
          alt="Logo Nara Coffe"
          width="64"
          height="64"
          className="h-16 w-16 rounded-full border border-[var(--border-subtle)] bg-white p-1"
        />
        <p className="font-display text-lg font-bold text-[var(--ink-primary)]">
          Menghubungkan ke Nara Coffe...
        </p>
        <p className="text-xs text-[var(--ink-secondary)]">
          Memuat data absensi dan tim dari server.
        </p>
      </div>
    );
  }

  if (isDatabaseConnected && dbError) {
    return (
      <div className="app-shell mx-auto w-full max-w-md flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div
          role="alert"
          className="w-full rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger-bg)] p-5 space-y-2 text-[var(--danger)]"
        >
          <p className="text-sm font-bold">
            {isLocalDbEnabled ? 'Gagal memuat database lokal' : 'Gagal memuat database Supabase'}
          </p>
          <p className="text-xs leading-relaxed">{dbError}</p>
        </div>
        <button
          type="button"
          onClick={syncFromSupabase}
          className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-5 py-2.5 text-sm font-bold text-white"
        >
          Coba Sambung Ulang
        </button>
      </div>
    );
  }

  // Jika mode database aktif dan belum memiliki sesi terverifikasi, tampilkan layar Login
  if (
    isDatabaseConnected &&
    (!hasSession || !loggedInUserId || !state.users.some((u) => u.id === loggedInUserId))
  ) {
    return (
      <LoginScreen
        shopName={state.shopConfig.shopName}
        onLogin={handleLogin}
      />
    );
  }

  const effectiveUserId = isDatabaseConnected ? loggedInUserId : state.activeUserId;
  const activeUser =
    state.users.find((u) => u.id === effectiveUserId) || state.users[0];
  const isOwner = activeUser.role === 'owner';
  const isManager = activeUser.role === 'manager';
  const isSuperadmin = activeUser.role === 'superadmin';

  const todayKey = getTodayKey();
  const todayRecord = state.records.find(
    (r) => r.userId === activeUser.id && r.dateKey === todayKey
  );

  const handleSelectAccount = (userId) => {
    setState((prev) => ({ ...prev, activeUserId: userId }));
    setActiveTab('home');
  };

  const handleQuickSetShopLocation = async (lat, lng) => {
    const nextConfig = { ...state.shopConfig, lat, lng };
    setState((prev) => ({ ...prev, shopConfig: nextConfig }));
    try {
      await dbSaveShopConfig(nextConfig);
      showToast('Titik GPS Nara Coffe berhasil diatur.');
    } catch (err) {
      showToast(`Gagal simpan GPS ke server: ${err.message}`);
    }
  };

  const handleConfirmAttendance = async ({
    mode,
    photoDataUrl,
    distanceMeters,
    coords,
    timestamp,
  }) => {
    const key = getTodayKey(new Date(timestamp));
    const photoPath = `selfies/${activeUser.id}/${key}-${mode}.jpg`;
    let storedPhotoUrl = '';
    try {
      storedPhotoUrl = await uploadCompressedPhoto(photoDataUrl, photoPath);
    } catch (err) {
      showToast(err?.message || 'Gagal mengunggah foto selfie. Coba lagi.');
      return;
    }
    const gpsCheck = evaluateGpsQuality(coords);

    // Jika Supabase aktif, gunakan waktu server PostgreSQL (anti manipulasi jam HP)
    let serverRecord = null;
    if (isDatabaseConnected) {
      serverRecord = await dbRecordAttendanceServer({
        userId: activeUser.id,
        mode,
        photoUrl: storedPhotoUrl,
        distanceMeters,
        gpsAccuracy: gpsCheck.accuracy,
        gpsFlag: gpsCheck.flag,
      });
    }

    let savedRecord = serverRecord;
    setState((prev) => {
      if (serverRecord) {
        const others = prev.records.filter((r) => r.id !== serverRecord.id);
        return { ...prev, records: [serverRecord, ...others] };
      }

      const existingIdx = prev.records.findIndex(
        (r) => r.userId === activeUser.id && r.dateKey === key
      );

      if (mode === 'in' && existingIdx === -1) {
        const lateMinutes = calculateLateMinutes(
          timestamp,
          activeUser.shiftStart,
          prev.shopConfig.lateToleranceMinutes
        );
        savedRecord = {
          id: `${activeUser.id}-${key}`,
          userId: activeUser.id,
          dateKey: key,
          clockInAt: timestamp,
          clockInPhoto: storedPhotoUrl,
          clockInDistance: distanceMeters,
          clockOutAt: null,
          clockOutPhoto: null,
          clockOutDistance: undefined,
          gpsAccuracy: gpsCheck.accuracy,
          gpsFlag: gpsCheck.flag,
          lateMinutes,
        };
        return { ...prev, records: [savedRecord, ...prev.records] };
      }

      if (mode === 'out' && existingIdx !== -1) {
        const updated = [...prev.records];
        savedRecord = {
          ...updated[existingIdx],
          clockOutAt: timestamp,
          clockOutPhoto: storedPhotoUrl,
          clockOutDistance: distanceMeters,
          gpsAccuracy: gpsCheck.accuracy ?? updated[existingIdx].gpsAccuracy,
          gpsFlag: gpsCheck.flag || updated[existingIdx].gpsFlag || '',
        };
        updated[existingIdx] = savedRecord;
        return { ...prev, records: updated };
      }

      return prev;
    });

    setAttendanceMode(null);
    if (savedRecord) {
      try {
        if (!serverRecord) {
          await dbUpsertAttendance(savedRecord);
        }
        const timeStr =
          mode === 'in'
            ? formatTimeID(savedRecord.clockInAt)
            : formatTimeID(savedRecord.clockOutAt);
        const flagSuffix = savedRecord.gpsFlag ? `\nCatatan: ${savedRecord.gpsFlag}` : '';
        const notifTitle = `${state.shopConfig.shopName} | ${
          mode === 'in' ? 'Absen Masuk' : 'Absen Pulang'
        }`;
        const notifBody = `${activeUser.name} ${
          mode === 'in' ? 'masuk' : 'pulang'
        } pukul ${timeStr} (jarak ${formatDistance(distanceMeters)}).${flagSuffix}`;
        dispatchOwnerNotification(state.shopConfig, {
          title: notifTitle,
          message: notifBody,
        });
        dbSendWebPush({
          target: 'owners',
          title: notifTitle,
          body: notifBody,
          tag: `att-${activeUser.id}-${mode}`,
          url: '/?tab=home&section=attendance',
        });
        showToast(
          mode === 'in'
            ? 'Absen masuk berhasil disimpan.'
            : 'Absen pulang berhasil disimpan.'
        );
      } catch (err) {
        showToast(`Tersimpan lokal, gagal sinkron server: ${err.message}`);
      }
    }
  };

  const handleSubmitLeave = async ({
    userId,
    type,
    dateKey,
    reason,
    skdPhotoDataUrl = '',
  }) => {
    const leaveId = `leave-${Date.now()}`;
    const createdAt = new Date().toISOString();
    let skdPhotoUrl = '';
    if (type === 'Sakit' && skdPhotoDataUrl) {
      try {
        skdPhotoUrl = await uploadCompressedPhoto(
          skdPhotoDataUrl,
          `skd/${userId}/${leaveId}.jpg`
        );
      } catch (err) {
        showToast(err?.message || 'Gagal mengunggah foto SKD.');
        return;
      }
    }
    const skdDeadlineAt =
      type === 'Sakit'
        ? new Date(new Date(createdAt).getTime() + 2 * 24 * 60 * 60 * 1000).toISOString()
        : '';

    const newReq = {
      id: leaveId,
      userId,
      type,
      dateKey,
      reason,
      status: 'Menunggu',
      skdPhotoUrl,
      skdUploadedAt: skdPhotoUrl ? createdAt : '',
      skdDeadlineAt,
      skdLate: false,
      skdStatus: type === 'Sakit' ? (skdPhotoUrl ? 'pending' : 'none') : 'none',
      isPaidSick: false,
      reviewedByName: '',
      createdAt,
    };
    setState((prev) => ({
      ...prev,
      leaveRequests: [newReq, ...prev.leaveRequests],
    }));
    try {
      const saved = await dbInsertLeave(newReq);
      if (saved) {
        setState((prev) => ({
          ...prev,
          leaveRequests: prev.leaveRequests.map((l) => (l.id === leaveId ? saved : l)),
        }));
      }
      const leaveTitle = `${state.shopConfig.shopName} | Pengajuan ${type}`;
      const leaveBody = `${activeUser.name} mengajukan ${type} untuk ${dateKey}: ${reason}`;
      dispatchOwnerNotification(state.shopConfig, {
        title: leaveTitle,
        message: leaveBody,
      });
      dbSendWebPush({
        target: 'owners',
        title: leaveTitle,
        body: leaveBody,
        tag: `leave-${newReq.id}`,
        url: '/?tab=home&section=leave',
      });
    } catch (err) {
      showToast(`Gagal sinkron izin ke server: ${err.message}`);
    }
  };

  const handleUploadLeaveSkd = async (leaveId, photoDataUrl) => {
    const target = state.leaveRequests.find((l) => l.id === leaveId);
    if (!target) return;
    let storedUrl = '';
    try {
      storedUrl = await uploadCompressedPhoto(
        photoDataUrl,
        `skd/${target.userId}/${leaveId}-${Date.now()}.jpg`
      );
    } catch (err) {
      showToast(err?.message || 'Gagal mengunggah foto SKD.');
      return;
    }

    const nowIso = new Date().toISOString();
    const deadlineIso =
      target.skdDeadlineAt ||
      new Date(new Date(target.createdAt || nowIso).getTime() + 2 * 24 * 60 * 60 * 1000).toISOString();
    const isLate = new Date(nowIso).getTime() > new Date(deadlineIso).getTime();

    setState((prev) => ({
      ...prev,
      leaveRequests: prev.leaveRequests.map((l) =>
        l.id === leaveId
          ? {
              ...l,
              skdPhotoUrl: storedUrl,
              skdUploadedAt: nowIso,
              skdDeadlineAt: deadlineIso,
              skdLate: isLate,
              skdStatus: 'pending',
            }
          : l
      ),
    }));

    try {
      const saved = await dbUploadLeaveSkd(leaveId, storedUrl);
      if (saved) {
        setState((prev) => ({
          ...prev,
          leaveRequests: prev.leaveRequests.map((l) => (l.id === leaveId ? saved : l)),
        }));
      }
      showToast(
        isLate
          ? 'Foto SKD diunggah dengan status Terlambat (> 2 hari). Menunggu verifikasi.'
          : 'Foto SKD berhasil diunggah. Menunggu verifikasi Manager Operasional.'
      );
    } catch (err) {
      showToast(`Gagal menyimpan SKD ke server: ${err.message}`);
    }
  };

  const handleUpdateLeaveStatus = async (
    id,
    status,
    { skdStatus = null, isPaidSick = null } = {}
  ) => {
    const targetLeave = state.leaveRequests.find((l) => l.id === id);
    setState((prev) => ({
      ...prev,
      leaveRequests: prev.leaveRequests.map((l) => {
        if (l.id !== id) return l;
        const nextSkdStatus =
          l.type === 'Sakit'
            ? status === 'Disetujui'
              ? skdStatus === 'verified' || isPaidSick === true
                ? 'verified'
                : skdStatus || (l.skdPhotoUrl ? 'rejected' : 'none')
              : l.skdPhotoUrl
              ? 'rejected'
              : 'none'
            : l.skdStatus;
        const nextIsPaid =
          l.type === 'Sakit' && status === 'Disetujui' && nextSkdStatus === 'verified';
        return {
          ...l,
          status,
          skdStatus: nextSkdStatus,
          isPaidSick: nextIsPaid,
          reviewedByName: activeUser.name,
        };
      }),
    }));
    try {
      const saved = await dbUpdateLeaveStatus(id, status, { skdStatus, isPaidSick });
      if (saved) {
        setState((prev) => ({
          ...prev,
          leaveRequests: prev.leaveRequests.map((l) => (l.id === id ? saved : l)),
        }));
      }
      if (targetLeave?.userId) {
        dbSendWebPush({
          target: 'user',
          targetUserId: targetLeave.userId,
          title: `${state.shopConfig.shopName} | Status ${targetLeave.type}`,
          body: `Pengajuan ${targetLeave.type} (${targetLeave.dateKey}) Anda: ${status}.`,
          tag: `leave-status-${id}`,
          url: '/?tab=leave&subtab=leave',
        });
      }
      showToast(
        targetLeave?.type === 'Sakit' && status === 'Disetujui' && (skdStatus === 'verified' || isPaidSick)
          ? 'Sakit SKD Sah disetujui (dibayar pokok, tanpa transport).'
          : `Pengajuan ditandai: ${status}.`
      );
    } catch (err) {
      showToast(`Gagal memperbarui status izin: ${err.message}`);
    }
  };

  const handleUpdateEmployeeSchedule = async (
    empId,
    { shiftStart, shiftEnd, offDayOfWeek }
  ) => {
    const target = state.users.find((u) => u.id === empId);
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === empId ? { ...u, shiftStart, shiftEnd, offDayOfWeek } : u
      ),
    }));
    try {
      await dbUpdateEmployeeSchedule(empId, { shiftStart, shiftEnd, offDayOfWeek });
      showToast(`Jadwal shift & hari libur ${target?.name || 'karyawan'} tersimpan.`);
    } catch (err) {
      showToast(`Gagal menyimpan jadwal ke server: ${err.message}`);
    }
  };

  const handleUpsertOffDayOverride = async (override) => {
    const ovId = override.id || `off-${override.userId}-${override.dateKey}`;
    const optimistic = {
      id: ovId,
      userId: override.userId,
      dateKey: override.dateKey,
      isOff: Boolean(override.isOff),
      note: override.note || '',
      updatedBy: activeUser.name,
      updatedAt: new Date().toISOString(),
    };
    setState((prev) => {
      const others = (prev.offDayOverrides || []).filter(
        (o) => !(o.userId === override.userId && o.dateKey === override.dateKey)
      );
      return { ...prev, offDayOverrides: [optimistic, ...others] };
    });
    try {
      const saved = await dbUpsertOffDayOverride(optimistic);
      if (saved) {
        setState((prev) => {
          const others = (prev.offDayOverrides || []).filter(
            (o) => !(o.userId === saved.userId && o.dateKey === saved.dateKey)
          );
          return { ...prev, offDayOverrides: [saved, ...others] };
        });
      }
      showToast('Penyesuaian tanggal libur tersimpan.');
    } catch (err) {
      showToast(`Gagal simpan penyesuaian libur: ${err.message}`);
    }
  };

  const handleDeleteOffDayOverride = async (id) => {
    setState((prev) => ({
      ...prev,
      offDayOverrides: (prev.offDayOverrides || []).filter((o) => o.id !== id),
    }));
    try {
      await dbDeleteOffDayOverride(id);
      showToast('Penyesuaian tanggal libur dihapus.');
    } catch (err) {
      showToast(`Gagal menghapus penyesuaian libur: ${err.message}`);
    }
  };

  const handleSubmitManagerReport = async ({ monthKey, notes, summary }) => {
    const repId = `rep-${monthKey}`;
    const optimistic = {
      id: repId,
      monthKey,
      submittedById: activeUser.id,
      submittedByName: activeUser.name,
      summary,
      notes,
      status: 'Terkirim',
      ownerReadAt: '',
      createdAt: new Date().toISOString(),
    };
    setState((prev) => {
      const others = (prev.managerReports || []).filter((r) => r.id !== repId);
      return { ...prev, managerReports: [optimistic, ...others] };
    });
    try {
      const saved = await dbSubmitManagerReport(optimistic);
      if (saved) {
        setState((prev) => {
          const others = (prev.managerReports || []).filter((r) => r.id !== saved.id);
          return { ...prev, managerReports: [saved, ...others] };
        });
      }
      showToast(`Laporan operasional ${formatMonthID(monthKey)} terkirim ke Owner.`);
    } catch (err) {
      showToast(`Gagal mengirim laporan ke server: ${err.message}`);
    }
  };

  const handleMarkReportRead = async (id) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      managerReports: (prev.managerReports || []).map((r) =>
        r.id === id ? { ...r, status: 'Diterima Owner', ownerReadAt: nowIso } : r
      ),
    }));
    try {
      await dbMarkManagerReportRead(id);
      showToast('Laporan Manager Operasional ditandai diterima.');
    } catch (err) {
      showToast(`Gagal memperbarui status laporan: ${err.message}`);
    }
  };

  const handleSubmitOvertimeBatch = async ({
    entries = [],
    userIds = [],
    dateKey,
    requestedHours = 1,
    reason,
  }) => {
    const nowIso = new Date().toISOString();
    const normalizedEntries =
      entries.length > 0
        ? entries
        : (userIds || []).map((uid) => ({
            userId: uid,
            requestedHours,
          }));

    const newItems = normalizedEntries.map((entry, idx) => ({
      id: `spl-${Date.now()}-${idx}`,
      userId: entry.userId,
      dateKey,
      requestedHours: Math.max(1, Math.round(Number(entry.requestedHours || 1))),
      approvedHours: null,
      reason,
      status: 'Menunggu',
      submittedById: activeUser.id,
      submittedByName: activeUser.name,
      ownerNote: '',
      reviewedByName: '',
      createdAt: nowIso,
    }));
    if (newItems.length === 0) return;

    const totalHrs = newItems.reduce((sum, it) => sum + it.requestedHours, 0);

    setState((prev) => ({
      ...prev,
      overtimeRequests: [...newItems, ...(prev.overtimeRequests || [])],
    }));

    try {
      const saved = await dbInsertOvertimeBatch(newItems);
      if (saved.length > 0) {
        const tempIds = new Set(newItems.map((i) => i.id));
        setState((prev) => ({
          ...prev,
          overtimeRequests: [
            ...saved,
            ...(prev.overtimeRequests || []).filter((o) => !tempIds.has(o.id)),
          ],
        }));
      }
      showToast(
        `SPL lembur (${newItems.length} orang, total ${totalHrs} jam) terkirim ke Owner.`
      );
    } catch (err) {
      showToast(`Gagal mengirim SPL ke server: ${err.message}`);
    }
  };

  const handleUpdateOvertimeStatus = async (
    id,
    status,
    { approvedHours = null, ownerNote = '' } = {}
  ) => {
    const target = (state.overtimeRequests || []).find((o) => o.id === id);
    const finalHours =
      status === 'Disetujui'
        ? Math.max(
            0,
            Math.round(
              Number(
                approvedHours !== null && approvedHours !== undefined
                  ? approvedHours
                  : target?.requestedHours || 0
              )
            )
          )
        : null;
    const cleanNote = String(ownerNote || '').trim();

    setState((prev) => ({
      ...prev,
      overtimeRequests: (prev.overtimeRequests || []).map((o) =>
        o.id === id
          ? {
              ...o,
              status,
              approvedHours: finalHours,
              ownerNote: cleanNote,
              reviewedByName: activeUser.name,
            }
          : o
      ),
    }));

    try {
      const saved = await dbUpdateOvertimeStatus(id, status, {
        approvedHours: finalHours,
        ownerNote: cleanNote,
      });
      if (saved) {
        setState((prev) => ({
          ...prev,
          overtimeRequests: (prev.overtimeRequests || []).map((o) =>
            o.id === id ? saved : o
          ),
        }));
      }
      showToast(
        status === 'Disetujui'
          ? target && finalHours !== target.requestedHours
            ? `SPL lembur direvisi menjadi ${finalHours} jam dan disetujui.`
            : `SPL lembur ${finalHours} jam disetujui.`
          : 'Pengajuan SPL lembur ditolak.'
      );
    } catch (err) {
      showToast(`Gagal memperbarui status SPL: ${err.message}`);
    }
  };

  const handleSubmitKasbon = async ({ userId, monthKey, amount, reason }) => {
    const newKasbon = {
      id: `kasbon-${Date.now()}`,
      userId,
      monthKey,
      amount: Math.max(0, Number(amount || 0)),
      reason,
      status: 'Menunggu',
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      kasbonRequests: [newKasbon, ...(prev.kasbonRequests || [])],
    }));
    try {
      await dbInsertKasbon(newKasbon);
      const kasbonTitle = `${state.shopConfig.shopName} | Pengajuan Kasbon`;
      const kasbonBody = `${activeUser.name} mengajukan kasbon ${formatRupiah(
        newKasbon.amount
      )} (potong gaji ${formatMonthID(monthKey)}): ${reason}`;
      dispatchOwnerNotification(state.shopConfig, {
        title: kasbonTitle,
        message: kasbonBody,
      });
      dbSendWebPush({
        target: 'owners',
        title: kasbonTitle,
        body: kasbonBody,
        tag: `kasbon-${newKasbon.id}`,
        url: '/?tab=home&section=kasbon',
      });
    } catch (err) {
      showToast(`Gagal sinkron kasbon ke server: ${err.message}`);
    }
  };

  const handleUpdateKasbonStatus = async (
    id,
    status,
    { approvedAmount = null, ownerNote = '' } = {}
  ) => {
    const targetKasbon = (state.kasbonRequests || []).find((k) => k.id === id);
    const finalApproved =
      status === 'Disetujui'
        ? Math.max(
            0,
            Number(
              approvedAmount !== null && approvedAmount !== undefined
                ? approvedAmount
                : targetKasbon?.amount || 0
            )
          )
        : null;
    const cleanNote = String(ownerNote || '').trim();

    setState((prev) => ({
      ...prev,
      kasbonRequests: (prev.kasbonRequests || []).map((k) =>
        k.id === id
          ? { ...k, status, approvedAmount: finalApproved, ownerNote: cleanNote }
          : k
      ),
    }));
    try {
      await dbUpdateKasbonStatus(id, status, {
        approvedAmount: finalApproved,
        ownerNote: cleanNote,
      });
      if (targetKasbon?.userId) {
        const isAdjusted =
          status === 'Disetujui' &&
          finalApproved !== null &&
          finalApproved !== targetKasbon.amount;
        const noteSuffix = cleanNote ? ` Catatan: ${cleanNote}` : '';
        const bodyText = isAdjusted
          ? `Kasbon Anda disetujui sebesar ${formatRupiah(finalApproved)} (dari pengajuan ${formatRupiah(targetKasbon.amount)}).${noteSuffix}`
          : `Pengajuan kasbon ${formatRupiah(targetKasbon.amount)} Anda: ${status}.${noteSuffix}`;
        dbSendWebPush({
          target: 'user',
          targetUserId: targetKasbon.userId,
          title: `${state.shopConfig.shopName} | Status Kasbon`,
          body: bodyText,
          tag: `kasbon-status-${id}`,
          url: '/?tab=leave&subtab=kasbon',
        });
      }
      showToast(
        status === 'Disetujui'
          ? finalApproved !== null && targetKasbon && finalApproved !== targetKasbon.amount
            ? `Kasbon disetujui sebesar ${formatRupiah(finalApproved)} dan otomatis memotong gaji.`
            : 'Kasbon disetujui dan otomatis memotong gaji bulan terkait.'
          : 'Pengajuan kasbon ditolak.'
      );
    } catch (err) {
      showToast(`Gagal memperbarui status kasbon: ${err.message}`);
    }
  };

  const handleAddEmployee = async (payload) => {
    const empId = `emp-${Date.now()}`;
    const storedAvatar = payload.photoUrl
      ? await uploadCompressedPhoto(payload.photoUrl, `avatars/${empId}.jpg`)
      : '';
    const newEmp = {
      id: empId,
      role: 'employee',
      isActive: true,
      ...payload,
      photoUrl: storedAvatar,
    };
    setState((prev) => {
      const admins = prev.users.filter((u) => u.role === 'owner' || u.role === 'superadmin');
      const staff = prev.users.filter((u) => u.role === 'employee' || u.role === 'manager');
      return { ...prev, users: [...staff, newEmp, ...admins] };
    });
    try {
      await dbUpsertEmployee(newEmp);
      showToast(`${payload.name} ditambahkan ke daftar karyawan.`);
    } catch (err) {
      showToast(`Gagal simpan karyawan ke server: ${err.message}`);
    }
  };

  const handleUpdateEmployee = async (empId, payload) => {
    const storedAvatar = payload.photoUrl?.startsWith('data:image')
      ? await uploadCompressedPhoto(payload.photoUrl, `avatars/${empId}.jpg`)
      : payload.photoUrl || '';
    const existing = state.users.find((u) => u.id === empId);
    const merged = { ...existing, ...payload, photoUrl: storedAvatar };

    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === empId ? merged : u)),
    }));
    try {
      await dbUpsertEmployee(merged);
      showToast(`Data ${payload.name} diperbarui.`);
    } catch (err) {
      showToast(`Gagal memperbarui karyawan di server: ${err.message}`);
    }
  };

  const handleToggleEmployeeActive = async (empId) => {
    const existing = state.users.find((u) => u.id === empId);
    if (!existing) return;
    const nextActive = existing.isActive === false;
    const updated = { ...existing, isActive: nextActive };

    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === empId ? updated : u)),
    }));
    try {
      await dbUpsertEmployee(updated);
      showToast(
        nextActive
          ? `${existing.name} diaktifkan kembali.`
          : `${existing.name} dinonaktifkan. Riwayat tetap tersimpan.`
      );
    } catch (err) {
      showToast(`Gagal memperbarui status di server: ${err.message}`);
    }
  };

  const handleDeleteEmployee = async (empId) => {
    const target = state.users.find((u) => u.id === empId);
    setState((prev) => {
      const nextUsers = prev.users.filter((u) => u.id !== empId);
      const nextActiveId =
        prev.activeUserId === empId ? nextUsers[0]?.id || 'owner-1' : prev.activeUserId;
      return { ...prev, users: nextUsers, activeUserId: nextActiveId };
    });
    try {
      await dbDeleteEmployee(empId);
      showToast(`${target?.name || 'Karyawan'} telah dihapus.`);
    } catch (err) {
      showToast(`Gagal menghapus karyawan di server: ${err.message}`);
    }
  };

  const handleSaveAdjustment = async (adjKey, adjData) => {
    const [userId, ...monthParts] = adjKey.split('-');
    const monthKey = monthParts.slice(-2).join('-');
    const realUserId = adjKey.slice(0, adjKey.length - monthKey.length - 1);

    setState((prev) => ({
      ...prev,
      payrollAdjustments: {
        ...prev.payrollAdjustments,
        [adjKey]: adjData,
      },
    }));
    try {
      await dbUpsertAdjustment(adjKey, realUserId || userId, monthKey, adjData);
      showToast('Penyesuaian bonus/kasbon tersimpan.');
    } catch (err) {
      showToast(`Gagal simpan penyesuaian ke server: ${err.message}`);
    }
  };

  const handlePublishPayslip = async (calc) => {
    const slipId = `${calc.userId}-${calc.monthKey}`;
    const publishedSlip = {
      ...calc,
      id: slipId,
      publishedAt: new Date().toISOString(),
    };
    setState((prev) => {
      const others = prev.payslips.filter((p) => p.id !== slipId);
      return { ...prev, payslips: [publishedSlip, ...others] };
    });
    try {
      await dbUpsertPayslip(publishedSlip);
      dbSendWebPush({
        target: 'user',
        targetUserId: publishedSlip.userId,
        title: `${state.shopConfig.shopName} | Slip Gaji Terbit`,
        body: `Slip gaji ${formatMonthID(publishedSlip.monthKey)} sebesar ${formatRupiah(
          publishedSlip.netSalary
        )} sudah tersedia.`,
        tag: `payslip-${slipId}`,
        url: '/?tab=payslip',
      });
      showToast(`Slip gaji ${calc.employeeName} berhasil diterbitkan.`);
    } catch (err) {
      showToast(`Gagal menerbitkan slip ke server: ${err.message}`);
    }
  };

  const handleSaveShopConfig = async (nextConfig) => {
    setState((prev) => ({ ...prev, shopConfig: nextConfig }));
    try {
      await dbSaveShopConfig(nextConfig);
    } catch (err) {
      showToast(`Gagal simpan pengaturan ke server: ${err.message}`);
    }
  };

  const handleManualAttendance = async ({
    userId,
    dateKey,
    clockInAt,
    clockOutAt,
  }) => {
    const emp = state.users.find((u) => u.id === userId);
    if (!emp) return;
    const lateMinutes = calculateLateMinutes(
      clockInAt,
      emp.shiftStart,
      state.shopConfig.lateToleranceMinutes
    );

    const existing = state.records.find(
      (r) => r.userId === userId && r.dateKey === dateKey
    );
    const mergedRecord = {
      id: existing?.id || `${userId}-${dateKey}`,
      userId,
      dateKey,
      clockInAt,
      clockInPhoto: existing?.clockInPhoto || null,
      clockInDistance: existing?.clockInDistance,
      clockOutAt: clockOutAt || null,
      clockOutPhoto: existing?.clockOutPhoto || null,
      clockOutDistance: existing?.clockOutDistance,
      lateMinutes,
    };

    setState((prev) => {
      const others = prev.records.filter(
        (r) => !(r.userId === userId && r.dateKey === dateKey)
      );
      return { ...prev, records: [mergedRecord, ...others] };
    });

    try {
      await dbUpsertAttendance(mergedRecord);
      showToast(`Koreksi absen ${emp.name} tersimpan.`);
    } catch (err) {
      showToast(`Tersimpan lokal, gagal sinkron server: ${err.message}`);
    }
  };

  const handleDeleteAttendance = async (recordId) => {
    setState((prev) => ({
      ...prev,
      records: prev.records.filter((r) => r.id !== recordId),
    }));
    try {
      await dbDeleteAttendance(recordId);
      showToast('Catatan absen telah dihapus.');
    } catch (err) {
      showToast(`Gagal menghapus log di server: ${err.message}`);
    }
  };

  const handleResetAllData = () => {
    setState({
      users: DEFAULT_USERS,
      shopConfig: DEFAULT_SHOP_CONFIG,
      records: [],
      leaveRequests: [],
      kasbonRequests: [],
      payrollAdjustments: {},
      payslips: [],
      activeUserId: activeUser.role === 'owner' ? 'owner-1' : 'emp-1',
    });
    showToast('Data uji coba lokal telah dikembalikan ke awal.');
  };

  const navItems = isOwner
    ? [
        { id: 'home', label: 'Beranda', Icon: IconClock },
        { id: 'staff', label: 'Karyawan', Icon: IconTeam },
        { id: 'payroll', label: 'Gaji', Icon: IconWallet },
        { id: 'settings', label: 'Atur', Icon: IconSettings },
      ]
    : isManager
    ? [
        { id: 'home', label: 'Beranda', Icon: IconClock },
        { id: 'team', label: 'Tim', Icon: IconTeam },
        { id: 'leaves', label: 'Izin', Icon: IconLeave },
        { id: 'report', label: 'Laporan', Icon: IconRecap },
      ]
    : [
        { id: 'home', label: 'Absen', Icon: IconClock },
        { id: 'history', label: 'Riwayat', Icon: IconHistory },
        { id: 'payslip', label: 'Gaji', Icon: IconWallet },
        { id: 'leave', label: 'Ajukan', Icon: IconLeave },
      ];

  const isBrandedHome = activeTab === 'home';

  if (isSuperadmin) {
    return (
      <SuperadminDashboard
        activeUser={activeUser}
        state={state}
        toast={toast}
        onShowToast={showToast}
        onDismissToast={() => showToast('')}
        onSyncAll={syncFromSupabase}
        onLogout={handleLogout}
        onSaveShopConfig={handleSaveShopConfig}
        onAddEmployee={handleAddEmployee}
        onUpdateEmployee={handleUpdateEmployee}
        onToggleEmployeeActive={handleToggleEmployeeActive}
        onDeleteEmployee={handleDeleteEmployee}
        onUpdateLeaveStatus={handleUpdateLeaveStatus}
        onUpdateKasbonStatus={handleUpdateKasbonStatus}
        onManualAttendance={handleManualAttendance}
        onDeleteAttendance={handleDeleteAttendance}
        onSaveAdjustment={handleSaveAdjustment}
        onPublishPayslip={handlePublishPayslip}
      />
    );
  }

  return (
    <div className="app-shell mx-auto w-full max-w-md sm:my-4 sm:min-h-[calc(100dvh-2rem)] sm:rounded-[28px] sm:border sm:border-[var(--border-subtle)] sm:shadow-xl flex flex-col relative overflow-x-clip">
      {/* Top App Bar */}
      <header
        className={`sticky top-0 z-30 safe-top px-4 pb-3 flex items-center justify-between gap-3 transition-colors ${
          isBrandedHome
            ? isOwner
              ? 'bg-[#6E4223] text-white'
              : 'bg-[#0E6B21] text-white'
            : 'bg-[var(--bg-cream)]/95 backdrop-blur-sm border-b border-[var(--border-subtle)] text-[var(--ink-primary)]'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/logo.png"
            alt="Logo Nara Coffe"
            width="40"
            height="40"
            fetchPriority="high"
            className="h-10 w-10 shrink-0 rounded-full border-2 border-white/80 bg-white object-contain p-0.5 shadow-sm"
          />
          <div className="min-w-0">
            <p className="font-display text-base font-bold leading-tight truncate">
              {state.shopConfig.shopName}
            </p>
            <p
              className={`text-[11px] font-medium truncate ${
                isBrandedHome
                  ? isOwner
                    ? 'text-[#F5ECE4]'
                    : 'text-[#D7F5DF]'
                  : 'text-[var(--ink-secondary)]'
              }`}
            >
              {isOwner
                ? 'Panel Owner'
                : isManager
                ? 'Manager Operasional'
                : 'Absensi Karyawan'}
            </p>
          </div>
        </div>

        {isDatabaseConnected ? (
          <button
            type="button"
            onClick={handleLogout}
            className={`press-feedback min-h-11 inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold shrink-0 ${
              isBrandedHome
                ? 'bg-white text-[var(--ink-primary)] hover:bg-[var(--bg-cream)]'
                : 'border border-[var(--border-control)] bg-[var(--surface-white)] text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]'
            }`}
          >
            <span className="max-w-[84px] truncate">{activeUser.name}</span>
            <span className="text-[var(--danger)]">| Keluar</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowAccountSwitcher(true)}
            className={`press-feedback min-h-11 inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold shrink-0 ${
              isBrandedHome
                ? 'bg-white text-[var(--ink-primary)] hover:bg-[var(--bg-cream)]'
                : 'border border-[var(--border-control)] bg-[var(--surface-white)] text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]'
            }`}
          >
            <IconSwitch className="w-3.5 h-3.5 text-[var(--brand-green)]" />
            <span className="max-w-[96px] truncate">{activeUser.name}</span>
          </button>
        )}
      </header>

      {/* Toast Feedback */}
      {toast?.text && (
        <div
          role={toast.tone === 'error' ? 'alert' : 'status'}
          aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}
          style={{ bottom: 'calc(5.25rem + env(safe-area-inset-bottom))' }}
          className={`fixed left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-[416px] flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-xs font-semibold shadow-lg ${
            toast.tone === 'error'
              ? 'border border-[var(--danger)]/40 bg-[var(--danger-bg)] text-[var(--danger)]'
              : 'bg-[var(--ink-primary)] text-white'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => showToast('')}
            aria-label="Tutup notifikasi"
            className="shrink-0 rounded-lg p-1 opacity-80 hover:opacity-100"
          >
            &times;
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <main
        className={`flex-1 pb-28 ${
          isBrandedHome || (isManager && activeTab === 'home') ? '' : 'px-4 pt-4'
        }`}
      >
        {!isOwner && !isManager && activeTab === 'home' && (
          <EmployeeHome
            user={activeUser}
            shopConfig={state.shopConfig}
            todayRecord={todayRecord}
            records={state.records}
            offDayOverrides={state.offDayOverrides || []}
            onOpenAttendance={(mode) => setAttendanceMode(mode)}
            onNavigateTab={(tab) => setActiveTab(tab)}
          />
        )}
        {!isOwner && !isManager && activeTab === 'history' && (
          <EmployeeHistory
            user={activeUser}
            records={state.records}
            overtimeRequests={state.overtimeRequests || []}
            onGoToClockIn={() => setActiveTab('home')}
          />
        )}
        {!isOwner && !isManager && activeTab === 'payslip' && (
          <EmployeePayslips
            user={activeUser}
            payslips={state.payslips}
            shopName={state.shopConfig.shopName}
          />
        )}
        {!isOwner && !isManager && activeTab === 'leave' && (
          <EmployeeLeave
            user={activeUser}
            leaveRequests={state.leaveRequests}
            kasbonRequests={state.kasbonRequests || []}
            focusSubTab={deepLinkTarget}
            onSubmitLeave={handleSubmitLeave}
            onUploadLeaveSkd={handleUploadLeaveSkd}
            onSubmitKasbon={handleSubmitKasbon}
          />
        )}

        {isManager && activeTab === 'home' && (
          <ManagerPersonalTab
            user={activeUser}
            users={state.users}
            shopConfig={state.shopConfig}
            todayRecord={todayRecord}
            records={state.records}
            leaveRequests={state.leaveRequests}
            kasbonRequests={state.kasbonRequests || []}
            overtimeRequests={state.overtimeRequests || []}
            payslips={state.payslips}
            offDayOverrides={state.offDayOverrides || []}
            homeResetSignal={managerHomeResetSignal}
            onOpenAttendance={(mode) => setAttendanceMode(mode)}
            onSubmitLeave={handleSubmitLeave}
            onUploadLeaveSkd={handleUploadLeaveSkd}
            onSubmitKasbon={handleSubmitKasbon}
            onUpdateSchedule={handleUpdateEmployeeSchedule}
            onUpsertOffDayOverride={handleUpsertOffDayOverride}
            onDeleteOffDayOverride={handleDeleteOffDayOverride}
            onUpdateLeaveStatus={handleUpdateLeaveStatus}
            onSubmitOvertimeBatch={handleSubmitOvertimeBatch}
            onNavigateTab={(tab) => setActiveTab(tab)}
          />
        )}
        {isManager && activeTab === 'team' && (
          <ManagerTeamTab
            users={state.users}
            records={state.records}
            offDayOverrides={state.offDayOverrides || []}
            onManualAttendance={handleManualAttendance}
            onDeleteAttendance={handleDeleteAttendance}
          />
        )}
        {isManager && activeTab === 'schedule' && (
          <ManagerScheduleTab
            users={state.users}
            offDayOverrides={state.offDayOverrides || []}
            onUpdateSchedule={handleUpdateEmployeeSchedule}
            onUpsertOffDayOverride={handleUpsertOffDayOverride}
            onDeleteOffDayOverride={handleDeleteOffDayOverride}
          />
        )}
        {isManager && activeTab === 'leaves' && (
          <ManagerLeavesTab
            currentUser={activeUser}
            users={state.users}
            leaveRequests={state.leaveRequests}
            overtimeRequests={state.overtimeRequests || []}
            onUpdateLeaveStatus={handleUpdateLeaveStatus}
            onSubmitOvertimeBatch={handleSubmitOvertimeBatch}
          />
        )}
        {isManager && activeTab === 'report' && (
          <ManagerReportTab
            users={state.users}
            records={state.records}
            leaveRequests={state.leaveRequests}
            overtimeRequests={state.overtimeRequests || []}
            offDayOverrides={state.offDayOverrides || []}
            managerReports={state.managerReports || []}
            onSubmitManagerReport={handleSubmitManagerReport}
          />
        )}

        {isOwner && activeTab === 'home' && (
          <OwnerToday
            users={state.users}
            records={state.records}
            leaveRequests={state.leaveRequests}
            kasbonRequests={state.kasbonRequests || []}
            overtimeRequests={state.overtimeRequests || []}
            offDayOverrides={state.offDayOverrides || []}
            managerReports={state.managerReports || []}
            payrollAdjustments={state.payrollAdjustments}
            shopConfig={state.shopConfig}
            focusSection={deepLinkTarget}
            homeResetSignal={ownerHomeResetSignal}
            onUpdateLeaveStatus={handleUpdateLeaveStatus}
            onUpdateKasbonStatus={handleUpdateKasbonStatus}
            onUpdateOvertimeStatus={handleUpdateOvertimeStatus}
            onMarkReportRead={handleMarkReportRead}
            onManualAttendance={handleManualAttendance}
            onDeleteAttendance={handleDeleteAttendance}
            onNavigateTab={(tab) => setActiveTab(tab)}
          />
        )}
        {isOwner && activeTab === 'staff' && (
          <OwnerStaffView
            users={state.users}
            shopConfig={state.shopConfig}
            onAddEmployee={handleAddEmployee}
            onUpdateEmployee={handleUpdateEmployee}
            onToggleEmployeeActive={handleToggleEmployeeActive}
            onDeleteEmployee={handleDeleteEmployee}
          />
        )}
        {isOwner && activeTab === 'payroll' && (
          <OwnerPayrollView
            users={state.users}
            records={state.records}
            shopConfig={state.shopConfig}
            payrollAdjustments={state.payrollAdjustments}
            kasbonRequests={state.kasbonRequests || []}
            leaveRequests={state.leaveRequests}
            overtimeRequests={state.overtimeRequests || []}
            offDayOverrides={state.offDayOverrides || []}
            payslips={state.payslips}
            onSaveAdjustment={handleSaveAdjustment}
            onPublishPayslip={handlePublishPayslip}
          />
        )}
        {isOwner && activeTab === 'settings' && (
          <OwnerSettings
            ownerUser={activeUser}
            shopConfig={state.shopConfig}
            onSaveShopConfig={handleSaveShopConfig}
            onUpdateOwnerAccount={async (payload) => {
              await handleUpdateEmployee(activeUser.id, {
                ...payload,
                role: 'owner',
                isActive: true,
              });
            }}
          />
        )}
      </main>

      {/* Fixed Bottom Navigation Bar (4 Tab Native) */}
      <nav
        aria-label="Navigasi utama"
        className="fixed sm:sticky bottom-0 left-0 right-0 z-30 mx-auto w-full max-w-md border-t border-[var(--border-subtle)] bg-[var(--surface-white)] shadow-[0_-4px_16px_rgba(35,26,20,0.07)] safe-bottom"
      >
        <div
          className={`grid px-2 pt-1.5 pb-1 gap-1 ${
            navItems.length === 5 ? 'grid-cols-5' : 'grid-cols-4'
          }`}
        >
          {navItems.map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            const activeAccent = isOwner
              ? 'text-[var(--accent-coffee)] bg-[var(--accent-coffee-soft)]'
              : 'text-[var(--brand-green)] bg-[var(--brand-green-soft)]';
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (isOwner && id === 'home') {
                    setOwnerHomeResetSignal((c) => c + 1);
                  }
                  if (isManager && id === 'home') {
                    setManagerHomeResetSignal((c) => c + 1);
                  }
                  setActiveTab(id);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`press-feedback relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] ${
                  isActive
                    ? `font-bold ${activeAccent}`
                    : 'font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-cream)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-0.5 w-6 rounded-full mb-0.5 ${
                    isActive
                      ? isOwner
                        ? 'bg-[var(--accent-coffee)]'
                        : 'bg-[var(--brand-green)]'
                      : 'bg-transparent'
                  }`}
                />
                <Icon className="w-5 h-5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modal Selfie & Cek GPS */}
      {attendanceMode && (
        <AttendanceSheet
          mode={attendanceMode}
          user={activeUser}
          shopConfig={state.shopConfig}
          onClose={() => setAttendanceMode(null)}
          onConfirm={handleConfirmAttendance}
          onQuickSetShopLocation={handleQuickSetShopLocation}
        />
      )}

      {/* Modal Ganti Akun (hanya saat mode lokal tanpa Supabase) */}
      {!isDatabaseConnected && showAccountSwitcher && (
        <AccountSwitcherSheet
          users={state.users}
          activeUserId={state.activeUserId}
          onSelect={handleSelectAccount}
          onClose={() => setShowAccountSwitcher(false)}
        />
      )}
    </div>
  );
}

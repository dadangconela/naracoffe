import { useEffect, useMemo, useState } from 'react';
import {
  calculateDurationMinutes,
  exportRecapCSV,
  formatDateID,
  formatDuration,
  formatLongDateID,
  formatTimeID,
  getTodayKey,
} from '../utils/storage';
import { formatDistance } from '../utils/geo';
import {
  calculateApprovedSplHours,
  computeMonthWorkSchedule,
  DAY_OF_WEEK_OPTIONS,
  formatMonthID,
  getDayOfWeekLabel,
  getMonthKey,
  isDateOffForEmployee,
  isPaidSickLeave,
} from '../utils/payroll';
import { shiftDateKey } from '../utils/analytics';
import {
  EmployeeHistory,
  EmployeeLeave,
  EmployeePayslips,
} from './EmployeeViews';
import ManualAttendanceModal from './ManualAttendanceModal';
import {
  IconAlert,
  IconCamera,
  IconCheck,
  IconClock,
  IconClose,
  IconDownload,
  IconEdit,
  IconHistory,
  IconLeave,
  IconPin,
  IconRecap,
  IconTeam,
  IconTrash,
  IconWallet,
} from './Icons';

export function ManagerPersonalTab({
  user,
  users = [],
  shopConfig,
  todayRecord,
  records,
  leaveRequests,
  kasbonRequests,
  overtimeRequests = [],
  payslips,
  offDayOverrides = [],
  homeResetSignal = 0,
  onOpenAttendance,
  onSubmitLeave,
  onUploadLeaveSkd,
  onSubmitKasbon,
  onUpdateSchedule,
  onUpsertOffDayOverride,
  onDeleteOffDayOverride,
  onUpdateLeaveStatus,
  onSubmitOvertimeBatch,
  onNavigateTab,
}) {
  const [subPage, setSubPage] = useState('home'); // 'home' | 'schedule' | 'spl' | 'history' | 'payslip' | 'leave'
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (homeResetSignal > 0) {
      setSubPage('home');
    }
  }, [homeResetSignal]);

  const liveClock = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const todayKey = getTodayKey(now);
  const isInactive = user.isActive === false;
  const hasClockedIn = Boolean(todayRecord?.clockInAt);
  const hasClockedOut = Boolean(todayRecord?.clockOutAt);
  const durationMin = hasClockedOut
    ? calculateDurationMinutes(todayRecord.clockInAt, todayRecord.clockOutAt)
    : hasClockedIn
    ? calculateDurationMinutes(todayRecord.clockInAt, now.toISOString())
    : null;

  const staffList = users.filter((u) => u.role === 'employee' && u.isActive !== false);
  const todayRecords = records.filter((r) => r.dateKey === todayKey);
  const teamPresentCount = staffList.filter((emp) =>
    todayRecords.some((r) => r.userId === emp.id)
  ).length;
  const teamOffCount = staffList.filter((emp) =>
    isDateOffForEmployee(emp, todayKey, offDayOverrides)
  ).length;

  const employeeIdSet = new Set(users.filter((u) => u.role === 'employee').map((u) => u.id));
  const pendingTeamLeaves = leaveRequests.filter(
    (l) =>
      employeeIdSet.has(l.userId) &&
      l.userId !== user.id &&
      (l.status === 'Menunggu' || (l.type === 'Sakit' && l.skdStatus === 'pending'))
  ).length;
  const pendingSplCount = overtimeRequests.filter((o) => o.status === 'Menunggu').length;

  const SUB_PAGE_META = {
    schedule: {
      title: 'Jadwal & Libur',
      subtitle: 'Jam shift, libur rutin 1 hari/minggu, & geser tanggal',
    },
    spl: {
      title: 'SPL Lembur',
      subtitle: 'Ajukan lembur tim ke Owner (keranjang per karyawan)',
    },
    history: {
      title: 'Riwayat Saya',
      subtitle: 'Catatan kehadiran & SPL pribadi Anda',
    },
    payslip: {
      title: 'Slip Gaji Saya',
      subtitle: 'Slip gaji bulanan yang diterbitkan Owner',
    },
    leave: {
      title: 'Ajukan Pribadi',
      subtitle: 'Pengajuan izin, sakit, & kasbon Anda ke Owner',
    },
  };

  const launcherTiles = [
    {
      id: 'team',
      label: 'Absen Tim',
      Icon: IconTeam,
      tone: 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]',
      badge: 0,
      onClick: () => onNavigateTab?.('team'),
    },
    {
      id: 'schedule',
      label: 'Jadwal',
      Icon: IconHistory,
      tone: 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]',
      badge: 0,
      onClick: () => setSubPage('schedule'),
    },
    {
      id: 'leaves',
      label: 'Izin & SKD',
      Icon: IconLeave,
      tone: 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]',
      badge: pendingTeamLeaves,
      onClick: () => onNavigateTab?.('leaves'),
    },
    {
      id: 'spl',
      label: 'SPL Lembur',
      Icon: IconClock,
      tone: 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]',
      badge: pendingSplCount,
      onClick: () => setSubPage('spl'),
    },
    {
      id: 'report',
      label: 'Laporan',
      Icon: IconRecap,
      tone: 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]',
      badge: 0,
      onClick: () => onNavigateTab?.('report'),
    },
    {
      id: 'history',
      label: 'Riwayat',
      Icon: IconHistory,
      tone: 'bg-[var(--surface-tint)] text-[var(--ink-primary)]',
      badge: 0,
      onClick: () => setSubPage('history'),
    },
    {
      id: 'payslip',
      label: 'Slip Gaji',
      Icon: IconWallet,
      tone: 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]',
      badge: 0,
      onClick: () => setSubPage('payslip'),
    },
    {
      id: 'leave',
      label: 'Ajukan',
      Icon: IconLeave,
      tone: 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]',
      badge: 0,
      onClick: () => setSubPage('leave'),
    },
  ];

  if (subPage !== 'home') {
    return (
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

        {subPage === 'schedule' && (
          <ManagerScheduleTab
            users={users}
            offDayOverrides={offDayOverrides}
            onUpdateSchedule={onUpdateSchedule}
            onUpsertOffDayOverride={onUpsertOffDayOverride}
            onDeleteOffDayOverride={onDeleteOffDayOverride}
          />
        )}
        {subPage === 'spl' && (
          <ManagerSplTab
            currentUser={user}
            users={users}
            overtimeRequests={overtimeRequests}
            onSubmitOvertimeBatch={onSubmitOvertimeBatch}
          />
        )}
        {subPage === 'history' && (
          <EmployeeHistory
            user={user}
            records={records}
            overtimeRequests={overtimeRequests}
            onGoToClockIn={() => setSubPage('home')}
          />
        )}
        {subPage === 'payslip' && (
          <EmployeePayslips
            user={user}
            payslips={payslips}
            shopName={shopConfig.shopName}
          />
        )}
        {subPage === 'leave' && (
          <EmployeeLeave
            user={user}
            leaveRequests={leaveRequests}
            kasbonRequests={kasbonRequests}
            onSubmitLeave={onSubmitLeave}
            onUploadLeaveSkd={onUploadLeaveSkd}
            onSubmitKasbon={onSubmitKasbon}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Branded Curved Hero Banner (persis sama dengan tampilan Karyawan biasa) */}
      <div className="hero-header-green rounded-b-[28px] px-4 pt-2 pb-18 text-white">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#D7F5DF]">
              {formatLongDateID(now)}
            </p>
            <h1 className="font-display text-2xl font-semibold tracking-tight mt-0.5 truncate">
              Halo, {user.name}
            </h1>
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            <span className="rounded-xl bg-white/15 border border-white/25 px-3 py-1.5 text-xs font-semibold text-white tabular-nums">
              Shift {user.shiftStart} - {user.shiftEnd}
            </span>
            <span className="rounded-lg bg-[#094A16]/70 px-2.5 py-0.5 text-[11px] font-semibold text-[#D7F5DF]">
              Off rutin: {getDayOfWeekLabel(user.offDayOfWeek)}
            </span>
          </div>
        </div>

        <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#094A16]/70 px-2.5 py-1 text-xs text-[#D7F5DF]">
          <IconPin className="w-3.5 h-3.5 shrink-0" />
          {typeof shopConfig.lat === 'number'
            ? `Area ${shopConfig.shopName} (radius maks. ${shopConfig.radiusMeters} m)`
            : `Titik GPS ${shopConfig.shopName} siap diatur saat absen`}
        </p>
      </div>

      {/* Konten Utama: Kartu Absen (persis Karyawan) -> Grid 4x2 -> Ringkasan Tim */}
      <div className="px-4 -mt-14 space-y-4">
        {/* Kartu Utama Absensi (Floating Card identik dengan Karyawan) */}
        <section
          aria-label="Absensi pribadi hari ini"
          className="card-elevated rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-[var(--ink-secondary)]">
                Jam Kerja Live
              </p>
              <p className="font-display text-3xl font-bold tracking-tight text-[var(--ink-primary)] tabular-nums mt-0.5">
                {liveClock}
              </p>
            </div>
            <div className="text-right">
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold ${
                  hasClockedOut
                    ? 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]'
                    : hasClockedIn
                    ? 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                    : 'bg-[var(--surface-tint)] text-[var(--ink-secondary)]'
                }`}
              >
                {hasClockedOut
                  ? 'Shift Selesai'
                  : hasClockedIn
                  ? 'Sedang Shift'
                  : 'Belum Masuk'}
              </span>
              {durationMin !== null && (
                <p className="text-xs font-semibold text-[var(--ink-secondary)] tabular-nums mt-1">
                  Durasi: {formatDuration(durationMin)}
                </p>
              )}
            </div>
          </div>

          {isInactive && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs text-[var(--danger)]"
            >
              <IconAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Akun Anda berstatus nonaktif oleh Owner. Akses absen ditutup, namun riwayat dan slip gaji lama tetap dapat dilihat.
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onOpenAttendance('in')}
              disabled={isInactive || hasClockedIn}
              className="press-feedback flex flex-col items-start justify-between gap-3 rounded-2xl bg-[var(--brand-green)] p-4 text-left text-white hover:bg-[var(--brand-green-dark)] disabled:opacity-45 min-h-[108px]"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
                <IconCamera className="w-5 h-5" />
              </span>
              <div>
                <p className="text-sm font-bold leading-tight">Absen Masuk</p>
                <p className="text-[11px] text-[#D7F5DF] mt-0.5 tabular-nums">
                  {isInactive
                    ? 'Akun nonaktif'
                    : hasClockedIn
                    ? `Tercatat ${formatTimeID(todayRecord.clockInAt)}`
                    : 'Selfie + Cek GPS'}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenAttendance('out')}
              disabled={isInactive || !hasClockedIn || hasClockedOut}
              className="press-feedback flex flex-col items-start justify-between gap-3 rounded-2xl bg-[var(--accent-coffee)] p-4 text-left text-white hover:bg-[var(--accent-coffee-dark)] disabled:opacity-40 min-h-[108px]"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
                <IconClock className="w-5 h-5" />
              </span>
              <div>
                <p className="text-sm font-bold leading-tight">Absen Pulang</p>
                <p className="text-[11px] text-[#F5ECE4] mt-0.5 tabular-nums">
                  {hasClockedOut
                    ? `Tercatat ${formatTimeID(todayRecord.clockOutAt)}`
                    : hasClockedIn
                    ? 'Selesaikan shift'
                    : 'Masuk dulu'}
                </p>
              </div>
            </button>
          </div>

          <div className="ticket-divider pt-3.5 grid grid-cols-2 gap-3 text-xs">
            <div className="flex items-center justify-between rounded-xl bg-[var(--bg-cream)] px-3 py-2.5">
              <span className="text-[var(--ink-secondary)]">Masuk</span>
              <span className="font-bold text-[var(--ink-primary)] tabular-nums">
                {formatTimeID(todayRecord?.clockInAt)}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-[var(--bg-cream)] px-3 py-2.5">
              <span className="text-[var(--ink-secondary)]">Pulang</span>
              <span className="font-bold text-[var(--ink-primary)] tabular-nums">
                {formatTimeID(todayRecord?.clockOutAt)}
              </span>
            </div>
          </div>
        </section>

        {/* Grid 4x2 Ikon Bulat Mungil (Menu Operasional & Pribadi) */}
        <section
          aria-label="Menu utama Manager Operasional"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] px-3 py-4"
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

        {/* Ringkasan Tim Hari Ini */}
        <section
          aria-label="Ringkasan tim hari ini"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-3.5 space-y-2.5"
        >
          <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--ink-secondary)]">
            Ringkasan Tim Hari Ini
          </h2>
          <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
            <button
              type="button"
              onClick={() => onNavigateTab?.('team')}
              className="press-feedback rounded-xl bg-[var(--brand-green-soft)] p-2.5 min-h-[64px]"
            >
              <p className="text-[11px] font-medium text-[var(--brand-green)]">Hadir Tim</p>
              <p className="text-base font-bold text-[var(--brand-green)] mt-0.5">
                {teamPresentCount}/{staffList.length}
              </p>
            </button>
            <button
              type="button"
              onClick={() => setSubPage('schedule')}
              className="press-feedback rounded-xl bg-[var(--bg-cream)] p-2.5 min-h-[64px]"
            >
              <p className="text-[11px] font-medium text-[var(--ink-secondary)]">Jadwal Off</p>
              <p className="text-base font-bold text-[var(--ink-primary)] mt-0.5">
                {teamOffCount}
              </p>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab?.('leaves')}
              className="press-feedback rounded-xl bg-[var(--accent-coffee-soft)] p-2.5 min-h-[64px]"
            >
              <p className="text-[11px] font-medium text-[var(--accent-coffee)]">Izin Pending</p>
              <p className="text-base font-bold text-[var(--accent-coffee)] mt-0.5">
                {pendingTeamLeaves}
              </p>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

export function ManagerTeamTab({
  users,
  records,
  offDayOverrides = [],
  onManualAttendance,
  onDeleteAttendance,
}) {
  const todayKey = getTodayKey();
  const [selectedDateKey, setSelectedDateKey] = useState(() => todayKey);
  const [manualTarget, setManualTarget] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);

  const staffList = users.filter((u) => u.role === 'employee' && u.isActive !== false);
  const dayRecords = records.filter((r) => r.dateKey === selectedDateKey);

  const presentCount = staffList.filter((emp) =>
    dayRecords.some((r) => r.userId === emp.id)
  ).length;
  const offCount = staffList.filter((emp) =>
    isDateOffForEmployee(emp, selectedDateKey, offDayOverrides)
  ).length;

  const isViewingToday = selectedDateKey === todayKey;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
            Absensi Tim
          </h1>
          <p className="text-xs text-[var(--ink-secondary)]">
            Pantau kehadiran harian dan lakukan koreksi jam kerja karyawan.
          </p>
        </div>
      </div>

      {/* Ringkasan */}
      <section className="grid grid-cols-3 gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-3 text-center tabular-nums">
        <div className="rounded-xl bg-[var(--brand-green-soft)] p-2.5">
          <p className="text-[11px] font-medium text-[var(--brand-green)]">Hadir</p>
          <p className="text-lg font-bold text-[var(--brand-green)] mt-0.5">
            {presentCount}/{staffList.length}
          </p>
        </div>
        <div className="rounded-xl bg-[var(--accent-coffee-soft)] p-2.5">
          <p className="text-[11px] font-medium text-[var(--accent-coffee)]">Jadwal Off</p>
          <p className="text-lg font-bold text-[var(--accent-coffee)] mt-0.5">
            {offCount}
          </p>
        </div>
        <div className="rounded-xl bg-[var(--bg-cream)] p-2.5">
          <p className="text-[11px] font-medium text-[var(--ink-secondary)]">Belum Absen</p>
          <p className="text-lg font-bold text-[var(--ink-primary)] mt-0.5">
            {Math.max(0, staffList.length - presentCount - offCount)}
          </p>
        </div>
      </section>

      {/* Navigasi Tanggal */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setSelectedDateKey((prev) => shiftDateKey(prev, -1))}
          aria-label="Tanggal sebelumnya"
          className="press-feedback flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] text-sm font-bold text-[var(--ink-primary)]"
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
              className="press-feedback inline-flex min-h-11 items-center justify-center rounded-lg px-3 text-xs font-bold text-[var(--brand-green)]"
            >
              Kembali ke Hari Ini
            </button>
          ) : (
            <p className="text-[11px] text-[var(--ink-secondary)]">Hari Ini</p>
          )}
        </div>
        <button
          type="button"
          disabled={isViewingToday}
          onClick={() => setSelectedDateKey((prev) => shiftDateKey(prev, 1))}
          aria-label="Tanggal berikutnya"
          className="press-feedback flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] text-sm font-bold text-[var(--ink-primary)] disabled:opacity-40"
        >
          &gt;
        </button>
      </section>

      {/* Daftar Karyawan */}
      {staffList.length === 0 ? (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-6 text-center">
          <p className="text-xs text-[var(--ink-secondary)]">
            Belum ada karyawan aktif yang terdaftar.
          </p>
        </section>
      ) : (
        <ul className="space-y-3">
          {staffList.map((emp) => {
            const rec = dayRecords.find((r) => r.userId === emp.id);
            const isOff = isDateOffForEmployee(emp, selectedDateKey, offDayOverrides);
            const statusLabel = rec
              ? rec.clockOutAt
                ? 'Selesai Shift'
                : 'Sedang Shift'
              : isOff
              ? 'Libur / Off'
              : 'Belum Absen';

            return (
              <li
                key={emp.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--ink-primary)] truncate">
                      {emp.name}
                    </p>
                    <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                      {emp.position || 'Barista'} | Shift {emp.shiftStart} - {emp.shiftEnd}
                    </p>
                  </div>
                  <span
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold shrink-0 ${
                      rec
                        ? rec.clockOutAt
                          ? 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]'
                          : 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                        : isOff
                        ? 'bg-[var(--accent-coffee-soft)]/70 text-[var(--accent-coffee)]'
                        : 'bg-[var(--surface-tint)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    {statusLabel}
                  </span>
                </div>

                {rec && (
                  <div className="ticket-divider pt-3 flex items-center gap-3 text-xs tabular-nums">
                    {rec.clockInPhoto && (
                      <button
                        type="button"
                        onClick={() => setPhotoPreview({ empName: emp.name, url: rec.clockInPhoto, label: 'Selfie Masuk' })}
                        className="press-feedback h-12 w-14 shrink-0 overflow-hidden rounded-xl border border-[var(--border-control)]"
                      >
                        <img
                          src={rec.clockInPhoto}
                          alt={`Selfie masuk ${emp.name}`}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    )}
                    <div className="flex-1 space-y-0.5 text-[var(--ink-secondary)]">
                      <p>
                        Masuk: <strong className="text-[var(--ink-primary)]">{formatTimeID(rec.clockInAt)}</strong>{' '}
                        {rec.clockInDistance !== undefined ? `(${formatDistance(rec.clockInDistance)})` : '(Manual)'}
                      </p>
                      <p>
                        Pulang: <strong className="text-[var(--ink-primary)]">{formatTimeID(rec.clockOutAt)}</strong>
                      </p>
                      {rec.clockOutAt && (
                        <p>
                          Durasi:{' '}
                          <strong className="text-[var(--ink-primary)]">
                            {formatDuration(calculateDurationMinutes(rec.clockInAt, rec.clockOutAt))}
                          </strong>
                        </p>
                      )}
                      {rec.lateMinutes > 0 && (
                        <p className="font-semibold text-[var(--danger)]">
                          Terlambat {rec.lateMinutes} menit
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setManualTarget({ emp, dateKey: selectedDateKey, rec: rec || null })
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

      {manualTarget && (
        <ManualAttendanceModal
          employee={manualTarget.emp}
          dateKey={manualTarget.dateKey}
          existingRecord={manualTarget.rec}
          onClose={() => setManualTarget(null)}
          onSave={(payload) => {
            onManualAttendance(payload);
            setManualTarget(null);
          }}
          onDelete={(recId) => {
            onDeleteAttendance(recId);
            setManualTarget(null);
          }}
        />
      )}

      {photoPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#231A14]/70 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPhotoPreview(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[var(--surface-white)] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-[var(--ink-primary)]">
                {photoPreview.empName} | {photoPreview.label}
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
              alt={photoPreview.label}
              className="max-h-[70dvh] w-full rounded-xl object-contain bg-[var(--bg-cream)]"
            />
          </div>
        </div>
      )}
    </div>
  );
}

export function ManagerScheduleTab({
  users,
  offDayOverrides = [],
  onUpdateSchedule,
  onUpsertOffDayOverride,
  onDeleteOffDayOverride,
}) {
  const staffList = users.filter((u) => u.role === 'employee' && u.isActive !== false);
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState(null);

  // Form Override Tanggal Libur
  const [ovUserId, setOvUserId] = useState(() => staffList[0]?.id || '');
  const [ovDateKey, setOvDateKey] = useState(() => getTodayKey());
  const [ovIsOff, setOvIsOff] = useState(true);
  const [ovNote, setOvNote] = useState('');
  const [ovSaving, setOvSaving] = useState(false);

  const getDraft = (emp) =>
    drafts[emp.id] || {
      shiftStart: emp.shiftStart || '08:00',
      shiftEnd: emp.shiftEnd || '16:00',
      offDayOfWeek: Number(emp.offDayOfWeek ?? 1),
    };

  const updateDraftField = (emp, field, value) => {
    setDrafts((prev) => ({
      ...prev,
      [emp.id]: {
        ...getDraft(emp),
        [field]: value,
      },
    }));
  };

  const handleSaveSchedule = async (emp) => {
    const d = getDraft(emp);
    setSavingId(emp.id);
    try {
      await onUpdateSchedule(emp.id, {
        shiftStart: d.shiftStart,
        shiftEnd: d.shiftEnd,
        offDayOfWeek: Number(d.offDayOfWeek),
      });
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveOverride = async (e) => {
    e.preventDefault();
    const targetUserId = ovUserId || staffList[0]?.id;
    if (!targetUserId || !ovDateKey) return;
    setOvSaving(true);
    try {
      await onUpsertOffDayOverride({
        userId: targetUserId,
        dateKey: ovDateKey,
        isOff: ovIsOff,
        note: ovNote.trim(),
      });
      setOvNote('');
    } finally {
      setOvSaving(false);
    }
  };

  const sortedOverrides = [...offDayOverrides].sort((a, b) =>
    b.dateKey.localeCompare(a.dateKey)
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
          Jadwal & Hari Libur
        </h1>
        <p className="text-xs text-[var(--ink-secondary)]">
          Atur jam shift dan jatah libur rutin (1 hari/minggu) atau geser tanggal libur karyawan.
        </p>
      </div>

      {/* Pengaturan Shift & Off Rutin per Karyawan */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-[var(--ink-primary)]">
          Jam Shift & Off Rutin Mingguan
        </h2>
        {staffList.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 text-center">
            <p className="text-xs text-[var(--ink-secondary)]">
              Belum ada karyawan aktif.
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {staffList.map((emp) => {
              const d = getDraft(emp);
              const isSaving = savingId === emp.id;
              return (
                <li
                  key={emp.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[var(--ink-primary)]">{emp.name}</p>
                      <p className="text-xs text-[var(--ink-secondary)]">
                        {emp.position || 'Barista'} | Off saat ini: {getDayOfWeekLabel(emp.offDayOfWeek)}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label
                        htmlFor={`shift-start-${emp.id}`}
                        className="block text-[11px] font-semibold text-[var(--ink-secondary)]"
                      >
                        Jam Masuk
                      </label>
                      <input
                        id={`shift-start-${emp.id}`}
                        type="time"
                        value={d.shiftStart}
                        onChange={(e) => updateDraftField(emp, 'shiftStart', e.target.value)}
                        className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor={`shift-end-${emp.id}`}
                        className="block text-[11px] font-semibold text-[var(--ink-secondary)]"
                      >
                        Jam Pulang
                      </label>
                      <input
                        id={`shift-end-${emp.id}`}
                        type="time"
                        value={d.shiftEnd}
                        onChange={(e) => updateDraftField(emp, 'shiftEnd', e.target.value)}
                        className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-semibold text-[var(--ink-secondary)]">
                      Hari Libur Rutin (1 hari / minggu)
                    </span>
                    <div className="grid grid-cols-7 gap-1">
                      {DAY_OF_WEEK_OPTIONS.map((opt) => {
                        const active = Number(d.offDayOfWeek) === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            aria-pressed={active}
                            onClick={() => updateDraftField(emp, 'offDayOfWeek', opt.value)}
                            className={`press-feedback min-h-11 rounded-lg text-[11px] font-bold ${
                              active
                                ? 'bg-[var(--accent-coffee)] text-white shadow-sm'
                                : 'border border-[var(--border-subtle)] bg-[var(--bg-cream)] text-[var(--ink-secondary)]'
                            }`}
                          >
                            {opt.short}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => handleSaveSchedule(emp)}
                    className="press-feedback w-full min-h-11 rounded-xl bg-[var(--brand-green)] px-4 py-2.5 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)] disabled:opacity-50"
                  >
                    {isSaving ? 'Menyimpan...' : `Simpan Jadwal ${emp.name}`}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Geser / Override Libur Tanggal Tertentu */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            Geser Libur Tanggal Tertentu
          </h2>
          <p className="text-xs text-[var(--ink-secondary)]">
            Gunakan jika karyawan tukar hari libur di minggu tertentu. Otomatis memengaruhi hitung hari kerja wajib gaji prorata.
          </p>
        </div>

        <form onSubmit={handleSaveOverride} className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label htmlFor="ov-emp" className="block text-[11px] font-semibold text-[var(--ink-primary)]">
                Karyawan
              </label>
              <select
                id="ov-emp"
                value={ovUserId || staffList[0]?.id || ''}
                onChange={(e) => setOvUserId(e.target.value)}
                className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-2.5 text-xs font-semibold text-[var(--ink-primary)]"
              >
                {staffList.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="ov-date" className="block text-[11px] font-semibold text-[var(--ink-primary)]">
                Tanggal
              </label>
              <input
                id="ov-date"
                type="date"
                value={ovDateKey}
                onChange={(e) => setOvDateKey(e.target.value)}
                className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-2.5 text-xs tabular-nums text-[var(--ink-primary)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--bg-cream)] p-1 border border-[var(--border-subtle)]">
            <button
              type="button"
              aria-pressed={ovIsOff}
              onClick={() => setOvIsOff(true)}
              className={`press-feedback min-h-11 rounded-lg text-xs font-bold ${
                ovIsOff
                  ? 'bg-[var(--accent-coffee)] text-white'
                  : 'text-[var(--ink-secondary)]'
              }`}
            >
              Jadikan Libur / Off
            </button>
            <button
              type="button"
              aria-pressed={!ovIsOff}
              onClick={() => setOvIsOff(false)}
              className={`press-feedback min-h-11 rounded-lg text-xs font-bold ${
                !ovIsOff
                  ? 'bg-[var(--brand-green)] text-white'
                  : 'text-[var(--ink-secondary)]'
              }`}
            >
              Jadikan Masuk Kerja
            </button>
          </div>

          <input
            type="text"
            value={ovNote}
            onChange={(e) => setOvNote(e.target.value)}
            placeholder="Catatan singkat (opsional, misal: tukar libur ke Kamis)"
            className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-xs text-[var(--ink-primary)]"
          />

          <button
            type="submit"
            disabled={ovSaving || staffList.length === 0}
            className="press-feedback w-full min-h-11 rounded-xl bg-[var(--ink-primary)] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
          >
            {ovSaving ? 'Menyimpan...' : 'Simpan Penyesuaian Tanggal'}
          </button>
        </form>

        {sortedOverrides.length > 0 && (
          <div className="ticket-divider pt-3 space-y-2">
            <p className="text-xs font-bold text-[var(--ink-primary)]">
              Daftar Penyesuaian Libur ({sortedOverrides.length})
            </p>
            <ul className="space-y-2">
              {sortedOverrides.slice(0, 12).map((ov) => {
                const emp = users.find((u) => u.id === ov.userId);
                return (
                  <li
                    key={ov.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-cream)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-[var(--ink-primary)] truncate">
                        {emp?.name || ov.userId} | {formatDateID(ov.dateKey)}
                      </p>
                      <p className="text-[11px] text-[var(--ink-secondary)]">
                        {ov.isOff ? 'Libur / Off' : 'Masuk Kerja'}
                        {ov.note ? ` | ${ov.note}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteOffDayOverride(ov.id)}
                      aria-label="Hapus penyesuaian libur"
                      className="press-feedback flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--danger)]/35 bg-[var(--danger-bg)] text-[var(--danger)]"
                    >
                      <IconTrash className="w-4 h-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}

export function ManagerSplTab({
  currentUser,
  users,
  overtimeRequests = [],
  onSubmitOvertimeBatch,
}) {
  const eligibleSplStaff = users.filter(
    (u) => (u.role === 'employee' || u.id === currentUser.id) && u.isActive !== false
  );
  const [splCart, setSplCart] = useState([]); // [{ userId, hours }]
  const [splPickUserId, setSplPickUserId] = useState('');
  const [splPickHours, setSplPickHours] = useState('1');
  const [splDateKey, setSplDateKey] = useState(() => getTodayKey());
  const [splReason, setSplReason] = useState('');
  const [splError, setSplError] = useState('');
  const [splSuccess, setSplSuccess] = useState('');
  const [splSubmitting, setSplSubmitting] = useState(false);

  const availableSplStaff = eligibleSplStaff.filter(
    (u) => !splCart.some((item) => item.userId === u.id)
  );
  const activePickUserId = availableSplStaff.some((u) => u.id === splPickUserId)
    ? splPickUserId
    : availableSplStaff[0]?.id || '';

  const handleAddToSplCart = () => {
    setSplError('');
    setSplSuccess('');
    if (!activePickUserId) {
      setSplError('Semua karyawan aktif sudah masuk ke daftar SPL.');
      return;
    }
    const hrs = Math.round(Number(splPickHours || 0));
    if (hrs < 1 || hrs > 12) {
      setSplError('Jumlah jam lembur harus antara 1 sampai 12 jam penuh.');
      return;
    }
    setSplCart((prev) => [...prev, { userId: activePickUserId, hours: hrs }]);
    setSplPickHours('1');
  };

  const handleAdjustCartHours = (uid, delta) => {
    setSplCart((prev) =>
      prev.map((item) =>
        item.userId === uid
          ? { ...item, hours: Math.min(12, Math.max(1, item.hours + delta)) }
          : item
      )
    );
  };

  const handleRemoveFromSplCart = (uid) => {
    setSplCart((prev) => prev.filter((item) => item.userId !== uid));
  };

  const totalSplCartHours = splCart.reduce((sum, item) => sum + item.hours, 0);

  const handleSubmitSplForm = async (e) => {
    e.preventDefault();
    setSplError('');
    setSplSuccess('');
    if (splCart.length === 0) {
      setSplError('Tambahkan minimal 1 karyawan ke daftar SPL terlebih dahulu.');
      return;
    }
    if (!splReason.trim()) {
      setSplError('Tuliskan alasan atau uraian tugas lembur untuk ditinjau Owner.');
      return;
    }
    if (!onSubmitOvertimeBatch) return;
    setSplSubmitting(true);
    try {
      await onSubmitOvertimeBatch({
        entries: splCart.map((item) => ({
          userId: item.userId,
          requestedHours: item.hours,
        })),
        dateKey: splDateKey,
        reason: splReason.trim(),
      });
      const count = splCart.length;
      const tot = totalSplCartHours;
      setSplCart([]);
      setSplReason('');
      setSplSuccess(`SPL lembur (${count} orang, total ${tot} jam) terkirim ke Owner.`);
    } finally {
      setSplSubmitting(false);
    }
  };

  const sortedSplList = [...overtimeRequests].sort((a, b) =>
    String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  );

  return (
    <div className="space-y-4">
      <p className="rounded-xl bg-[var(--bg-cream)] px-3.5 py-2.5 text-xs text-[var(--ink-secondary)] leading-relaxed">
        Tanpa SPL yang disetujui Owner, lembur tidak dihitung di slip gaji. Anda bisa menambah beberapa karyawan dengan jam lembur berbeda dalam 1 pengajuan.
      </p>

      <form
        onSubmit={handleSubmitSplForm}
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-4"
        noValidate
      >
        {/* Baris Tambah Karyawan ke Keranjang SPL */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] p-3 space-y-3">
          <p className="text-xs font-bold text-[var(--ink-primary)]">
            1. Tambah Karyawan & Jam Lembur
          </p>
          <div className="grid grid-cols-[1fr_84px] gap-2">
            <div className="space-y-1">
              <label htmlFor="spl-pick-emp" className="block text-[11px] font-semibold text-[var(--ink-secondary)]">
                Nama Karyawan
              </label>
              <select
                id="spl-pick-emp"
                value={activePickUserId}
                disabled={availableSplStaff.length === 0}
                onChange={(e) => setSplPickUserId(e.target.value)}
                className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-2.5 text-xs font-semibold text-[var(--ink-primary)] disabled:opacity-55"
              >
                {availableSplStaff.length === 0 ? (
                  <option value="">Semua sudah ditambahkan</option>
                ) : (
                  availableSplStaff.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name}
                      {emp.id === currentUser.id ? ' (Saya)' : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="spl-pick-hours" className="block text-[11px] font-semibold text-[var(--ink-secondary)]">
                Jam
              </label>
              <input
                id="spl-pick-hours"
                type="number"
                min="1"
                max="12"
                value={splPickHours}
                onChange={(e) => setSplPickHours(e.target.value)}
                className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-2.5 text-sm font-bold text-center tabular-nums text-[var(--ink-primary)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {[1, 2, 3, 4].map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setSplPickHours(String(h))}
                className={`press-feedback min-h-11 rounded-xl text-xs font-bold tabular-nums ${
                  Number(splPickHours) === h
                    ? 'bg-[var(--accent-coffee)] text-white'
                    : 'border border-[var(--border-subtle)] bg-[var(--surface-white)] text-[var(--ink-secondary)]'
                }`}
              >
                {h} jam
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={availableSplStaff.length === 0}
            onClick={handleAddToSplCart}
            className="press-feedback w-full min-h-11 rounded-xl bg-[var(--brand-green)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)] disabled:opacity-45"
          >
            + Tambah ke Daftar SPL
          </button>
        </div>

        {/* Keranjang / Daftar Karyawan dalam SPL ini */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-[var(--ink-primary)]">
              2. Daftar SPL ({splCart.length} orang | {totalSplCartHours} jam)
            </p>
            {splCart.length > 0 && (
              <button
                type="button"
                onClick={() => setSplCart([])}
                className="text-[11px] font-bold text-[var(--danger)] hover:underline"
              >
                Kosongkan
              </button>
            )}
          </div>

          {splCart.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border-control)] bg-[var(--bg-cream)]/60 px-3 py-3 text-center text-xs text-[var(--ink-secondary)]">
              Belum ada karyawan di daftar SPL. Pilih nama dan jam di atas lalu ketuk Tambah ke Daftar SPL.
            </p>
          ) : (
            <ul className="space-y-2">
              {splCart.map((item) => {
                const emp = eligibleSplStaff.find((u) => u.id === item.userId);
                return (
                  <li
                    key={item.userId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--ink-primary)] truncate">
                        {emp?.name || item.userId}
                        {item.userId === currentUser.id ? ' (Saya)' : ''}
                      </p>
                      <p className="text-[11px] text-[var(--ink-secondary)]">
                        {emp?.position || 'Barista'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleAdjustCartHours(item.userId, -1)}
                        aria-label={`Kurangi jam lembur ${emp?.name || ''}`}
                        className="press-feedback flex h-11 w-10 items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] text-sm font-bold text-[var(--ink-primary)]"
                      >
                        -
                      </button>
                      <span className="min-w-[44px] text-center text-xs font-bold text-[var(--ink-primary)] tabular-nums">
                        {item.hours} jam
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAdjustCartHours(item.userId, 1)}
                        aria-label={`Tambah jam lembur ${emp?.name || ''}`}
                        className="press-feedback flex h-11 w-10 items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] text-sm font-bold text-[var(--ink-primary)]"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveFromSplCart(item.userId)}
                        aria-label={`Hapus ${emp?.name || ''} dari daftar SPL`}
                        className="press-feedback flex h-11 w-10 items-center justify-center rounded-xl border border-[var(--danger)]/35 bg-[var(--danger-bg)] text-[var(--danger)]"
                      >
                        <IconTrash className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Tanggal & Alasan SPL */}
        <div className="ticket-divider pt-3 space-y-3">
          <div className="space-y-1">
            <label htmlFor="spl-date" className="block text-xs font-semibold text-[var(--ink-primary)]">
              Tanggal Lembur
            </label>
            <input
              id="spl-date"
              type="date"
              value={splDateKey}
              onChange={(e) => setSplDateKey(e.target.value)}
              className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="spl-reason" className="block text-xs font-semibold text-[var(--ink-primary)]">
              Alasan / Tugas Lembur
            </label>
            <textarea
              id="spl-reason"
              rows="3"
              value={splReason}
              onChange={(e) => setSplReason(e.target.value)}
              placeholder="Contoh: Persiapan stok bahan & deep cleaning menjelang event weekend"
              className="w-full rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] p-3 text-xs text-[var(--ink-primary)]"
            />
          </div>
        </div>

        {splError && (
          <p role="alert" className="rounded-xl bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--danger)]">
            {splError}
          </p>
        )}
        {splSuccess && (
          <p role="status" className="rounded-xl bg-[var(--brand-green-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--brand-green)]">
            {splSuccess}
          </p>
        )}

        <button
          type="submit"
          disabled={splSubmitting || splCart.length === 0}
          className="press-feedback w-full min-h-12 rounded-xl bg-[var(--accent-coffee)] px-4 py-3 text-sm font-bold text-white hover:bg-[var(--accent-coffee-dark)] disabled:opacity-45"
        >
          {splSubmitting
            ? 'Mengirim SPL...'
            : splCart.length > 0
            ? `Kirim SPL ke Owner (${splCart.length} orang, ${totalSplCartHours} jam)`
            : 'Kirim SPL ke Owner'}
        </button>
      </form>

      {/* Riwayat Pengajuan SPL */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-bold text-[var(--ink-primary)]">
          Riwayat Pengajuan SPL ({sortedSplList.length})
        </h2>
        {sortedSplList.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 text-center">
            <p className="text-xs text-[var(--ink-secondary)]">
              Belum ada pengajuan SPL lembur.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {sortedSplList.map((spl) => {
              const emp = users.find((u) => u.id === spl.userId);
              const isRevised =
                spl.status === 'Disetujui' &&
                spl.approvedHours !== null &&
                spl.approvedHours !== undefined &&
                spl.approvedHours !== spl.requestedHours;
              const finalHours =
                spl.status === 'Disetujui'
                  ? spl.approvedHours ?? spl.requestedHours
                  : spl.requestedHours;
              return (
                <li
                  key={spl.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[var(--ink-primary)]">
                        {emp?.name || 'Karyawan'} | {finalHours} jam
                      </p>
                      <p className="text-xs text-[var(--ink-secondary)]">
                        {formatDateID(spl.dateKey)}
                        {isRevised ? ` (Diajukan ${spl.requestedHours} jam, direvisi Owner)` : ''}
                      </p>
                    </div>
                    <span
                      className={`rounded-lg px-2 py-0.5 text-xs font-semibold shrink-0 ${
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
                  <p className="text-xs text-[var(--ink-secondary)]">{spl.reason}</p>
                  {spl.ownerNote && (
                    <p className="rounded-xl bg-[var(--bg-cream)] px-3 py-2 text-xs text-[var(--ink-primary)]">
                      <strong className="font-semibold">Catatan Owner:</strong> {spl.ownerNote}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

export function ManagerLeavesTab({
  currentUser,
  users,
  leaveRequests,
  onUpdateLeaveStatus,
}) {
  const [filter, setFilter] = useState('pending'); // 'pending' | 'all'
  const [skdPreview, setSkdPreview] = useState(null);

  const employeeIds = new Set(
    users.filter((u) => u.role === 'employee').map((u) => u.id)
  );
  const teamLeaves = leaveRequests
    .filter((l) => employeeIds.has(l.userId) && l.userId !== currentUser.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const visibleLeaves =
    filter === 'pending'
      ? teamLeaves.filter(
          (l) => l.status === 'Menunggu' || (l.type === 'Sakit' && l.skdStatus === 'pending')
        )
      : teamLeaves;

  const pendingCount = teamLeaves.filter(
    (l) => l.status === 'Menunggu' || (l.type === 'Sakit' && l.skdStatus === 'pending')
  ).length;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
          Persetujuan Izin & SKD
        </h1>
        <p className="text-xs text-[var(--ink-secondary)]">
          Proses pengajuan izin, sakit (verifikasi SKD), dan tukar shift karyawan.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-1.5">
        <button
          type="button"
          aria-pressed={filter === 'pending'}
          onClick={() => setFilter('pending')}
          className={`press-feedback min-h-11 rounded-xl px-3 py-2 text-xs font-bold ${
            filter === 'pending'
              ? 'bg-[var(--accent-coffee)] text-white shadow-sm'
              : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-cream)]'
          }`}
        >
          Perlu Tindakan ({pendingCount})
        </button>
        <button
          type="button"
          aria-pressed={filter === 'all'}
          onClick={() => setFilter('all')}
          className={`press-feedback min-h-11 rounded-xl px-3 py-2 text-xs font-bold ${
            filter === 'all'
              ? 'bg-[var(--ink-primary)] text-white shadow-sm'
              : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-cream)]'
          }`}
        >
          Semua ({teamLeaves.length})
        </button>
      </div>

      {visibleLeaves.length === 0 ? (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-6 text-center space-y-1.5">
          <p className="text-sm font-bold text-[var(--ink-primary)]">
            {filter === 'pending'
              ? 'Tidak ada pengajuan yang menunggu'
              : 'Belum ada pengajuan karyawan'}
          </p>
          <p className="text-xs text-[var(--ink-secondary)]">
            Pengajuan izin, sakit, atau tukar shift dari karyawan akan muncul otomatis di sini.
          </p>
        </section>
      ) : (
        <ul className="space-y-3">
          {visibleLeaves.map((req) => {
            const emp = users.find((u) => u.id === req.userId);
            const isSick = req.type === 'Sakit';
            return (
              <li
                key={req.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--ink-primary)]">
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

                <p className="text-xs text-[var(--ink-secondary)]">{req.reason}</p>

                {isSick && (
                  <div className="rounded-xl bg-[var(--bg-cream)] p-3 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {req.skdStatus === 'verified' ? (
                        <span className="rounded-lg bg-[var(--brand-green-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--brand-green)]">
                          SKD Sah (Dibayar, Tanpa Transport)
                        </span>
                      ) : req.skdPhotoUrl ? (
                        <span className="rounded-lg bg-[var(--accent-coffee-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent-coffee)]">
                          Foto SKD Terlampir
                        </span>
                      ) : (
                        <span className="rounded-lg bg-[var(--surface-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)]">
                          Belum Ada Foto SKD (Maks H+2)
                        </span>
                      )}

                      {req.skdLate && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--danger-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--danger)]">
                          <IconAlert className="w-3 h-3" />
                          SKD Terlambat (&gt; 2 hari)
                        </span>
                      )}
                    </div>

                    {req.skdPhotoUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setSkdPreview({ empName: emp?.name || 'Karyawan', url: req.skdPhotoUrl })
                        }
                        className="press-feedback min-h-11 inline-flex items-center gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 py-1.5 text-xs font-bold text-[var(--ink-primary)]"
                      >
                        <img
                          src={req.skdPhotoUrl}
                          alt={`SKD ${emp?.name}`}
                          className="h-8 w-10 rounded object-cover"
                        />
                        Periksa Foto SKD
                      </button>
                    )}
                  </div>
                )}

                {/* Tombol Aksi */}
                {isSick ? (
                  <div className="space-y-2 pt-1">
                    <button
                      type="button"
                      disabled={!req.skdPhotoUrl}
                      onClick={() =>
                        onUpdateLeaveStatus(req.id, 'Disetujui', {
                          skdStatus: 'verified',
                          isPaidSick: true,
                        })
                      }
                      className="press-feedback w-full min-h-11 rounded-xl bg-[var(--brand-green)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)] disabled:opacity-45"
                    >
                      {req.skdPhotoUrl
                        ? 'Setujui SKD Sah (Dibayar, Tanpa Transport)'
                        : 'Menunggu Foto SKD untuk Dibayar'}
                    </button>
                    <div className="grid grid-cols-2 gap-2">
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
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onUpdateLeaveStatus(req.id, 'Disetujui')}
                      className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)]"
                    >
                      Setujui
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateLeaveStatus(req.id, 'Ditolak')}
                      className="press-feedback min-h-11 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3 py-2 text-xs font-bold text-[var(--danger)]"
                    >
                      Tolak
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {skdPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#231A14]/70 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSkdPreview(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[var(--surface-white)] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-[var(--ink-primary)]">
                SKD {skdPreview.empName}
              </p>
              <button
                type="button"
                onClick={() => setSkdPreview(null)}
                aria-label="Tutup foto SKD"
                className="press-feedback flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)]"
              >
                <IconClose className="w-5 h-5" />
              </button>
            </div>
            <img
              src={skdPreview.url}
              alt={`Foto SKD ${skdPreview.empName}`}
              className="max-h-[70dvh] w-full rounded-xl object-contain bg-[var(--bg-cream)]"
            />
          </div>
        </div>
      )}
    </div>
  );
}

export function ManagerReportTab({
  users,
  records,
  leaveRequests,
  overtimeRequests = [],
  offDayOverrides = [],
  managerReports = [],
  onSubmitManagerReport,
}) {
  const [monthKey, setMonthKey] = useState(() => getMonthKey());
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const staffList = users.filter((u) => u.role === 'employee' && u.isActive !== false);

  const recapRows = useMemo(() => {
    return staffList.map((emp) => {
      const monthRecs = records.filter(
        (r) => r.userId === emp.id && r.dateKey.startsWith(monthKey)
      );
      const presentDateSet = new Set(monthRecs.map((r) => r.dateKey));
      const presentDays = presentDateSet.size;
      const lateDays = monthRecs.filter((r) => r.lateMinutes > 0).length;
      const overtimeHours = calculateApprovedSplHours(
        emp.id,
        monthKey,
        overtimeRequests
      );
      const monthLeaves = leaveRequests.filter(
        (l) => l.userId === emp.id && String(l.dateKey || '').startsWith(monthKey)
      );
      const paidSickDays = monthLeaves.filter(
        (l) => isPaidSickLeave(l) && !presentDateSet.has(l.dateKey)
      ).length;
      const unpaidLeaveDays = monthLeaves.filter(
        (l) => l.status === 'Disetujui' && !isPaidSickLeave(l) && !presentDateSet.has(l.dateKey)
      ).length;
      const sched = computeMonthWorkSchedule(emp, monthKey, offDayOverrides);

      return {
        userId: emp.id,
        name: emp.name,
        position: emp.position || 'Barista',
        requiredWorkDays: sched.requiredWorkDays,
        offDaysCount: sched.offDaysCount,
        presentDays,
        lateDays,
        paidSickDays,
        unpaidLeaveDays,
        overtimeHours,
      };
    });
  }, [staffList, records, leaveRequests, overtimeRequests, offDayOverrides, monthKey]);

  const totalPresent = recapRows.reduce((s, r) => s + r.presentDays, 0);
  const totalPaidSick = recapRows.reduce((s, r) => s + r.paidSickDays, 0);
  const totalOvertime = recapRows.reduce((s, r) => s + r.overtimeHours, 0);

  const handleSendReport = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmitManagerReport({
        monthKey,
        notes: notes.trim(),
        summary: {
          employeeCount: recapRows.length,
          totalPresent,
          totalPaidSick,
          totalOvertime,
          rows: recapRows,
        },
      });
      setNotes('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
            Laporan ke Owner
          </h1>
          <p className="text-xs text-[var(--ink-secondary)]">
            Rekap absensi tim bulanan dan kirim laporan resmi ke Owner untuk acuan penggajian.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            exportRecapCSV(
              staffList,
              records.filter((r) => r.dateKey.startsWith(monthKey))
            )
          }
          className="press-feedback min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 py-2 text-xs font-bold text-[var(--ink-primary)] shrink-0"
        >
          <IconDownload className="w-4 h-4" />
          CSV
        </button>
      </div>

      {/* Pilih Bulan */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 flex items-center justify-between gap-3">
        <label htmlFor="mgr-report-month" className="text-xs font-semibold text-[var(--ink-primary)]">
          Periode Laporan
        </label>
        <input
          id="mgr-report-month"
          type="month"
          value={monthKey}
          onChange={(e) => setMonthKey(e.target.value)}
          className="h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm font-semibold tabular-nums text-[var(--ink-primary)]"
        />
      </section>

      {/* Rekap Ringkas per Karyawan */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            Rekap Tim {formatMonthID(monthKey)}
          </h2>
          <span className="text-xs font-semibold text-[var(--ink-secondary)] tabular-nums">
            {recapRows.length} karyawan
          </span>
        </div>

        <ul className="space-y-2.5">
          {recapRows.map((row) => (
            <li
              key={row.userId}
              className="rounded-xl bg-[var(--bg-cream)] p-3 space-y-1.5 text-xs tabular-nums"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-[var(--ink-primary)]">{row.name}</p>
                <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                  Wajib {row.requiredWorkDays} hr (Off {row.offDaysCount} hr)
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 text-center pt-1">
                <div className="rounded-lg bg-[var(--surface-white)] p-1.5">
                  <p className="text-[10px] text-[var(--ink-secondary)]">Hadir</p>
                  <p className="font-bold text-[var(--brand-green)]">{row.presentDays} hr</p>
                </div>
                <div className="rounded-lg bg-[var(--surface-white)] p-1.5">
                  <p className="text-[10px] text-[var(--ink-secondary)]">SKD Sah</p>
                  <p className="font-bold text-[var(--ink-primary)]">{row.paidSickDays} hr</p>
                </div>
                <div className="rounded-lg bg-[var(--surface-white)] p-1.5">
                  <p className="text-[10px] text-[var(--ink-secondary)]">Telat</p>
                  <p className="font-bold text-[var(--danger)]">{row.lateDays}x</p>
                </div>
                <div className="rounded-lg bg-[var(--surface-white)] p-1.5">
                  <p className="text-[10px] text-[var(--ink-secondary)]">Lembur</p>
                  <p className="font-bold text-[var(--accent-coffee)]">{row.overtimeHours} j</p>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <form onSubmit={handleSendReport} className="ticket-divider pt-3 space-y-3">
          <div className="space-y-1">
            <label htmlFor="mgr-report-notes" className="block text-xs font-semibold text-[var(--ink-primary)]">
              Catatan Operasional untuk Owner
            </label>
            <textarea
              id="mgr-report-notes"
              rows="3"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Semua SKD telah diverifikasi. Karyawan 2 tukar libur minggu ke-3."
              className="w-full rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] p-3 text-xs text-[var(--ink-primary)]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="press-feedback w-full min-h-12 rounded-xl bg-[var(--brand-green)] px-4 py-3 text-sm font-bold text-white hover:bg-[var(--brand-green-dark)] disabled:opacity-50"
          >
            {submitting
              ? 'Mengirim Laporan...'
              : `Kirim Laporan ${formatMonthID(monthKey)} ke Owner`}
          </button>
        </form>
      </section>

      {/* Riwayat Laporan Terkirim */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-bold text-[var(--ink-primary)]">
          Riwayat Laporan Terkirim
        </h2>
        {managerReports.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 text-center">
            <p className="text-xs text-[var(--ink-secondary)]">
              Belum ada laporan bulanan yang dikirim ke Owner.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {managerReports.map((rep) => (
              <li
                key={rep.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-[var(--ink-primary)]">
                    Laporan {formatMonthID(rep.monthKey)}
                  </p>
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-bold ${
                      rep.status === 'Diterima Owner'
                        ? 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                        : 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]'
                    }`}
                  >
                    {rep.status === 'Diterima Owner' && <IconCheck className="w-3 h-3" />}
                    {rep.status}
                  </span>
                </div>
                <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                  Hadir: {rep.summary?.totalPresent ?? 0} hr | SKD Sah: {rep.summary?.totalPaidSick ?? 0} hr | Lembur: {rep.summary?.totalOvertime ?? 0} jam
                </p>
                {rep.notes && (
                  <p className="rounded-xl bg-[var(--bg-cream)] px-3 py-2 text-xs text-[var(--ink-primary)]">
                    {rep.notes}
                  </p>
                )}
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  Dikirim {formatLongDateID(new Date(rep.createdAt))}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

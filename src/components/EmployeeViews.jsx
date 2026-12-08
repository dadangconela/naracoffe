import { useEffect, useRef, useState } from 'react';
import {
  calculateDurationMinutes,
  formatDateID,
  formatDuration,
  formatLongDateID,
  formatTimeID,
  getTodayKey,
} from '../utils/storage';
import { formatDistance } from '../utils/geo';
import {
  calculateApprovedSplHours,
  computeSkdDeadlineIso,
  formatMonthID,
  formatRupiah,
  getDayOfWeekLabel,
  getMonthKey,
  isDateOffForEmployee,
  isSkdUploadLate,
} from '../utils/payroll';
import { compressFileToMaxKB } from '../utils/imageCompress';
import {
  IconAlert,
  IconCamera,
  IconCheck,
  IconClock,
  IconClose,
  IconHistory,
  IconLeave,
  IconPin,
  IconWallet,
} from './Icons';
import CurrencyInput from './CurrencyInput';
import PayslipModal from './PayslipModal';
import {
  isWebPushConfigured,
  subscribeDeviceToWebPush,
} from '../utils/webPush';

const WEEK_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function getCurrentWeekDays(now) {
  const day = now.getDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(now.getDate() + diffToMon);

  return WEEK_LABELS.map((label, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return {
      label,
      dayNum: d.getDate(),
      dateKey: getTodayKey(d),
    };
  });
}

function getMonthCalendarCells(year, monthIndex) {
  const firstDay = new Date(year, monthIndex, 1);
  const startOffset = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1; // Mon=0..Sun=6
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells = [];

  for (let i = 0; i < startOffset; i += 1) {
    cells.push(null);
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    const dateObj = new Date(year, monthIndex, d);
    cells.push({
      dayNum: d,
      dateKey: getTodayKey(dateObj),
    });
  }
  return cells;
}

export function EmployeeHome({
  user,
  shopConfig,
  todayRecord,
  records,
  offDayOverrides = [],
  onOpenAttendance,
  onNavigateTab,
}) {
  const [now, setNow] = useState(() => new Date());
  const [pushBannerHidden, setPushBannerHidden] = useState(
    () => typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );
  const [pushLoading, setPushLoading] = useState(false);
  const [pushFeedback, setPushFeedback] = useState('');
  const [isCalendarExpanded, setIsCalendarExpanded] = useState(false);
  const [selectedDateKey, setSelectedDateKey] = useState(() => getTodayKey());
  const [viewMonth, setViewMonth] = useState(() => ({
    year: new Date().getFullYear(),
    month: new Date().getMonth(),
  }));

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const liveClock = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const todayKey = getTodayKey(now);
  const weekDays = getCurrentWeekDays(now);
  const userRecordsByDate = new Map(
    records.filter((r) => r.userId === user.id).map((r) => [r.dateKey, r])
  );

  const monthCells = getMonthCalendarCells(viewMonth.year, viewMonth.month);
  const viewMonthKey = `${viewMonth.year}-${String(viewMonth.month + 1).padStart(2, '0')}`;
  const monthPresentCount = monthCells.filter(
    (c) => c && userRecordsByDate.has(c.dateKey)
  ).length;
  const selectedRecord = userRecordsByDate.get(selectedDateKey);

  const handleShiftMonth = (delta) => {
    setViewMonth((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const handleJumpToday = () => {
    const t = new Date();
    setSelectedDateKey(getTodayKey(t));
    setViewMonth({ year: t.getFullYear(), month: t.getMonth() });
  };

  const isInactive = user.isActive === false;
  const hasClockedIn = Boolean(todayRecord?.clockInAt);
  const hasClockedOut = Boolean(todayRecord?.clockOutAt);
  const durationMin = hasClockedOut
    ? calculateDurationMinutes(todayRecord.clockInAt, todayRecord.clockOutAt)
    : hasClockedIn
    ? calculateDurationMinutes(todayRecord.clockInAt, now.toISOString())
    : null;

  return (
    <div className="space-y-4">
      {/* Branded Curved Hero Banner (khas aplikasi HRIS / Absensi mobile native) */}
      <div className="hero-header-green rounded-b-[28px] px-4 pt-2 pb-18 text-white">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[#D7F5DF]">
              {formatLongDateID(now)}
            </p>
            <h1 className="font-display text-2xl font-semibold tracking-tight mt-0.5">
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

      {/* Konten utama dengan Floating Attendance Card */}
      <div className="px-4 -mt-14 space-y-4">
        {/* Kartu Utama Absensi (Floating Card) */}
        <section className="card-elevated rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-5">
          {/* Jam Digital & Status Shift */}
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

          {/* Tombol Aksi Utama (Dual Tile Clock-In / Clock-Out ala aplikasi absensi native) */}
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

          {/* Ringkasan Struk Jam Masuk & Pulang */}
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

        {/* Banner Aktivasi Notifikasi Push Karyawan (Slip Gaji & Status Izin/Kasbon) */}
        {isWebPushConfigured() && !pushBannerHidden && (
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--ink-primary)]">
                  Notifikasi Slip Gaji & Persetujuan
                </p>
                <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                  Aktifkan agar pemberitahuan dari Owner tetap masuk saat aplikasi ditutup.
                </p>
              </div>
              <button
                type="button"
                disabled={pushLoading}
                onClick={async () => {
                  setPushLoading(true);
                  setPushFeedback('');
                  try {
                    const res = await subscribeDeviceToWebPush();
                    if (res.ok) {
                      setPushFeedback('Notifikasi HP aktif! Perangkat ini sudah terdaftar.');
                      setTimeout(() => setPushBannerHidden(true), 2500);
                    } else if (res.reason === 'denied') {
                      setPushFeedback('Izin notifikasi ditolak browser. Aktifkan di pengaturan situs.');
                    } else {
                      setPushFeedback('Gagal mendaftarkan notifikasi di perangkat ini.');
                    }
                  } catch (err) {
                    setPushFeedback(err?.message || 'Gagal mengaktifkan notifikasi.');
                  } finally {
                    setPushLoading(false);
                  }
                }}
                className="press-feedback min-h-11 shrink-0 rounded-xl bg-[var(--brand-green)] px-3.5 py-2 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)] disabled:opacity-50"
              >
                {pushLoading ? 'Memproses...' : 'Aktifkan'}
              </button>
            </div>
            {pushFeedback && (
              <p
                role="status"
                className="rounded-xl bg-[var(--brand-green-soft)] px-3 py-2 text-xs font-semibold text-[var(--brand-green)]"
              >
                {pushFeedback}
              </p>
            )}
          </section>
        )}

        {/* Kalender Kehadiran (Mingguan <-> Bulanan + Pilih Tanggal Manual) */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                {isCalendarExpanded ? 'Kalender Kehadiran' : 'Kehadiran Minggu Ini'}
              </h2>
              <p className="text-[11px] font-medium text-[var(--ink-secondary)] tabular-nums">
                {isCalendarExpanded
                  ? `${monthPresentCount} hari hadir di ${formatMonthID(viewMonthKey)}`
                  : `${weekDays.filter((d) => userRecordsByDate.has(d.dateKey)).length} / 7 hari minggu ini`}
              </p>
            </div>
            <button
              type="button"
              aria-expanded={isCalendarExpanded}
              onClick={() => setIsCalendarExpanded((prev) => !prev)}
              className="press-feedback min-h-11 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] px-3.5 py-2 text-xs font-bold text-[var(--brand-green)] hover:bg-[var(--brand-green-soft)] shrink-0"
            >
              {isCalendarExpanded ? 'Ringkas' : 'Lihat Sebulan'}
            </button>
          </div>

          {!isCalendarExpanded ? (
            /* Tampilan Ringkas Mingguan (bisa klik tiap tanggal) */
            <div className="grid grid-cols-7 gap-1.5 text-center">
              {weekDays.map((day) => {
                const isToday = day.dateKey === todayKey;
                const isSelected = day.dateKey === selectedDateKey;
                const rec = userRecordsByDate.get(day.dateKey);
                const isOffDay = isDateOffForEmployee(user, day.dateKey, offDayOverrides);
                return (
                  <button
                    key={day.dateKey}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`Lihat kehadiran ${formatDateID(day.dateKey)}`}
                    onClick={() => setSelectedDateKey(day.dateKey)}
                    className={`press-feedback flex flex-col items-center justify-center rounded-xl py-2 px-1 border min-h-[70px] ${
                      isSelected
                        ? 'border-[var(--brand-green)] bg-[var(--brand-green)] text-white shadow-sm'
                        : isToday
                        ? 'border-[var(--brand-green)] bg-[var(--brand-green-soft)] text-[var(--ink-primary)]'
                        : isOffDay
                        ? 'border-[var(--accent-coffee)]/35 bg-[var(--accent-coffee-soft)]/50 text-[var(--ink-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-cream)] text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]'
                    }`}
                  >
                    <span
                      className={`text-[11px] font-medium ${
                        isSelected ? 'text-[#D7F5DF]' : 'text-[var(--ink-secondary)]'
                      }`}
                    >
                      {day.label}
                    </span>
                    <span className="text-sm font-bold tabular-nums mt-0.5">
                      {day.dayNum}
                    </span>
                    <span className="mt-1 flex h-4 w-4 items-center justify-center">
                      {rec ? (
                        <span
                          title="Hadir"
                          className={`flex h-4 w-4 items-center justify-center rounded-full ${
                            isSelected
                              ? 'bg-white text-[var(--brand-green)]'
                              : 'bg-[var(--brand-green)] text-white'
                          }`}
                        >
                          <IconCheck className="w-2.5 h-2.5" />
                        </span>
                      ) : isOffDay ? (
                        <span
                          title="Jadwal Libur / Off"
                          className={`text-[9px] font-bold uppercase ${
                            isSelected ? 'text-white' : 'text-[var(--accent-coffee)]'
                          }`}
                        >
                          Off
                        </span>
                      ) : (
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${
                            isSelected
                              ? 'bg-white/70'
                              : isToday
                              ? 'bg-[var(--brand-green)]'
                              : 'bg-[var(--border-subtle)]'
                          }`}
                        />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            /* Tampilan Expand Bulanan Penuh dengan Navigasi Bulan */
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-cream)] px-2 py-1.5">
                <button
                  type="button"
                  onClick={() => handleShiftMonth(-1)}
                  aria-label="Bulan sebelumnya"
                  className="press-feedback flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-white)] text-sm font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
                >
                  &lt;
                </button>
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-xs font-bold text-[var(--ink-primary)]">
                    {formatMonthID(viewMonthKey)}
                  </span>
                  <button
                    type="button"
                    onClick={handleJumpToday}
                    className="press-feedback min-h-11 shrink-0 rounded-xl bg-[var(--brand-green-soft)] px-3 py-2 text-[11px] font-bold text-[var(--brand-green)]"
                  >
                    Hari Ini
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => handleShiftMonth(1)}
                  aria-label="Bulan berikutnya"
                  className="press-feedback flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-white)] text-sm font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
                >
                  &gt;
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center">
                {WEEK_LABELS.map((lbl) => (
                  <span
                    key={lbl}
                    className="py-1 text-[11px] font-semibold text-[var(--ink-secondary)]"
                  >
                    {lbl}
                  </span>
                ))}
                {monthCells.map((cell, idx) => {
                  if (!cell) {
                    return <span key={`empty-${idx}`} aria-hidden="true" className="h-11" />;
                  }
                  const isToday = cell.dateKey === todayKey;
                  const isSelected = cell.dateKey === selectedDateKey;
                  const hasRec = userRecordsByDate.has(cell.dateKey);
                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      aria-pressed={isSelected}
                      aria-label={`Pilih tanggal ${formatDateID(cell.dateKey)}`}
                      onClick={() => setSelectedDateKey(cell.dateKey)}
                      className={`press-feedback flex h-11 flex-col items-center justify-center rounded-xl border text-xs font-bold tabular-nums ${
                        isSelected
                          ? 'border-[var(--brand-green)] bg-[var(--brand-green)] text-white'
                          : isToday
                          ? 'border-[var(--brand-green)] bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                          : 'border-transparent bg-[var(--bg-cream)]/70 text-[var(--ink-primary)] hover:border-[var(--border-subtle)]'
                      }`}
                    >
                      <span>{cell.dayNum}</span>
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 h-1.5 w-1.5 rounded-full ${
                          hasRec
                            ? isSelected
                              ? 'bg-white'
                              : 'bg-[var(--brand-green)]'
                            : 'bg-transparent'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Ringkasan Detail Tanggal Terpilih */}
          <div className="ticket-divider pt-3">
            <div className="rounded-xl bg-[var(--bg-cream)] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[var(--ink-primary)]">
                  {formatDateID(selectedDateKey)}
                  {selectedDateKey === todayKey ? ' (Hari Ini)' : ''}
                </p>
                {selectedRecord ? (
                  <span
                    className={`rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                      selectedRecord.lateMinutes > 0
                        ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
                        : 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                    }`}
                  >
                    {selectedRecord.lateMinutes > 0
                      ? `Telat ${selectedRecord.lateMinutes} mnt`
                      : 'Hadir'}
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-[var(--ink-secondary)]">
                    Belum ada catatan
                  </span>
                )}
              </div>

              {selectedRecord ? (
                <div className="flex items-center gap-3 text-xs text-[var(--ink-secondary)] tabular-nums">
                  {selectedRecord.clockInPhoto && (
                    <img
                      src={selectedRecord.clockInPhoto}
                      alt={`Selfie ${formatDateID(selectedDateKey)}`}
                      width="48"
                      height="36"
                      className="h-11 w-14 shrink-0 rounded-lg border border-[var(--border-subtle)] object-cover"
                    />
                  )}
                  <div className="flex-1 grid grid-cols-3 gap-1">
                    <div>
                      <p className="text-[10px]">Masuk</p>
                      <p className="font-bold text-[var(--ink-primary)]">
                        {formatTimeID(selectedRecord.clockInAt)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px]">Pulang</p>
                      <p className="font-bold text-[var(--ink-primary)]">
                        {formatTimeID(selectedRecord.clockOutAt)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px]">Durasi</p>
                      <p className="font-bold text-[var(--ink-primary)]">
                        {formatDuration(
                          calculateDurationMinutes(
                            selectedRecord.clockInAt,
                            selectedRecord.clockOutAt
                          )
                        )}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[var(--ink-secondary)]">
                  Tidak ada catatan absensi pada tanggal ini.
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Menu Cepat (Quick Shortcuts) */}
        <section className="space-y-2.5">
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            Akses Cepat
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onNavigateTab('payslip')}
              className="press-feedback flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-3.5 text-left hover:bg-[var(--surface-tint)]/50 min-h-16"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-green-soft)] text-[var(--brand-green)]">
                <IconWallet className="w-5 h-5" />
              </span>
              <div>
                <p className="text-xs font-bold text-[var(--ink-primary)]">
                  Slip Gaji
                </p>
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  Lihat & unduh PDF
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('leave')}
              className="press-feedback flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-3.5 text-left hover:bg-[var(--surface-tint)]/50 min-h-16"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]">
                <IconLeave className="w-5 h-5" />
              </span>
              <div>
                <p className="text-xs font-bold text-[var(--ink-primary)]">
                  Izin & Kasbon
                </p>
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  {user.role === 'manager' ? 'Ajukan ke Owner' : 'Izin ke Manager, Kasbon ke Owner'}
                </p>
              </div>
            </button>
          </div>
        </section>

        {/* Bukti Foto Hari Ini (jika sudah absen) */}
        {(todayRecord?.clockInPhoto || todayRecord?.clockOutPhoto) && (
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-3">
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">
              Bukti Selfie Hari Ini
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {todayRecord.clockInPhoto && (
                <figure className="space-y-1.5">
                  <img
                    src={todayRecord.clockInPhoto}
                    alt="Selfie absen masuk hari ini"
                    width="240"
                    height="180"
                    className="aspect-[4/3] w-full rounded-xl border border-[var(--border-subtle)] object-cover"
                  />
                  <figcaption className="text-xs text-[var(--ink-secondary)] tabular-nums">
                    Masuk {formatTimeID(todayRecord.clockInAt)} ({formatDistance(todayRecord.clockInDistance)})
                  </figcaption>
                </figure>
              )}
              {todayRecord.clockOutPhoto && (
                <figure className="space-y-1.5">
                  <img
                    src={todayRecord.clockOutPhoto}
                    alt="Selfie absen pulang hari ini"
                    width="240"
                    height="180"
                    className="aspect-[4/3] w-full rounded-xl border border-[var(--border-subtle)] object-cover"
                  />
                  <figcaption className="text-xs text-[var(--ink-secondary)] tabular-nums">
                    Pulang {formatTimeID(todayRecord.clockOutAt)} ({formatDistance(todayRecord.clockOutDistance)})
                  </figcaption>
                </figure>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export function EmployeeHistory({
  user,
  records,
  overtimeRequests = [],
  onGoToClockIn,
}) {
  const [selectedRecord, setSelectedRecord] = useState(null);

  const myRecords = records
    .filter((r) => r.userId === user.id)
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey));

  const currentMonthKey = getMonthKey();
  const thisMonthRecords = myRecords.filter((r) =>
    r.dateKey.startsWith(currentMonthKey)
  );
  const monthDays = thisMonthRecords.length;
  const monthOnTimeDays = thisMonthRecords.filter(
    (r) => !(r.lateMinutes > 0)
  ).length;
  const monthOnTimeRate =
    monthDays > 0 ? Math.round((monthOnTimeDays / monthDays) * 100) : null;
  const monthOvertimeHours = calculateApprovedSplHours(
    user.id,
    currentMonthKey,
    overtimeRequests
  );
  const myApprovedSpls = (overtimeRequests || [])
    .filter(
      (o) =>
        o.userId === user.id &&
        String(o.dateKey || '').startsWith(currentMonthKey) &&
        o.status === 'Disetujui'
    )
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey));

  useEffect(() => {
    if (!selectedRecord) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setSelectedRecord(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedRecord]);

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h1 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
          Riwayat Absensi
        </h1>
        <span className="rounded-lg bg-[var(--surface-tint)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-secondary)] tabular-nums">
          {myRecords.length} catatan
        </span>
      </div>

      {/* Ringkasan Pribadi Bulan Ini */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--ink-secondary)]">
            Ringkasan {formatMonthID(currentMonthKey)}
          </h2>
          {monthOnTimeRate !== null && (
            <span className="text-xs font-bold text-[var(--brand-green)] tabular-nums">
              {monthOnTimeDays}/{monthDays} tepat waktu
            </span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
          <div className="rounded-xl bg-[var(--bg-cream)] p-2.5">
            <p className="text-[11px] text-[var(--ink-secondary)]">Total Hadir</p>
            <p className="text-base font-bold text-[var(--ink-primary)] mt-0.5">
              {monthDays} hari
            </p>
          </div>
          <div className="rounded-xl bg-[var(--brand-green-soft)] p-2.5">
            <p className="text-[11px] text-[var(--brand-green)]">Tepat Waktu</p>
            <p className="text-base font-bold text-[var(--brand-green)] mt-0.5">
              {monthOnTimeRate !== null ? `${monthOnTimeRate}%` : '-'}
            </p>
          </div>
          <div className="rounded-xl bg-[var(--accent-coffee-soft)] p-2.5">
            <p className="text-[11px] text-[var(--accent-coffee)]">Lembur SPL</p>
            <p className="text-base font-bold text-[var(--accent-coffee)] mt-0.5">
              {monthOvertimeHours} jam
            </p>
          </div>
        </div>
        {myApprovedSpls.length > 0 && (
          <div className="ticket-divider pt-2.5 space-y-1.5">
            <p className="text-[11px] font-bold text-[var(--ink-primary)]">
              SPL Lembur Disetujui Owner ({myApprovedSpls.length})
            </p>
            <ul className="space-y-1.5">
              {myApprovedSpls.map((spl) => {
                const hrs = spl.approvedHours ?? spl.requestedHours;
                return (
                  <li
                    key={spl.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-cream)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--ink-primary)] truncate">
                        {formatDateID(spl.dateKey)} | {spl.reason}
                      </p>
                      {spl.ownerNote && (
                        <p className="text-[11px] text-[var(--ink-secondary)] truncate">
                          Catatan Owner: {spl.ownerNote}
                        </p>
                      )}
                    </div>
                    <span className="rounded-lg bg-[var(--brand-green-soft)] px-2 py-0.5 text-xs font-bold text-[var(--brand-green)] tabular-nums shrink-0">
                      +{hrs} jam
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {myRecords.length === 0 ? (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-6 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--brand-green-soft)] text-[var(--brand-green)]">
            <IconHistory className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-[var(--ink-primary)]">
            Belum ada riwayat absensi untuk {user.name}
          </p>
          <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
            Catatan masuk, pulang, foto selfie, dan jarak GPS Anda akan muncul otomatis di sini setelah absen pertama.
          </p>
          <button
            type="button"
            onClick={onGoToClockIn}
            className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--brand-green-dark)]"
          >
            Buka Halaman Absen
          </button>
        </section>
      ) : (
        <ul className="space-y-2.5">
          {myRecords.map((rec) => {
            const dur = calculateDurationMinutes(rec.clockInAt, rec.clockOutAt);
            const isLate = rec.lateMinutes > 0;
            return (
              <li key={rec.id}>
                <button
                  type="button"
                  onClick={() => setSelectedRecord(rec)}
                  className="press-feedback w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 text-left hover:bg-[var(--bg-cream)]/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[var(--ink-primary)]">
                      {formatDateID(rec.dateKey)}
                    </span>
                    <span
                      className={`rounded-lg px-2 py-0.5 text-xs font-semibold ${
                        isLate
                          ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
                          : 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                      }`}
                    >
                      {isLate ? `Telat ${rec.lateMinutes} mnt` : 'Tepat Waktu'}
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-xs text-[var(--ink-secondary)] tabular-nums">
                    <span>
                      Masuk: <strong className="text-[var(--ink-primary)]">{formatTimeID(rec.clockInAt)}</strong>
                    </span>
                    <span>
                      Pulang: <strong className="text-[var(--ink-primary)]">{formatTimeID(rec.clockOutAt)}</strong>
                    </span>
                    <span>Durasi: {formatDuration(dur)}</span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {/* Detail Riwayat Bottom Sheet */}
      {selectedRecord && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#231A14]/55"
          role="dialog"
          aria-modal="true"
          aria-labelledby="detail-record-title"
        >
          <div className="sheet-enter w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-[var(--surface-white)] border border-[var(--border-subtle)] p-5 space-y-4 safe-bottom">
            <div className="flex items-center justify-between">
              <h2 id="detail-record-title" className="text-base font-bold text-[var(--ink-primary)]">
                Detail {formatDateID(selectedRecord.dateKey)}
              </h2>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                aria-label="Tutup detail absen"
                className="press-feedback flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--ink-primary)]"
              >
                <IconClose className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {selectedRecord.clockInPhoto && (
                <figure className="space-y-1">
                  <img
                    src={selectedRecord.clockInPhoto}
                    alt="Foto selfie masuk"
                    width="240"
                    height="180"
                    className="aspect-[4/3] w-full rounded-xl border border-[var(--border-subtle)] object-cover"
                  />
                  <figcaption className="text-xs text-[var(--ink-secondary)] tabular-nums">
                    Masuk {formatTimeID(selectedRecord.clockInAt)} ({formatDistance(selectedRecord.clockInDistance)})
                  </figcaption>
                </figure>
              )}
              {selectedRecord.clockOutPhoto && (
                <figure className="space-y-1">
                  <img
                    src={selectedRecord.clockOutPhoto}
                    alt="Foto selfie pulang"
                    width="240"
                    height="180"
                    className="aspect-[4/3] w-full rounded-xl border border-[var(--border-subtle)] object-cover"
                  />
                  <figcaption className="text-xs text-[var(--ink-secondary)] tabular-nums">
                    Pulang {formatTimeID(selectedRecord.clockOutAt)} ({formatDistance(selectedRecord.clockOutDistance)})
                  </figcaption>
                </figure>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function EmployeeLeave({
  user,
  leaveRequests,
  kasbonRequests = [],
  focusSubTab = null,
  onSubmitLeave,
  onUploadLeaveSkd,
  onSubmitKasbon,
}) {
  const [subTab, setSubTab] = useState(() =>
    focusSubTab?.subtab === 'kasbon' ? 'kasbon' : 'leave'
  ); // 'leave' | 'kasbon'

  useEffect(() => {
    if (focusSubTab?.subtab === 'kasbon' || focusSubTab?.subtab === 'leave') {
      setSubTab(focusSubTab.subtab);
    }
  }, [focusSubTab]);
  const [type, setType] = useState('Izin');
  const [dateKey, setDateKey] = useState(() => getTodayKey());
  const [reason, setReason] = useState('');
  const [skdPhotoDataUrl, setSkdPhotoDataUrl] = useState('');
  const [skdUploadingId, setSkdUploadingId] = useState(null);
  const [skdPreviewUrl, setSkdPreviewUrl] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const skdFileInputRef = useRef(null);

  const isManagerSelf = user.role === 'manager';
  const leaveApproverLabel = isManagerSelf ? 'Owner' : 'Manager Operasional';

  // Form Kasbon
  const [kasbonAmount, setKasbonAmount] = useState('');
  const [kasbonMonth, setKasbonMonth] = useState(() => getMonthKey());
  const [kasbonReason, setKasbonReason] = useState('');
  const [kasbonError, setKasbonError] = useState('');
  const [kasbonSuccess, setKasbonSuccess] = useState('');

  const myRequests = leaveRequests
    .filter((req) => req.userId === user.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const myKasbons = kasbonRequests
    .filter((k) => k.userId === user.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const handleSelectInitialSkd = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      const compressed = await compressFileToMaxKB(file, {
        maxBytes: 100 * 1024,
        maxWidth: 900,
        squareCrop: false,
      });
      setSkdPhotoDataUrl(compressed.dataUrl);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal memproses foto SKD.');
    }
    e.target.value = '';
  };

  const handleUploadFollowupSkd = async (reqId, file) => {
    if (!file || !onUploadLeaveSkd) return;
    setSkdUploadingId(reqId);
    setErrorMsg('');
    try {
      const compressed = await compressFileToMaxKB(file, {
        maxBytes: 100 * 1024,
        maxWidth: 900,
        squareCrop: false,
      });
      await onUploadLeaveSkd(reqId, compressed.dataUrl);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal mengunggah foto SKD.');
    } finally {
      setSkdUploadingId(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!reason.trim()) {
      setErrorMsg(`Tuliskan alasan singkat agar ${leaveApproverLabel} dapat meninjau pengajuan Anda.`);
      return;
    }
    await onSubmitLeave({
      userId: user.id,
      type,
      dateKey,
      reason: reason.trim(),
      skdPhotoDataUrl: type === 'Sakit' ? skdPhotoDataUrl : '',
    });
    setReason('');
    setSkdPhotoDataUrl('');
    setSuccessMsg(
      type === 'Sakit' && !skdPhotoDataUrl
        ? `Pengajuan sakit terkirim ke ${leaveApproverLabel}. Lampirkan foto SKD maksimal 2 hari (H+2) agar tetap dibayar.`
        : `Pengajuan ${type.toLowerCase()} terkirim ke ${leaveApproverLabel}.`
    );
  };

  const handleSubmitKasbonForm = (e) => {
    e.preventDefault();
    setKasbonError('');
    setKasbonSuccess('');
    const numAmount = Number(kasbonAmount || 0);
    if (numAmount < 10000) {
      setKasbonError('Minimal nominal pengajuan kasbon adalah Rp 10.000.');
      return;
    }
    if (!kasbonReason.trim()) {
      setKasbonError('Tuliskan keperluan kasbon agar Owner dapat meninjau.');
      return;
    }
    onSubmitKasbon({
      userId: user.id,
      monthKey: kasbonMonth,
      amount: numAmount,
      reason: kasbonReason.trim(),
    });
    setKasbonAmount('');
    setKasbonReason('');
    setKasbonSuccess('Pengajuan kasbon terkirim ke Owner.');
  };

  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
        Pengajuan Karyawan
      </h1>

      {/* Switcher Izin & Shift vs Kasbon */}
      <div
        role="group"
        aria-label="Pilih jenis pengajuan"
        className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-1.5"
      >
        <button
          type="button"
          aria-pressed={subTab === 'leave'}
          onClick={() => setSubTab('leave')}
          className={`press-feedback min-h-11 rounded-xl px-3 py-2 text-xs font-bold ${
            subTab === 'leave'
              ? 'bg-[var(--brand-green)] text-white shadow-sm'
              : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-cream)]'
          }`}
        >
          Izin & Shift
        </button>
        <button
          type="button"
          aria-pressed={subTab === 'kasbon'}
          onClick={() => setSubTab('kasbon')}
          className={`press-feedback min-h-11 rounded-xl px-3 py-2 text-xs font-bold ${
            subTab === 'kasbon'
              ? 'bg-[var(--accent-coffee)] text-white shadow-sm'
              : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-cream)]'
          }`}
        >
          Ajukan Kasbon
        </button>
      </div>

      {subTab === 'kasbon' ? (
        <>
          <form
            onSubmit={handleSubmitKasbonForm}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4"
            noValidate
          >
            <p className="rounded-xl bg-[var(--bg-cream)] px-3.5 py-2.5 text-xs text-[var(--ink-secondary)] leading-relaxed">
              Jika disetujui oleh Owner, nominal kasbon ini akan <strong>otomatis memotong gaji</strong> Anda pada periode bulan yang dipilih.
            </p>

            <div className="space-y-1.5">
              <label
                htmlFor="kasbon-amount"
                className="block text-xs font-semibold text-[var(--ink-primary)]"
              >
                Nominal Kasbon
              </label>
              <CurrencyInput
                id="kasbon-amount"
                value={kasbonAmount}
                onChange={(val) => setKasbonAmount(val)}
                placeholder="100.000"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="kasbon-month"
                className="block text-xs font-semibold text-[var(--ink-primary)]"
              >
                Potong dari Gaji Bulan
              </label>
              <input
                id="kasbon-month"
                type="month"
                value={kasbonMonth}
                onChange={(e) => setKasbonMonth(e.target.value)}
                className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="kasbon-reason"
                className="block text-xs font-semibold text-[var(--ink-primary)]"
              >
                Keperluan / Keterangan
              </label>
              <textarea
                id="kasbon-reason"
                rows="3"
                value={kasbonReason}
                onChange={(e) => setKasbonReason(e.target.value)}
                placeholder="Contoh: Kebutuhan mendadak keluarga"
                className="w-full rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] p-3 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)]/70"
              />
            </div>

            {kasbonError && (
              <p role="alert" className="rounded-xl bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--danger)]">
                {kasbonError}
              </p>
            )}
            {kasbonSuccess && (
              <p role="status" className="rounded-xl bg-[var(--brand-green-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--brand-green)]">
                {kasbonSuccess}
              </p>
            )}

            <button
              type="submit"
              className="press-feedback w-full min-h-12 rounded-xl bg-[var(--accent-coffee)] px-4 py-3 text-sm font-bold text-white hover:bg-[var(--accent-coffee-dark)]"
            >
              Ajukan Kasbon ke Owner
            </button>
          </form>

          <section className="space-y-2.5">
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">
              Riwayat Pengajuan Kasbon Anda
            </h2>
            {myKasbons.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 text-center">
                <p className="text-xs text-[var(--ink-secondary)]">
                  Belum ada pengajuan kasbon.
                </p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {myKasbons.map((k) => {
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
                          <span className="font-display text-base font-bold text-[var(--ink-primary)] tabular-nums">
                            {formatRupiah(shownAmount)}
                          </span>
                          {isAdjusted && (
                            <p className="text-[11px] text-[var(--ink-secondary)] tabular-nums">
                              Diajukan: <span className="line-through">{formatRupiah(k.amount)}</span> (disesuaikan Owner)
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
                      <p className="text-xs font-medium text-[var(--ink-secondary)]">
                        Potong gaji: {formatMonthID(k.monthKey)}
                      </p>
                      <p className="text-xs text-[var(--ink-secondary)]">{k.reason}</p>
                      {k.ownerNote && (
                        <p className="rounded-xl bg-[var(--bg-cream)] px-3 py-2 text-xs text-[var(--ink-primary)]">
                          <strong className="font-semibold">Catatan Owner:</strong> {k.ownerNote}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      ) : (
        <>
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4"
            noValidate
          >
        <fieldset className="space-y-2 border-0 p-0 m-0">
          <legend className="block text-xs font-semibold text-[var(--ink-primary)]">
            Jenis Pengajuan
          </legend>
          <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--bg-cream)] p-1.5 border border-[var(--border-subtle)]">
            {['Izin', 'Sakit', 'Tukar Shift'].map((option) => {
              const isSelected = type === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setType(option)}
                  className={`press-feedback min-h-11 rounded-lg px-2 py-2 text-xs transition-colors ${
                    isSelected
                      ? 'bg-[var(--brand-green)] font-bold text-white shadow-sm'
                      : 'bg-transparent font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-white)]/80 hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <label
            htmlFor="leave-date"
            className="block text-xs font-semibold text-[var(--ink-primary)]"
          >
            Tanggal
          </label>
          <input
            id="leave-date"
            type="date"
            value={dateKey}
            onChange={(e) => setDateKey(e.target.value)}
            className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm text-[var(--ink-primary)] tabular-nums"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="leave-reason"
            className="block text-xs font-semibold text-[var(--ink-primary)]"
          >
            Keterangan Singkat
          </label>
          <textarea
            id="leave-reason"
            rows="3"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Contoh: Tukar shift pagi dengan Karyawan 2 karena keperluan keluarga"
            className="w-full rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] p-3 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)]/70"
          />
        </div>

        {type === 'Sakit' && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] p-3.5 space-y-2.5">
            <div className="space-y-1">
              <p className="text-xs font-bold text-[var(--ink-primary)]">
                Surat Keterangan Dokter (SKD)
              </p>
              <p className="text-[11px] leading-relaxed text-[var(--ink-secondary)]">
                Sakit tetap dibayar gaji pokok (tanpa uang transport) bila disetujui dengan SKD sah. Foto SKD bisa dilampirkan sekarang atau menyusul maksimal 2 hari (H+2).
              </p>
            </div>
            <input
              ref={skdFileInputRef}
              type="file"
              accept="image/*"
              onChange={handleSelectInitialSkd}
              className="hidden"
            />
            {skdPhotoDataUrl ? (
              <div className="flex items-center gap-3">
                <img
                  src={skdPhotoDataUrl}
                  alt="Pratinjau foto SKD"
                  className="h-16 w-20 rounded-xl border border-[var(--border-control)] object-cover"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => skdFileInputRef.current?.click()}
                    className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 py-2 text-xs font-bold text-[var(--ink-primary)]"
                  >
                    Ganti Foto
                  </button>
                  <button
                    type="button"
                    onClick={() => setSkdPhotoDataUrl('')}
                    className="press-feedback min-h-11 rounded-xl border border-[var(--danger)]/35 bg-[var(--danger-bg)] px-3 py-2 text-xs font-bold text-[var(--danger)]"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => skdFileInputRef.current?.click()}
                className="press-feedback w-full min-h-11 inline-flex items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-control)] bg-[var(--surface-white)] px-3 py-2.5 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]/50"
              >
                <IconCamera className="w-4 h-4 text-[var(--brand-green)]" />
                Lampirkan Foto SKD (Opsional, bisa menyusul H+2)
              </button>
            )}
          </div>
        )}

        {errorMsg && (
          <p role="alert" className="rounded-xl bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--danger)]">
            {errorMsg}
          </p>
        )}
        {successMsg && (
          <p role="status" className="rounded-xl bg-[var(--brand-green-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--brand-green)]">
            {successMsg}
          </p>
        )}

        <button
          type="submit"
          className="press-feedback w-full min-h-12 rounded-xl bg-[var(--brand-green)] px-4 py-3 text-sm font-bold text-white hover:bg-[var(--brand-green-dark)]"
        >
          Kirim Pengajuan ke {leaveApproverLabel}
        </button>
      </form>

      <section className="space-y-2.5">
        <h2 className="text-sm font-bold text-[var(--ink-primary)]">
          Daftar Pengajuan Anda
        </h2>
        {myRequests.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 text-center">
            <p className="text-xs text-[var(--ink-secondary)]">
              Belum ada pengajuan izin, sakit, atau tukar shift.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {myRequests.map((req) => {
              const isSick = req.type === 'Sakit';
              const deadlineIso =
                req.skdDeadlineAt || computeSkdDeadlineIso(req.createdAt, req.dateKey);
              const isPastDeadline = isSick && !req.skdPhotoUrl && isSkdUploadLate(req);
              const canUploadSkd =
                isSick &&
                req.skdStatus !== 'verified' &&
                req.status !== 'Ditolak' &&
                Boolean(onUploadLeaveSkd);

              return (
                <li
                  key={req.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[var(--ink-primary)]">
                      {req.type} | {formatDateID(req.dateKey)}
                    </span>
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
                        ) : req.skdStatus === 'pending' ? (
                          <span className="rounded-lg bg-[var(--accent-coffee-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent-coffee)]">
                            SKD Menunggu Verifikasi
                          </span>
                        ) : req.skdStatus === 'rejected' ? (
                          <span className="rounded-lg bg-[var(--danger-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--danger)]">
                            Tanpa SKD Sah (Tidak Dibayar)
                          </span>
                        ) : (
                          <span className="rounded-lg bg-[var(--surface-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)]">
                            Belum Unggah SKD
                          </span>
                        )}

                        {(req.skdLate || isPastDeadline) && (
                          <span className="rounded-lg bg-[var(--danger-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--danger)]">
                            SKD Terlambat (&gt; 2 hari)
                          </span>
                        )}
                      </div>

                      {!req.skdPhotoUrl && req.status !== 'Ditolak' && (
                        <p className="text-[11px] text-[var(--ink-secondary)]">
                          Batas unggah normal H+2:{' '}
                          <strong className="text-[var(--ink-primary)]">
                            {new Date(deadlineIso).toLocaleDateString('id-ID', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </strong>
                          {isPastDeadline
                            ? '. Anda tetap bisa mengunggah SKD, namun akan ditandai terlambat untuk ditinjau.'
                            : ''}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        {req.skdPhotoUrl && (
                          <button
                            type="button"
                            onClick={() => setSkdPreviewUrl(req.skdPhotoUrl)}
                            className="press-feedback min-h-11 inline-flex items-center gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 py-1.5 text-xs font-bold text-[var(--ink-primary)]"
                          >
                            <img
                              src={req.skdPhotoUrl}
                              alt="Foto SKD"
                              className="h-7 w-9 rounded object-cover"
                            />
                            Lihat SKD
                          </button>
                        )}
                        {canUploadSkd && (
                          <label className="press-feedback cursor-pointer min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-green)] px-3.5 py-2 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)]">
                            <IconCamera className="w-4 h-4" />
                            <span>
                              {skdUploadingId === req.id
                                ? 'Mengunggah...'
                                : req.skdPhotoUrl
                                ? 'Ganti Foto SKD'
                                : 'Unggah SKD'}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={skdUploadingId === req.id}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleUploadFollowupSkd(req.id, f);
                                e.target.value = '';
                              }}
                              className="sr-only"
                            />
                          </label>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {skdPreviewUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#231A14]/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau Surat Keterangan Dokter"
          onClick={() => setSkdPreviewUrl('')}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[var(--surface-white)] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--ink-primary)]">
                Foto Surat Keterangan Dokter (SKD)
              </h3>
              <button
                type="button"
                onClick={() => setSkdPreviewUrl('')}
                aria-label="Tutup pratinjau SKD"
                className="press-feedback flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--ink-primary)]"
              >
                <IconClose className="w-5 h-5" />
              </button>
            </div>
            <img
              src={skdPreviewUrl}
              alt="Surat Keterangan Dokter"
              className="max-h-[70dvh] w-full rounded-xl border border-[var(--border-subtle)] object-contain bg-[var(--bg-cream)]"
            />
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}


export function EmployeePayslips({ user, payslips, shopName }) {
  const [selectedSlip, setSelectedSlip] = useState(null);

  const mySlips = payslips
    .filter((p) => p.userId === user.id)
    .sort((a, b) => b.monthKey.localeCompare(a.monthKey));

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h1 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
          Slip Gaji Saya
        </h1>
        <span className="rounded-lg bg-[var(--surface-tint)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-secondary)] tabular-nums">
          {mySlips.length} slip
        </span>
      </div>

      {mySlips.length === 0 ? (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-6 text-center space-y-2.5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--brand-green-soft)] text-[var(--brand-green)]">
            <IconWallet className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-[var(--ink-primary)]">
            Belum ada slip gaji yang diterbitkan
          </p>
          <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
            Slip gaji bulanan akan muncul otomatis di sini segera setelah Owner menekan tombol Terbitkan Slip di menu Gaji.
          </p>
        </section>
      ) : (
        <ul className="space-y-3">
          {mySlips.map((slip) => (
            <li key={slip.id}>
              <button
                type="button"
                onClick={() => setSelectedSlip(slip)}
                className="press-feedback w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 text-left hover:bg-[var(--bg-cream)]/60 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[var(--ink-primary)]">
                    {formatMonthID(slip.monthKey)}
                  </span>
                  <span className="rounded-lg bg-[var(--brand-green-soft)] px-2 py-0.5 text-xs font-bold text-[var(--brand-green)]">
                    Terbit
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2 tabular-nums">
                  <span className="text-xs text-[var(--ink-secondary)]">
                    Hadir {slip.presentDays} hari | Lembur {slip.overtimeHours} jam
                  </span>
                  <span className="font-display text-base font-bold text-[var(--brand-green)]">
                    {formatRupiah(slip.netSalary)}
                  </span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {selectedSlip && (
        <PayslipModal
          slip={selectedSlip}
          shopName={shopName}
          onClose={() => setSelectedSlip(null)}
        />
      )}
    </div>
  );
}

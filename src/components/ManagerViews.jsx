import { useMemo, useState } from 'react';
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
  EmployeeHome,
  EmployeeLeave,
  EmployeePayslips,
} from './EmployeeViews';
import ManualAttendanceModal from './ManualAttendanceModal';
import {
  IconAlert,
  IconCheck,
  IconClose,
  IconDownload,
  IconEdit,
  IconTrash,
} from './Icons';

export function ManagerPersonalTab({
  user,
  shopConfig,
  todayRecord,
  records,
  leaveRequests,
  kasbonRequests,
  overtimeRequests = [],
  payslips,
  offDayOverrides,
  onOpenAttendance,
  onSubmitLeave,
  onUploadLeaveSkd,
  onSubmitKasbon,
}) {
  const [subTab, setSubTab] = useState('absen'); // 'absen' | 'history' | 'payslip' | 'leave'

  return (
    <div className="space-y-4">
      <div className={subTab === 'absen' ? 'px-4 pt-3' : ''}>
        <div
          role="group"
          aria-label="Menu pribadi Manager Operasional"
          className="grid grid-cols-4 gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-1"
        >
          {[
            { id: 'absen', label: 'Absen' },
            { id: 'history', label: 'Riwayat' },
            { id: 'payslip', label: 'Gaji' },
            { id: 'leave', label: 'Ajukan' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={subTab === item.id}
              onClick={() => setSubTab(item.id)}
              className={`press-feedback min-h-11 rounded-xl px-2 py-2 text-xs font-bold ${
                subTab === item.id
                  ? 'bg-[var(--brand-green)] text-white shadow-sm'
                  : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-cream)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'absen' && (
        <EmployeeHome
          user={user}
          shopConfig={shopConfig}
          todayRecord={todayRecord}
          records={records}
          offDayOverrides={offDayOverrides}
          onOpenAttendance={onOpenAttendance}
          onNavigateTab={(tab) => {
            if (tab === 'payslip' || tab === 'leave' || tab === 'history') {
              setSubTab(tab);
            }
          }}
        />
      )}
      {subTab === 'history' && (
        <div className="px-4">
          <EmployeeHistory
            user={user}
            records={records}
            overtimeRequests={overtimeRequests}
            onGoToClockIn={() => setSubTab('absen')}
          />
        </div>
      )}
      {subTab === 'payslip' && (
        <div className="px-4">
          <EmployeePayslips
            user={user}
            payslips={payslips}
            shopName={shopConfig.shopName}
          />
        </div>
      )}
      {subTab === 'leave' && (
        <div className="px-4">
          <EmployeeLeave
            user={user}
            leaveRequests={leaveRequests}
            kasbonRequests={kasbonRequests}
            onSubmitLeave={onSubmitLeave}
            onUploadLeaveSkd={onUploadLeaveSkd}
            onSubmitKasbon={onSubmitKasbon}
          />
        </div>
      )}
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

export function ManagerLeavesTab({
  currentUser,
  users,
  leaveRequests,
  overtimeRequests = [],
  onUpdateLeaveStatus,
  onSubmitOvertimeBatch,
}) {
  const [sectionTab, setSectionTab] = useState('leave'); // 'leave' | 'spl'
  const [filter, setFilter] = useState('pending'); // 'pending' | 'all'
  const [skdPreview, setSkdPreview] = useState(null);

  // State form SPL Lembur (pola dropdown + keranjang daftar)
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

  const sortedSplList = [...overtimeRequests].sort((a, b) =>
    String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  );
  const pendingSplCount = sortedSplList.filter((o) => o.status === 'Menunggu').length;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
          {sectionTab === 'leave' ? 'Persetujuan Izin & SKD' : 'Pengajuan SPL Lembur'}
        </h1>
        <p className="text-xs text-[var(--ink-secondary)]">
          {sectionTab === 'leave'
            ? 'Proses pengajuan izin, sakit (verifikasi SKD), dan tukar shift karyawan.'
            : 'Ajukan Surat Perintah Lembur (SPL) ke Owner. Tanpa SPL disetujui, lembur tidak dihitung di gaji.'}
        </p>
      </div>

      {/* Switcher Izin & SKD vs SPL Lembur */}
      <div
        role="group"
        aria-label="Pilih sub menu Izin atau SPL Lembur"
        className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-1.5"
      >
        <button
          type="button"
          aria-pressed={sectionTab === 'leave'}
          onClick={() => setSectionTab('leave')}
          className={`press-feedback min-h-11 rounded-xl px-3 py-2 text-xs font-bold ${
            sectionTab === 'leave'
              ? 'bg-[var(--brand-green)] text-white shadow-sm'
              : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-cream)]'
          }`}
        >
          Izin & SKD ({pendingCount})
        </button>
        <button
          type="button"
          aria-pressed={sectionTab === 'spl'}
          onClick={() => setSectionTab('spl')}
          className={`press-feedback min-h-11 rounded-xl px-3 py-2 text-xs font-bold ${
            sectionTab === 'spl'
              ? 'bg-[var(--accent-coffee)] text-white shadow-sm'
              : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-cream)]'
          }`}
        >
          SPL Lembur ({pendingSplCount})
        </button>
      </div>

      {sectionTab === 'spl' ? (
        <div className="space-y-4">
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
      ) : (
        <>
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
        </>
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

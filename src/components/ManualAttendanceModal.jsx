import { useState } from 'react';
import { formatDateID, getTodayKey } from '../utils/storage';
import { IconClose } from './Icons';
import { Modal, SelectControl } from './Modal';

function isoToTimeValue(isoString, fallback = '') {
  if (!isoString) return fallback;
  const d = new Date(isoString);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function combineDateAndTime(dateKey, timeStr) {
  if (!timeStr) return null;
  const [y, m, d] = dateKey.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0).toISOString();
}

export default function ManualAttendanceModal({
  employee,
  employees = [],
  dateKey,
  existingRecord,
  onSave,
  onDelete,
  onClose,
}) {
  const isAddMode = !employee;
  const activeEmps = employees.filter((e) => e.role === 'employee');
  const [selectedEmpId, setSelectedEmpId] = useState(
    () => employee?.id || activeEmps[0]?.id || ''
  );
  const [selectedDateKey, setSelectedDateKey] = useState(
    () => dateKey || getTodayKey()
  );

  const resolvedEmployee =
    employee || activeEmps.find((e) => e.id === selectedEmpId) || activeEmps[0] || null;

  const [clockInTime, setClockInTime] = useState(() =>
    isoToTimeValue(existingRecord?.clockInAt, resolvedEmployee?.shiftStart || '08:00')
  );
  const [clockOutTime, setClockOutTime] = useState(() =>
    isoToTimeValue(existingRecord?.clockOutAt, '')
  );
  const [error, setError] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');
    if (!resolvedEmployee) {
      setError('Pilih karyawan terlebih dahulu.');
      return;
    }
    if (!selectedDateKey) {
      setError('Tanggal absen wajib diisi.');
      return;
    }
    if (!clockInTime) {
      setError('Jam masuk wajib diisi.');
      return;
    }

    const clockInAt = combineDateAndTime(selectedDateKey, clockInTime);
    const clockOutAt = clockOutTime ? combineDateAndTime(selectedDateKey, clockOutTime) : null;

    if (clockOutAt && new Date(clockOutAt).getTime() < new Date(clockInAt).getTime()) {
      setError('Jam pulang tidak boleh lebih awal dari jam masuk.');
      return;
    }

    onSave({
      userId: resolvedEmployee.id,
      dateKey: selectedDateKey,
      clockInAt,
      clockOutAt,
    });
    onClose();
  };

  return (
    <Modal open onClose={onClose} titleId="manual-att-title">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-[var(--surface-white)] px-5 py-4 border-b border-[var(--border-subtle)]">
        <div>
          <h2
            id="manual-att-title"
            className="text-base font-bold text-[var(--ink-primary)]"
          >
            {isAddMode ? 'Tambah Absen Manual' : 'Koreksi Absen Manual'}
          </h2>
          {resolvedEmployee && !isAddMode && (
            <p className="text-xs text-[var(--ink-secondary)]">
              {resolvedEmployee.name} | {formatDateID(selectedDateKey)}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup koreksi absen"
          className="press-feedback flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--ink-primary)]"
        >
          <IconClose className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-5 space-y-4" noValidate>
        <p className="rounded-xl bg-[var(--bg-cream)] px-3.5 py-2.5 text-xs text-[var(--ink-secondary)] leading-relaxed">
          Gunakan form ini jika karyawan lupa absen masuk/pulang atau kendala perangkat. Foto selfie dan jarak GPS sebelumnya (jika ada) tetap dipertahankan.
        </p>

        {isAddMode && (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="man-emp" className="block text-xs font-semibold text-[var(--ink-primary)]">
                Karyawan
              </label>
              <SelectControl
                id="man-emp"
                value={selectedEmpId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedEmpId(nextId);
                  const emp = activeEmps.find((u) => u.id === nextId);
                  if (emp?.shiftStart) setClockInTime(emp.shiftStart);
                }}
              >
                {activeEmps.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                  </option>
                ))}
              </SelectControl>
            </div>
            <div className="space-y-1">
              <label htmlFor="man-date" className="block text-xs font-semibold text-[var(--ink-primary)]">
                Tanggal
              </label>
              <input
                id="man-date"
                type="date"
                value={selectedDateKey}
                onChange={(e) => setSelectedDateKey(e.target.value)}
                className="w-full h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0 space-y-1">
            <label
              htmlFor="man-in"
              className="block text-xs font-semibold text-[var(--ink-primary)]"
            >
              Jam Masuk
            </label>
            <input
              id="man-in"
              type="time"
              value={clockInTime}
              onChange={(e) => setClockInTime(e.target.value)}
              className="w-full min-w-0 min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
            />
          </div>
          <div className="min-w-0 space-y-1">
            <label
              htmlFor="man-out"
              className="block text-xs font-semibold text-[var(--ink-primary)]"
            >
              Jam Pulang (Opsional)
            </label>
            <input
              id="man-out"
              type="time"
              value={clockOutTime}
              onChange={(e) => setClockOutTime(e.target.value)}
              className="w-full min-w-0 min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
            />
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--danger)]"
          >
            {error}
          </p>
        )}

        <div className="flex gap-2 pt-1">
          {existingRecord && onDelete && (
            <button
              type="button"
              onClick={() => {
                onDelete(existingRecord.id);
                onClose();
              }}
              className="press-feedback min-h-12 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-4 py-3 text-xs font-bold text-[var(--danger)]"
            >
              Hapus Log
            </button>
          )}
          <button
            type="submit"
            className="press-feedback flex-1 min-h-12 rounded-xl bg-[var(--brand-green)] px-4 py-3 text-sm font-bold text-white hover:bg-[var(--brand-green-dark)]"
          >
            {isAddMode ? 'Simpan Absen Manual' : 'Simpan Koreksi Absen'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

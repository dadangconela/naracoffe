import { useEffect, useState } from 'react';
import { formatDateID } from '../utils/storage';
import { IconClose } from './Icons';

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
  dateKey,
  existingRecord,
  onSave,
  onDelete,
  onClose,
}) {
  const [clockInTime, setClockInTime] = useState(() =>
    isoToTimeValue(existingRecord?.clockInAt, employee.shiftStart || '08:00')
  );
  const [clockOutTime, setClockOutTime] = useState(() =>
    isoToTimeValue(existingRecord?.clockOutAt, '')
  );
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');
    if (!clockInTime) {
      setError('Jam masuk wajib diisi.');
      return;
    }

    const clockInAt = combineDateAndTime(dateKey, clockInTime);
    const clockOutAt = clockOutTime ? combineDateAndTime(dateKey, clockOutTime) : null;

    if (clockOutAt && new Date(clockOutAt).getTime() < new Date(clockInAt).getTime()) {
      setError('Jam pulang tidak boleh lebih awal dari jam masuk.');
      return;
    }

    onSave({
      userId: employee.id,
      dateKey,
      clockInAt,
      clockOutAt,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#231A14]/65"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-att-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet-enter w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[var(--surface-white)] border border-[var(--border-subtle)] shadow-xl safe-bottom">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-[var(--surface-white)] px-5 py-4 border-b border-[var(--border-subtle)]">
          <div>
            <h2
              id="manual-att-title"
              className="text-base font-bold text-[var(--ink-primary)]"
            >
              Koreksi Absen Manual
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              {employee.name} | {formatDateID(dateKey)}
            </p>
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
            Gunakan form ini jika karyawan lupa absen pulang atau kendala perangkat. Foto selfie dan jarak GPS sebelumnya (jika ada) tetap dipertahankan.
          </p>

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
              Simpan Koreksi Absen
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

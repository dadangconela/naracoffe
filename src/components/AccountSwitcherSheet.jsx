import { useEffect } from 'react';
import { IconCheck, IconClose } from './Icons';

export default function AccountSwitcherSheet({
  users,
  activeUserId,
  onSelect,
  onClose,
}) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#231A14]/55"
      role="dialog"
      aria-modal="true"
      aria-labelledby="switcher-title"
    >
      <div className="sheet-enter w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[var(--surface-white)] border border-[var(--border-subtle)] shadow-xl safe-bottom">
        <div className="sticky top-0 z-10 flex items-center justify-between bg-[var(--surface-white)] px-5 py-4 border-b border-[var(--border-subtle)]">
          <div>
            <h2
              id="switcher-title"
              className="text-base font-bold text-[var(--ink-primary)]"
            >
              Pilih Akun Aktif
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              Mode simulasi lokal untuk 3 karyawan dan 1 owner
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pilihan akun"
            className="press-feedback flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
          >
            <IconClose className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-2">
          {users.map((u) => {
            const isSelected = u.id === activeUserId;
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  onSelect(u.id);
                  onClose();
                }}
                className={`press-feedback w-full min-h-14 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left ${
                  isSelected
                    ? 'border-[var(--brand-green)] bg-[var(--brand-green-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-white)] hover:bg-[var(--bg-cream)]'
                }`}
              >
                <div className="flex items-center gap-3">
                  {u.photoUrl ? (
                    <img
                      src={u.photoUrl}
                      alt={`Foto ${u.name}`}
                      width="40"
                      height="40"
                      className="h-10 w-10 shrink-0 rounded-xl border border-[var(--border-subtle)] object-cover"
                    />
                  ) : (
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${
                        u.role === 'owner'
                          ? 'bg-[var(--accent-coffee)] text-white'
                          : 'bg-[var(--surface-tint)] text-[var(--ink-primary)]'
                      }`}
                    >
                      {u.name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <div>
                    <p className="text-sm font-bold text-[var(--ink-primary)]">
                      {u.name}
                      {u.isActive === false && (
                        <span className="ml-1.5 rounded bg-[var(--surface-tint)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]">
                          Nonaktif
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-[var(--ink-secondary)]">
                      {u.role === 'owner'
                        ? 'Owner (Laporan, Kasbon, Gaji, Tim, Pengaturan)'
                        : u.role === 'manager'
                        ? 'Manager Operasional (Absen Pribadi, Tim, Jadwal, Izin/SKD, Laporan)'
                        : `${u.position || 'Barista'} | Shift ${u.shiftStart} - ${u.shiftEnd}`}
                    </p>
                  </div>
                </div>
                {isSelected && (
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--brand-green)] text-white">
                    <IconCheck className="w-4 h-4" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

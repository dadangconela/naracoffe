import { useRef, useState } from 'react';
import { formatDateID } from '../utils/storage';
import {
  DAY_OF_WEEK_OPTIONS,
  formatRupiah,
  getDayOfWeekLabel,
  isOperationalStaff,
} from '../utils/payroll';
import { compressFileToMaxKB } from '../utils/imageCompress';
import CurrencyInput from './CurrencyInput';
import { IconCamera, IconClose, IconEdit, IconPlus, IconTrash } from './Icons';
import { Modal, StatusBadge } from './Modal';

function formatBirthInfo(birthPlace, birthDate) {
  const place = (birthPlace || '').trim();
  const dateStr = birthDate ? formatDateID(birthDate) : '';
  if (place && dateStr) return `${place}, ${dateStr}`;
  if (place) return place;
  if (dateStr) return dateStr;
  return 'Belum diisi';
}

export default function OwnerStaffView({
  users,
  shopConfig,
  onAddEmployee,
  onUpdateEmployee,
  onToggleEmployeeActive,
  onDeleteEmployee,
  layout = 'mobile',
  embedded = false,
}) {
  const employees = users.filter((u) => isOperationalStaff(u));
  const activeCount = employees.filter((e) => e.isActive !== false).length;

  const photoInputRef = useRef(null);
  const [formModal, setFormModal] = useState(null); // null | { mode: 'add' | 'edit', employee?: obj }
  const [detailTarget, setDetailTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [name, setName] = useState('');
  const [role, setRole] = useState('employee');
  const [position, setPosition] = useState('Barista');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('123456');
  const [photoUrl, setPhotoUrl] = useState('');
  const [birthPlace, setBirthPlace] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [joinDate, setJoinDate] = useState('');
  const [shiftStart, setShiftStart] = useState('08:00');
  const [shiftEnd, setShiftEnd] = useState('16:00');
  const [offDayOfWeek, setOffDayOfWeek] = useState(1);
  const [baseSalary, setBaseSalary] = useState(String(shopConfig.defaultBaseSalary ?? 2000000));
  const [transportPerDay, setTransportPerDay] = useState(
    String(shopConfig.defaultTransportPerDay ?? 10000)
  );
  const [overtimePerHour, setOvertimePerHour] = useState(
    String(shopConfig.defaultOvertimePerHour ?? 8000)
  );
  const [formError, setFormError] = useState('');

  const openAddModal = () => {
    setName('');
    setRole('employee');
    setPosition('Barista');
    setUsername('');
    setPassword('123456');
    setPhotoUrl('');
    setBirthPlace('');
    setBirthDate('');
    setAddress('');
    setPhone('');
    setJoinDate('');
    setShiftStart('08:00');
    setShiftEnd('16:00');
    setOffDayOfWeek(1);
    setBaseSalary(String(shopConfig.defaultBaseSalary ?? 2000000));
    setTransportPerDay(String(shopConfig.defaultTransportPerDay ?? 10000));
    setOvertimePerHour(String(shopConfig.defaultOvertimePerHour ?? 8000));
    setFormError('');
    setFormModal({ mode: 'add' });
  };

  const openEditModal = (emp) => {
    setName(emp.name || '');
    setRole(emp.role === 'manager' ? 'manager' : 'employee');
    setPosition(emp.position || 'Barista');
    setUsername(emp.username || '');
    setPassword('');
    setPhotoUrl(emp.photoUrl || '');
    setBirthPlace(emp.birthPlace || '');
    setBirthDate(emp.birthDate || '');
    setAddress(emp.address || '');
    setPhone(emp.phone || '');
    setJoinDate(emp.joinDate || '');
    setShiftStart(emp.shiftStart || '08:00');
    setShiftEnd(emp.shiftEnd || '16:00');
    setOffDayOfWeek(Number(emp.offDayOfWeek ?? 1));
    setBaseSalary(String(emp.baseSalary ?? shopConfig.defaultBaseSalary ?? 2000000));
    setTransportPerDay(
      String(emp.transportPerDay ?? shopConfig.defaultTransportPerDay ?? 10000)
    );
    setOvertimePerHour(
      String(emp.overtimePerHour ?? shopConfig.defaultOvertimePerHour ?? 8000)
    );
    setFormError('');
    setFormModal({ mode: 'edit', employee: emp });
  };

  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    try {
      const result = await compressFileToMaxKB(file, {
        maxBytes: 100 * 1024,
        maxWidth: 320,
        squareCrop: true,
      });
      setPhotoUrl(result.dataUrl);
    } catch (err) {
      setFormError(err.message || 'Gagal memproses foto karyawan.');
    }
    e.target.value = '';
  };

  const handleSaveForm = (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Nama karyawan wajib diisi.');
      return;
    }

    const cleanUsername =
      (username || name).trim().toLowerCase().replace(/\s+/g, '');

    const payload = {
      name: name.trim(),
      role: role === 'manager' ? 'manager' : 'employee',
      position: position.trim() || (role === 'manager' ? 'Manager Operasional' : 'Barista'),
      username: cleanUsername,
      password:
        formModal.mode === 'add'
          ? password.trim() || '123456'
          : password.trim(),
      photoUrl,
      birthPlace: birthPlace.trim(),
      birthDate,
      address: address.trim(),
      phone: phone.trim(),
      joinDate,
      shiftStart,
      shiftEnd,
      offDayOfWeek: Number(offDayOfWeek ?? 1),
      baseSalary: Math.max(0, Number(baseSalary) || 0),
      transportPerDay: Math.max(0, Number(transportPerDay) || 0),
      overtimePerHour: Math.max(0, Number(overtimePerHour) || 0),
    };

    if (formModal.mode === 'add') {
      onAddEmployee(payload);
    } else {
      onUpdateEmployee(formModal.employee.id, payload);
    }
    setFormModal(null);
  };

  const isDesktop = layout === 'desktop';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {embedded ? (
            <h2 className="text-base font-bold text-[var(--ink-primary)]">
              Kelola Karyawan
            </h2>
          ) : (
            <h1 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
              Kelola Karyawan
            </h1>
          )}
          <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
            {activeCount} aktif dari {employees.length} total karyawan
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="press-feedback min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-green)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)] shrink-0 whitespace-nowrap"
        >
          <IconPlus className="w-4 h-4" />
          Tambah Karyawan
        </button>
      </div>

      {employees.length === 0 ? (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-6 text-center space-y-3">
          <p className="text-sm font-bold text-[var(--ink-primary)]">
            Belum ada karyawan terdaftar
          </p>
          <p className="text-xs text-[var(--ink-secondary)]">
            Tambahkan data karyawan pertama agar mereka bisa mulai absen dan menerima slip gaji.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-4 py-2.5 text-xs font-bold text-white"
          >
            Tambah Karyawan Pertama
          </button>
        </section>
      ) : isDesktop ? (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)]">
          <table className="w-full text-left text-xs border-collapse tabular-nums">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-cream)]/60 text-[var(--ink-secondary)]">
                <th className="py-3 pl-5 pr-3">Karyawan & Shift</th>
                <th className="py-3 pr-3">Kontak & Gabung</th>
                <th className="py-3 pr-3">Tarif Gaji</th>
                <th className="py-3 pr-3">Status</th>
                <th className="py-3 pl-3 pr-5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]/70">
              {employees.map((emp) => {
                const isActive = emp.isActive !== false;
                return (
                  <tr
                    key={emp.id}
                    className={`hover:bg-[var(--bg-cream)]/50 ${isActive ? '' : 'opacity-75'}`}
                  >
                    <td className="py-3.5 pl-5 pr-3">
                      <button
                        type="button"
                        onClick={() => setDetailTarget(emp)}
                        className="flex items-center gap-3 text-left group"
                      >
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
                              isActive
                                ? 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                                : 'bg-[var(--surface-tint)] text-[var(--ink-secondary)]'
                            }`}
                          >
                            {emp.name.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[var(--ink-primary)] group-hover:text-[var(--brand-green)]">
                            {emp.name}
                          </p>
                          <p className="text-xs text-[var(--ink-secondary)]">
                            {emp.position || 'Barista'} &middot; @{emp.username} &middot; Shift {emp.shiftStart} - {emp.shiftEnd}
                          </p>
                        </div>
                      </button>
                    </td>
                    <td className="py-3.5 pr-3 text-[var(--ink-secondary)]">
                      <p className="font-semibold text-[var(--ink-primary)]">
                        {emp.phone || 'No. HP belum diisi'}
                      </p>
                      <p className="text-xs">
                        {emp.joinDate ? `Gabung ${formatDateID(emp.joinDate)}` : 'Tgl gabung belum diisi'}
                      </p>
                    </td>
                    <td className="py-3.5 pr-3">
                      <p className="font-bold text-[var(--ink-primary)]">
                        Pokok {formatRupiah(emp.baseSalary)}
                      </p>
                      <p className="text-xs text-[var(--ink-secondary)]">
                        Transport {formatRupiah(emp.transportPerDay)}/hr &middot; Lembur {formatRupiah(emp.overtimePerHour)}/jam
                      </p>
                    </td>
                    <td className="py-3.5 pr-3">
                      <StatusBadge status={isActive ? 'Aktif' : 'Nonaktif'} />
                    </td>
                    <td className="py-3.5 pl-3 pr-5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailTarget(emp)}
                          className="press-feedback min-h-11 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] px-3 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)] whitespace-nowrap"
                        >
                          Biodata
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(emp)}
                          className="press-feedback min-h-11 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)] whitespace-nowrap"
                        >
                          <IconEdit className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleEmployeeActive(emp.id)}
                          className={`press-feedback min-h-11 rounded-xl px-3 text-xs font-bold whitespace-nowrap ${
                            isActive
                              ? 'border border-[var(--accent-coffee)]/40 bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]'
                              : 'bg-[var(--brand-green)] text-white hover:bg-[var(--brand-green-dark)]'
                          }`}
                        >
                          {isActive ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(emp)}
                          aria-label={`Hapus ${emp.name}`}
                          className="press-feedback flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] text-[var(--danger)]"
                        >
                          <IconTrash className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="space-y-3">
          {employees.map((emp) => {
            const isActive = emp.isActive !== false;
            return (
              <li
                key={emp.id}
                className={`rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-3 ${
                  isActive ? '' : 'opacity-80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setDetailTarget(emp)}
                    className="flex items-center gap-3 min-w-0 text-left group"
                  >
                    {emp.photoUrl ? (
                      <img
                        src={emp.photoUrl}
                        alt={`Foto ${emp.name}`}
                        width="44"
                        height="44"
                        className="h-11 w-11 shrink-0 rounded-xl border border-[var(--border-subtle)] object-cover"
                      />
                    ) : (
                      <span
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${
                          isActive
                            ? 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                            : 'bg-[var(--surface-tint)] text-[var(--ink-secondary)]'
                        }`}
                      >
                        {emp.name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[var(--ink-primary)] truncate group-hover:text-[var(--brand-green)]">
                        {emp.name}
                        {emp.role === 'manager' && (
                          <span className="ml-1.5 rounded bg-[var(--accent-coffee-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-coffee)]">
                            Manager Ops
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                        {emp.position || 'Barista'} | Shift {emp.shiftStart} - {emp.shiftEnd} | Off {getDayOfWeekLabel(emp.offDayOfWeek)}
                      </p>
                      <p className="text-[11px] text-[var(--ink-secondary)] truncate mt-0.5">
                        {emp.phone ? emp.phone : 'No. HP belum diisi'}
                        {emp.joinDate ? ` | Gabung ${formatDateID(emp.joinDate)}` : ''}
                      </p>
                    </div>
                  </button>
                  <StatusBadge status={isActive ? 'Aktif' : 'Nonaktif'} className="shrink-0" />
                </div>

                {/* Ringkasan Tarif Gaji Karyawan */}
                <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--bg-cream)] p-2.5 text-[11px] tabular-nums">
                  <div className="min-w-0">
                    <p className="text-[var(--ink-secondary)] truncate">Pokok</p>
                    <p className="font-bold text-[var(--ink-primary)] break-words">
                      {formatRupiah(emp.baseSalary)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[var(--ink-secondary)] truncate">Transport/hr</p>
                    <p className="font-bold text-[var(--ink-primary)] break-words">
                      {formatRupiah(emp.transportPerDay)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[var(--ink-secondary)] truncate">Lembur/jam</p>
                    <p className="font-bold text-[var(--ink-primary)] break-words">
                      {formatRupiah(emp.overtimePerHour)}
                    </p>
                  </div>
                </div>

                {/* Tombol Aksi */}
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setDetailTarget(emp)}
                    className="press-feedback min-h-11 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] px-3 py-2 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
                  >
                    Biodata
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(emp)}
                    className="press-feedback flex-1 min-h-11 inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-2.5 py-2 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
                  >
                    <IconEdit className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleEmployeeActive(emp.id)}
                    className={`press-feedback flex-1 min-h-11 rounded-xl px-2.5 py-2 text-xs font-bold ${
                      isActive
                        ? 'border border-[var(--accent-coffee)]/40 bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]'
                        : 'bg-[var(--brand-green)] text-white hover:bg-[var(--brand-green-dark)]'
                    }`}
                  >
                    {isActive ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(emp)}
                    aria-label={`Hapus ${emp.name}`}
                    className="press-feedback flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] text-[var(--danger)]"
                  >
                    <IconTrash className="w-4 h-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Modal Detail Biodata Karyawan */}
      {detailTarget && (
        <Modal open={Boolean(detailTarget)} onClose={() => setDetailTarget(null)} titleId="biodata-detail-title">
          <div className="sticky top-0 flex items-center justify-between px-5 py-4 bg-[var(--surface-white)] border-b border-[var(--border-subtle)]">
            <h2 id="biodata-detail-title" className="text-base font-bold text-[var(--ink-primary)]">
              Biodata Karyawan
            </h2>
            <button
              type="button"
              onClick={() => setDetailTarget(null)}
              aria-label="Tutup biodata karyawan"
              className="press-feedback flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--ink-primary)]"
            >
              <IconClose className="w-5 h-5" />
            </button>
          </div>

            <div className="p-5 space-y-4">
              <div className="flex items-center gap-3.5">
                {detailTarget.photoUrl ? (
                  <img
                    src={detailTarget.photoUrl}
                    alt={`Foto ${detailTarget.name}`}
                    width="64"
                    height="64"
                    className="h-16 w-16 rounded-2xl border border-[var(--border-subtle)] object-cover shrink-0"
                  />
                ) : (
                  <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-green-soft)] text-lg font-bold text-[var(--brand-green)]">
                    {detailTarget.name.slice(0, 2).toUpperCase()}
                  </span>
                )}
                <div>
                  <p className="font-display text-lg font-bold text-[var(--ink-primary)]">
                    {detailTarget.name}
                  </p>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    {detailTarget.position || 'Barista'} | Shift {detailTarget.shiftStart} - {detailTarget.shiftEnd}
                  </p>
                </div>
              </div>

              <dl className="rounded-xl bg-[var(--bg-cream)] p-4 space-y-3 text-xs">
                <div>
                  <dt className="text-[var(--ink-secondary)]">Tempat, Tanggal Lahir</dt>
                  <dd className="font-semibold text-[var(--ink-primary)] mt-0.5">
                    {formatBirthInfo(detailTarget.birthPlace, detailTarget.birthDate)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-secondary)]">Nomor HP</dt>
                  <dd className="font-semibold text-[var(--ink-primary)] tabular-nums mt-0.5">
                    {detailTarget.phone || 'Belum diisi'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-secondary)]">Tanggal Bergabung</dt>
                  <dd className="font-semibold text-[var(--ink-primary)] mt-0.5">
                    {detailTarget.joinDate ? formatDateID(detailTarget.joinDate) : 'Belum diisi'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-secondary)]">Alamat</dt>
                  <dd className="font-semibold text-[var(--ink-primary)] leading-relaxed mt-0.5">
                    {detailTarget.address || 'Belum diisi'}
                  </dd>
                </div>
              </dl>

              <button
                type="button"
                onClick={() => {
                  const target = detailTarget;
                  setDetailTarget(null);
                  openEditModal(target);
                }}
                className="press-feedback w-full min-h-11 rounded-xl bg-[var(--brand-green)] px-4 py-2.5 text-sm font-bold text-white hover:bg-[var(--brand-green-dark)]"
              >
                Edit Biodata & Shift
              </button>
            </div>
        </Modal>
      )}

      {/* Bottom Sheet Form Tambah / Edit Karyawan + Biodata Lengkap */}
      {formModal && (
        <Modal open={Boolean(formModal)} onClose={() => setFormModal(null)} titleId="staff-form-title">
          <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-[var(--surface-white)] border-b border-[var(--border-subtle)]">
            <h2 id="staff-form-title" className="text-base font-bold text-[var(--ink-primary)]">
              {formModal.mode === 'add' ? 'Tambah Karyawan Baru' : 'Edit Biodata & Karyawan'}
            </h2>
            <button
              type="button"
              onClick={() => setFormModal(null)}
              aria-label="Tutup form karyawan"
              className="press-feedback flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--ink-primary)]"
            >
              <IconClose className="w-5 h-5" />
            </button>
          </div>

            <form onSubmit={handleSaveForm} autoComplete="off" className="p-5 space-y-4" noValidate>
              {/* Foto Karyawan */}
              <div className="flex items-center gap-4">
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt="Pratinjau foto karyawan"
                    width="64"
                    height="64"
                    className="h-16 w-16 rounded-2xl border border-[var(--border-subtle)] object-cover shrink-0"
                  />
                ) : (
                  <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-dashed border-[var(--border-control)] bg-[var(--bg-cream)] text-[var(--ink-secondary)]">
                    <IconCamera className="w-6 h-6" />
                  </span>
                )}
                <div className="space-y-1.5 flex-1">
                  <p className="text-xs font-semibold text-[var(--ink-primary)]">
                    Foto Karyawan
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3.5 py-2 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
                    >
                      {photoUrl ? 'Ganti Foto' : 'Pilih Foto'}
                    </button>
                    {photoUrl && (
                      <button
                        type="button"
                        onClick={() => setPhotoUrl('')}
                        className="press-feedback min-h-11 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3.5 py-2 text-xs font-bold text-[var(--danger)]"
                      >
                        Hapus Foto
                      </button>
                    )}
                  </div>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoChange}
                    className="sr-only"
                    aria-label="Unggah foto karyawan"
                  />
                </div>
              </div>

              {/* Role Akun */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-[var(--ink-primary)]">
                  Role Akun
                </span>
                <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--bg-cream)] p-1 border border-[var(--border-subtle)]">
                  {[
                    { value: 'employee', label: 'Karyawan' },
                    { value: 'manager', label: 'Manager Operasional' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={role === opt.value}
                      onClick={() => {
                        setRole(opt.value);
                        if (opt.value === 'manager' && (!position || position === 'Barista')) {
                          setPosition('Manager Operasional');
                        }
                      }}
                      className={`press-feedback min-h-11 rounded-lg px-2 py-2 text-xs font-bold ${
                        role === opt.value
                          ? 'bg-[var(--brand-green)] text-white shadow-sm'
                          : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-white)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="sf-name" className="block text-xs font-semibold text-[var(--ink-primary)]">
                    Nama Lengkap
                  </label>
                  <input
                    id="sf-name"
                    name="staff-full-name"
                    type="text"
                    autoComplete="off"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nama karyawan"
                    className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm text-[var(--ink-primary)]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="sf-pos" className="block text-xs font-semibold text-[var(--ink-primary)]">
                    Posisi / Jabatan
                  </label>
                  <input
                    id="sf-pos"
                    type="text"
                    value={position}
                    onChange={(e) => setPosition(e.target.value)}
                    placeholder="Barista"
                    className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm text-[var(--ink-primary)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="sf-username" className="block text-xs font-semibold text-[var(--ink-primary)]">
                    Username Login
                  </label>
                  <input
                    id="sf-username"
                    name="staff-login-username"
                    type="text"
                    autoComplete="off"
                    autoCapitalize="none"
                    value={username}
                    onChange={(e) =>
                      setUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))
                    }
                    placeholder="karyawan4"
                    className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm text-[var(--ink-primary)]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="sf-password" className="block text-xs font-semibold text-[var(--ink-primary)]">
                    {formModal.mode === 'edit' ? 'Password Baru (Opsional)' : 'Password Login'}
                  </label>
                  <input
                    id="sf-password"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      formModal.mode === 'edit' ? 'Kosongkan jika tetap' : 'Min. 6 karakter'
                    }
                    className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm text-[var(--ink-primary)]"
                  />
                </div>
              </div>

              {/* Biodata Tambahan */}
              <div className="ticket-divider pt-3 space-y-3">
                <p className="text-xs font-bold text-[var(--ink-secondary)]">
                  Biodata Karyawan
                </p>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="sf-bplace" className="block text-xs font-semibold text-[var(--ink-primary)]">
                      Tempat Lahir
                    </label>
                    <input
                      id="sf-bplace"
                      type="text"
                      value={birthPlace}
                      onChange={(e) => setBirthPlace(e.target.value)}
                      placeholder="Kota lahir"
                      className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm text-[var(--ink-primary)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="sf-bdate" className="block text-xs font-semibold text-[var(--ink-primary)]">
                      Tanggal Lahir
                    </label>
                    <input
                      id="sf-bdate"
                      type="date"
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                      className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="sf-phone" className="block text-xs font-semibold text-[var(--ink-primary)]">
                      No. HP / WhatsApp
                    </label>
                    <input
                      id="sf-phone"
                      type="tel"
                      inputMode="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="08xxxxxxxxxx"
                      className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="sf-join" className="block text-xs font-semibold text-[var(--ink-primary)]">
                      Tanggal Bergabung
                    </label>
                    <input
                      id="sf-join"
                      type="date"
                      value={joinDate}
                      onChange={(e) => setJoinDate(e.target.value)}
                      className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="sf-addr" className="block text-xs font-semibold text-[var(--ink-primary)]">
                    Alamat Lengkap
                  </label>
                  <textarea
                    id="sf-addr"
                    rows="2"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Alamat domisili saat ini"
                    className="w-full rounded-xl border border-[var(--border-control)] p-3 text-sm text-[var(--ink-primary)]"
                  />
                </div>
              </div>

              {/* Jadwal Shift */}
              <div className="ticket-divider pt-3 space-y-3">
                <p className="text-xs font-bold text-[var(--ink-secondary)]">
                  Jadwal Shift, Hari Libur & Tarif Gaji
                </p>
                <div className="space-y-1.5">
                  <label htmlFor="sf-offday" className="block text-xs font-semibold text-[var(--ink-primary)]">
                    Hari Libur Rutin (1 hari/minggu)
                  </label>
                  <select
                    id="sf-offday"
                    value={offDayOfWeek}
                    onChange={(e) => setOffDayOfWeek(Number(e.target.value))}
                    className="w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm text-[var(--ink-primary)]"
                  >
                    {DAY_OF_WEEK_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="sf-start" className="block text-xs font-semibold text-[var(--ink-primary)]">
                      Jam Masuk Shift
                    </label>
                    <input
                      id="sf-start"
                      type="time"
                      value={shiftStart}
                      onChange={(e) => setShiftStart(e.target.value)}
                      className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="sf-end" className="block text-xs font-semibold text-[var(--ink-primary)]">
                      Jam Pulang Shift
                    </label>
                    <input
                      id="sf-end"
                      type="time"
                      value={shiftEnd}
                      onChange={(e) => setShiftEnd(e.target.value)}
                      className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="sf-base" className="block text-xs font-semibold text-[var(--ink-primary)]">
                    Gaji Pokok (per bulan)
                  </label>
                  <CurrencyInput
                    id="sf-base"
                    value={baseSalary}
                    onChange={(val) => setBaseSalary(val)}
                    placeholder="2.000.000"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="sf-trans" className="block text-xs font-semibold text-[var(--ink-primary)]">
                      Transport (per hari)
                    </label>
                    <CurrencyInput
                      id="sf-trans"
                      value={transportPerDay}
                      onChange={(val) => setTransportPerDay(val)}
                      placeholder="10.000"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="sf-ot" className="block text-xs font-semibold text-[var(--ink-primary)]">
                      Lembur (per jam)
                    </label>
                    <CurrencyInput
                      id="sf-ot"
                      value={overtimePerHour}
                      onChange={(val) => setOvertimePerHour(val)}
                      placeholder="8.000"
                    />
                  </div>
                </div>
              </div>

              {formError && (
                <p role="alert" className="rounded-xl bg-[var(--danger-bg)] px-3 py-2 text-xs font-semibold text-[var(--danger)]">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                className="press-feedback w-full min-h-12 rounded-xl bg-[var(--brand-green)] px-4 py-3 text-sm font-bold text-white hover:bg-[var(--brand-green-dark)]"
              >
                {formModal.mode === 'add' ? 'Simpan Karyawan Baru' : 'Simpan Perubahan'}
              </button>
            </form>
        </Modal>
      )}

      {/* Konfirmasi Hapus Karyawan */}
      {deleteTarget && (
        <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} titleId="delete-emp-title">
          <div className="p-5 space-y-4">
            <h2 id="delete-emp-title" className="text-base font-bold text-[var(--ink-primary)]">
              Hapus {deleteTarget.name}?
            </h2>
            <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
              Karyawan akan dihapus dari daftar aktif. Jika hanya ingin menghentikan akses absen sambil menjaga data profil tetap terlihat, gunakan tombol Nonaktifkan.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-4 py-2.5 text-xs font-bold text-[var(--ink-primary)]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteEmployee(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="press-feedback min-h-11 rounded-xl bg-[var(--danger)] px-4 py-2.5 text-xs font-bold text-white"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

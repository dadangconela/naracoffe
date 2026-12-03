import { useEffect, useState } from 'react';
import {
  formatDateID,
  formatLongDateID,
  formatTimeID,
  getTodayKey,
} from '../utils/storage';
import { formatDistance, getCurrentPositionPromise } from '../utils/geo';
import CurrencyInput from './CurrencyInput';
import { IconCheck, IconClose, IconPin, IconSettings } from './Icons';

export function OwnerToday({
  users,
  records,
  leaveRequests,
  shopConfig,
  onUpdateLeaveStatus,
  onNavigateTab,
}) {
  const [photoPreview, setPhotoPreview] = useState(null); // { empName, rec, activeType: 'in' | 'out' }

  useEffect(() => {
    if (!photoPreview) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setPhotoPreview(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [photoPreview]);
  const todayKey = getTodayKey();
  const activeEmployees = users.filter(
    (u) => u.role === 'employee' && u.isActive !== false
  );
  const todayRecords = records.filter((r) => r.dateKey === todayKey);
  const presentCount = activeEmployees.filter((emp) =>
    todayRecords.some((r) => r.userId === emp.id)
  ).length;
  const activeShiftCount = activeEmployees.filter((emp) =>
    todayRecords.some((r) => r.userId === emp.id && !r.clockOutAt)
  ).length;
  const pendingLeaves = leaveRequests.filter((l) => l.status === 'Menunggu');

  return (
    <div className="space-y-4">
      {/* Branded Curved Header untuk Mode Owner */}
      <div className="hero-header-coffee rounded-b-[28px] px-4 pt-2 pb-16 text-white">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[#F5ECE4]">
              {formatLongDateID(new Date())}
            </p>
            <h1 className="font-display text-2xl font-semibold tracking-tight mt-0.5">
              Pantauan Hari Ini
            </h1>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('settings')}
            className="press-feedback inline-flex items-center gap-1.5 rounded-xl bg-white/15 border border-white/25 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25 min-h-10"
          >
            <IconSettings className="w-3.5 h-3.5" />
            Atur GPS
          </button>
        </div>
        <p className="mt-2.5 text-xs text-[#F5ECE4]">
          {typeof shopConfig.lat === 'number'
            ? `GPS kedai terkunci (radius ${shopConfig.radiusMeters} m)`
            : 'Titik GPS kedai belum dikunci. Atur di menu Pengaturan.'}
        </p>
      </div>

      {/* Konten Utama dengan Floating Summary Bar */}
      <div className="px-4 -mt-12 space-y-4">
        <section className="card-elevated grid grid-cols-3 gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-3 text-center">
          <div className="rounded-xl bg-[var(--brand-green-soft)] p-2.5">
            <p className="text-[11px] font-medium text-[var(--brand-green)]">Hadir</p>
            <p className="text-lg font-bold text-[var(--brand-green)] tabular-nums mt-0.5">
              {presentCount}/{activeEmployees.length}
            </p>
          </div>
          <div className="rounded-xl bg-[var(--bg-cream)] p-2.5">
            <p className="text-[11px] font-medium text-[var(--ink-secondary)]">Aktif</p>
            <p className="text-lg font-bold text-[var(--ink-primary)] tabular-nums mt-0.5">
              {activeShiftCount}
            </p>
          </div>
          <div className="rounded-xl bg-[var(--accent-coffee-soft)] p-2.5">
            <p className="text-[11px] font-medium text-[var(--accent-coffee)]">Izin</p>
            <p className="text-lg font-bold text-[var(--accent-coffee)] tabular-nums mt-0.5">
              {pendingLeaves.length}
            </p>
          </div>
        </section>

        {/* Daftar Karyawan Aktif */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">
              Tim Aktif ({activeEmployees.length} Karyawan)
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('staff')}
              className="text-xs font-bold text-[var(--brand-green)] hover:underline"
            >
              Kelola Tim
            </button>
          </div>

          {activeEmployees.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 text-center">
              <p className="text-xs text-[var(--ink-secondary)]">
                Tidak ada karyawan berstatus aktif saat ini.
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {activeEmployees.map((emp) => {
                const rec = todayRecords.find((r) => r.userId === emp.id);
                const statusLabel = !rec
                  ? 'Belum Absen'
                  : rec.clockOutAt
                  ? 'Selesai Shift'
                  : 'Sedang Shift';

                return (
                  <li
                    key={emp.id}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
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
                              rec
                                ? 'bg-[var(--brand-green)] text-white'
                                : 'bg-[var(--surface-tint)] text-[var(--ink-primary)]'
                            }`}
                          >
                            {emp.name.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                        <div>
                          <p className="text-sm font-bold text-[var(--ink-primary)]">
                            {emp.name}
                          </p>
                          <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                            {emp.position || 'Barista'} | {emp.shiftStart} - {emp.shiftEnd}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                          !rec
                            ? 'bg-[var(--surface-tint)] text-[var(--ink-secondary)]'
                            : rec.clockOutAt
                            ? 'bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)]'
                            : 'bg-[var(--brand-green-soft)] text-[var(--brand-green)]'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>

                    {rec && (
                      <div className="ticket-divider pt-3 space-y-2.5">
                        <div className="flex items-center gap-3">
                          {rec.clockInPhoto && (
                            <button
                              type="button"
                              onClick={() =>
                                setPhotoPreview({
                                  empName: emp.name,
                                  rec,
                                  activeType: 'in',
                                })
                              }
                              aria-label={`Perbesar foto selfie masuk ${emp.name}`}
                              className="press-feedback group relative h-14 w-16 shrink-0 overflow-hidden rounded-xl border border-[var(--border-control)] bg-[#231A14]"
                            >
                              <img
                                src={rec.clockInPhoto}
                                alt={`Selfie masuk ${emp.name}`}
                                width="64"
                                height="56"
                                className="h-full w-full object-cover"
                              />
                              <span className="absolute inset-x-0 bottom-0 bg-[#231A14]/75 py-0.5 text-[9px] font-bold text-white">
                                Masuk
                              </span>
                            </button>
                          )}
                          {rec.clockOutPhoto && (
                            <button
                              type="button"
                              onClick={() =>
                                setPhotoPreview({
                                  empName: emp.name,
                                  rec,
                                  activeType: 'out',
                                })
                              }
                              aria-label={`Perbesar foto selfie pulang ${emp.name}`}
                              className="press-feedback group relative h-14 w-16 shrink-0 overflow-hidden rounded-xl border border-[var(--border-control)] bg-[#231A14]"
                            >
                              <img
                                src={rec.clockOutPhoto}
                                alt={`Selfie pulang ${emp.name}`}
                                width="64"
                                height="56"
                                className="h-full w-full object-cover"
                              />
                              <span className="absolute inset-x-0 bottom-0 bg-[#231A14]/75 py-0.5 text-[9px] font-bold text-white">
                                Pulang
                              </span>
                            </button>
                          )}
                          <div className="flex-1 text-xs text-[var(--ink-secondary)] space-y-1 tabular-nums min-w-0">
                            <p>
                              Masuk: <strong className="text-[var(--ink-primary)]">{formatTimeID(rec.clockInAt)}</strong> ({formatDistance(rec.clockInDistance)})
                            </p>
                            <p>
                              Pulang: <strong className="text-[var(--ink-primary)]">{formatTimeID(rec.clockOutAt)}</strong>
                              {rec.clockOutDistance !== undefined ? ` (${formatDistance(rec.clockOutDistance)})` : ''}
                            </p>
                            {rec.lateMinutes > 0 && (
                              <p className="font-semibold text-[var(--danger)]">
                                Terlambat {rec.lateMinutes} menit
                              </p>
                            )}
                          </div>
                        </div>
                        {(rec.clockInPhoto || rec.clockOutPhoto) && (
                          <p className="text-[11px] text-[var(--ink-secondary)]">
                            Ketuk foto untuk memperbesar bukti selfie.
                          </p>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Persetujuan Izin Tertunda */}
        {pendingLeaves.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">
              Menunggu Persetujuan ({pendingLeaves.length})
            </h2>
            <ul className="space-y-2.5">
              {pendingLeaves.map((req) => {
                const emp = users.find((u) => u.id === req.userId);
                return (
                  <li
                    key={req.id}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-[var(--ink-primary)]">
                        {emp?.name || 'Karyawan'} | {req.type}
                      </p>
                      <p className="text-xs text-[var(--ink-secondary)]">
                        {formatDateID(req.dateKey)} | {req.reason}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onUpdateLeaveStatus(req.id, 'Ditolak')}
                        className="press-feedback min-h-11 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3 py-2 text-xs font-bold text-[var(--danger)]"
                      >
                        Tolak
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateLeaveStatus(req.id, 'Disetujui')}
                        className="press-feedback min-h-11 rounded-xl bg-[var(--brand-green)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)]"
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

      {/* Modal Perbesar Foto Selfie Absensi */}
      {photoPreview && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#231A14]/75 p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="selfie-lightbox-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPhotoPreview(null);
          }}
        >
          <div className="sheet-enter w-full max-w-md max-h-[94dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[var(--surface-white)] border border-[var(--border-subtle)] shadow-2xl safe-bottom">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border-subtle)]">
              <div>
                <h2
                  id="selfie-lightbox-title"
                  className="text-base font-bold text-[var(--ink-primary)]"
                >
                  {photoPreview.activeType === 'in'
                    ? `Selfie Masuk (${photoPreview.empName})`
                    : `Selfie Pulang (${photoPreview.empName})`}
                </h2>
                <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                  {photoPreview.activeType === 'in'
                    ? `Pukul ${formatTimeID(photoPreview.rec.clockInAt)} | Jarak ${formatDistance(photoPreview.rec.clockInDistance)}`
                    : `Pukul ${formatTimeID(photoPreview.rec.clockOutAt)} | Jarak ${formatDistance(photoPreview.rec.clockOutDistance)}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPhotoPreview(null)}
                aria-label="Tutup pratinjau foto selfie"
                className="press-feedback flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--ink-primary)]"
              >
                <IconClose className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[#231A14]">
                <img
                  src={
                    photoPreview.activeType === 'in'
                      ? photoPreview.rec.clockInPhoto
                      : photoPreview.rec.clockOutPhoto
                  }
                  alt={`Foto selfie besar ${photoPreview.empName}`}
                  width="640"
                  height="640"
                  className="w-full max-h-[62dvh] object-contain"
                />
              </div>

              {photoPreview.rec.clockInPhoto && photoPreview.rec.clockOutPhoto && (
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--bg-cream)] p-1.5 border border-[var(--border-subtle)]">
                  <button
                    type="button"
                    aria-pressed={photoPreview.activeType === 'in'}
                    onClick={() =>
                      setPhotoPreview((prev) => ({ ...prev, activeType: 'in' }))
                    }
                    className={`press-feedback min-h-11 rounded-lg px-3 py-2 text-xs font-bold ${
                      photoPreview.activeType === 'in'
                        ? 'bg-[var(--brand-green)] text-white'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-white)]'
                    }`}
                  >
                    Foto Masuk ({formatTimeID(photoPreview.rec.clockInAt)})
                  </button>
                  <button
                    type="button"
                    aria-pressed={photoPreview.activeType === 'out'}
                    onClick={() =>
                      setPhotoPreview((prev) => ({ ...prev, activeType: 'out' }))
                    }
                    className={`press-feedback min-h-11 rounded-lg px-3 py-2 text-xs font-bold ${
                      photoPreview.activeType === 'out'
                        ? 'bg-[var(--accent-coffee)] text-white'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-white)]'
                    }`}
                  >
                    Foto Pulang ({formatTimeID(photoPreview.rec.clockOutAt)})
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function OwnerSettings({
  shopConfig,
  onSaveShopConfig,
  onResetAllData,
}) {
  const [latInput, setLatInput] = useState(
    shopConfig.lat !== null && shopConfig.lat !== undefined ? String(shopConfig.lat) : ''
  );
  const [lngInput, setLngInput] = useState(
    shopConfig.lng !== null && shopConfig.lng !== undefined ? String(shopConfig.lng) : ''
  );
  const [radius, setRadius] = useState(String(shopConfig.radiusMeters || 50));
  const [tolerance, setTolerance] = useState(String(shopConfig.lateToleranceMinutes || 10));

  const [defBase, setDefBase] = useState(String(shopConfig.defaultBaseSalary ?? 2000000));
  const [defTrans, setDefTrans] = useState(String(shopConfig.defaultTransportPerDay ?? 10000));
  const [defOt, setDefOt] = useState(String(shopConfig.defaultOvertimePerHour ?? 8000));

  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsMessage, setGpsMessage] = useState('');
  const [gpsError, setGpsError] = useState('');
  const [rateSaved, setRateSaved] = useState('');

  const handleUseCurrentGps = async () => {
    setGpsLoading(true);
    setGpsError('');
    setGpsMessage('');
    try {
      const pos = await getCurrentPositionPromise();
      setLatInput(pos.lat.toFixed(6));
      setLngInput(pos.lng.toFixed(6));
      onSaveShopConfig({
        ...shopConfig,
        lat: pos.lat,
        lng: pos.lng,
        radiusMeters: Math.max(10, Number(radius) || 50),
        lateToleranceMinutes: Math.max(0, Number(tolerance) || 10),
      });
      setGpsMessage(`Titik GPS kedai tersimpan (akurasi sekitar ${pos.accuracy} m).`);
    } catch (err) {
      setGpsError(err.message || 'Gagal mengambil lokasi GPS.');
    } finally {
      setGpsLoading(false);
    }
  };

  const handleSaveShopForm = (e) => {
    e.preventDefault();
    setGpsError('');
    setGpsMessage('');
    const parsedLat = latInput.trim() === '' ? null : Number(latInput);
    const parsedLng = lngInput.trim() === '' ? null : Number(lngInput);
    if (
      (parsedLat !== null && Number.isNaN(parsedLat)) ||
      (parsedLng !== null && Number.isNaN(parsedLng))
    ) {
      setGpsError('Koordinat Latitude dan Longitude harus berupa angka yang valid.');
      return;
    }
    onSaveShopConfig({
      ...shopConfig,
      lat: parsedLat,
      lng: parsedLng,
      radiusMeters: Math.max(10, Number(radius) || 50),
      lateToleranceMinutes: Math.max(0, Number(tolerance) || 10),
    });
    setGpsMessage('Pengaturan lokasi dan aturan absen tersimpan.');
  };

  const handleSaveRates = (e) => {
    e.preventDefault();
    onSaveShopConfig({
      ...shopConfig,
      defaultBaseSalary: Math.max(0, Number(defBase) || 0),
      defaultTransportPerDay: Math.max(0, Number(defTrans) || 0),
      defaultOvertimePerHour: Math.max(0, Number(defOt) || 0),
    });
    setRateSaved('Tarif gaji default untuk karyawan baru tersimpan.');
    setTimeout(() => setRateSaved(''), 3000);
  };

  return (
    <div className="space-y-5">
      <h1 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
        Pengaturan Kedai
      </h1>

      {/* Lokasi GPS Nara Coffe */}
      <form
        onSubmit={handleSaveShopForm}
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4"
      >
        <div>
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            Titik GPS & Radius {shopConfig.shopName}
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
            Berdiri di dalam kedai lalu ketuk tombol di bawah untuk mengunci koordinat GPS.
          </p>
        </div>

        <button
          type="button"
          onClick={handleUseCurrentGps}
          disabled={gpsLoading}
          className="press-feedback w-full min-h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--brand-green)] px-4 py-3 text-sm font-bold text-white hover:bg-[var(--brand-green-dark)] disabled:opacity-50"
        >
          <IconPin className="w-4 h-4" />
          {gpsLoading ? 'Membaca GPS...' : 'Pakai Lokasi Saya Sekarang'}
        </button>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="shop-lat" className="block text-xs font-semibold text-[var(--ink-primary)]">
              Latitude
            </label>
            <input
              id="shop-lat"
              type="text"
              inputMode="decimal"
              value={latInput}
              onChange={(e) => setLatInput(e.target.value)}
              placeholder="-6.200000"
              className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="shop-lng" className="block text-xs font-semibold text-[var(--ink-primary)]">
              Longitude
            </label>
            <input
              id="shop-lng"
              type="text"
              inputMode="decimal"
              value={lngInput}
              onChange={(e) => setLngInput(e.target.value)}
              placeholder="106.816666"
              className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="shop-radius" className="block text-xs font-semibold text-[var(--ink-primary)]">
              Radius Maksimal (m)
            </label>
            <input
              id="shop-radius"
              type="number"
              min="10"
              max="500"
              value={radius}
              onChange={(e) => setRadius(e.target.value)}
              className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="shop-tol" className="block text-xs font-semibold text-[var(--ink-primary)]">
              Toleransi Telat (mnt)
            </label>
            <input
              id="shop-tol"
              type="number"
              min="0"
              max="60"
              value={tolerance}
              onChange={(e) => setTolerance(e.target.value)}
              className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
            />
          </div>
        </div>

        {gpsError && (
          <p role="alert" className="rounded-xl bg-[var(--danger-bg)] px-3 py-2 text-xs font-semibold text-[var(--danger)]">
            {gpsError}
          </p>
        )}
        {gpsMessage && (
          <p role="status" className="rounded-xl bg-[var(--brand-green-soft)] px-3 py-2 text-xs font-semibold text-[var(--brand-green)]">
            {gpsMessage}
          </p>
        )}

        <button
          type="submit"
          className="press-feedback w-full min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-4 py-2.5 text-sm font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
        >
          Simpan Pengaturan Lokasi
        </button>
      </form>

      {/* Tarif Gaji Default Global */}
      <form
        onSubmit={handleSaveRates}
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-5 space-y-4"
      >
        <div>
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            Tarif Gaji Default {shopConfig.shopName}
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
            Otomatis terisi saat menambah karyawan baru. Tarif per karyawan tetap bisa diubah di tab Karyawan.
          </p>
        </div>

        <div className="space-y-1">
          <label htmlFor="def-base" className="block text-xs font-semibold text-[var(--ink-primary)]">
            Gaji Pokok Default (per bulan)
          </label>
          <CurrencyInput
            id="def-base"
            value={defBase}
            onChange={(val) => setDefBase(val)}
            placeholder="2.000.000"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="def-trans" className="block text-xs font-semibold text-[var(--ink-primary)]">
              Transport (per hari)
            </label>
            <CurrencyInput
              id="def-trans"
              value={defTrans}
              onChange={(val) => setDefTrans(val)}
              placeholder="10.000"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="def-ot" className="block text-xs font-semibold text-[var(--ink-primary)]">
              Lembur (per jam)
            </label>
            <CurrencyInput
              id="def-ot"
              value={defOt}
              onChange={(val) => setDefOt(val)}
              placeholder="8.000"
            />
          </div>
        </div>

        {rateSaved && (
          <p role="status" className="inline-flex w-full items-center gap-2 rounded-xl bg-[var(--brand-green-soft)] px-3 py-2 text-xs font-semibold text-[var(--brand-green)]">
            <IconCheck className="w-4 h-4" />
            {rateSaved}
          </p>
        )}

        <button
          type="submit"
          className="press-feedback w-full min-h-12 rounded-xl bg-[var(--accent-coffee)] px-4 py-3 text-sm font-bold text-white hover:bg-[var(--accent-coffee-dark)]"
        >
          Simpan Tarif Default
        </button>
      </form>

      {/* Reset Data Lokal */}
      <section className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--surface-white)] p-4 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-[var(--ink-primary)]">
            Bersihkan Data Uji Coba
          </p>
          <p className="text-xs text-[var(--ink-secondary)]">
            Mengembalikan data lokal (absen, izin, slip gaji) ke kondisi awal.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetAllData}
          className="press-feedback min-h-11 shrink-0 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3.5 py-2 text-xs font-bold text-[var(--danger)]"
        >
          Reset
        </button>
      </section>
    </div>
  );
}

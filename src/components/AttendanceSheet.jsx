import { useEffect, useRef, useState } from 'react';
import {
  calculateDistanceMeters,
  formatDistance,
  getCurrentPositionPromise,
} from '../utils/geo';
import { compressSourceToMaxKB } from '../utils/imageCompress';
import {
  IconAlert,
  IconCamera,
  IconCheck,
  IconClose,
  IconPin,
  IconRefresh,
} from './Icons';

export default function AttendanceSheet({
  mode,
  user,
  shopConfig,
  onClose,
  onConfirm,
  onQuickSetShopLocation,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [cameraStatus, setCameraStatus] = useState('loading'); // loading | ready | error
  const [cameraError, setCameraError] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState(null);
  const [photoMeta, setPhotoMeta] = useState(null);
  const [compressing, setCompressing] = useState(false);

  const [gpsStatus, setGpsStatus] = useState('loading'); // loading | ready | error
  const [gpsError, setGpsError] = useState('');
  const [coords, setCoords] = useState(null);

  const hasShopCoords =
    typeof shopConfig.lat === 'number' && typeof shopConfig.lng === 'number';

  const distanceMeters =
    coords && hasShopCoords
      ? calculateDistanceMeters(coords.lat, coords.lng, shopConfig.lat, shopConfig.lng)
      : null;

  const isWithinRadius =
    hasShopCoords &&
    distanceMeters !== null &&
    distanceMeters <= Number(shopConfig.radiusMeters || 50);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const startCamera = async () => {
    stopCamera();
    setCameraStatus('loading');
    setCameraError('');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraStatus('error');
      setCameraError(
        'Browser ini tidak mendukung kamera langsung. Buka melalui Chrome atau Safari di HP dengan HTTPS.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 720 },
          height: { ideal: 960 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraStatus('ready');
    } catch (err) {
      setCameraStatus('error');
      if (err && err.name === 'NotAllowedError') {
        setCameraError(
          'Izin kamera ditolak. Aktifkan izin kamera di pengaturan browser untuk absen selfie.'
        );
      } else {
        setCameraError(
          'Kamera depan tidak ditemukan atau sedang dipakai aplikasi lain.'
        );
      }
    }
  };

  const checkGps = async () => {
    setGpsStatus('loading');
    setGpsError('');
    try {
      const pos = await getCurrentPositionPromise();
      setCoords(pos);
      setGpsStatus('ready');
    } catch (err) {
      setGpsStatus('error');
      setGpsError(err.message || 'Gagal membaca posisi GPS.');
    }
  };

  useEffect(() => {
    startCamera();
    checkGps();

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        stopCamera();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      stopCamera();
    };
  }, []);

  const handleCaptureSelfie = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;

    setCompressing(true);
    try {
      const result = compressSourceToMaxKB(video, {
        maxBytes: 50 * 1024,
        maxWidth: 480,
        mirror: true,
      });
      setPhotoDataUrl(result.dataUrl);
      setPhotoMeta({
        sizeKB: result.sizeKB,
        width: result.width,
        height: result.height,
      });
      stopCamera();
    } catch (err) {
      setCameraError(err.message || 'Gagal mengompres foto selfie.');
    } finally {
      setCompressing(false);
    }
  };

  const handleRetake = () => {
    setPhotoDataUrl(null);
    setPhotoMeta(null);
    startCamera();
  };

  const handleSave = () => {
    if (!photoDataUrl || !isWithinRadius) return;
    stopCamera();
    onConfirm({
      mode,
      photoDataUrl,
      distanceMeters,
      coords,
      timestamp: new Date().toISOString(),
    });
  };

  const titleText = mode === 'in' ? 'Verifikasi Absen Masuk' : 'Verifikasi Absen Pulang';
  const confirmText = mode === 'in' ? 'Simpan Absen Masuk' : 'Simpan Absen Pulang';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#231A14]/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="attendance-sheet-title"
    >
      <div className="sheet-enter w-full max-w-md max-h-[94dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[var(--surface-white)] border border-[var(--border-subtle)] shadow-xl safe-bottom">
        {/* Header Sheet */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-[var(--surface-white)] px-5 py-4 border-b border-[var(--border-subtle)]">
          <div>
            <h2
              id="attendance-sheet-title"
              className="text-base font-bold text-[var(--ink-primary)]"
            >
              {titleText}
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              {user.name} | Wajib selfie dan berada di area {shopConfig.shopName}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Tutup verifikasi absen"
            className="press-feedback flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
          >
            <IconClose className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Status Cek GPS */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
                1. Cek Lokasi GPS
              </span>
              <button
                type="button"
                onClick={checkGps}
                className="press-feedback min-h-11 inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--brand-green)] hover:bg-[var(--brand-green-soft)]"
              >
                <IconRefresh className="w-3.5 h-3.5" />
                Cek Ulang
              </button>
            </div>

            {gpsStatus === 'loading' && (
              <div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)] px-4 py-3 text-sm text-[var(--ink-primary)]">
                <IconPin className="w-5 h-5 shrink-0 text-[var(--accent-coffee)]" />
                <span>Mencari posisi GPS perangkat Anda...</span>
              </div>
            )}

            {gpsStatus === 'error' && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)] space-y-1"
              >
                <div className="flex items-center gap-2 font-semibold">
                  <IconAlert className="w-4 h-4 shrink-0" />
                  <span>Lokasi GPS tidak terbaca</span>
                </div>
                <p className="text-xs leading-relaxed">{gpsError}</p>
              </div>
            )}

            {gpsStatus === 'ready' && !hasShopCoords && (
              <div className="rounded-xl border border-[var(--accent-coffee)]/40 bg-[var(--accent-coffee-soft)] px-4 py-3 space-y-2.5">
                <div className="flex items-start gap-2 text-sm text-[var(--ink-primary)]">
                  <IconPin className="w-5 h-5 shrink-0 text-[var(--accent-coffee)] mt-0.5" />
                  <div>
                    <p className="font-semibold">Titik GPS {shopConfig.shopName} belum diatur</p>
                    <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                      Posisi Anda saat ini terbaca ({coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}).
                      Atur titik ini sebagai lokasi kedai untuk mulai uji coba absensi.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onQuickSetShopLocation(coords.lat, coords.lng)}
                  className="press-feedback w-full min-h-11 rounded-xl bg-[var(--accent-coffee)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-coffee-dark)]"
                >
                  Pakai Lokasi Ini sebagai Titik {shopConfig.shopName}
                </button>
              </div>
            )}

            {gpsStatus === 'ready' && hasShopCoords && isWithinRadius && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--brand-green)]/30 bg-[var(--brand-green-soft)] px-4 py-3 text-[var(--brand-green)]">
                <div className="flex items-center gap-2.5">
                  <IconCheck className="w-5 h-5 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold">Dalam area {shopConfig.shopName}</p>
                    <p className="text-xs tabular-nums">
                      Jarak {formatDistance(distanceMeters)} dari kedai (maks. {shopConfig.radiusMeters} m)
                    </p>
                  </div>
                </div>
              </div>
            )}

            {gpsStatus === 'ready' && hasShopCoords && !isWithinRadius && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-bg)] px-4 py-3 text-[var(--danger)]"
              >
                <IconAlert className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold">Di luar radius absensi</p>
                  <p className="text-xs tabular-nums mt-0.5">
                    Jarak Anda {formatDistance(distanceMeters)} dari {shopConfig.shopName}. Maksimal{' '}
                    {shopConfig.radiusMeters} m agar absen dapat disimpan.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Bagian Selfie Kamera */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
              2. Selfie Kamera Depan
            </span>

            <div className="relative w-full aspect-[4/3] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[#231A14]">
              {photoDataUrl ? (
                <img
                  src={photoDataUrl}
                  alt={`Selfie absen ${user.name}`}
                  width="540"
                  height="405"
                  className="h-full w-full object-cover"
                />
              ) : (
                <>
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className={`h-full w-full object-cover scale-x-[-1] ${
                      cameraStatus === 'ready' ? 'opacity-100' : 'opacity-0'
                    }`}
                  />

                  {cameraStatus === 'loading' && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-white">
                      <IconCamera className="w-7 h-7 opacity-80" />
                      <p className="text-sm font-medium">Menyiapkan kamera depan...</p>
                    </div>
                  )}

                  {cameraStatus === 'error' && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-white">
                      <IconAlert className="w-7 h-7 text-[#FECACA]" />
                      <p className="text-sm font-medium">{cameraError}</p>
                      <button
                        type="button"
                        onClick={startCamera}
                        className="press-feedback min-h-11 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-[var(--ink-primary)]"
                      >
                        Coba Kamera Lagi
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Info ukuran hasil auto-compress maksimal 100 KB */}
            {photoMeta && (
              <div
                role="status"
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--brand-green)]/30 bg-[var(--brand-green-soft)] px-3.5 py-2 text-xs text-[var(--brand-green)] tabular-nums"
              >
                <span className="font-semibold">
                  Auto-compress: {photoMeta.sizeKB} KB (maks. 50 KB)
                </span>
                <span>
                  {photoMeta.width}x{photoMeta.height} px
                </span>
              </div>
            )}

            {/* Tombol aksi kamera */}
            {!photoDataUrl ? (
              <button
                type="button"
                onClick={handleCaptureSelfie}
                disabled={cameraStatus !== 'ready' || compressing}
                className="press-feedback w-full min-h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--ink-primary)] px-4 py-3 text-sm font-semibold text-white hover:bg-[#3A2B21] disabled:opacity-45"
              >
                <IconCamera className="w-5 h-5" />
                {compressing ? 'Mengompres...' : 'Ambil Foto Selfie'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRetake}
                className="press-feedback w-full min-h-11 inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-4 py-2.5 text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
              >
                <IconRefresh className="w-4 h-4" />
                Foto Ulang
              </button>
            )}
          </div>

          {/* Tombol Simpan Final */}
          <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={!photoDataUrl || !isWithinRadius}
              className={`press-feedback w-full min-h-12 rounded-xl px-4 py-3 text-sm font-bold text-white disabled:opacity-45 ${
                mode === 'in'
                  ? 'bg-[var(--brand-green)] hover:bg-[var(--brand-green-dark)]'
                  : 'bg-[var(--accent-coffee)] hover:bg-[var(--accent-coffee-dark)]'
              }`}
            >
              {confirmText}
            </button>
            {(!photoDataUrl || !isWithinRadius) && (
              <p className="text-center text-xs text-[var(--ink-secondary)]">
                {!photoDataUrl && !isWithinRadius
                  ? 'Ambil selfie dan pastikan posisi GPS berada di dalam radius kedai.'
                  : !photoDataUrl
                  ? 'Ambil foto selfie terlebih dahulu untuk mengaktifkan tombol simpan.'
                  : 'Posisi GPS harus berada di dalam radius kedai agar absen dapat disimpan.'}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

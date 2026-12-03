/**
 * Hitung jarak dua titik GPS dalam meter menggunakan rumus Haversine.
 */
export function calculateDistanceMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function formatDistance(meters) {
  if (meters === null || meters === undefined || Number.isNaN(meters)) {
    return '-';
  }
  if (meters < 1000) {
    return `${meters} m`;
  }
  return `${(meters / 1000).toFixed(2).replace('.', ',')} km`;
}

export function getCurrentPositionPromise() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Browser ini tidak mendukung akses lokasi GPS.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: Math.round(position.coords.accuracy || 0),
        });
      },
      (err) => {
        if (err.code === 1) {
          reject(
            new Error(
              'Izin lokasi ditolak. Aktifkan izin lokasi di pengaturan browser untuk absen.'
            )
          );
        } else if (err.code === 2) {
          reject(
            new Error(
              'Sinyal GPS tidak tersedia. Pastikan GPS perangkat aktif dan coba lagi.'
            )
          );
        } else if (err.code === 3) {
          reject(
            new Error('Waktu pencarian GPS habis. Coba pindah ke area terbuka lalu ulangi.')
          );
        } else {
          reject(new Error('Gagal membaca lokasi GPS perangkat.'));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      }
    );
  });
}

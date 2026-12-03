const MAX_DEFAULT_BYTES = 100 * 1024; // 100 KB

function dataUrlToByteSize(dataUrl) {
  const base64 = dataUrl.split(',')[1] || '';
  const padding = (base64.match(/=+$/) || [''])[0].length;
  return Math.floor((base64.length * 3) / 4) - padding;
}

function drawSourceToCanvas(source, width, height, { mirror = false, squareCrop = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (mirror) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }

  const srcW = source.videoWidth || source.naturalWidth || source.width;
  const srcH = source.videoHeight || source.naturalHeight || source.height;

  if (squareCrop) {
    const minSide = Math.min(srcW, srcH);
    const sx = (srcW - minSide) / 2;
    const sy = (srcH - minSide) / 2;
    ctx.drawImage(source, sx, sy, minSide, minSide, 0, 0, width, height);
  } else {
    ctx.drawImage(source, 0, 0, srcW, srcH, 0, 0, width, height);
  }

  return canvas;
}

/**
 * Mengompres gambar dari <video> atau <img> secara otomatis hingga <= maxBytes (default 100 KB).
 */
export function compressSourceToMaxKB(
  source,
  {
    maxBytes = MAX_DEFAULT_BYTES,
    maxWidth = 640,
    mirror = false,
    squareCrop = false,
  } = {}
) {
  const srcW = source.videoWidth || source.naturalWidth || source.width;
  const srcH = source.videoHeight || source.naturalHeight || source.height;

  if (!srcW || !srcH) {
    throw new Error('Gambar belum siap diproses.');
  }

  let width = squareCrop ? Math.min(maxWidth, srcW, srcH) : Math.min(maxWidth, srcW);
  let height = squareCrop ? width : Math.round((srcH / srcW) * width);

  const qualities = [0.82, 0.72, 0.62, 0.52, 0.42, 0.34, 0.26];
  let bestDataUrl = '';
  let bestBytes = Infinity;
  let bestQuality = 0.82;

  for (let pass = 0; pass < 4; pass += 1) {
    const canvas = drawSourceToCanvas(source, width, height, { mirror, squareCrop });
    for (const q of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      const bytes = dataUrlToByteSize(dataUrl);
      bestDataUrl = dataUrl;
      bestBytes = bytes;
      bestQuality = q;
      if (bytes <= maxBytes) {
        return {
          dataUrl,
          sizeBytes: bytes,
          sizeKB: Number((bytes / 1024).toFixed(1)),
          width,
          height,
          quality: q,
        };
      }
    }
    // Jika masih > 100 KB, kecilkan resolusi 80% dan ulangi
    width = Math.max(240, Math.round(width * 0.8));
    height = squareCrop ? width : Math.max(180, Math.round((srcH / srcW) * width));
  }

  return {
    dataUrl: bestDataUrl,
    sizeBytes: bestBytes,
    sizeKB: Number((bestBytes / 1024).toFixed(1)),
    width,
    height,
    quality: bestQuality,
  };
}

export function compressFileToMaxKB(file, options = {}) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const result = compressSourceToMaxKB(img, options);
          resolve(result);
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('Gagal memproses file gambar.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

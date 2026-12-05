/**
 * Deteksi indikasi anomali GPS dari perangkat:
 * - Akurasi terlalu rendah (> 100 m) -> rawan titik lompat
 * - Akurasi tepat 0 atau terlalu sempurna tidak wajar (< 1 m) -> indikasi mock/fake GPS
 */
export function evaluateGpsQuality(coords) {
  if (!coords) {
    return { accuracy: null, flag: '' };
  }
  const acc = Number(coords.accuracy ?? 0);
  if (acc <= 0 || acc < 1) {
    return {
      accuracy: acc,
      flag: 'Indikasi GPS tidak wajar (akurasi 0 m, cek foto selfie)',
    };
  }
  if (acc > 100) {
    return {
      accuracy: acc,
      flag: `Sinyal GPS lemah (akurasi ${Math.round(acc)} m)`,
    };
  }
  return { accuracy: Math.round(acc), flag: '' };
}

export function isBrowserNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function requestBrowserNotificationPermission() {
  if (!isBrowserNotificationSupported()) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function showLocalBrowserNotification(title, body, { onClick } = {}) {
  if (!isBrowserNotificationSupported()) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    const notif = new Notification(title, {
      body,
      icon: '/logo.png',
      badge: '/logo.png',
    });
    if (typeof onClick === 'function') {
      notif.onclick = () => {
        window.focus();
        onClick();
        notif.close();
      };
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Kirim notifikasi ke Owner melalui Telegram Bot dan/atau Webhook URL (opsional).
 * Non-blocking: tidak akan menghambat penyimpanan absensi jika jaringan lambat.
 */
export async function dispatchOwnerNotification(shopConfig, { title, message }) {
  const results = [];

  // 1. Browser Notification (jika diizinkan di perangkat ini)
  if (shopConfig.enableBrowserNotif) {
    showLocalBrowserNotification(title, message);
    results.push('browser');
  }

  // 2. Telegram Bot (Gratis, langsung masuk ke HP Owner meski app ditutup)
  const botToken = (shopConfig.telegramBotToken || '').trim();
  const chatId = (shopConfig.telegramChatId || '').trim();
  if (botToken && chatId) {
    try {
      const text = `*${title}*\n${message}`;
      const res = await fetch(
        `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text,
            parse_mode: 'Markdown',
          }),
        }
      );
      if (res.ok) results.push('telegram');
    } catch {
      // Abaikan kegagalan jaringan agar tidak mengganggu absen
    }
  }

  // 3. Custom Webhook URL (bisa untuk n8n, Make, Discord, atau gateway WhatsApp seperti Fonnte)
  const webhookUrl = (shopConfig.notifyWebhookUrl || '').trim();
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shop: shopConfig.shopName || 'Nara Coffe',
          title,
          message,
          sentAt: new Date().toISOString(),
        }),
      });
      if (res.ok) results.push('webhook');
    } catch {
      // Abaikan kegagalan jaringan
    }
  }

  return results;
}

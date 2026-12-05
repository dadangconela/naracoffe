import { dbDeletePushSubscription, dbSavePushSubscription } from '../services/db';

const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim();

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isWebPushConfigured() {
  return Boolean(
    typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window &&
      VAPID_PUBLIC_KEY
  );
}

async function getPushRegistration() {
  if (!('serviceWorker' in navigator)) return null;
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return existing;
  return navigator.serviceWorker.ready;
}

export async function subscribeDeviceToWebPush() {
  if (!isWebPushConfigured()) {
    return { ok: false, reason: 'unconfigured' };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    return { ok: false, reason: permission };
  }

  const registration = await getPushRegistration();
  if (!registration?.pushManager) {
    return { ok: false, reason: 'no_sw' };
  }

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });
  }

  const json = subscription.toJSON();
  const endpoint = json?.endpoint || subscription.endpoint;
  const p256dh = json?.keys?.p256dh || '';
  const auth = json?.keys?.auth || '';

  if (!endpoint || !p256dh || !auth) {
    return { ok: false, reason: 'invalid_subscription' };
  }

  await dbSavePushSubscription({
    endpoint,
    p256dh,
    auth,
    userAgent: navigator.userAgent || '',
  });

  return { ok: true, endpoint };
}

export async function syncExistingWebPushSubscription() {
  if (!isWebPushConfigured()) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    const res = await subscribeDeviceToWebPush();
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function unsubscribeDeviceFromWebPush() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager?.getSubscription();
    if (!subscription) return;
    const endpoint = subscription.endpoint;
    await dbDeletePushSubscription(endpoint).catch(() => {});
    await subscription.unsubscribe().catch(() => {});
  } catch {
    // Abaikan error saat unsubscribe
  }
}

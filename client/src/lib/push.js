import { api } from './api';

export const pushSupported = () =>
  typeof navigator !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window;

export async function registerServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    void reg.update().catch(() => {});
    return reg;
  } catch {
    return null;
  }
}

let cachedKey = null;

function urlBase64ToBytes(base64) {
  const padded = base64.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, '='));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

async function serverKey() {
  if (cachedKey) return cachedKey;
  const { data } = await api.get('/notifications/push/status');
  if (!data?.publicKey) throw new Error('Notifications are not available right now.');
  cachedKey = urlBase64ToBytes(data.publicKey);
  return cachedKey;
}

const usesKey = (subscription, key) => {
  const current = subscription?.options?.applicationServerKey;
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((byte, index) => byte === key[index]);
};

async function syncPushSubscription() {
  const key = await serverKey();
  await registerServiceWorker();
  const registration = await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !usesKey(subscription, key)) {
    await subscription.unsubscribe().catch(() => {});
    subscription = null;
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
  }

  const json = subscription.toJSON();
  await api.post('/notifications/push/subscribe', {
    endpoint: json.endpoint,
    keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
  });
  return true;
}

export async function enablePush() {
  if (!pushSupported()) throw new Error('This browser cannot show notifications.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Your browser is still blocking notifications for this site.');
  }
  return syncPushSubscription();
}

// Aggressively keeps browser push subscribed for authenticated users whenever permission
// is granted (and silently requests permission on the first interaction if still default).
export async function autoEnsurePush() {
  if (!pushSupported()) return false;
  try {
    if (Notification.permission === 'granted') {
      return await syncPushSubscription();
    }
    if (Notification.permission === 'default') {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        return await syncPushSubscription();
      }
    }
  } catch {
    // Browser policy or offline state; fall back to next interaction/session.
  }
  return false;
}

export async function disablePush() {
  if (!pushSupported()) return false;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (subscription) {
    await api.post('/notifications/push/unsubscribe', { endpoint: subscription.endpoint }).catch(() => {});
    await subscription.unsubscribe().catch(() => {});
  }
  return true;
}

export async function pushState() {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted') return 'off';
  try {
    const registration = await navigator.serviceWorker.ready;
    return (await registration.pushManager.getSubscription()) ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

export async function showLocalNotification({ title, body, url, tag }) {
  if (!pushSupported() || Notification.permission !== 'granted') return false;
  try {
    const registration = await navigator.serviceWorker.ready;
    if (registration.active) {
      registration.active.postMessage({ type: 'show-notification', title, body, url, tag });
      return true;
    }
  } catch {
    // fall through to direct Notification API
  }
  try {
    const n = new Notification(title || 'SMS Portal', {
      body: body || '',
      icon: '/icon_logo.png',
      badge: '/icon_logo.png',
      tag: tag || `sms-${Date.now()}`,
      renotify: true,
      requireInteraction: true,
    });
    n.onclick = () => {
      window.focus();
      if (url) window.location.assign(url);
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

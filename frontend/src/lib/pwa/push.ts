/** Browser side of push notifications: permission, subscription on this device. */

import { pushApi } from '@/lib/api/push';

export function isPushSupported(): boolean {
  return typeof window !== 'undefined' &&
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;
}

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = (value + '='.repeat((4 - (value.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration('/');
  return registration ? registration.pushManager.getSubscription() : null;
}

/** True when this device is subscribed; also re-sends it to the server (the device may have changed account). */
export async function syncExistingSubscription(): Promise<boolean> {
  if (!isPushSupported() || Notification.permission !== 'granted') return false;
  const subscription = await currentSubscription();
  if (!subscription) return false;
  await pushApi.subscribe(subscription.toJSON());
  return true;
}

/** The active service worker, or an error after a few seconds (e.g. it failed to register). */
function readyRegistration(timeoutMs = 10000): Promise<ServiceWorkerRegistration> {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('Service worker unavailable')), timeoutMs)),
  ]);
}

/** Asks for permission and subscribes this device. Returns the resulting permission. */
export async function enablePush(publicKey: string): Promise<NotificationPermission> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission;

  const registration = await readyRegistration();
  const applicationServerKey = base64UrlToBytes(publicKey);
  let subscription: PushSubscription;
  try {
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  } catch (error) {
    // A subscription made with older server keys blocks a new one: drop it and retry once.
    const stale = await registration.pushManager.getSubscription();
    if (!stale) throw error;
    await stale.unsubscribe();
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  }
  await pushApi.subscribe(subscription.toJSON());
  return permission;
}

export async function disablePush(): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) return;
  await pushApi.unsubscribe(subscription.endpoint).catch(() => undefined);
  await subscription.unsubscribe();
}

/**
 * On sign-out: stop this device's notifications without calling the server (the session is ending).
 * The push service then rejects the old address and the server deletes it on the next send.
 */
export function forgetPushOnThisDevice(): void {
  if (!isPushSupported()) return;
  void currentSubscription()
    .then(subscription => subscription?.unsubscribe())
    .catch(() => undefined);
}

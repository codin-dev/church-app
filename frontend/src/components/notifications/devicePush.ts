import { pushApi } from '@/lib/api/push';
import { enablePush, isPushSupported, syncExistingSubscription } from '@/lib/pwa/push';

export type DevicePushResult = 'on' | 'denied' | 'unavailable';

/** After the person chose phone notifications: also switch them on for this device, when the browser allows it. */
export async function turnOnPushForThisDevice(): Promise<DevicePushResult> {
  if (!isPushSupported()) return 'unavailable';
  if (Notification.permission === 'denied') return 'denied';
  try {
    if (await syncExistingSubscription()) return 'on';
    const publicKey = (await pushApi.getPublicKey()).data?.publicKey;
    if (!publicKey) return 'unavailable';
    const permission = await enablePush(publicKey);
    return permission === 'granted' ? 'on' : permission === 'denied' ? 'denied' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export const DEVICE_PUSH_DENIED_HINT =
  'Notificările sunt blocate pe acest dispozitiv. Le puteți permite din setările browserului sau ale telefonului.';

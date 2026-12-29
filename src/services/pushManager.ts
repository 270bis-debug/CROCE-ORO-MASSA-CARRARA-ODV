// Gestore Registrazione Service Worker e Sottoscrizione Notifiche Push
// Garantisce che il telefono riceva gli allarmi anche a schermo spento / app in background

import { realtime } from './realtime';
import { savePushSubscriptionFirestore } from './firebase';
import { authFetch } from '../utils/apiAuthFetch';
import { isDemoModeActive } from './demoMode';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/\-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isRunningInEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

let currentPushEndpoint: string = '';

export function getCurrentPushEndpoint(): string {
  if (currentPushEndpoint) return currentPushEndpoint;
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('CROCE_ORO_PUSH_ENDPOINT') || '';
      if (saved) {
        currentPushEndpoint = saved;
        return saved;
      }
    } catch {}
  }
  return '';
}

function saveCurrentPushEndpoint(endpoint: string) {
  currentPushEndpoint = endpoint || '';
  if (typeof window !== 'undefined') {
    try {
      if (endpoint) {
        localStorage.setItem('CROCE_ORO_PUSH_ENDPOINT', endpoint);
      } else {
        localStorage.removeItem('CROCE_ORO_PUSH_ENDPOINT');
      }
    } catch {}
  }
}

function uint8ArraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export async function getPushSubscriptionStatus(): Promise<{
  supported: boolean;
  permission: NotificationPermission;
  subscribed: boolean;
  inIframe: boolean;
  endpoint?: string;
}> {
  const inIframe = isRunningInEmbeddedIframe();
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('Notification' in window)) {
    return { supported: false, permission: 'denied', subscribed: false, inIframe };
  }
  const permission = Notification.permission;
  if (permission !== 'granted' || !('PushManager' in window)) {
    return { supported: 'PushManager' in window, permission, subscribed: false, inIframe };
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub?.endpoint) {
      saveCurrentPushEndpoint(sub.endpoint);
    }
    return { supported: true, permission, subscribed: Boolean(sub), inIframe, endpoint: sub?.endpoint };
  } catch {
    return { supported: true, permission, subscribed: false, inIframe };
  }
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
}

export function isStandalonePwaMode(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as any)?.standalone === true
  );
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number = 4500): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      ...init,
      signal: controller ? controller.signal : undefined,
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function attivaServiceWorkerEPush(
  ruolo: 'volontario' | 'admin' | 'centrale',
  volontarioId?: string,
  volontarioNome?: string,
  options?: { silentOnly?: boolean }
): Promise<{
  supported: boolean;
  permission: NotificationPermission;
  subscribed: boolean;
  inIframe?: boolean;
  endpoint?: string;
  reason?: string;
  errorDetail?: string;
}> {
  const inIframe = isRunningInEmbeddedIframe();
  if (isDemoModeActive()) {
    return { supported: false, permission: 'default', subscribed: false, inIframe, reason: 'demo_mode' };
  }
  if (typeof window === 'undefined') {
    return { supported: false, permission: 'denied', subscribed: false, inIframe };
  }

  if (volontarioId) {
    try { localStorage.setItem('CROCE_ORO_SUBSCRIBED_VOL_ID', volontarioId); } catch {}
  }
  if (volontarioNome) {
    try { localStorage.setItem('CROCE_ORO_SUBSCRIBED_VOL_NOME', volontarioNome); } catch {}
  }
  const effectiveVolId = volontarioId || (typeof window !== 'undefined' ? localStorage.getItem('CROCE_ORO_SUBSCRIBED_VOL_ID') || undefined : undefined);
  const effectiveVolNome = volontarioNome || (typeof window !== 'undefined' ? localStorage.getItem('CROCE_ORO_SUBSCRIBED_VOL_NOME') || undefined : undefined);

  // Su iPhone/iPad Apple, Web Push richiede obbligatoriamente l'apertura dall'icona su Schermata Home (PWA Standalone)
  if (isIosDevice() && !isStandalonePwaMode() && (!('Notification' in window) || !('PushManager' in window))) {
    return {
      supported: false,
      permission: 'default',
      subscribed: false,
      inIframe,
      reason: 'ios_requires_home_screen',
    };
  }

  // 1. Verifica supporto Service Worker e Notifiche
  if (!('serviceWorker' in navigator) || !('Notification' in window)) {
    console.warn('[Push] Service Worker o Notifiche non supportate su questo browser.');
    return { supported: false, permission: 'denied', subscribed: false, inIframe, reason: 'not_supported' };
  }

  // 2. Richiesta autorizzazione Notifiche se non già garantita (salta prompt se silentOnly)
  let permission = Notification.permission;
  if (permission !== 'granted' && !options?.silentOnly) {
    try {
      permission = await Notification.requestPermission();
    } catch (e) {
      console.error('[Push] Errore richiesta permesso notifiche:', e);
    }
  }

  if (permission !== 'granted') {
    return {
      supported: true,
      permission,
      subscribed: false,
      inIframe,
      reason: inIframe ? 'blocked_in_iframe' : 'permission_denied'
    };
  }

  if (!('PushManager' in window)) {
    return {
      supported: true,
      permission,
      subscribed: false,
      inIframe,
      reason: isIosDevice() && !isStandalonePwaMode() ? 'ios_requires_home_screen' : 'no_push_manager',
    };
  }

  try {
    // 3. Registra il Service Worker /sw.js
    const registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none'
    });
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<void>((resolve) => setTimeout(resolve, 4000)),
    ]);

    // 4. Recupera la chiave pubblica VAPID prioritariamente dal proprio origin con timeout mobile-friendly (9s + 1 retry)
    const sameOriginBase = typeof window !== 'undefined' ? window.location.origin.replace(/\/$/, '') : '';
    const pushBackendBase = realtime.getPushBackendBaseUrl().replace(/\/$/, '');
    const candidateBases = Array.from(
      new Set([sameOriginBase, pushBackendBase].filter(Boolean))
    );

    let vapidKey = '';
    let activePushBase = sameOriginBase;
    let lastVapidReason: 'vapid_not_configured' | 'vapid_server_error' | 'no_vapid_key' = 'no_vapid_key';
    let lastVapidErrorDetail = '';

    for (const base of candidateBases) {
      let attemptOk = false;
      for (let attempt = 0; attempt < 2 && !attemptOk; attempt++) {
        try {
          const res = await fetchWithTimeout(`${base}/api/vapid-public-key`, { cache: 'no-store' }, 9000);
          const isJson = Boolean(res.headers.get('content-type')?.includes('application/json'));
          const json = isJson ? await res.json().catch(() => null) : null;
          if (res.ok && json && typeof json.publicKey === 'string' && json.publicKey.length > 20) {
            vapidKey = json.publicKey;
            activePushBase = base;
            attemptOk = true;
            break;
          }
          if (res.status === 503 || json?.code === 'VAPID_NOT_CONFIGURED') {
            lastVapidReason = 'vapid_not_configured';
            lastVapidErrorDetail = typeof json?.error === 'string' ? json.error : '';
            attemptOk = true; // 503 configurazione mancante: inutile ritentare subito sullo stesso host
            break;
          }
          if (res.status >= 500) {
            lastVapidReason = 'vapid_server_error';
            lastVapidErrorDetail = typeof json?.error === 'string' ? json.error : `Errore server (${res.status})`;
          }
        } catch {
          // Ritenta una volta su timeout/rete mobile 4G/5G
        }
      }
      if (vapidKey) break;
    }

    if (!vapidKey) {
      return {
        supported: true,
        permission,
        subscribed: false,
        inIframe,
        reason: lastVapidReason,
        errorDetail: lastVapidErrorDetail || undefined,
      };
    }

    // 5. Verifica o crea la sottoscrizione Push (controllando che la chiave VAPID coincida!)
    const convertedVapidKey = urlBase64ToUint8Array(vapidKey);
    let subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      try {
        const existingKeyBuf = subscription.options?.applicationServerKey;
        if (existingKeyBuf) {
          const existingBytes = new Uint8Array(existingKeyBuf);
          if (!uint8ArraysEqual(existingBytes, convertedVapidKey)) {
            await subscription.unsubscribe().catch(() => {});
            subscription = null;
          }
        }
      } catch {}
    }
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: convertedVapidKey as unknown as BufferSource
      });
    }

    // 6. Registra la sottoscrizione sia su Cloud Firestore (cross-device globale) sia sul backend same-origin
    if (subscription) {
      saveCurrentPushEndpoint(subscription.endpoint);
      const subJson = subscription.toJSON();
      const subBody = JSON.stringify({
        role: ruolo,
        volontarioId: effectiveVolId,
        volontarioNome: effectiveVolNome,
        subscription: subJson
      });

      let registeredOk = false;

      // 6a. Persistenza Firestore globale (funziona su www.croceoro.org, Vercel, Cloud Run, 4G/5G/Wi-Fi)
      if (subJson?.endpoint && subJson?.keys?.p256dh && subJson?.keys?.auth) {
        const savedCloud = await savePushSubscriptionFirestore({
          role: ruolo,
          volontarioId: effectiveVolId,
          endpoint: subJson.endpoint,
          p256dh: subJson.keys.p256dh,
          authKey: subJson.keys.auth,
        }).catch(() => false);
        if (savedCloud) registeredOk = true;
      }

      // 6b. Registrazione same-origin Express / Vercel
      const registerTargets = Array.from(
        new Set([activePushBase, sameOriginBase].filter((x) => typeof x === 'string' && x.length > 0))
      );
      for (const base of registerTargets) {
        try {
          const cleanBase = base.replace(/\/$/, '');
          const resp = await fetchWithTimeout(`${cleanBase}/api/push-subscribe`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: subBody,
            cache: 'no-store'
          }, 4500);
          if (resp.ok) registeredOk = true;
        } catch {}
      }

      console.log(`[Push] Sottoscrizione Push registrata (${registeredOk ? 'OK' : 'WARN'}) per ruolo: ${ruolo}${effectiveVolId ? ` (volId: ${effectiveVolId})` : ''}`);
      return {
        supported: true,
        permission,
        subscribed: registeredOk,
        inIframe,
        endpoint: subscription.endpoint,
        reason: registeredOk ? undefined : 'cloud_save_failed',
      };
    }
  } catch (err) {
    console.error('[Push] Errore durante registrazione push:', err);
  }

  return { supported: true, permission, subscribed: false, inIframe, reason: 'subscribe_error' };
}

export async function inviaTestPushRadioLocale(): Promise<{ ok: boolean; error?: string }> {
  let subscriptionJson: any = null;
  let endpoint = getCurrentPushEndpoint();
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        subscriptionJson = sub.toJSON();
        endpoint = sub.endpoint || endpoint;
        if (endpoint) saveCurrentPushEndpoint(endpoint);
      }
    }
  } catch {}
  if (!endpoint && !subscriptionJson?.endpoint) {
    return { ok: false, error: 'Sottoscrizione Push non ancora registrata su questo dispositivo. Premi prima "Attiva Ora".' };
  }
  const sameOriginBase = typeof window !== 'undefined' ? window.location.origin.replace(/\/$/, '') : '';
  const pushBase = sameOriginBase || realtime.getPushBackendBaseUrl().replace(/\/$/, '');
  try {
    const res = await authFetch(`${pushBase}/api/push-test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint, subscription: subscriptionJson }),
      cache: 'no-store',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.success) {
      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          error:
            json?.error ||
            'Sessione non autenticata per il test Push. Collega l’account Google in Centrale o accedi con PIN operatore/volontario.',
        };
      }
      return { ok: false, error: json?.error || `Errore server Push (${res.status})` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Impossibile contattare il server Push.' };
  }
}

// Mostra una notifica nativa di sistema immediata
export function mostraNotificaNativa(titolo: string, opzioni?: any) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    try {
      // Se c'è un service worker attivo, usa showNotification (funziona anche in background)
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.ready.then((reg) => {
          reg.showNotification(titolo, {
            icon: '/icon-192-v2.png',
            badge: '/icon-192-v2.png',
            vibrate: [600, 200, 600, 200, 1000],
            requireInteraction: true,
            ...opzioni
          } as any);
        });
      } else {
        new Notification(titolo, {
          icon: '/icon-192-v2.png',
          ...opzioni
        } as any);
      }
    } catch (e) {
      console.warn('[Notifica] Errore display notifica:', e);
    }
  }
}

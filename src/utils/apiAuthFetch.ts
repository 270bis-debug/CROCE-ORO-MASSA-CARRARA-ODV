// Automatic authenticated headers for same-origin /api/* calls
// Attaches either Firebase Auth ID Token (Bearer) OR PIN-verified Volunteer headers
// (X-Croce-Oro-Vol-Id + X-Croce-Oro-Pin-Hash) so serverless email & Web Push routes
// authenticate both Centrale/Admin operators and PIN-only volunteer smartphones.

import { auth, getCachedVolunteerPinHashes, resolveVolunteerPinHashesWithRosterFallback } from '../services/firebase';
import { isDemoModeActive } from '../services/demoMode';
import { buildPinResetHash } from './hashReset';
import {
  TELEFONI_SERVIZIO_SESSION_KEY,
  isTelefonoServizioId,
  buildPinHashTelefonoServizio,
} from './telefoniServizioStore';

let interceptorInstalled = false;
let activePinSyncToken: string | null = null;

export function setApiAuthPinSyncToken(token: string | null): void {
  activePinSyncToken = typeof token === 'string' && token.startsWith('pinsync.') ? token.trim() : null;
}

interface StoredPinIdentity {
  volId: string;
  inlinePin?: string;
}

function readActiveAdminPinFromStorage(): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const rawCentrale = localStorage.getItem('CROCE_ORO_UTENTE_CENTRALE');
    if (rawCentrale) {
      const parsed = JSON.parse(rawCentrale);
      const id = String(parsed?.id || '').trim();
      const pin = typeof parsed?.pin === 'string' ? parsed.pin.trim() : '';
      const isRootAdmin = id === 'vol-admin' || id === 'admin-centrale-root' || (!id && Boolean(parsed?.isAdmin));
      if (isRootAdmin && pin.length >= 4 && pin.length <= 16) {
        return pin;
      }
    }
  } catch {}
  return null;
}

function readActivePinIdentityFromStorage(): StoredPinIdentity | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    // 1. Active service phone session
    const rawPhone = localStorage.getItem(TELEFONI_SERVIZIO_SESSION_KEY);
    if (rawPhone) {
      const parsed = JSON.parse(rawPhone);
      const telId = String(parsed?.telefonoId || '').trim();
      if (parsed?.attivo && isTelefonoServizioId(telId)) {
        return { volId: telId };
      }
    }
  } catch {}
  try {
    // 2. Active Centrale operator profile (PIN-authenticated operator registered in volunteer roster)
    const rawCentrale = localStorage.getItem('CROCE_ORO_UTENTE_CENTRALE');
    if (rawCentrale) {
      const parsed = JSON.parse(rawCentrale);
      const id = String(parsed?.id || '').trim();
      const pin = typeof parsed?.pin === 'string' && /^\d{4}$/.test(parsed.pin.trim()) ? parsed.pin.trim() : undefined;
      if (id && id !== 'vol-admin' && id !== 'admin-centrale-root') {
        return { volId: id, inlinePin: pin };
      }
    }
  } catch {}
  try {
    // 3. Active volunteer profile stored by App.tsx
    const rawActive = localStorage.getItem('CROCE_ORO_VOLONTARIO_LOGGATO');
    if (rawActive) {
      const parsed = JSON.parse(rawActive);
      const id = String(parsed?.id || '').trim();
      const pin = typeof parsed?.pin === 'string' && /^\d{4}$/.test(parsed.pin.trim()) ? parsed.pin.trim() : undefined;
      if (id && id !== 'vol-admin' && id !== 'admin-centrale-root') {
        return { volId: id, inlinePin: pin };
      }
    }
  } catch {}
  try {
    // 3b. Active volunteer shift session stored by App.tsx
    const rawTurno = localStorage.getItem('CROCE_ORO_SESSIONE_TURNO');
    if (rawTurno) {
      const parsed = JSON.parse(rawTurno);
      const id = String(parsed?.volontarioId || '').trim();
      if (parsed?.attivo === true && id && id !== 'vol-admin' && id !== 'admin-centrale-root') {
        return { volId: id };
      }
    }
  } catch {}
  try {
    const rawSub = String(localStorage.getItem('CROCE_ORO_SUBSCRIBED_VOL_ID') || '').trim();
    if (rawSub && rawSub !== 'vol-admin' && rawSub !== 'admin-centrale-root') {
      return { volId: rawSub };
    }
  } catch {}
  return null;
}

async function waitForAuthStateReady(timeoutMs: number = 900): Promise<void> {
  try {
    if (typeof (auth as any)?.authStateReady === 'function') {
      await Promise.race([
        (auth as any).authStateReady(),
        new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
      ]);
    }
  } catch {}
}

export async function getApiAuthHeaders(forceRefreshToken: boolean = false): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (isDemoModeActive()) return headers;

  // 1. Firebase Auth ID Token (for Google-signed Admin / Centrale Operator terminals)
  try {
    if (!auth.currentUser) {
      await waitForAuthStateReady(900);
    }
    const user = auth.currentUser;
    if (user && !user.isAnonymous) {
      const token = await user.getIdToken(forceRefreshToken);
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
        return headers;
      }
    }
  } catch {}

  // 2. PIN Sync server-signed Bearer Session Token (held in memory by realtime)
  if (activePinSyncToken) {
    headers['Authorization'] = `Bearer ${activePinSyncToken}`;
    return headers;
  }

  // 3. Amministratore Centrale (vol-admin / admin-centrale-root) PIN hash
  try {
    const adminPin = readActiveAdminPinFromStorage();
    if (adminPin) {
      const adminHash = buildPinResetHash('vol-admin', adminPin);
      if (adminHash) {
        headers['X-Croce-Oro-Admin-Pin-Hash'] = adminHash;
        return headers;
      }
    }
  } catch {}

  // 4. PIN-verified Centrale Operator, Volunteer, or Service Phone credentials
  try {
    const ident = readActivePinIdentityFromStorage();
    if (ident?.volId) {
      if (isTelefonoServizioId(ident.volId)) {
        headers['X-Croce-Oro-Vol-Id'] = ident.volId;
        headers['X-Croce-Oro-Pin-Hash'] = buildPinHashTelefonoServizio(ident.volId);
        return headers;
      }
      let hashes = getCachedVolunteerPinHashes(ident.volId);
      if (hashes.length === 0 && ident.inlinePin) {
        const inlineHash = buildPinResetHash(ident.volId, ident.inlinePin);
        if (inlineHash) hashes = [inlineHash];
      }
      if (hashes.length === 0) {
        hashes = await resolveVolunteerPinHashesWithRosterFallback(ident.volId);
      }
      if (hashes.length > 0) {
        headers['X-Croce-Oro-Vol-Id'] = ident.volId;
        headers['X-Croce-Oro-Pin-Hash'] = hashes[0];
      }
    }
  } catch {}

  return headers;
}

function isProtectedSameOriginApiRequest(input: RequestInfo | URL): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    if (!rawUrl) return false;
    const parsed = new URL(rawUrl, window.location.origin);
    if (parsed.origin !== window.location.origin) return false;
    return parsed.pathname.startsWith('/api/');
  } catch {
    return false;
  }
}

async function performAuthenticatedFetch(
  baseFetch: typeof window.fetch,
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const existingHeaders = new Headers(
    init?.headers ?? (input instanceof Request ? input.headers : undefined)
  );
  const alreadyHasAuth =
    existingHeaders.has('Authorization') ||
    existingHeaders.has('X-Croce-Oro-Admin-Pin-Hash') ||
    (existingHeaders.has('X-Croce-Oro-Vol-Id') && existingHeaders.has('X-Croce-Oro-Pin-Hash'));

  if (!alreadyHasAuth) {
    const authHeaders = await getApiAuthHeaders(false);
    for (const [k, v] of Object.entries(authHeaders)) {
      if (v && !existingHeaders.has(k)) {
        existingHeaders.set(k, v);
      }
    }
  }

  const response = await baseFetch(input, {
    ...(init || {}),
    headers: existingHeaders,
  });

  // Se il token Firebase era scaduto (es. PC risvegliato dallo standby), rigenera una sola volta
  if (response.status === 401 && !alreadyHasAuth && auth.currentUser && !auth.currentUser.isAnonymous) {
    try {
      const refreshedHeaders = await getApiAuthHeaders(true);
      if (refreshedHeaders['Authorization']) {
        const retryHeaders = new Headers(
          init?.headers ?? (input instanceof Request ? input.headers : undefined)
        );
        retryHeaders.set('Authorization', refreshedHeaders['Authorization']);
        return baseFetch(input, {
          ...(init || {}),
          headers: retryHeaders,
        });
      }
    } catch {}
  }

  return response;
}

export async function authFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const nativeFetch = window.fetch.bind(window);
  if (isDemoModeActive() || !isProtectedSameOriginApiRequest(input)) {
    return nativeFetch(input, init);
  }
  try {
    return await performAuthenticatedFetch(nativeFetch, input, init);
  } catch {
    return nativeFetch(input, init);
  }
}

export function installApiAuthFetchInterceptor(): void {
  if (isDemoModeActive() || typeof window === 'undefined' || interceptorInstalled || typeof window.fetch !== 'function') {
    return;
  }
  interceptorInstalled = true;

  const originalFetch = window.fetch.bind(window);

  const wrappedFetch: typeof window.fetch = async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    if (!isProtectedSameOriginApiRequest(input)) {
      return originalFetch(input, init);
    }

    try {
      return await performAuthenticatedFetch(originalFetch, input, init);
    } catch {
      return originalFetch(input, init);
    }
  };

  try {
    const desc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (desc && !desc.writable) {
      if (desc.configurable) {
        Object.defineProperty(window, 'fetch', {
          value: wrappedFetch,
          configurable: true,
          writable: true,
          enumerable: desc.enumerable ?? true,
        });
      }
      // Se window.fetch è non-writable e non-configurable (es. sandbox WebView), non bloccare mai l'avvio
      return;
    }
    window.fetch = wrappedFetch;
  } catch {
    try {
      Object.defineProperty(window, 'fetch', {
        value: wrappedFetch,
        configurable: true,
        writable: true,
      });
    } catch {
      // Fallback silenzioso: non interrompere mai il boot dell'app
    }
  }
}

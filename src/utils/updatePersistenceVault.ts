/**
 * Vault di Persistenza Automatica Anti-Perdita Dati tra Aggiornamenti App e Protezione Sessione Permanente.
 *
 * Protegge automaticamente TUTTI i dati inseriti dall'utente (archivi, anagrafiche,
 * turni, mezzi, indirizzi, contabilità, impostazioni, sessione di accesso attiva, ecc.) in un database IndexedDB
 * separato da CacheStorage / Service Worker e dalle variabili temporanee di sessione:
 * - Prima di ogni aggiornamento PWA crea uno snapshot immutabile `pre_update_<version>` + `latest`.
 * - Mantiene uno snapshot dedicato `active_session_lock` per la sessione account attiva:
 *   l'app NON si disconnette MAI da sola (neanche dopo aggiornamenti, standby prolungati o pulizia parziale di localStorage);
 *   la sessione viene rimossa ESCLUSIVAMENTE quando l'utente clicca esplicitamente sul pulsante "Esci".
 * - Ad ogni avvio (PRIMA del mount di React in `main.tsx`) controlla se eventuali chiavi
 *   di `localStorage` mancano o risultano azzerate e le ripristina automaticamente e silenziosamente.
 * - Mantiene sincronizzato continuamente il vault su IndexedDB a ogni modifica.
 */

import { isDemoModeActive } from '../services/demoMode';

const VAULT_DB_NAME = 'CROCE_ORO_PERSISTENCE_VAULT_DB';
const VAULT_DB_VERSION = 1;
const VAULT_STORE_NAME = 'snapshots';
const VERSION_TRACKER_KEY = 'CROCE_ORO_LAST_RUNNING_VERSION';
const SESSION_LOCK_SNAPSHOT_ID = 'active_session_lock';
export const EXPLICIT_LOGOUT_KEY = 'CROCE_ORO_EXPLICIT_LOGOUT';

// Chiavi che compongono la sessione autenticata dell'account su questo dispositivo
export const SESSION_STORAGE_KEYS = [
  'CROCE_ORO_PROFILO_SCELTO',
  'CROCE_ORO_SESSIONE_TURNO',
  'CROCE_ORO_UTENTE_CENTRALE',
  'CROCE_ORO_ADMIN_SECTION',
  'CROCE_ORO_VOLONTARIO_LOGGATO',
  'CROCE_ORO_VOL_PIN_HASH_CACHE_V1',
  'CROCE_ORO_SUBSCRIBED_VOL_ID',
  'CROCE_ORO_SUBSCRIBED_VOL_NOME',
  'CROCE_ORO_SESSIONE_TELEFONO_SERVIZIO_V1',
] as const;

const SESSION_STORAGE_KEY_SET = new Set<string>(SESSION_STORAGE_KEYS);

const CRITICAL_MISSION_STORAGE_KEYS = new Set<string>([
  'CROCE_ORO_MISSIONE_ATTIVA',
  'CROCE_ORO_TEMPI_OPERATIVI',
  'CROCE_ORO_TEMPI',
  'CROCE_ORO_AUTONOMO_PENDING_SYNC',
  'CROCE_ORO_KM_INIZIO',
  'CROCE_ORO_KM_FINE',
  'CROCE_ORO_LETTURA_CONFERMATA',
  'CROCE_ORO_DATI_DESTINAZIONE',
]);

// Chiavi di sessione da rimuovere ESCLUSIVAMENTE su click esplicito "Esci"
const CLEARABLE_LOGOUT_KEYS = [
  'CROCE_ORO_PROFILO_SCELTO',
  'CROCE_ORO_UTENTE_CENTRALE',
  'CROCE_ORO_VOLONTARIO_LOGGATO',
  'CROCE_ORO_SESSIONE_TELEFONO_SERVIZIO_V1',
] as const;

// Prefissi protetti: tutti i dati applicativi dell'associazione
const PROTECTED_PREFIXES = ['CROCE_ORO_', 'croceoro_'];

// Chiavi effimere/di controllo reload da NON congelare nel vault
const EXCLUDED_KEYS = new Set<string>([
  'CROCE_ORO_PWA_LAST_RELOAD_TIME',
  'CROCE_ORO_PWA_LAST_RELOAD_VERSION',
  'CROCE_ORO_PWA_LAST_APPLIED_BUILD',
  VERSION_TRACKER_KEY,
  EXPLICIT_LOGOUT_KEY,
]);

export interface PersistenceVaultSnapshot {
  id: string;
  appVersion: string;
  savedAt: number;
  reason: string;
  entries: Record<string, string>;
  keyCount: number;
}

export interface VaultBootstrapResult {
  restoredKeys: number;
  upgradedFromVersion: string | null;
  currentVersion: string;
}

let vaultStarted = false;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let sessionDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let lastSavedHash = '';
const explicitlyRemovedMissionKeys = new Set<string>();

function isProtectedStorageKey(key: string): boolean {
  if (!key || EXCLUDED_KEYS.has(key)) return false;
  if (key.startsWith('CROCE_ORO_LAST_SEEN_RELEASE_')) return false;
  return PROTECTED_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function isEffectivelyEmptyValue(raw: string | null | undefined): boolean {
  if (raw == null) return true;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return true;
  if (trimmed === '[]' || trimmed === '{}') return true;
  return false;
}

function isActiveVolunteerSessionJson(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw);
    return Boolean(parsed && parsed.attivo === true && (parsed.volontarioId || parsed.volontarioNome));
  } catch {
    return false;
  }
}

function isActiveAdminSessionJson(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw);
    return Boolean(parsed && (parsed.nome || parsed.id || parsed.pin));
  } catch {
    return false;
  }
}

function isActiveServicePhoneSessionJson(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw);
    return Boolean(parsed && parsed.attivo === true && parsed.telefonoId);
  } catch {
    return false;
  }
}

export function isExplicitlyLoggedOut(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return window.localStorage.getItem(EXPLICIT_LOGOUT_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Risolve e ripara automaticamente il profilo attivo all'avvio dell'app.
 * Se l'utente NON ha cliccato esplicitamente "Esci" ma `CROCE_ORO_PROFILO_SCELTO` risulta mancante,
 * ricostruisce automaticamente 'volontario' o 'admin' dalla sessione salvata.
 */
export function resolveStoredActiveProfile(): 'volontario' | 'admin' | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    if (window.localStorage.getItem(EXPLICIT_LOGOUT_KEY) === '1') {
      return null;
    }
    const saved = window.localStorage.getItem('CROCE_ORO_PROFILO_SCELTO');
    if (saved === 'volontario' || saved === 'admin') {
      return saved;
    }
    // Auto-riparazione se CROCE_ORO_PROFILO_SCELTO manca ma la sessione account è ancora valida
    if (
      isActiveVolunteerSessionJson(window.localStorage.getItem('CROCE_ORO_SESSIONE_TURNO')) ||
      isActiveServicePhoneSessionJson(window.localStorage.getItem('CROCE_ORO_SESSIONE_TELEFONO_SERVIZIO_V1'))
    ) {
      window.localStorage.setItem('CROCE_ORO_PROFILO_SCELTO', 'volontario');
      return 'volontario';
    }
    if (isActiveAdminSessionJson(window.localStorage.getItem('CROCE_ORO_UTENTE_CENTRALE'))) {
      window.localStorage.setItem('CROCE_ORO_PROFILO_SCELTO', 'admin');
      return 'admin';
    }
  } catch {
    // ignore storage access issues
  }
  return null;
}

function requestPersistentBrowserStorage(): void {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
      navigator.storage.persist().catch(() => {});
    }
  } catch {
    // ignore
  }
}

function quickHashEntries(entries: Record<string, string>): string {
  const keys = Object.keys(entries).sort();
  let h = 2166136261;
  for (const k of keys) {
    const v = entries[k] || '';
    for (let i = 0; i < k.length; i++) {
      h ^= k.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= v.length;
    h = Math.imul(h, 16777619);
    const step = Math.max(1, Math.floor(v.length / 32));
    for (let i = 0; i < v.length; i += step) {
      h ^= v.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
  }
  return `${keys.length}:${(h >>> 0).toString(16)}`;
}

export function collectProtectedLocalStorageEntries(): Record<string, string> {
  const entries: Record<string, string> = {};
  if (typeof window === 'undefined' || !window.localStorage) return entries;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || !isProtectedStorageKey(k)) continue;
      const val = window.localStorage.getItem(k);
      if (val !== null) {
        entries[k] = val;
      }
    }
  } catch {
    // ignore storage access issues
  }
  return entries;
}

function collectSessionStorageEntries(): Record<string, string> {
  const entries: Record<string, string> = {};
  if (typeof window === 'undefined' || !window.localStorage) return entries;
  try {
    for (const k of SESSION_STORAGE_KEYS) {
      const val = window.localStorage.getItem(k);
      if (val !== null) {
        entries[k] = val;
      }
    }
  } catch {
    // ignore
  }
  return entries;
}

function hasAnyActiveSessionInEntries(entries: Record<string, string> | null | undefined): boolean {
  if (!entries) return false;
  return (
    entries['CROCE_ORO_PROFILO_SCELTO'] === 'volontario' ||
    entries['CROCE_ORO_PROFILO_SCELTO'] === 'admin' ||
    isActiveVolunteerSessionJson(entries['CROCE_ORO_SESSIONE_TURNO']) ||
    isActiveAdminSessionJson(entries['CROCE_ORO_UTENTE_CENTRALE']) ||
    isActiveServicePhoneSessionJson(entries['CROCE_ORO_SESSIONE_TELEFONO_SERVIZIO_V1'])
  );
}

export function restoreProtectedLocalStorageEntries(
  entries: Record<string, string>,
  overwriteExisting = false,
  skipSessionKeys = false
): number {
  if (typeof window === 'undefined' || !window.localStorage || !entries) return 0;
  let restored = 0;
  for (const [k, v] of Object.entries(entries)) {
    if (!isProtectedStorageKey(k) || typeof v !== 'string') continue;
    if (skipSessionKeys && SESSION_STORAGE_KEY_SET.has(k)) continue;
    try {
      const existing = window.localStorage.getItem(k);
      const shouldRestore =
        overwriteExisting ||
        existing === null ||
        (isEffectivelyEmptyValue(existing) && !isEffectivelyEmptyValue(v));
      if (shouldRestore) {
        window.localStorage.setItem(k, v);
        restored++;
      }
    } catch {
      // ignore quota error on individual key
    }
  }
  return restored;
}

function restoreSessionEntriesFromSnapshot(entries: Record<string, string>): number {
  if (typeof window === 'undefined' || !window.localStorage || !entries) return 0;
  if (isExplicitlyLoggedOut()) return 0;
  let restored = 0;
  for (const k of SESSION_STORAGE_KEYS) {
    const v = entries[k];
    if (typeof v !== 'string' || isEffectivelyEmptyValue(v)) continue;
    try {
      const existing = window.localStorage.getItem(k);
      let shouldRestore =
        existing === null ||
        isEffectivelyEmptyValue(existing);
      // Protezione specifica per CROCE_ORO_SESSIONE_TURNO: se localStorage è stato azzerato a {attivo:false}
      // senza logout esplicito ma il vault ha una sessione attiva, ripristinala!
      if (
        k === 'CROCE_ORO_SESSIONE_TURNO' &&
        !isActiveVolunteerSessionJson(existing) &&
        isActiveVolunteerSessionJson(v)
      ) {
        shouldRestore = true;
      }
      if (shouldRestore) {
        window.localStorage.setItem(k, v);
        restored++;
      }
    } catch {
      // ignore
    }
  }
  // Auto-riparazione profilo scelto se mancante dopo il ripristino
  resolveStoredActiveProfile();
  return restored;
}

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(VAULT_DB_NAME, VAULT_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(VAULT_STORE_NAME)) {
          db.createObjectStore(VAULT_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readSnapshotFromDb(id: string): Promise<PersistenceVaultSnapshot | null> {
  const db = await openVaultDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(VAULT_STORE_NAME, 'readonly');
      const store = tx.objectStore(VAULT_STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        resolve((req.result as PersistenceVaultSnapshot) || null);
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {}
      };
    } catch {
      try {
        db.close();
      } catch {}
      resolve(null);
    }
  });
}

async function writeSnapshotToDb(snapshot: PersistenceVaultSnapshot): Promise<boolean> {
  const db = await openVaultDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(VAULT_STORE_NAME, 'readwrite');
      const store = tx.objectStore(VAULT_STORE_NAME);
      store.put(snapshot);
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {}
        resolve(true);
      };
      tx.onerror = () => {
        try {
          db.close();
        } catch {}
        resolve(false);
      };
    } catch {
      try {
        db.close();
      } catch {}
      resolve(false);
    }
  });
}

async function syncActiveSessionLockSnapshot(reason: string, appVersion: string): Promise<boolean> {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  if (isExplicitlyLoggedOut()) return false;
  const sessionEntries = collectSessionStorageEntries();
  if (!hasAnyActiveSessionInEntries(sessionEntries)) return false;

  const snapshot: PersistenceVaultSnapshot = {
    id: SESSION_LOCK_SNAPSHOT_ID,
    appVersion,
    savedAt: Date.now(),
    reason,
    entries: sessionEntries,
    keyCount: Object.keys(sessionEntries).length,
  };
  return writeSnapshotToDb(snapshot);
}

/**
 * Da chiamare su OGNI accesso esplicito di un account (Volontario, Operatore, Presidente, Amministratore, Passkey, Telefono di Servizio).
 * Rimuove il flag di logout esplicito, richiede storage persistente al browser e congela
 * immediatamente la sessione in IndexedDB (`active_session_lock` + `latest`) a latenza 0.
 */
export async function markExplicitLoginInPersistenceVault(appVersion: string): Promise<boolean> {
  if (isDemoModeActive()) return false;
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    window.localStorage.removeItem(EXPLICIT_LOGOUT_KEY);
  } catch {}
  requestPersistentBrowserStorage();
  const [lockOk, vaultOk] = await Promise.all([
    syncActiveSessionLockSnapshot('active_session', appVersion),
    saveLocalPersistenceVault('explicit_login', appVersion),
  ]);
  return lockOk || vaultOk;
}

/**
 * Da chiamare ESCLUSIVAMENTE quando l'utente clicca sul pulsante "Esci".
 * Rimuove le chiavi di sessione sia da `latest` che da `active_session_lock` in IndexedDB
 * e imposta il marker `CROCE_ORO_EXPLICIT_LOGOUT = '1'` così al riavvio non viene ripristinato il vecchio login.
 */
export async function clearSessionKeysFromPersistenceVault(appVersion: string): Promise<boolean> {
  if (isDemoModeActive()) return false;
  if (typeof window === 'undefined' || !window.localStorage) return false;
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  if (sessionDebounceTimer) {
    clearTimeout(sessionDebounceTimer);
    sessionDebounceTimer = null;
  }
  try {
    window.localStorage.setItem(EXPLICIT_LOGOUT_KEY, '1');
  } catch {}

  const now = Date.now();
  const lockCleared = await writeSnapshotToDb({
    id: SESSION_LOCK_SNAPSHOT_ID,
    appVersion,
    savedAt: now,
    reason: 'explicit_logout',
    entries: {},
    keyCount: 0,
  });

  const previousLatest = await readSnapshotFromDb('latest');
  if (previousLatest && previousLatest.entries) {
    const cleanedEntries: Record<string, string> = { ...previousLatest.entries };
    for (const k of CLEARABLE_LOGOUT_KEYS) {
      delete cleanedEntries[k];
    }
    cleanedEntries['CROCE_ORO_SESSIONE_TURNO'] = JSON.stringify({ attivo: false });
    await writeSnapshotToDb({
      ...previousLatest,
      appVersion,
      savedAt: now,
      reason: 'explicit_logout',
      entries: cleanedEntries,
      keyCount: Object.keys(cleanedEntries).length,
    });
    lastSavedHash = '';
  }

  return lockCleared;
}

/**
 * Salva in IndexedDB uno snapshot completo di tutti i dati locali.
 * Non distrugge mai dati non-vuoti già presenti nel vault se localStorage risulta momentaneamente vuoto.
 */
export async function saveLocalPersistenceVault(
  reason: string,
  appVersion: string,
  extraSnapshotId?: string
): Promise<boolean> {
  if (isDemoModeActive()) return false;
  const currentEntries = collectProtectedLocalStorageEntries();
  const currentKeyCount = Object.keys(currentEntries).length;
  if (currentKeyCount === 0) return false;

  const hasPendingMissionDeletions = Array.from(explicitlyRemovedMissionKeys).some((k) => !(k in currentEntries));
  const hash = `${quickHashEntries(currentEntries)}:${hasPendingMissionDeletions ? Array.from(explicitlyRemovedMissionKeys).sort().join(',') : ''}`;
  if (!extraSnapshotId && !hasPendingMissionDeletions && hash === lastSavedHash) {
    return true;
  }

  const explicitlyOut = isExplicitlyLoggedOut();

  // Fusione protettiva con l'ultimo snapshot: se una chiave era piena nel vault e oggi manca in localStorage
  // prima di una modifica esplicita, la preserviamo nello snapshot di sicurezza — MA rispettiamo le rimozioni esplicite delle chiavi missione.
  const previousLatest = await readSnapshotFromDb('latest');
  const mergedEntries: Record<string, string> = {
    ...(previousLatest?.entries || {}),
    ...currentEntries,
  };
  for (const k of Array.from(explicitlyRemovedMissionKeys)) {
    if (!(k in currentEntries)) {
      delete mergedEntries[k];
    }
  }

  if (explicitlyOut) {
    for (const k of CLEARABLE_LOGOUT_KEYS) {
      delete mergedEntries[k];
    }
    mergedEntries['CROCE_ORO_SESSIONE_TURNO'] = JSON.stringify({ attivo: false });
  }

  const now = Date.now();
  const latestSnapshot: PersistenceVaultSnapshot = {
    id: 'latest',
    appVersion,
    savedAt: now,
    reason,
    entries: mergedEntries,
    keyCount: Object.keys(mergedEntries).length,
  };

  const ok = await writeSnapshotToDb(latestSnapshot);
  if (ok) {
    lastSavedHash = hash;
    for (const k of Array.from(explicitlyRemovedMissionKeys)) {
      if (!(k in currentEntries)) {
        explicitlyRemovedMissionKeys.delete(k);
      }
    }
  }

  if (!explicitlyOut) {
    await syncActiveSessionLockSnapshot(reason, appVersion);
  }

  if (extraSnapshotId) {
    await writeSnapshotToDb({
      ...latestSnapshot,
      id: extraSnapshotId,
    });
  }

  return ok;
}

/**
 * Da eseguire in `main.tsx` PRIMA di `createRoot().render(<App />)`.
 * Ripristina istantaneamente dal Vault IndexedDB qualsiasi chiave `CROCE_ORO_*` mancante
 * o svuotata (incluse le chiavi di sessione se l'utente NON ha cliccato Esci),
 * con timeout di sicurezza (1200ms).
 */
export async function bootstrapPersistenceVaultBeforeRender(
  currentVersion: string
): Promise<VaultBootstrapResult> {
  const fallbackResult: VaultBootstrapResult = {
    restoredKeys: 0,
    upgradedFromVersion: null,
    currentVersion,
  };

  if (typeof window === 'undefined' || isDemoModeActive()) return fallbackResult;

  requestPersistentBrowserStorage();

  const runBootstrap = async (): Promise<VaultBootstrapResult> => {
    let prevVersion: string | null = null;
    try {
      prevVersion = window.localStorage.getItem(VERSION_TRACKER_KEY);
    } catch {}

    const [latest, sessionLock] = await Promise.all([
      readSnapshotFromDb('latest'),
      readSnapshotFromDb(SESSION_LOCK_SNAPSHOT_ID),
    ]);

    const currentLocalSession = collectSessionStorageEntries();
    const localHasActiveSession = hasAnyActiveSessionInEntries(currentLocalSession);
    const explicitlyLoggedOut =
      isExplicitlyLoggedOut() ||
      (sessionLock?.reason === 'explicit_logout' && !localHasActiveSession);

    let restoredKeys = 0;

    if (latest && latest.entries && Object.keys(latest.entries).length > 0) {
      restoredKeys += restoreProtectedLocalStorageEntries(latest.entries, false, explicitlyLoggedOut);
    }

    // Se l'utente NON ha cliccato esplicitamente "Esci", ripristina tassativamente la sessione salvata
    if (!explicitlyLoggedOut) {
      if (sessionLock && sessionLock.entries && hasAnyActiveSessionInEntries(sessionLock.entries)) {
        restoredKeys += restoreSessionEntriesFromSnapshot(sessionLock.entries);
      } else if (latest && latest.entries && hasAnyActiveSessionInEntries(latest.entries)) {
        restoredKeys += restoreSessionEntriesFromSnapshot(latest.entries);
      }
      resolveStoredActiveProfile();
    }

    if (restoredKeys > 0) {
      console.log(
        `[Persistence Vault] Ripristinate automaticamente ${restoredKeys} sezioni dati dal vault IndexedDB (v${latest?.appVersion || currentVersion} -> v${currentVersion}).`
      );
    }

    const upgradedFromVersion =
      prevVersion && prevVersion !== currentVersion
        ? prevVersion
        : latest && latest.appVersion && latest.appVersion !== currentVersion
        ? latest.appVersion
        : null;

    if (upgradedFromVersion) {
      (window as any).__CROCE_ORO_VERSION_UPGRADED__ = {
        from: upgradedFromVersion,
        to: currentVersion,
        restoredKeys,
        at: Date.now(),
      };
      // Crea un punto di ripristino immutabile per la versione precedente prima di proseguire
      await saveLocalPersistenceVault(
        `upgrade_${upgradedFromVersion}_to_${currentVersion}`,
        currentVersion,
        `pre_update_${upgradedFromVersion}`
      );
    } else {
      await saveLocalPersistenceVault('startup_sync', currentVersion);
    }

    try {
      window.localStorage.setItem(VERSION_TRACKER_KEY, currentVersion);
    } catch {}

    return {
      restoredKeys,
      upgradedFromVersion,
      currentVersion,
    };
  };

  try {
    return await Promise.race([
      runBootstrap(),
      new Promise<VaultBootstrapResult>((resolve) => setTimeout(() => resolve(fallbackResult), 1200)),
    ]);
  } catch {
    return fallbackResult;
  }
}

/**
 * Verifica in background (al risveglio dallo standby / cambio scheda) che la sessione in localStorage
 * non sia stata parzialmente evaporata dal browser e la ripristina silenziosamente se manca.
 */
export async function ensureActiveSessionIntegrityFromVault(): Promise<boolean> {
  if (isDemoModeActive()) return false;
  if (typeof window === 'undefined' || !window.localStorage) return false;
  if (isExplicitlyLoggedOut()) return false;
  const currentLocal = collectSessionStorageEntries();
  if (
    currentLocal['CROCE_ORO_PROFILO_SCELTO'] &&
    (isActiveVolunteerSessionJson(currentLocal['CROCE_ORO_SESSIONE_TURNO']) ||
      isActiveAdminSessionJson(currentLocal['CROCE_ORO_UTENTE_CENTRALE']) ||
      isActiveServicePhoneSessionJson(currentLocal['CROCE_ORO_SESSIONE_TELEFONO_SERVIZIO_V1']))
  ) {
    return false;
  }
  const sessionLock = await readSnapshotFromDb(SESSION_LOCK_SNAPSHOT_ID);
  if (sessionLock && sessionLock.reason !== 'explicit_logout' && hasAnyActiveSessionInEntries(sessionLock.entries)) {
    const count = restoreSessionEntriesFromSnapshot(sessionLock.entries);
    return count > 0;
  }
  return false;
}

/**
 * Avvia il salvataggio automatico continuo nel Vault IndexedDB su ogni modifica
 * di localStorage, cambio visibilità pagina, chiusura scheda e intervallo periodico.
 */
export function startAutoPersistenceVault(appVersion: string): () => void {
  if (isDemoModeActive() || typeof window === 'undefined' || vaultStarted) {
    return () => {};
  }
  vaultStarted = true;
  requestPersistentBrowserStorage();

  const scheduleSave = (reason: string, delayMs = 1500) => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      void saveLocalPersistenceVault(reason, appVersion);
    }, delayMs);
  };

  const scheduleFastSessionSave = (reason: string) => {
    if (sessionDebounceTimer) clearTimeout(sessionDebounceTimer);
    sessionDebounceTimer = setTimeout(() => {
      void syncActiveSessionLockSnapshot(reason, appVersion);
    }, 120);
  };

  // Intercetta in modo sicuro le scritture/rimozioni su localStorage per mantenere il vault sempre aggiornato
  try {
    const origSetItem = window.localStorage.setItem.bind(window.localStorage);
    const proto = Object.getPrototypeOf(window.localStorage);
    if (proto && typeof proto.setItem === 'function' && !(proto as any).__CROCE_ORO_VAULT_WRAPPED__) {
      const rawProtoSetItem = proto.setItem;
      proto.setItem = function (key: string, value: string) {
        rawProtoSetItem.call(this, key, value);
        const kStr = String(key);
        if (this === window.localStorage && isProtectedStorageKey(kStr)) {
          if (CRITICAL_MISSION_STORAGE_KEYS.has(kStr)) {
            explicitlyRemovedMissionKeys.delete(kStr);
          }
          if (SESSION_STORAGE_KEY_SET.has(kStr)) {
            scheduleFastSessionSave('session_storage_write');
          }
          scheduleSave('storage_write', CRITICAL_MISSION_STORAGE_KEYS.has(kStr) ? 100 : 1500);
        }
      };
      if (typeof proto.removeItem === 'function') {
        const rawProtoRemoveItem = proto.removeItem;
        proto.removeItem = function (key: string) {
          rawProtoRemoveItem.call(this, key);
          const kStr = String(key);
          if (this === window.localStorage && isProtectedStorageKey(kStr)) {
            if (CRITICAL_MISSION_STORAGE_KEYS.has(kStr)) {
              explicitlyRemovedMissionKeys.add(kStr);
            }
            scheduleSave('storage_remove', CRITICAL_MISSION_STORAGE_KEYS.has(kStr) ? 100 : 1500);
          }
        };
      }
      (proto as any).__CROCE_ORO_VAULT_WRAPPED__ = true;
    } else {
      void origSetItem;
    }
  } catch {
    // fallback al solo salvataggio periodico / visibilitychange
  }

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      void saveLocalPersistenceVault('visibility_hidden', appVersion);
    } else if (document.visibilityState === 'visible') {
      void ensureActiveSessionIntegrityFromVault();
    }
  };
  const onPageHide = () => {
    void saveLocalPersistenceVault('pagehide', appVersion);
  };
  const onPageShow = () => {
    void ensureActiveSessionIntegrityFromVault();
  };

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);

  const periodicTimer = setInterval(() => {
    void saveLocalPersistenceVault('periodic_autosave', appVersion);
  }, 45_000);

  // Primo snapshot immediato dopo il mount
  void saveLocalPersistenceVault('post_mount', appVersion);

  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('pageshow', onPageShow);
    clearInterval(periodicTimer);
    if (debounceTimer) clearTimeout(debounceTimer);
    if (sessionDebounceTimer) clearTimeout(sessionDebounceTimer);
    vaultStarted = false;
  };
}

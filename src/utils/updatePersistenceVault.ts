/**
 * Vault di Persistenza Automatica Anti-Perdita Dati tra Aggiornamenti App.
 *
 * Protegge automaticamente TUTTI i dati inseriti dall'utente (archivi, anagrafiche,
 * turni, mezzi, indirizzi, contabilità, impostazioni, ecc.) in un database IndexedDB
 * separato da CacheStorage / Service Worker e dalle variabili temporanee di sessione:
 * - Prima di ogni aggiornamento PWA crea uno snapshot immutabile `pre_update_<version>` + `latest`.
 * - Ad ogni avvio (PRIMA del mount di React in `main.tsx`) controlla se eventuali chiavi
 *   di `localStorage` mancano o risultano azzerate dopo un aggiornamento e le ripristina
 *   automaticamente e silenziosamente senza richiedere mai export/import manuali di backup.
 * - Mantiene sincronizzato continuamente il vault su IndexedDB a ogni modifica.
 */

const VAULT_DB_NAME = 'CROCE_ORO_PERSISTENCE_VAULT_DB';
const VAULT_DB_VERSION = 1;
const VAULT_STORE_NAME = 'snapshots';
const VERSION_TRACKER_KEY = 'CROCE_ORO_LAST_RUNNING_VERSION';

// Prefissi protetti: tutti i dati applicativi dell'associazione
const PROTECTED_PREFIXES = ['CROCE_ORO_', 'croceoro_'];

// Chiavi effimere/di controllo reload da NON congelare nel vault
const EXCLUDED_KEYS = new Set<string>([
  'CROCE_ORO_PWA_LAST_RELOAD_TIME',
  'CROCE_ORO_PWA_LAST_RELOAD_VERSION',
  'CROCE_ORO_PWA_LAST_APPLIED_BUILD',
  VERSION_TRACKER_KEY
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
let lastSavedHash = '';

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

export function restoreProtectedLocalStorageEntries(
  entries: Record<string, string>,
  overwriteExisting = false
): number {
  if (typeof window === 'undefined' || !window.localStorage || !entries) return 0;
  let restored = 0;
  for (const [k, v] of Object.entries(entries)) {
    if (!isProtectedStorageKey(k) || typeof v !== 'string') continue;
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

/**
 * Salva in IndexedDB uno snapshot completo di tutti i dati locali.
 * Non distrugge mai dati non-vuoti già presenti nel vault se localStorage risulta momentaneamente vuoto.
 */
export async function saveLocalPersistenceVault(
  reason: string,
  appVersion: string,
  extraSnapshotId?: string
): Promise<boolean> {
  const currentEntries = collectProtectedLocalStorageEntries();
  const currentKeyCount = Object.keys(currentEntries).length;
  if (currentKeyCount === 0) return false;

  const hash = quickHashEntries(currentEntries);
  if (!extraSnapshotId && hash === lastSavedHash) {
    return true;
  }

  // Fusione protettiva con l'ultimo snapshot: se una chiave era piena nel vault e oggi manca in localStorage
  // prima di una modifica esplicita, la preserviamo nello snapshot di sicurezza.
  const previousLatest = await readSnapshotFromDb('latest');
  const mergedEntries: Record<string, string> = {
    ...(previousLatest?.entries || {}),
    ...currentEntries
  };

  const now = Date.now();
  const latestSnapshot: PersistenceVaultSnapshot = {
    id: 'latest',
    appVersion,
    savedAt: now,
    reason,
    entries: mergedEntries,
    keyCount: Object.keys(mergedEntries).length
  };

  const ok = await writeSnapshotToDb(latestSnapshot);
  if (ok) {
    lastSavedHash = hash;
  }

  if (extraSnapshotId) {
    await writeSnapshotToDb({
      ...latestSnapshot,
      id: extraSnapshotId
    });
  }

  return ok;
}

/**
 * Da eseguire in `main.tsx` PRIMA di `createRoot().render(<App />)`.
 * Ripristina istantaneamente dal Vault IndexedDB qualsiasi chiave `CROCE_ORO_*` mancante
 * o svuotata in seguito a un aggiornamento dell'app/PWA, con timeout di sicurezza (1200ms).
 */
export async function bootstrapPersistenceVaultBeforeRender(
  currentVersion: string
): Promise<VaultBootstrapResult> {
  const fallbackResult: VaultBootstrapResult = {
    restoredKeys: 0,
    upgradedFromVersion: null,
    currentVersion
  };

  if (typeof window === 'undefined') return fallbackResult;

  const runBootstrap = async (): Promise<VaultBootstrapResult> => {
    let prevVersion: string | null = null;
    try {
      prevVersion = window.localStorage.getItem(VERSION_TRACKER_KEY);
    } catch {}

    const latest = await readSnapshotFromDb('latest');
    let restoredKeys = 0;

    if (latest && latest.entries && Object.keys(latest.entries).length > 0) {
      restoredKeys = restoreProtectedLocalStorageEntries(latest.entries, false);
      if (restoredKeys > 0) {
        console.log(
          `[Persistence Vault] Ripristinate automaticamente ${restoredKeys} sezioni dati dal vault IndexedDB (v${latest.appVersion} -> v${currentVersion}).`
        );
      }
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
        at: Date.now()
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
      currentVersion
    };
  };

  try {
    return await Promise.race([
      runBootstrap(),
      new Promise<VaultBootstrapResult>((resolve) => setTimeout(() => resolve(fallbackResult), 1200))
    ]);
  } catch {
    return fallbackResult;
  }
}

/**
 * Avvia il salvataggio automatico continuo nel Vault IndexedDB su ogni modifica
 * di localStorage, cambio visibilità pagina, chiusura scheda e intervallo periodico.
 */
export function startAutoPersistenceVault(appVersion: string): () => void {
  if (typeof window === 'undefined' || vaultStarted) {
    return () => {};
  }
  vaultStarted = true;

  const scheduleSave = (reason: string) => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      void saveLocalPersistenceVault(reason, appVersion);
    }, 1500);
  };

  // Intercetta in modo sicuro le scritture su localStorage per mantenere il vault sempre aggiornato
  try {
    const origSetItem = window.localStorage.setItem.bind(window.localStorage);
    const proto = Object.getPrototypeOf(window.localStorage);
    if (proto && typeof proto.setItem === 'function' && !(proto as any).__CROCE_ORO_VAULT_WRAPPED__) {
      const rawProtoSetItem = proto.setItem;
      proto.setItem = function (key: string, value: string) {
        rawProtoSetItem.call(this, key, value);
        if (this === window.localStorage && isProtectedStorageKey(String(key))) {
          scheduleSave('storage_write');
        }
      };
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
    }
  };
  const onPageHide = () => {
    void saveLocalPersistenceVault('pagehide', appVersion);
  };

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);

  const periodicTimer = setInterval(() => {
    void saveLocalPersistenceVault('periodic_autosave', appVersion);
  }, 45_000);

  // Primo snapshot immediato dopo il mount
  void saveLocalPersistenceVault('post_mount', appVersion);

  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
    clearInterval(periodicTimer);
    if (debounceTimer) clearTimeout(debounceTimer);
    vaultStarted = false;
  };
}

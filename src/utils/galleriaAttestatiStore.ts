import { AssetGalleriaAttestati } from '../types/adminTypes';

const LS_KEY_GALLERIA = 'CROCE_ORO_GALLERIA_ATTESTATI';
const LS_KEY_GALLERIA_UPDATED_AT = 'CROCE_ORO_GALLERIA_ATTESTATI_UPDATED_AT';
const IDB_NAME = 'CroceOroGalleriaAttestatiDB';
const IDB_STORE = 'assets';
const IDB_KEY_LIST = 'galleria_list';
const IDB_ASSET_PREFIX = 'asset:';

export const EVENTO_GALLERIA_ATTESTATI_UPDATED = 'croceoro_galleria_attestati_updated';
export const MAX_ASSET_DATA_URL_CHARS = 180_000; // ~135 KB binari (salvati integralmente in IndexedDB e sul server)
export const TARGET_ASSET_DATA_URL_CHARS = 120_000; // ~90 KB binari: alta nitidezza su PDF A4
export const MAX_CLOUD_SINGLE_ASSET_CHARS = 55_000; // Soglia singola per copia inline nello shard config Firestore
// Budget massimo complessivo delle immagini galleria incorporate nello shard condiviso config di Firestore.
// Oltre questa soglia i metadati restano nello shard e le immagini complete restano in IndexedDB + server file,
// impedendo che la pulizia di sicurezza di Firestore (limite 620 KB) cancelli tutti i loghi e le foto.
export const MAX_TOTAL_CLOUD_GALLERIA_CHARS = 180_000;

// Cache autoritativa in memoria: protegge la galleria anche quando localStorage raggiunge la quota massima
let memoryGalleria: AssetGalleriaAttestati[] | null = null;
let memoryUpdatedAt = 0;

function openGalleriaDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('IndexedDB non disponibile'));
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Impossibile aprire IndexedDB galleria'));
  });
}

async function salvaGalleriaInIndexedDB(lista: AssetGalleriaAttestati[]): Promise<void> {
  try {
    const db = await openGalleriaDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(lista, IDB_KEY_LIST);
      for (const item of lista) {
        if (item?.id && item.dataUrl) {
          store.put(item, `${IDB_ASSET_PREFIX}${item.id}`);
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Errore scrittura galleria IndexedDB'));
    });
    db.close();
  } catch {
    // Fallback silenzioso: memoria e server restano comunque attivi
  }
}

async function eliminaAssetDaIndexedDB(id: string): Promise<void> {
  try {
    const db = await openGalleriaDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(`${IDB_ASSET_PREFIX}${id}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {}
}

export async function caricaAssetSingoloDaIndexedDB(id: string): Promise<AssetGalleriaAttestati | null> {
  if (!id) return null;
  try {
    const db = await openGalleriaDB();
    const res = await new Promise<any>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(`${IDB_ASSET_PREFIX}${id}`);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    const norm = normalizzaAsset(res);
    return norm && norm.dataUrl ? norm : null;
  } catch {
    return null;
  }
}

export async function caricaGalleriaLoghiAttestatiDaIndexedDB(): Promise<AssetGalleriaAttestati[]> {
  try {
    const db = await openGalleriaDB();
    const listRes = await new Promise<any>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY_LIST);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

    const perAssetRes = await new Promise<any[]>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const allKeysReq = store.getAllKeys();
        allKeysReq.onsuccess = () => {
          const keys = (allKeysReq.result || []).filter(
            (k) => typeof k === 'string' && k.startsWith(IDB_ASSET_PREFIX)
          );
          if (keys.length === 0) return resolve([]);
          const items: any[] = [];
          let pending = keys.length;
          for (const k of keys) {
            const gr = store.get(k);
            gr.onsuccess = () => {
              if (gr.result) items.push(gr.result);
              pending -= 1;
              if (pending === 0) resolve(items);
            };
            gr.onerror = () => {
              pending -= 1;
              if (pending === 0) resolve(items);
            };
          }
        };
        allKeysReq.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
    db.close();

    const fromList = Array.isArray(listRes)
      ? listRes.map(normalizzaAsset).filter((a): a is AssetGalleriaAttestati => Boolean(a))
      : [];
    const fromKeys = Array.isArray(perAssetRes)
      ? perAssetRes.map(normalizzaAsset).filter((a): a is AssetGalleriaAttestati => Boolean(a && a.dataUrl))
      : [];

    // Recupera eventuali asset sopravvissuti sotto le chiavi individuali asset:<id>
    return unisciListeGalleria(fromList, fromKeys).filter((a) => Boolean(a.dataUrl));
  } catch {
    return [];
  }
}

function normalizzaAsset(raw: any): AssetGalleriaAttestati | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
  if (!id) return null;
  const dataUrl = typeof raw.dataUrl === 'string' && raw.dataUrl.startsWith('data:image/')
    ? raw.dataUrl
    : '';
  const now = Date.now();
  const sizeBytes =
    typeof raw.sizeBytes === 'number' && Number.isFinite(raw.sizeBytes) && raw.sizeBytes > 0
      ? Math.round(raw.sizeBytes)
      : dataUrl
        ? Math.max(1, Math.round(dataUrl.length * 0.75))
        : 0;
  return {
    id,
    nome: typeof raw.nome === 'string' && raw.nome.trim() ? raw.nome.trim() : 'Logo / Foto',
    dataUrl,
    mimeType:
      typeof raw.mimeType === 'string' && raw.mimeType.trim()
        ? raw.mimeType.trim()
        : /^data:image\/jpe?g/i.test(dataUrl)
          ? 'image/jpeg'
          : 'image/png',
    sizeBytes,
    width: Number.isFinite(Number(raw.width)) ? Math.max(1, Math.round(Number(raw.width))) : 1,
    height: Number.isFinite(Number(raw.height)) ? Math.max(1, Math.round(Number(raw.height))) : 1,
    createdAt: Number.isFinite(Number(raw.createdAt)) && Number(raw.createdAt) > 0 ? Number(raw.createdAt) : now,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) && Number(raw.updatedAt) > 0 ? Number(raw.updatedAt) : now,
    ...(typeof raw.updatedBy === 'string' && raw.updatedBy.trim() ? { updatedBy: raw.updatedBy.trim() } : {})
  };
}

export function unisciListeGalleria(
  primaria: AssetGalleriaAttestati[],
  secondaria: AssetGalleriaAttestati[]
): AssetGalleriaAttestati[] {
  const map = new Map<string, AssetGalleriaAttestati>();
  for (const raw of [...(secondaria || []), ...(primaria || [])]) {
    const norm = normalizzaAsset(raw);
    if (!norm) continue;
    const prev = map.get(norm.id);
    if (!prev) {
      map.set(norm.id, norm);
    } else {
      map.set(norm.id, {
        ...prev,
        ...norm,
        dataUrl: norm.dataUrl || prev.dataUrl,
        sizeBytes: norm.sizeBytes || prev.sizeBytes,
        width: norm.width > 1 ? norm.width : prev.width,
        height: norm.height > 1 ? norm.height : prev.height,
        updatedAt: Math.max(prev.updatedAt || 0, norm.updatedAt || 0)
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

function leggiDaLocalStorage(): AssetGalleriaAttestati[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LS_KEY_GALLERIA);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizzaAsset)
      .filter((a): a is AssetGalleriaAttestati => Boolean(a));
  } catch {
    return [];
  }
}

export function getGalleriaLoghiAttestati(): AssetGalleriaAttestati[] {
  const fromLs = leggiDaLocalStorage();
  if (memoryGalleria && memoryGalleria.length > 0) {
    return unisciListeGalleria(memoryGalleria, fromLs).filter((a) => Boolean(a.dataUrl));
  }
  if (memoryGalleria !== null && memoryGalleria.length === 0) {
    return [];
  }
  const withImg = fromLs.filter((a) => Boolean(a.dataUrl));
  if (withImg.length > 0) {
    memoryGalleria = withImg;
  }
  return withImg;
}

export function getGalleriaLoghiAttestatiUpdatedAt(): number {
  let lsTs = 0;
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      lsTs = Number(localStorage.getItem(LS_KEY_GALLERIA_UPDATED_AT) || 0) || 0;
    } catch {}
  }
  return Math.max(memoryUpdatedAt, lsTs);
}

export function getAssetGalleriaById(
  id?: string,
  galleria?: AssetGalleriaAttestati[]
): AssetGalleriaAttestati | undefined {
  if (!id || !id.trim()) return undefined;
  const list = Array.isArray(galleria) ? galleria : getGalleriaLoghiAttestati();
  return list.find((item) => item && item.id === id);
}

/**
 * Restituisce una versione della galleria sicura per lo shard condiviso config di Firestore:
 * include le immagini complete entro il budget complessivo di ~180 KB e mantiene SOLO i metadati
 * per eventuali immagini eccedenti (i cui file completi restano salvati in IndexedDB e su server),
 * così il limite Firestore da 620 KB non verrà MAI superato.
 */
export function sanitizzaGalleriaPerCloud(
  lista: AssetGalleriaAttestati[]
): AssetGalleriaAttestati[] {
  if (!Array.isArray(lista)) return [];
  let totalChars = 0;
  return lista
    .map(normalizzaAsset)
    .filter((a): a is AssetGalleriaAttestati => Boolean(a))
    .map((asset) => {
      if (
        asset.dataUrl &&
        asset.dataUrl.length <= MAX_CLOUD_SINGLE_ASSET_CHARS &&
        totalChars + asset.dataUrl.length <= MAX_TOTAL_CLOUD_GALLERIA_CHARS
      ) {
        totalChars += asset.dataUrl.length;
        return asset;
      }
      // Mantiene intatti tutti i metadati (senza far esplodere lo shard config)
      return {
        ...asset,
        dataUrl: ''
      };
    });
}

export function preservaDataUrlGalleriaLocali(
  incoming: AssetGalleriaAttestati[],
  existing: AssetGalleriaAttestati[]
): AssetGalleriaAttestati[] {
  if (!Array.isArray(incoming)) return [];
  const prevById = new Map<string, AssetGalleriaAttestati>();
  for (const raw of existing || []) {
    const norm = normalizzaAsset(raw);
    if (norm?.id && norm.dataUrl) {
      prevById.set(norm.id, norm);
    }
  }
  return incoming
    .map((raw) => {
      const norm = normalizzaAsset(raw);
      if (!norm) return null;
      if (!norm.dataUrl) {
        const prev = prevById.get(norm.id);
        if (prev?.dataUrl) {
          return {
            ...norm,
            dataUrl: prev.dataUrl,
            mimeType: prev.mimeType || norm.mimeType,
            sizeBytes: prev.sizeBytes || norm.sizeBytes,
            width: prev.width || norm.width,
            height: prev.height || norm.height
          };
        }
      }
      return norm;
    })
    .filter((a): a is AssetGalleriaAttestati => Boolean(a));
}

export function salvaGalleriaLoghiAttestati(
  lista: AssetGalleriaAttestati[],
  updatedAt?: number
): { lista: AssetGalleriaAttestati[]; updatedAt: number } {
  const ts = updatedAt || Date.now();
  const pulita = (lista || [])
    .map(normalizzaAsset)
    .filter((a): a is AssetGalleriaAttestati => Boolean(a && a.dataUrl));

  // Memoria autoritativa sempre aggiornata immediatamente
  memoryGalleria = pulita;
  memoryUpdatedAt = ts;

  if (typeof window !== 'undefined') {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(LS_KEY_GALLERIA, JSON.stringify(pulita));
        localStorage.setItem(LS_KEY_GALLERIA_UPDATED_AT, String(ts));
      } catch {
        // Se localStorage è pieno, salva almeno il timestamp + metadati leggeri senza dataUrl
        // (così getGalleriaLoghiAttestatiUpdatedAt resta coerente e IndexedDB conserva tutte le immagini).
        try {
          const metaOnly = pulita.map((a) => ({ ...a, dataUrl: '' }));
          localStorage.setItem(LS_KEY_GALLERIA, JSON.stringify(metaOnly));
          localStorage.setItem(LS_KEY_GALLERIA_UPDATED_AT, String(ts));
        } catch {}
      }
    }
    try {
      void salvaGalleriaInIndexedDB(pulita);
    } catch {}
    try {
      window.dispatchEvent(
        new CustomEvent(EVENTO_GALLERIA_ATTESTATI_UPDATED, {
          detail: { lista: pulita, updatedAt: ts }
        })
      );
    } catch {}
  }

  return { lista: pulita, updatedAt: ts };
}

export function applicaGalleriaLoghiAttestatiDaSync(
  incoming?: AssetGalleriaAttestati[] | null,
  incomingUpdatedAt?: number
): AssetGalleriaAttestati[] {
  const current = getGalleriaLoghiAttestati();
  if (!Array.isArray(incoming)) return current;

  const localTs = getGalleriaLoghiAttestatiUpdatedAt();
  const remoteTs = Number(incomingUpdatedAt || 0);
  if (localTs > 0 && remoteTs > 0 && remoteTs < localTs) {
    return current;
  }

  // Salvaguardia anti-azzeramento: se il remoto arriva completamente svuotato per colpa di uno stripping
  // o snapshot obsoleto mentre in locale abbiamo immagini valide allo stesso timestamp (o senza timestamp),
  // non distruggiamo mai la galleria locale.
  if (incoming.length === 0 && current.length > 0 && (!remoteTs || remoteTs <= localTs)) {
    return current;
  }

  const preserved = preservaDataUrlGalleriaLocali(incoming, current);
  const withData = preserved.filter((a) => Boolean(a.dataUrl));

  // Se l'array remoto contiene voci ma tutte hanno perso il dataUrl (es. rimosse dallo shard Firestore)
  // e non abbiamo potuto ricostruirle da current, non sovrascriviamo mai IndexedDB/memoria con []!
  if (incoming.length > 0 && withData.length === 0 && current.length > 0) {
    return current;
  }

  // Se il remoto porta nuove immagini con dataUrl, uniamo con quelle locali che hanno dataUrl
  // e sono presenti anche nell'elenco remoto (preservando solo i record validi).
  const finalLista =
    withData.length > 0 || (incoming.length === 0 && remoteTs > localTs)
      ? withData
      : current;

  // Se avevamo immagini in locale e lo shard remoto ne ha portate meno per stripping senza timestamp più recente, mantieni locale
  if (finalLista.length === 0 && current.length > 0 && incoming.length > 0) {
    return current;
  }

  const saved = salvaGalleriaLoghiAttestati(finalLista, remoteTs || Date.now());
  return saved.lista;
}

export async function salvaAssetGalleriaSuServer(
  asset: AssetGalleriaAttestati,
  apiBaseUrl: string = ''
): Promise<boolean> {
  if (!asset?.id || !asset.dataUrl || typeof fetch !== 'function') return false;
  try {
    const base = apiBaseUrl ? apiBaseUrl.replace(/\/$/, '') : '';
    const resp = await fetch(`${base}/api/galleria-attestati/${encodeURIComponent(asset.id)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(asset)
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function eliminaAssetGalleriaSuServer(
  id: string,
  apiBaseUrl: string = ''
): Promise<void> {
  await eliminaAssetDaIndexedDB(id);
  if (!id || typeof fetch !== 'function') return;
  try {
    const base = apiBaseUrl ? apiBaseUrl.replace(/\/$/, '') : '';
    await fetch(`${base}/api/galleria-attestati/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
  } catch {}
}

export async function caricaGalleriaDaServer(
  apiBaseUrl: string = ''
): Promise<AssetGalleriaAttestati[]> {
  if (typeof fetch !== 'function') return [];
  try {
    const base = apiBaseUrl ? apiBaseUrl.replace(/\/$/, '') : '';
    const resp = await fetch(`${base}/api/galleria-attestati`, { cache: 'no-store' });
    if (!resp.ok) return [];
    const data = await resp.json();
    if (!data?.success || !Array.isArray(data.items)) return [];
    return data.items
      .map(normalizzaAsset)
      .filter((a: AssetGalleriaAttestati | null): a is AssetGalleriaAttestati => Boolean(a && a.dataUrl));
  } catch {
    return [];
  }
}

/**
 * Idrata e recupera automaticamente la galleria combinando memoria, localStorage,
 * IndexedDB (inclusa la scansione delle chiavi individuali `asset:*`) e server Express.
 */
export async function idrataGalleriaLoghiAttestati(
  apiBaseUrl: string = ''
): Promise<AssetGalleriaAttestati[]> {
  const fromMem = getGalleriaLoghiAttestati();
  const fromIdb = await caricaGalleriaLoghiAttestatiDaIndexedDB();
  const fromSrv = await caricaGalleriaDaServer(apiBaseUrl);

  const unita = unisciListeGalleria(fromMem, unisciListeGalleria(fromIdb, fromSrv)).filter(
    (a: AssetGalleriaAttestati) => Boolean(a.dataUrl)
  );
  if (unita.length > 0) {
    memoryGalleria = unita;
    if (memoryUpdatedAt === 0) {
      memoryUpdatedAt = Math.max(...unita.map((u) => u.updatedAt || 0), Date.now());
    }
    void salvaGalleriaInIndexedDB(unita);
    try {
      window.dispatchEvent(
        new CustomEvent(EVENTO_GALLERIA_ATTESTATI_UPDATED, {
          detail: { lista: unita, updatedAt: getGalleriaLoghiAttestatiUpdatedAt() }
        })
      );
    } catch {}
  }
  return unita;
}

export function formattaPesoKb(bytes: number): string {
  const kb = Math.max(1, Math.round((Number(bytes) || 0) / 1024));
  return `${kb} KB`;
}

/**
 * Comprime automaticamente un logo o una foto caricata dall'utente mantenendola nitida e definita sugli attestati PDF
 * (risoluzione fino a 640px, alta qualità) senza appesantire inutilmente l'archivio locale e server.
 * - Per PNG/WEBP tenta prima PNG (mantiene la trasparenza) entro ~90 KB binari.
 * - Se supera il target, applica JPEG ad alta qualità su sfondo bianco con scalatura delicata (mai sotto 360px / 0.80).
 */
export async function comprimiImmaginePerAttestato(file: File): Promise<{
  dataUrl: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
}> {
  if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type || '')) {
    throw new Error('Formato non supportato: carica un file PNG, JPG o WEBP.');
  }

  const sourceDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Impossibile leggere il file immagine.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Immagine non valida o danneggiata.'));
    el.src = sourceDataUrl;
  });

  const renderCanvas = (
    maxDim: number,
    forceJpegQuality?: number
  ): { dataUrl: string; mimeType: string; width: number; height: number } => {
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 1) * scale));
    const height = Math.max(1, Math.round((img.height || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas non disponibile.');
    if (typeof forceJpegQuality === 'number') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      return {
        dataUrl: canvas.toDataURL('image/jpeg', forceJpegQuality),
        mimeType: 'image/jpeg',
        width,
        height
      };
    }
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return {
      dataUrl: canvas.toDataURL('image/png'),
      mimeType: 'image/png',
      width,
      height
    };
  };

  const isJpeg = /image\/jpe?g/i.test(file.type);
  let result = isJpeg ? renderCanvas(640, 0.90) : renderCanvas(640);

  if (result.dataUrl.length > TARGET_ASSET_DATA_URL_CHARS) {
    const attempts: Array<[number, number]> = [
      [640, 0.90],
      [560, 0.88],
      [480, 0.86],
      [420, 0.84],
      [360, 0.80]
    ];
    for (const [dim, q] of attempts) {
      result = renderCanvas(dim, q);
      if (result.dataUrl.length <= TARGET_ASSET_DATA_URL_CHARS) break;
    }
  }

  if (result.dataUrl.length > MAX_ASSET_DATA_URL_CHARS) {
    throw new Error('Immagine troppo pesante anche dopo compressione automatica: prova a ritagliarla o a usare un file più semplice.');
  }

  const base64Body = result.dataUrl.split(',')[1] || '';
  const sizeBytes = Math.max(1, Math.round((base64Body.length * 3) / 4));

  return {
    dataUrl: result.dataUrl,
    mimeType: result.mimeType,
    sizeBytes,
    width: result.width,
    height: result.height
  };
}

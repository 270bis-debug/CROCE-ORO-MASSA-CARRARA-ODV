import { AssetGalleriaAttestati } from '../types/adminTypes';

const LS_KEY_GALLERIA = 'CROCE_ORO_GALLERIA_ATTESTATI';
const LS_KEY_GALLERIA_UPDATED_AT = 'CROCE_ORO_GALLERIA_ATTESTATI_UPDATED_AT';
const IDB_NAME = 'CroceOroGalleriaAttestatiDB';
const IDB_STORE = 'assets';
const IDB_KEY_LIST = 'galleria_list';

export const EVENTO_GALLERIA_ATTESTATI_UPDATED = 'croceoro_galleria_attestati_updated';
export const MAX_ASSET_DATA_URL_CHARS = 52_000;
export const TARGET_ASSET_DATA_URL_CHARS = 42_000;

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
      tx.objectStore(IDB_STORE).put(lista, IDB_KEY_LIST);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Errore scrittura galleria IndexedDB'));
    });
    db.close();
  } catch {
    // fallback silenzioso: la copia in localStorage/cloud resta comunque attiva
  }
}

export async function caricaGalleriaLoghiAttestatiDaIndexedDB(): Promise<AssetGalleriaAttestati[]> {
  try {
    const db = await openGalleriaDB();
    const res = await new Promise<AssetGalleriaAttestati[] | undefined>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY_LIST);
      req.onsuccess = () => resolve(req.result as AssetGalleriaAttestati[] | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (Array.isArray(res) && res.length > 0) {
      return res.map(normalizzaAsset).filter((a): a is AssetGalleriaAttestati => Boolean(a));
    }
    return [];
  } catch {
    return [];
  }
}

function normalizzaAsset(raw: any): AssetGalleriaAttestati | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
  if (!id) return null;
  const dataUrl = typeof raw.dataUrl === 'string' ? raw.dataUrl : '';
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

export function getGalleriaLoghiAttestati(): AssetGalleriaAttestati[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LS_KEY_GALLERIA);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizzaAsset)
      .filter((a): a is AssetGalleriaAttestati => Boolean(a && a.dataUrl));
  } catch {
    return [];
  }
}

export function getGalleriaLoghiAttestatiUpdatedAt(): number {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return 0;
  try {
    return Number(localStorage.getItem(LS_KEY_GALLERIA_UPDATED_AT) || 0) || 0;
  } catch {
    return 0;
  }
}

export function getAssetGalleriaById(
  id?: string,
  galleria?: AssetGalleriaAttestati[]
): AssetGalleriaAttestati | undefined {
  if (!id || !id.trim()) return undefined;
  const list = Array.isArray(galleria) ? galleria : getGalleriaLoghiAttestati();
  return list.find((item) => item && item.id === id);
}

export function sanitizzaGalleriaPerCloud(
  lista: AssetGalleriaAttestati[]
): AssetGalleriaAttestati[] {
  if (!Array.isArray(lista)) return [];
  return lista
    .map(normalizzaAsset)
    .filter((a): a is AssetGalleriaAttestati => Boolean(a && a.dataUrl && a.dataUrl.length <= MAX_ASSET_DATA_URL_CHARS));
}

export function preservaDataUrlGalleriaLocali(
  incoming: AssetGalleriaAttestati[],
  existing: AssetGalleriaAttestati[]
): AssetGalleriaAttestati[] {
  if (!Array.isArray(incoming)) return [];
  const prevById = new Map<string, AssetGalleriaAttestati>();
  (existing || []).forEach((item) => {
    if (item?.id) prevById.set(item.id, item);
  });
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
    .filter((a): a is AssetGalleriaAttestati => Boolean(a && a.dataUrl));
}

export function salvaGalleriaLoghiAttestati(
  lista: AssetGalleriaAttestati[],
  updatedAt?: number
): { lista: AssetGalleriaAttestati[]; updatedAt: number } {
  const ts = updatedAt || Date.now();
  const pulita = (lista || [])
    .map(normalizzaAsset)
    .filter((a): a is AssetGalleriaAttestati => Boolean(a && a.dataUrl));

  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LS_KEY_GALLERIA, JSON.stringify(pulita));
      localStorage.setItem(LS_KEY_GALLERIA_UPDATED_AT, String(ts));
    } catch {
      // Se localStorage fosse quasi pieno, mantiene comunque la copia in IndexedDB
    }
    try {
      void salvaGalleriaInIndexedDB(pulita);
    } catch {}
    try {
      window.dispatchEvent(new CustomEvent(EVENTO_GALLERIA_ATTESTATI_UPDATED, { detail: { lista: pulita, updatedAt: ts } }));
    } catch {}
  }

  return { lista: pulita, updatedAt: ts };
}

export function applicaGalleriaLoghiAttestatiDaSync(
  incoming?: AssetGalleriaAttestati[] | null,
  incomingUpdatedAt?: number
): AssetGalleriaAttestati[] {
  if (!Array.isArray(incoming)) return getGalleriaLoghiAttestati();
  const localTs = getGalleriaLoghiAttestatiUpdatedAt();
  const remoteTs = Number(incomingUpdatedAt || 0);
  if (localTs > 0 && remoteTs > 0 && remoteTs < localTs) {
    return getGalleriaLoghiAttestati();
  }
  const current = getGalleriaLoghiAttestati();
  const preserved = preservaDataUrlGalleriaLocali(incoming, current);
  // Se l'arrivo remoto ha perso tutte le immagini a causa di stripping ma il locale ne ha ed è alla stessa versione, mantieni locale
  if (incoming.length > 0 && preserved.length === 0 && current.length > 0) {
    return current;
  }
  const saved = salvaGalleriaLoghiAttestati(preserved, remoteTs || Date.now());
  return saved.lista;
}

export function formattaPesoKb(bytes: number): string {
  const kb = Math.max(1, Math.round((Number(bytes) || 0) / 1024));
  return `${kb} KB`;
}

/**
 * Comprime automaticamente un logo o una foto caricata dall'utente mantenendola nitida sugli attestati PDF
 * e leggera per salvataggio locale e sincronizzazione cloud.
 * - Per PNG/WEBP tenta prima PNG (mantiene la trasparenza) entro ~31 KB binari.
 * - Se supera il target, applica JPEG progressivo su sfondo bianco finché rientra nel limite nitido.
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
  let result = isJpeg ? renderCanvas(320, 0.82) : renderCanvas(320);

  if (result.dataUrl.length > TARGET_ASSET_DATA_URL_CHARS) {
    const attempts: Array<[number, number]> = [
      [320, 0.82],
      [280, 0.78],
      [240, 0.75],
      [200, 0.70],
      [160, 0.65]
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

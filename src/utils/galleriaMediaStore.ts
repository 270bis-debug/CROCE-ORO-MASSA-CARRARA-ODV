import { AssetGalleriaMedia } from '../types/adminTypes';

export interface GalleriaMediaConfig {
  scope: 'mezzi' | 'bacheca';
  label: string;
  idPrefix: string;
  lsKey: string;
  lsUpdatedAtKey: string;
  idbName: string;
  eventName: string;
  apiPath: string;
  maxDimension: number;
  minDimension: number;
  maxDataUrlChars: number;
  targetDataUrlChars: number;
  initialQuality: number;
  minQuality: number;
  jpegBackground: string;
}

export interface GalleriaMediaStore {
  config: GalleriaMediaConfig;
  getAll: () => AssetGalleriaMedia[];
  getById: (id?: string, lista?: AssetGalleriaMedia[]) => AssetGalleriaMedia | undefined;
  getUpdatedAt: () => number;
  hydrate: (apiBaseUrl?: string) => Promise<AssetGalleriaMedia[]>;
  saveAll: (lista: AssetGalleriaMedia[], updatedAtOverride?: number) => AssetGalleriaMedia[];
  upsertAsset: (asset: AssetGalleriaMedia, apiBaseUrl?: string) => Promise<{ lista: AssetGalleriaMedia[]; asset: AssetGalleriaMedia; deduplicato: boolean }>;
  deleteAsset: (id: string, apiBaseUrl?: string) => Promise<AssetGalleriaMedia[]>;
  compressFile: (file: File) => Promise<{
    dataUrl: string;
    mimeType: string;
    sizeBytes: number;
    width: number;
    height: number;
  }>;
  addFromFile: (
    file: File,
    opts?: { updatedBy?: string; apiBaseUrl?: string; nomeOverride?: string }
  ) => Promise<{ asset: AssetGalleriaMedia; lista: AssetGalleriaMedia[]; deduplicato: boolean }>;
  saveDataUrlIfNew: (
    input: { dataUrl: string; nome: string; mimeType?: string; updatedBy?: string; width?: number; height?: number },
    apiBaseUrl?: string
  ) => Promise<{ asset: AssetGalleriaMedia; lista: AssetGalleriaMedia[]; deduplicato: boolean }>;
}

const IDB_STORE = 'assets';
const IDB_KEY_LIST = 'galleria_list';
const IDB_ASSET_PREFIX = 'asset:';

export function formattaPesoImmagineKb(bytes: number): string {
  const kb = Math.max(1, Math.round((Number(bytes) || 0) / 1024));
  return `${kb} KB`;
}

function normalizzaNomeConfronto(nome: string): string {
  return String(nome || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function createIsolatedGalleriaStore(config: GalleriaMediaConfig): GalleriaMediaStore {
  // Stato completamente isolato per singola istanza di galleria
  let memoryList: AssetGalleriaMedia[] | null = null;
  let memoryUpdatedAt = 0;

  const openDB = (): Promise<IDBDatabase> =>
    new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        return reject(new Error('IndexedDB non disponibile'));
      }
      const req = indexedDB.open(config.idbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error(`Impossibile aprire ${config.idbName}`));
    });

  const normalizzaAsset = (raw: any): AssetGalleriaMedia | null => {
    if (!raw || typeof raw !== 'object') return null;
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
    if (!id) return null;
    const dataUrl =
      typeof raw.dataUrl === 'string' && raw.dataUrl.startsWith('data:image/')
        ? raw.dataUrl
        : '';
    if (!dataUrl) return null;
    const now = Date.now();
    const sizeBytes =
      typeof raw.sizeBytes === 'number' && Number.isFinite(raw.sizeBytes) && raw.sizeBytes > 0
        ? Math.round(raw.sizeBytes)
        : Math.max(1, Math.round(dataUrl.length * 0.75));
    return {
      id,
      nome: typeof raw.nome === 'string' && raw.nome.trim() ? raw.nome.trim() : config.label,
      dataUrl,
      mimeType:
        typeof raw.mimeType === 'string' && raw.mimeType.trim()
          ? raw.mimeType.trim()
          : /^data:image\/jpe?g/i.test(dataUrl)
            ? 'image/jpeg'
            : /^data:image\/webp/i.test(dataUrl)
              ? 'image/webp'
              : 'image/png',
      sizeBytes,
      width: Number.isFinite(Number(raw.width)) ? Math.max(1, Math.round(Number(raw.width))) : 1,
      height: Number.isFinite(Number(raw.height)) ? Math.max(1, Math.round(Number(raw.height))) : 1,
      createdAt: Number.isFinite(Number(raw.createdAt)) && Number(raw.createdAt) > 0 ? Number(raw.createdAt) : now,
      updatedAt: Number.isFinite(Number(raw.updatedAt)) && Number(raw.updatedAt) > 0 ? Number(raw.updatedAt) : now,
      ...(typeof raw.updatedBy === 'string' && raw.updatedBy.trim() ? { updatedBy: raw.updatedBy.trim() } : {})
    };
  };

  const mergeLists = (primaria: AssetGalleriaMedia[], secondaria: AssetGalleriaMedia[]): AssetGalleriaMedia[] => {
    const map = new Map<string, AssetGalleriaMedia>();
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
  };

  const readLocalStorage = (): AssetGalleriaMedia[] => {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return [];
    try {
      const raw = localStorage.getItem(config.lsKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.map(normalizzaAsset).filter((a): a is AssetGalleriaMedia => Boolean(a));
    } catch {
      return [];
    }
  };

  const writeLocalStorageBestEffort = (lista: AssetGalleriaMedia[], ts: number) => {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(config.lsUpdatedAtKey, String(ts));
    } catch {}
    try {
      localStorage.setItem(config.lsKey, JSON.stringify(lista));
    } catch {
      // Se localStorage è pieno, non interrompere: memoria, IndexedDB e server preservano tutto
    }
  };

  const saveToIndexedDB = async (lista: AssetGalleriaMedia[]): Promise<void> => {
    try {
      const db = await openDB();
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
        tx.onerror = () => reject(tx.error || new Error('Errore scrittura IndexedDB'));
      });
      db.close();
    } catch {}
  };

  const deleteFromIndexedDB = async (id: string, nextList: AssetGalleriaMedia[]): Promise<void> => {
    try {
      const db = await openDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        store.delete(`${IDB_ASSET_PREFIX}${id}`);
        store.put(nextList, IDB_KEY_LIST);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch {}
  };

  const loadFromIndexedDB = async (): Promise<AssetGalleriaMedia[]> => {
    try {
      const db = await openDB();
      const listRes = await new Promise<any>((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(IDB_KEY_LIST);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve([]);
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
        ? listRes.map(normalizzaAsset).filter((a): a is AssetGalleriaMedia => Boolean(a))
        : [];
      const fromKeys = Array.isArray(perAssetRes)
        ? perAssetRes.map(normalizzaAsset).filter((a): a is AssetGalleriaMedia => Boolean(a))
        : [];
      return mergeLists(fromList, fromKeys);
    } catch {
      return [];
    }
  };

  const emitUpdated = (lista: AssetGalleriaMedia[], updatedAt: number) => {
    if (typeof window === 'undefined') return;
    try {
      window.dispatchEvent(
        new CustomEvent(config.eventName, { detail: { lista, updatedAt } })
      );
    } catch {}
  };

  const loadFromServer = async (apiBaseUrl: string = ''): Promise<AssetGalleriaMedia[]> => {
    if (typeof fetch !== 'function') return [];
    try {
      const base = apiBaseUrl ? apiBaseUrl.replace(/\/$/, '') : '';
      const resp = await fetch(`${base}${config.apiPath}`, { cache: 'no-store' });
      if (!resp.ok) return [];
      const data = await resp.json();
      if (!data?.success || !Array.isArray(data.items)) return [];
      return data.items
        .map(normalizzaAsset)
        .filter((a: AssetGalleriaMedia | null): a is AssetGalleriaMedia => Boolean(a));
    } catch {
      return [];
    }
  };

  const pushToServer = async (asset: AssetGalleriaMedia, apiBaseUrl: string = ''): Promise<boolean> => {
    if (!asset?.id || !asset.dataUrl || typeof fetch !== 'function') return false;
    try {
      const base = apiBaseUrl ? apiBaseUrl.replace(/\/$/, '') : '';
      const resp = await fetch(`${base}${config.apiPath}/${encodeURIComponent(asset.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(asset)
      });
      return resp.ok;
    } catch {
      return false;
    }
  };

  const deleteFromServer = async (id: string, apiBaseUrl: string = ''): Promise<void> => {
    if (!id || typeof fetch !== 'function') return;
    try {
      const base = apiBaseUrl ? apiBaseUrl.replace(/\/$/, '') : '';
      await fetch(`${base}${config.apiPath}/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
    } catch {}
  };

  const compressDataUrl = async (
    sourceDataUrl: string,
    sourceMimeType: string = 'image/jpeg'
  ): Promise<{
    dataUrl: string;
    mimeType: string;
    sizeBytes: number;
    width: number;
    height: number;
  }> => {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('File immagine non valido o corrotto.'));
      el.src = sourceDataUrl;
    });

    const naturalW = img.naturalWidth || img.width || 1;
    const naturalH = img.naturalHeight || img.height || 1;
    const isAlphaCandidate = /^image\/(png|webp)$/i.test(sourceMimeType || '');

    const renderToCanvas = (maxDim: number, fillBg?: string) => {
      const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
      const w = Math.max(1, Math.round(naturalW * scale));
      const h = Math.max(1, Math.round(naturalH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Impossibile elaborare l’immagine nel browser.');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (fillBg) {
        ctx.fillStyle = fillBg;
        ctx.fillRect(0, 0, w, h);
      } else {
        ctx.clearRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, w, h);
      return { canvas, w, h };
    };

    // 1. Se PNG/WEBP e compatto, preserva la trasparenza ad alta nitidezza
    if (isAlphaCandidate) {
      for (const dim of [config.maxDimension, Math.round(config.maxDimension * 0.8), Math.max(config.minDimension, 480)]) {
        const { canvas, w, h } = renderToCanvas(dim);
        const pngUrl = canvas.toDataURL('image/png');
        if (pngUrl.length <= config.targetDataUrlChars) {
          return {
            dataUrl: pngUrl,
            mimeType: 'image/png',
            sizeBytes: Math.max(1, Math.round((pngUrl.length * 3) / 4)),
            width: w,
            height: h
          };
        }
      }
    }

    // 2. JPEG ad alta qualità (riduzione graduale senza mai sgranare eccessivamente)
    const dimSteps = Array.from(
      new Set([
        config.maxDimension,
        Math.round(config.maxDimension * 0.82),
        Math.round(config.maxDimension * 0.68),
        config.minDimension
      ])
    ).sort((a, b) => b - a);

    let best: { dataUrl: string; w: number; h: number } | null = null;
    for (const dim of dimSteps) {
      const { canvas, w, h } = renderToCanvas(dim, config.jpegBackground);
      for (let q = config.initialQuality; q >= config.minQuality - 0.001; q -= 0.06) {
        const candidate = canvas.toDataURL('image/jpeg', Math.max(config.minQuality, Number(q.toFixed(2))));
        best = { dataUrl: candidate, w, h };
        if (candidate.length <= config.targetDataUrlChars) {
          return {
            dataUrl: candidate,
            mimeType: 'image/jpeg',
            sizeBytes: Math.max(1, Math.round((candidate.length * 3) / 4)),
            width: w,
            height: h
          };
        }
      }
      if (best && best.dataUrl.length <= config.maxDataUrlChars) {
        return {
          dataUrl: best.dataUrl,
          mimeType: 'image/jpeg',
          sizeBytes: Math.max(1, Math.round((best.dataUrl.length * 3) / 4)),
          width: best.w,
          height: best.h
        };
      }
    }

    if (!best) {
      throw new Error('Impossibile comprimere l’immagine selezionata.');
    }
    if (best.dataUrl.length > config.maxDataUrlChars) {
      const { canvas, w, h } = renderToCanvas(Math.max(360, config.minDimension - 80), config.jpegBackground);
      const fallbackUrl = canvas.toDataURL('image/jpeg', Math.max(0.68, config.minQuality - 0.06));
      best = { dataUrl: fallbackUrl, w, h };
    }
    return {
      dataUrl: best.dataUrl,
      mimeType: 'image/jpeg',
      sizeBytes: Math.max(1, Math.round((best.dataUrl.length * 3) / 4)),
      width: best.w,
      height: best.h
    };
  };

  const getAll = (): AssetGalleriaMedia[] => {
    const fromLs = readLocalStorage();
    if (memoryList && memoryList.length > 0) {
      return mergeLists(memoryList, fromLs);
    }
    if (memoryList !== null && memoryList.length === 0) {
      return [];
    }
    if (fromLs.length > 0) {
      memoryList = fromLs;
    }
    return fromLs;
  };

  const getUpdatedAt = (): number => {
    let lsTs = 0;
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      try {
        lsTs = Number(localStorage.getItem(config.lsUpdatedAtKey) || 0) || 0;
      } catch {}
    }
    return Math.max(memoryUpdatedAt, lsTs);
  };

  const getById = (id?: string, lista?: AssetGalleriaMedia[]): AssetGalleriaMedia | undefined => {
    if (!id || !id.trim()) return undefined;
    const pool = Array.isArray(lista) ? lista : getAll();
    return pool.find((a) => a.id === id);
  };

  const saveAll = (lista: AssetGalleriaMedia[], updatedAtOverride?: number): AssetGalleriaMedia[] => {
    const cleaned = (lista || []).map(normalizzaAsset).filter((a): a is AssetGalleriaMedia => Boolean(a));
    const ts = updatedAtOverride && updatedAtOverride > 0 ? updatedAtOverride : Date.now();
    memoryList = cleaned;
    memoryUpdatedAt = ts;
    writeLocalStorageBestEffort(cleaned, ts);
    void saveToIndexedDB(cleaned);
    emitUpdated(cleaned, ts);
    return cleaned;
  };

  const findDuplicate = (
    pool: AssetGalleriaMedia[],
    nome: string,
    dataUrl: string
  ): AssetGalleriaMedia | undefined => {
    const targetName = normalizzaNomeConfronto(nome);
    const sigLen = dataUrl.length;
    const sigPrefix = dataUrl.slice(0, 128);
    const sigSuffix = dataUrl.slice(-64);
    return pool.find((item) => {
      if (item.dataUrl === dataUrl) return true;
      if (
        item.dataUrl.length === sigLen &&
        item.dataUrl.slice(0, 128) === sigPrefix &&
        item.dataUrl.slice(-64) === sigSuffix
      ) {
        return true;
      }
      if (targetName && targetName !== 'immagine' && normalizzaNomeConfronto(item.nome) === targetName) {
        return true;
      }
      return false;
    });
  };

  const upsertAsset = async (
    assetInput: AssetGalleriaMedia,
    apiBaseUrl: string = ''
  ): Promise<{ lista: AssetGalleriaMedia[]; asset: AssetGalleriaMedia; deduplicato: boolean }> => {
    const current = getAll();
    const dup = findDuplicate(current, assetInput.nome, assetInput.dataUrl);
    if (dup && dup.id !== assetInput.id) {
      return { lista: current, asset: dup, deduplicato: true };
    }
    const nextLista = mergeLists([assetInput], current);
    saveAll(nextLista);
    await pushToServer(assetInput, apiBaseUrl);
    return { lista: nextLista, asset: assetInput, deduplicato: false };
  };

  const deleteAsset = async (id: string, apiBaseUrl: string = ''): Promise<AssetGalleriaMedia[]> => {
    const current = getAll();
    const nextLista = current.filter((a) => a.id !== id);
    const ts = Date.now();
    memoryList = nextLista;
    memoryUpdatedAt = ts;
    writeLocalStorageBestEffort(nextLista, ts);
    await deleteFromIndexedDB(id, nextLista);
    await deleteFromServer(id, apiBaseUrl);
    emitUpdated(nextLista, ts);
    return nextLista;
  };

  const hydrate = async (apiBaseUrl: string = ''): Promise<AssetGalleriaMedia[]> => {
    const fromMem = getAll();
    const fromIdb = await loadFromIndexedDB();
    const fromSrv = await loadFromServer(apiBaseUrl);
    const unita = mergeLists(fromMem, mergeLists(fromIdb, fromSrv));
    if (unita.length > 0) {
      memoryList = unita;
      if (memoryUpdatedAt === 0) {
        memoryUpdatedAt = Math.max(...unita.map((u) => u.updatedAt || 0), Date.now());
      }
      writeLocalStorageBestEffort(unita, memoryUpdatedAt);
      void saveToIndexedDB(unita);
      emitUpdated(unita, memoryUpdatedAt);
    } else if (memoryList === null) {
      memoryList = [];
    }
    return unita;
  };

  const compressFile = async (file: File) => {
    if (!/^image\/(png|jpeg|jpg|webp|bmp)$/i.test(file.type || '')) {
      throw new Error('Formato non supportato: carica un’immagine PNG, JPG, JPEG, WEBP o BMP.');
    }
    const sourceDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Impossibile leggere il file immagine.'));
      reader.readAsDataURL(file);
    });
    return compressDataUrl(sourceDataUrl, file.type || 'image/jpeg');
  };

  const addFromFile = async (
    file: File,
    opts?: { updatedBy?: string; apiBaseUrl?: string; nomeOverride?: string }
  ) => {
    const compressed = await compressFile(file);
    const now = Date.now();
    const cleanName =
      (opts?.nomeOverride || file.name || config.label)
        .replace(/\.[^.]+$/, '')
        .trim() || config.label;
    const asset: AssetGalleriaMedia = {
      id: `${config.idPrefix}-${now}-${Math.random().toString(36).slice(2, 7)}`,
      nome: cleanName,
      dataUrl: compressed.dataUrl,
      mimeType: compressed.mimeType,
      sizeBytes: compressed.sizeBytes,
      width: compressed.width,
      height: compressed.height,
      createdAt: now,
      updatedAt: now,
      ...(opts?.updatedBy ? { updatedBy: opts.updatedBy } : {})
    };
    const res = await upsertAsset(asset, opts?.apiBaseUrl);
    return res;
  };

  const saveDataUrlIfNew = async (
    input: { dataUrl: string; nome: string; mimeType?: string; updatedBy?: string; width?: number; height?: number },
    apiBaseUrl: string = ''
  ) => {
    const current = getAll();
    const cleanName = String(input.nome || config.label).replace(/\.[^.]+$/, '').trim() || config.label;
    // Se il dataUrl originale è già identico a un elemento salvato, evita ricompressione e duplicati
    const exactDup = findDuplicate(current, cleanName, input.dataUrl);
    if (exactDup) {
      return { lista: current, asset: exactDup, deduplicato: true };
    }
    const processed =
      input.dataUrl.length > config.maxDataUrlChars
        ? await compressDataUrl(input.dataUrl, input.mimeType || 'image/jpeg')
        : {
            dataUrl: input.dataUrl,
            mimeType: input.mimeType || (/^data:image\/png/i.test(input.dataUrl) ? 'image/png' : 'image/jpeg'),
            sizeBytes: Math.max(1, Math.round((input.dataUrl.length * 3) / 4)),
            width: input.width || 1,
            height: input.height || 1
          };
    const now = Date.now();
    const asset: AssetGalleriaMedia = {
      id: `${config.idPrefix}-${now}-${Math.random().toString(36).slice(2, 7)}`,
      nome: cleanName,
      dataUrl: processed.dataUrl,
      mimeType: processed.mimeType,
      sizeBytes: processed.sizeBytes,
      width: processed.width,
      height: processed.height,
      createdAt: now,
      updatedAt: now,
      ...(input.updatedBy ? { updatedBy: input.updatedBy } : {})
    };
    return upsertAsset(asset, apiBaseUrl);
  };

  return {
    config,
    getAll,
    getById,
    getUpdatedAt,
    hydrate,
    saveAll,
    upsertAsset,
    deleteAsset,
    compressFile,
    addFromFile,
    saveDataUrlIfNew
  };
}

// ============================================================================
// GALLERIA 1 (ISOLATA): FOTO MEZZI & FLOTTA
// ============================================================================
export const EVENTO_GALLERIA_MEZZI_UPDATED = 'croceoro_galleria_mezzi_updated';

export const galleriaMezziStore = createIsolatedGalleriaStore({
  scope: 'mezzi',
  label: 'Foto Mezzo',
  idPrefix: 'mezzo-img',
  lsKey: 'CROCE_ORO_GALLERIA_MEZZI',
  lsUpdatedAtKey: 'CROCE_ORO_GALLERIA_MEZZI_UPDATED_AT',
  idbName: 'CroceOroGalleriaMezziDB',
  eventName: EVENTO_GALLERIA_MEZZI_UPDATED,
  apiPath: '/api/galleria-mezzi',
  maxDimension: 960,
  minDimension: 520,
  maxDataUrlChars: 220_000,
  targetDataUrlChars: 135_000,
  initialQuality: 0.86,
  minQuality: 0.72,
  jpegBackground: '#0f172a'
});

// ============================================================================
// GALLERIA 2 (ISOLATA): IMMAGINI BACHECA
// ============================================================================
export const EVENTO_GALLERIA_BACHECA_UPDATED = 'croceoro_galleria_bacheca_updated';

export const galleriaBachecaStore = createIsolatedGalleriaStore({
  scope: 'bacheca',
  label: 'Immagine Bacheca',
  idPrefix: 'bacheca-img',
  lsKey: 'CROCE_ORO_GALLERIA_BACHECA',
  lsUpdatedAtKey: 'CROCE_ORO_GALLERIA_BACHECA_UPDATED_AT',
  idbName: 'CroceOroGalleriaBachecaDB',
  eventName: EVENTO_GALLERIA_BACHECA_UPDATED,
  apiPath: '/api/galleria-bacheca',
  maxDimension: 1080,
  minDimension: 560,
  maxDataUrlChars: 240_000,
  targetDataUrlChars: 160_000,
  initialQuality: 0.86,
  minQuality: 0.72,
  jpegBackground: '#0f172a'
});

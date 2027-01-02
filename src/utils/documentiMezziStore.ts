import { useCallback, useEffect, useState } from 'react';
import { CategoriaDocumentoMezzo, DocumentoMezzoMeta, MezzoFlotta } from '../types/adminTypes';

export const CATEGORIE_DOCUMENTO_MEZZO: CategoriaDocumentoMezzo[] = [
  'Libretto di Circolazione',
  'Assicurazione / Polizza',
  'Revisione',
  'Bollo',
  'Omologazione / Allestimento',
  'Manuale / Scheda Tecnica',
  'Altro Documento',
];

export const DOCUMENTI_MEZZI_EVENT = 'croceoro-documenti-mezzi-updated';
export const MAX_DOC_MEZZO_BYTES = 15 * 1024 * 1024; // 15 MB

const API_BASE = '/api/documenti-mezzi';
const IDB_NAME = 'croce_oro_documenti_mezzi_v1';
const IDB_STORE_META = 'meta';
const IDB_STORE_BLOBS = 'blobs';

let memoryMeta: DocumentoMezzoMeta[] | null = null;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('IndexedDB non disponibile'));
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE_META)) {
        db.createObjectStore(IDB_STORE_META, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(IDB_STORE_BLOBS)) {
        db.createObjectStore(IDB_STORE_BLOBS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Impossibile aprire archivio locale documenti mezzi'));
  });
}

async function idbGetAllMeta(): Promise<DocumentoMezzoMeta[]> {
  try {
    const db = await openDB();
    return await new Promise<DocumentoMezzoMeta[]>((resolve) => {
      const tx = db.transaction(IDB_STORE_META, 'readonly');
      const store = tx.objectStore(IDB_STORE_META);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as DocumentoMezzoMeta[]) : [];
        list.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function idbPutDoc(meta: DocumentoMezzoMeta, blob?: Blob): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const stores = blob ? [IDB_STORE_META, IDB_STORE_BLOBS] : [IDB_STORE_META];
      const tx = db.transaction(stores, 'readwrite');
      tx.objectStore(IDB_STORE_META).put(meta);
      if (blob) {
        tx.objectStore(IDB_STORE_BLOBS).put(blob, meta.id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non bloccante
  }
}

async function idbGetBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openDB();
    return await new Promise<Blob | null>((resolve) => {
      const tx = db.transaction(IDB_STORE_BLOBS, 'readonly');
      const req = tx.objectStore(IDB_STORE_BLOBS).get(id);
      req.onsuccess = () => resolve(req.result instanceof Blob ? req.result : null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbDeleteDoc(id: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction([IDB_STORE_META, IDB_STORE_BLOBS], 'readwrite');
      tx.objectStore(IDB_STORE_META).delete(id);
      tx.objectStore(IDB_STORE_BLOBS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non bloccante
  }
}

async function idbReplaceMetaList(items: DocumentoMezzoMeta[]): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE_META, 'readwrite');
      const store = tx.objectStore(IDB_STORE_META);
      store.clear();
      for (const it of items) store.put(it);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non bloccante
  }
}

function emitUpdate(items: DocumentoMezzoMeta[]) {
  memoryMeta = items;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DOCUMENTI_MEZZI_EVENT, { detail: items }));
  }
}

function mergeMetaLists(
  primary: DocumentoMezzoMeta[],
  secondary: DocumentoMezzoMeta[]
): DocumentoMezzoMeta[] {
  const map = new Map<string, DocumentoMezzoMeta>();
  for (const item of [...secondary, ...primary]) {
    if (!item || !item.id) continue;
    const prev = map.get(item.id);
    if (!prev || (Number(item.updatedAt) || 0) >= (Number(prev.updatedAt) || 0)) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values()).sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function formattaPesoDocumento(bytes: number): string {
  const b = Math.max(0, Number(bytes) || 0);
  if (b < 1024 * 1024) {
    return `${Math.max(1, Math.round(b / 1024))} KB`;
  }
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

export function getDocumentoMezzoFileUrl(id: string, download = false): string {
  return `${API_BASE}/${encodeURIComponent(id)}/file${download ? '?download=1' : ''}`;
}

export async function hydrateDocumentiMezzi(): Promise<DocumentoMezzoMeta[]> {
  const localItems = await idbGetAllMeta();
  let serverItems: DocumentoMezzoMeta[] | null = null;
  try {
    const resp = await fetch(API_BASE, { cache: 'no-store' });
    if (resp.ok) {
      const json = await resp.json().catch(() => null);
      if (json && Array.isArray(json.items)) {
        serverItems = json.items as DocumentoMezzoMeta[];
      }
    }
  } catch {
    // Fallback silenzioso su archivio locale
  }

  const finalList =
    serverItems !== null
      ? serverItems.length > 0
        ? serverItems
        : localItems.length > 0
          ? mergeMetaLists(localItems, [])
          : []
      : localItems;

  if (serverItems !== null && serverItems.length > 0) {
    await idbReplaceMetaList(finalList);
  }
  emitUpdate(finalList);
  return finalList;
}

export async function uploadDocumentoMezzoPdf(params: {
  file: File;
  mezzo: Pick<MezzoFlotta, 'id' | 'sigla' | 'targa' | 'modello'>;
  categoria: CategoriaDocumentoMezzo;
  titolo?: string;
  note?: string;
  scadenza?: string;
  uploadedBy?: string;
}): Promise<DocumentoMezzoMeta> {
  const { file, mezzo, categoria, titolo, note, scadenza, uploadedBy } = params;
  if (!file) throw new Error('Seleziona un file PDF.');
  const isPdfName = /\.pdf$/i.test(file.name);
  const isPdfMime = file.type === 'application/pdf' || file.type === '';
  if (!isPdfName && !isPdfMime) {
    throw new Error('Sono ammessi esclusivamente file in formato PDF (.pdf).');
  }
  if (file.size <= 0) {
    throw new Error('Il file PDF selezionato è vuoto.');
  }
  if (file.size > MAX_DOC_MEZZO_BYTES) {
    throw new Error('Il file PDF supera la dimensione massima consentita di 15 MB.');
  }

  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  // Controllo intestazione binaria %PDF-
  const header = String.fromCharCode(bytes[0] || 0, bytes[1] || 0, bytes[2] || 0, bytes[3] || 0, bytes[4] || 0);
  if (header !== '%PDF-') {
    throw new Error('Il file selezionato non è un documento PDF valido.');
  }

  const id = `docmez-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const now = Date.now();
  const cleanTitle = (titolo || '').trim() || file.name.replace(/\.pdf$/i, '').trim() || categoria;
  const metaPayload: DocumentoMezzoMeta = {
    id,
    mezzoId: mezzo.id,
    mezzoSigla: mezzo.sigla,
    mezzoTarga: mezzo.targa || undefined,
    mezzoModello: mezzo.modello || undefined,
    categoria,
    titolo: cleanTitle.slice(0, 140),
    nomeFile: file.name.slice(0, 140),
    sizeBytes: file.size,
    ...(note?.trim() ? { note: note.trim().slice(0, 400) } : {}),
    ...(scadenza?.trim() ? { scadenza: scadenza.trim() } : {}),
    createdAt: now,
    updatedAt: now,
    ...(uploadedBy?.trim() ? { uploadedBy: uploadedBy.trim().slice(0, 100) } : {}),
  };

  const blob = new Blob([bytes], { type: 'application/pdf' });

  let savedMeta: DocumentoMezzoMeta = metaPayload;
  try {
    const resp = await fetch(API_BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...metaPayload,
        pdfBase64: bytesToBase64(bytes),
      }),
    });
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success) {
      throw new Error(json?.error || 'Errore salvataggio PDF sul server.');
    }
    if (json.item) {
      savedMeta = json.item as DocumentoMezzoMeta;
    }
  } catch (err: any) {
    throw new Error(err?.message || 'Impossibile caricare il PDF sul server.');
  }

  await idbPutDoc(savedMeta, blob);
  const current = memoryMeta ?? (await idbGetAllMeta());
  const next = mergeMetaLists([savedMeta], current);
  emitUpdate(next);
  return savedMeta;
}

export async function deleteDocumentoMezzo(id: string): Promise<DocumentoMezzoMeta[]> {
  try {
    const resp = await fetch(`${API_BASE}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!resp.ok && resp.status !== 404) {
      const json = await resp.json().catch(() => null);
      throw new Error(json?.error || 'Impossibile eliminare il documento.');
    }
  } catch (err: any) {
    throw new Error(err?.message || 'Errore durante l’eliminazione del documento.');
  }

  await idbDeleteDoc(id);
  const current = memoryMeta ?? (await idbGetAllMeta());
  const next = current.filter((d) => d.id !== id);
  emitUpdate(next);
  return next;
}

export async function getDocumentoMezzoObjectUrl(id: string): Promise<{ url: string; revoke: boolean }> {
  try {
    const resp = await fetch(getDocumentoMezzoFileUrl(id, false), { cache: 'no-store' });
    if (resp.ok) {
      const blob = await resp.blob();
      return { url: URL.createObjectURL(blob), revoke: true };
    }
  } catch {
    // Fallback su IndexedDB
  }
  const localBlob = await idbGetBlob(id);
  if (localBlob) {
    return { url: URL.createObjectURL(localBlob), revoke: true };
  }
  throw new Error('File PDF non disponibile.');
}

export async function scaricaDocumentoMezzo(doc: DocumentoMezzoMeta): Promise<void> {
  const { url, revoke } = await getDocumentoMezzoObjectUrl(doc.id);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.nomeFile?.toLowerCase().endsWith('.pdf') ? doc.nomeFile : `${doc.titolo || 'documento'}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    if (revoke) {
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
}

export function useDocumentiMezzi() {
  const [items, setItems] = useState<DocumentoMezzoMeta[]>(() => memoryMeta ?? []);
  const [loading, setLoading] = useState<boolean>(memoryMeta === null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const loaded = await hydrateDocumentiMezzi();
      setItems(loaded);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const onUpdated = (e: Event) => {
      const custom = e as CustomEvent<DocumentoMezzoMeta[]>;
      if (Array.isArray(custom.detail)) {
        setItems(custom.detail);
      } else if (memoryMeta) {
        setItems(memoryMeta);
      }
    };
    window.addEventListener(DOCUMENTI_MEZZI_EVENT, onUpdated);
    void refresh();
    return () => {
      window.removeEventListener(DOCUMENTI_MEZZI_EVENT, onUpdated);
    };
  }, [refresh]);

  return { items, loading, refresh };
}

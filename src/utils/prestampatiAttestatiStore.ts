import {
  ModelloAttestatoCategoria,
  PrestampatoAttestatoArchivio,
  TipologiaCorso
} from '../types/adminTypes';
import {
  base64ToUint8ArraySafe,
  caricaPdfPrestampatoBytes,
  getModelliAttestatiCategoria,
  slugificaTipologiaCorso,
  uint8ArrayToBase64
} from './modelliAttestatiStore';

const LS_KEY_PRESTAMPATI = 'CROCE_ORO_PRESTAMPATI_ATTESTATI';
const LS_KEY_PRESTAMPATI_UPDATED_AT = 'CROCE_ORO_PRESTAMPATI_ATTESTATI_UPDATED_AT';
const IDB_NAME = 'CroceOroPrestampatiAttestatiDB';
const IDB_STORE = 'pdfs';
const MAX_INLINE_PDF_BASE64_LEN = 260_000; // ~195 KB binari
const MAX_TOTAL_CLOUD_INLINE_LEN = 280_000; // prudente sotto il limite shard config Firestore

export const EVENTO_PRESTAMPATI_ATTESTATI_UPDATED = 'croceoro_prestampati_attestati_updated';

export function normalizzaNomeFilePdf(fileName: string): string {
  return String(fileName || '').trim().toLowerCase();
}

export function assicuraEstensionePdf(fileName: string): string {
  const clean = String(fileName || '').trim();
  if (!clean) return 'prestampato.pdf';
  return /\.pdf$/i.test(clean) ? clean : `${clean}.pdf`;
}

export function slugificaNomeFilePdf(fileName: string): string {
  const senzaExt = String(fileName || 'prestampato')
    .trim()
    .replace(/\.pdf$/i, '');
  return slugificaTipologiaCorso(senzaExt).slice(0, 72) || 'prestampato';
}

export function formattaPesoPdf(bytes: number): string {
  const val = Math.max(0, Number(bytes) || 0);
  if (val >= 1024 * 1024) {
    return `${(val / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(val / 1024))} KB`;
}

function openPrestampatiDB(): Promise<IDBDatabase> {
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
    req.onerror = () => reject(req.error || new Error('Impossibile aprire IndexedDB prestampati'));
  });
}

export async function salvaPrestampatoBytesInIdb(slug: string, bytes: Uint8Array): Promise<void> {
  try {
    const db = await openPrestampatiDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(bytes, slug);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Errore scrittura PDF prestampato in IndexedDB'));
    });
    db.close();
  } catch {
    // Fallback silenzioso su server/inline
  }
}

export async function leggiPrestampatoBytesDaIdb(slug: string): Promise<Uint8Array | null> {
  try {
    const db = await openPrestampatiDB();
    const res = await new Promise<any>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(slug);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (res instanceof Uint8Array) return res;
    if (res instanceof ArrayBuffer) return new Uint8Array(res);
    return null;
  } catch {
    return null;
  }
}

export async function eliminaPrestampatoBytesDaIdb(slug: string): Promise<void> {
  try {
    const db = await openPrestampatiDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(slug);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {}
}

function normalizzaRecordPrestampato(raw: any): PrestampatoAttestatoArchivio | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
  const fileName = typeof raw.fileName === 'string' ? raw.fileName.trim() : '';
  if (!id || !fileName) return null;
  const nomeNormalizzato = normalizzaNomeFilePdf(raw.nomeNormalizzato || fileName);
  const slug =
    typeof raw.slug === 'string' && raw.slug.trim()
      ? raw.slug.trim()
      : slugificaNomeFilePdf(fileName);
  const now = Date.now();
  return {
    id,
    fileName,
    nomeNormalizzato,
    slug,
    fileSize:
      Number.isFinite(Number(raw.fileSize)) && Number(raw.fileSize) > 0
        ? Math.round(Number(raw.fileSize))
        : 0,
    ...(typeof raw.tipologiaOrigine === 'string' && raw.tipologiaOrigine.trim()
      ? { tipologiaOrigine: raw.tipologiaOrigine.trim() }
      : {}),
    ...(typeof raw.pdfBase64Inline === 'string' && raw.pdfBase64Inline.length > 100
      ? { pdfBase64Inline: raw.pdfBase64Inline }
      : {}),
    createdAt:
      Number.isFinite(Number(raw.createdAt)) && Number(raw.createdAt) > 0
        ? Number(raw.createdAt)
        : now,
    updatedAt:
      Number.isFinite(Number(raw.updatedAt)) && Number(raw.updatedAt) > 0
        ? Number(raw.updatedAt)
        : now,
    ...(typeof raw.updatedBy === 'string' && raw.updatedBy.trim()
      ? { updatedBy: raw.updatedBy.trim() }
      : {})
  };
}

function deduplicaListaPerNome(lista: PrestampatoAttestatoArchivio[]): PrestampatoAttestatoArchivio[] {
  const seen = new Set<string>();
  const out: PrestampatoAttestatoArchivio[] = [];
  for (const item of lista) {
    const key = normalizzaNomeFilePdf(item.fileName);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ ...item, nomeNormalizzato: key });
  }
  return out;
}

export function getPrestampatiAttestati(): PrestampatoAttestatoArchivio[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LS_KEY_PRESTAMPATI);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return deduplicaListaPerNome(
      parsed
        .map(normalizzaRecordPrestampato)
        .filter((x): x is PrestampatoAttestatoArchivio => Boolean(x))
    );
  } catch {
    return [];
  }
}

export function getPrestampatiAttestatiUpdatedAt(): number {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return 0;
  try {
    return Number(localStorage.getItem(LS_KEY_PRESTAMPATI_UPDATED_AT) || 0) || 0;
  } catch {
    return 0;
  }
}

export function sanitizzaPrestampatiPerCloud(
  lista: PrestampatoAttestatoArchivio[]
): PrestampatoAttestatoArchivio[] {
  if (!Array.isArray(lista)) return [];
  const norm = deduplicaListaPerNome(
    lista
      .map(normalizzaRecordPrestampato)
      .filter((x): x is PrestampatoAttestatoArchivio => Boolean(x))
  );
  let totalInline = 0;
  return norm.map((item) => {
    const clone: PrestampatoAttestatoArchivio = { ...item };
    if (clone.pdfBase64Inline) {
      if (
        clone.pdfBase64Inline.length <= MAX_INLINE_PDF_BASE64_LEN &&
        totalInline + clone.pdfBase64Inline.length <= MAX_TOTAL_CLOUD_INLINE_LEN
      ) {
        totalInline += clone.pdfBase64Inline.length;
      } else {
        delete clone.pdfBase64Inline;
      }
    }
    return clone;
  });
}

export function preservaPdfInlinePrestampatiLocali(
  incoming: PrestampatoAttestatoArchivio[],
  existing: PrestampatoAttestatoArchivio[]
): PrestampatoAttestatoArchivio[] {
  if (!Array.isArray(incoming)) return [];
  const prevByNorm = new Map<string, PrestampatoAttestatoArchivio>();
  (existing || []).forEach((item) => {
    if (item?.fileName) prevByNorm.set(normalizzaNomeFilePdf(item.fileName), item);
  });
  return deduplicaListaPerNome(
    incoming
      .map((raw) => {
        const norm = normalizzaRecordPrestampato(raw);
        if (!norm) return null;
        if (!norm.pdfBase64Inline) {
          const prev = prevByNorm.get(norm.nomeNormalizzato);
          if (prev?.pdfBase64Inline) {
            return { ...norm, pdfBase64Inline: prev.pdfBase64Inline };
          }
        }
        return norm;
      })
      .filter((x): x is PrestampatoAttestatoArchivio => Boolean(x))
  );
}

export function salvaPrestampatiAttestati(
  lista: PrestampatoAttestatoArchivio[],
  updatedAt?: number
): { lista: PrestampatoAttestatoArchivio[]; updatedAt: number } {
  const ts = updatedAt || Date.now();
  const pulita = deduplicaListaPerNome(
    (lista || [])
      .map(normalizzaRecordPrestampato)
      .filter((x): x is PrestampatoAttestatoArchivio => Boolean(x))
  );

  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LS_KEY_PRESTAMPATI, JSON.stringify(pulita));
      localStorage.setItem(LS_KEY_PRESTAMPATI_UPDATED_AT, String(ts));
    } catch {
      // Se localStorage fosse quasi pieno, salva senza pdfBase64Inline (i PDF restano in IndexedDB e su server)
      try {
        const lean = pulita.map((item) => {
          const c = { ...item };
          delete c.pdfBase64Inline;
          return c;
        });
        localStorage.setItem(LS_KEY_PRESTAMPATI, JSON.stringify(lean));
        localStorage.setItem(LS_KEY_PRESTAMPATI_UPDATED_AT, String(ts));
      } catch {}
    }
    try {
      window.dispatchEvent(
        new CustomEvent(EVENTO_PRESTAMPATI_ATTESTATI_UPDATED, {
          detail: { lista: pulita, updatedAt: ts }
        })
      );
    } catch {}
  }

  return { lista: pulita, updatedAt: ts };
}

export function applicaPrestampatiAttestatiDaSync(
  incoming?: PrestampatoAttestatoArchivio[] | null,
  incomingUpdatedAt?: number
): PrestampatoAttestatoArchivio[] {
  if (!Array.isArray(incoming)) return getPrestampatiAttestati();
  const localTs = getPrestampatiAttestatiUpdatedAt();
  const remoteTs = Number(incomingUpdatedAt || 0);
  if (localTs > 0 && remoteTs > 0 && remoteTs < localTs) {
    return getPrestampatiAttestati();
  }
  const current = getPrestampatiAttestati();
  const merged = preservaPdfInlinePrestampatiLocali(incoming, current);
  const saved = salvaPrestampatiAttestati(merged, remoteTs || Date.now());
  return saved.lista;
}

function generaSlugUnico(fileName: string, esistenti: PrestampatoAttestatoArchivio[]): string {
  const base = slugificaNomeFilePdf(fileName);
  const used = new Set(esistenti.map((x) => x.slug));
  if (!used.has(base)) return base;
  let i = 2;
  while (used.has(`${base}-${i}`)) i += 1;
  return `${base}-${i}`.slice(0, 80);
}

/**
 * Archivia automaticamente un PDF prestampato PULITO (senza personalizzazioni)
 * solo se il suo nome file (normalizzato) non è già presente nell'elenco.
 */
export async function archiviaPrestampatoSeNuovo(params: {
  fileName: string;
  pdfBytes: Uint8Array;
  tipologiaOrigine?: TipologiaCorso | string;
  apiBaseUrl?: string;
  operatore?: string;
}): Promise<{
  aggiunto: boolean;
  item: PrestampatoAttestatoArchivio;
  lista: PrestampatoAttestatoArchivio[];
  updatedAt: number;
  salvatoSuServer: boolean;
}> {
  const fileNamePulito = assicuraEstensionePdf(params.fileName);
  const nomeNorm = normalizzaNomeFilePdf(fileNamePulito);
  const current = getPrestampatiAttestati();
  const esistente = current.find((x) => normalizzaNomeFilePdf(x.fileName) === nomeNorm);

  if (esistente) {
    // Garantiamo comunque che i byte locali siano presenti se mancanti
    const cached = await leggiPrestampatoBytesDaIdb(esistente.slug);
    if (!cached && params.pdfBytes?.length > 100) {
      await salvaPrestampatoBytesInIdb(esistente.slug, params.pdfBytes);
    }
    return {
      aggiunto: false,
      item: esistente,
      lista: current,
      updatedAt: getPrestampatiAttestatiUpdatedAt(),
      salvatoSuServer: true
    };
  }

  const pdfBytes = params.pdfBytes;
  const header = String.fromCharCode(
    pdfBytes[0] || 0,
    pdfBytes[1] || 0,
    pdfBytes[2] || 0,
    pdfBytes[3] || 0
  );
  if (header !== '%PDF') {
    throw new Error('Il file selezionato non è un documento PDF valido.');
  }
  if (pdfBytes.length > 15 * 1024 * 1024) {
    throw new Error('Il file PDF supera il limite massimo di 15 MB.');
  }

  const slug = generaSlugUnico(fileNamePulito, current);
  await salvaPrestampatoBytesInIdb(slug, pdfBytes);

  const pdfBase64 = uint8ArrayToBase64(pdfBytes);
  let salvatoSuServer = false;
  if (typeof fetch === 'function') {
    try {
      const base = params.apiBaseUrl ? params.apiBaseUrl.replace(/\/$/, '') : '';
      const resp = await fetch(`${base}/api/prestampati-archivio/${encodeURIComponent(slug)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pdfBase64,
          fileName: fileNamePulito,
          tipologiaOrigine: params.tipologiaOrigine || ''
        })
      });
      if (resp.ok) {
        const data = await resp.json();
        salvatoSuServer = Boolean(data?.success);
      }
    } catch {}
  }

  const now = Date.now();
  const nuovo: PrestampatoAttestatoArchivio = {
    id: `pre_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    fileName: fileNamePulito,
    nomeNormalizzato: nomeNorm,
    slug,
    fileSize: pdfBytes.length,
    ...(params.tipologiaOrigine ? { tipologiaOrigine: params.tipologiaOrigine } : {}),
    ...(pdfBase64.length <= MAX_INLINE_PDF_BASE64_LEN ? { pdfBase64Inline: pdfBase64 } : {}),
    createdAt: now,
    updatedAt: now,
    ...(params.operatore ? { updatedBy: params.operatore } : {})
  };

  const saved = salvaPrestampatiAttestati([nuovo, ...current], now);
  return {
    aggiunto: true,
    item: nuovo,
    lista: saved.lista,
    updatedAt: saved.updatedAt,
    salvatoSuServer
  };
}

/**
 * Sincronizza automaticamente in Prestampati Attestati tutti i PDF puliti
 * già presenti nei modelli dei vari corsi/categorie (senza duplicati per nome file).
 */
export async function sincronizzaPrestampatiDaModelli(
  mappaModelli?: Record<string, ModelloAttestatoCategoria>,
  apiBaseUrl: string = '',
  operatore?: string
): Promise<{
  aggiunti: number;
  lista: PrestampatoAttestatoArchivio[];
  updatedAt: number;
}> {
  const modelli = mappaModelli || getModelliAttestatiCategoria();
  let aggiunti = 0;
  let lastLista = getPrestampatiAttestati();
  let lastUpdatedAt = getPrestampatiAttestatiUpdatedAt();
  const presentiNorm = new Set(lastLista.map((x) => normalizzaNomeFilePdf(x.fileName)));

  for (const modello of Object.values(modelli || {})) {
    if (!modello || !modello.hasPdfFile || !modello.fileName) continue;
    const norm = normalizzaNomeFilePdf(assicuraEstensionePdf(modello.fileName));
    if (!norm || presentiNorm.has(norm)) continue;

    const bytes = await caricaPdfPrestampatoBytes(modello, apiBaseUrl);
    if (!bytes || bytes.length < 100) continue;

    try {
      const res = await archiviaPrestampatoSeNuovo({
        fileName: modello.fileName,
        pdfBytes: bytes,
        tipologiaOrigine: modello.tipologia,
        apiBaseUrl,
        operatore: operatore || modello.updatedBy
      });
      if (res.aggiunto) {
        aggiunti += 1;
        presentiNorm.add(norm);
        lastLista = res.lista;
        lastUpdatedAt = res.updatedAt;
      }
    } catch {
      // Continua con gli altri modelli
    }
  }

  return {
    aggiunti,
    lista: lastLista,
    updatedAt: lastUpdatedAt
  };
}

/**
 * Carica i byte del file PDF pulito archiviato cercando in:
 * 1) IndexedDB locale
 * 2) Campo pdfBase64Inline
 * 3) Endpoint backend /api/prestampati-archivio/:slug
 * 4) Fallback da eventuale modello corso avente lo stesso nome file
 */
export async function caricaPrestampatoArchivioBytes(
  item: PrestampatoAttestatoArchivio,
  apiBaseUrl: string = ''
): Promise<Uint8Array | null> {
  if (!item) return null;

  // 1. IndexedDB locale
  const localBytes = await leggiPrestampatoBytesDaIdb(item.slug);
  if (localBytes && localBytes.length > 100) {
    return localBytes;
  }

  // 2. Inline base64
  if (item.pdfBase64Inline && item.pdfBase64Inline.length > 100) {
    try {
      const bytes = base64ToUint8ArraySafe(item.pdfBase64Inline);
      if (bytes.length > 100) {
        await salvaPrestampatoBytesInIdb(item.slug, bytes);
        return bytes;
      }
    } catch {}
  }

  // 3. Server Express
  if (typeof fetch === 'function') {
    try {
      const base = apiBaseUrl ? apiBaseUrl.replace(/\/$/, '') : '';
      const resp = await fetch(
        `${base}/api/prestampati-archivio/${encodeURIComponent(item.slug)}`,
        { cache: 'no-store' }
      );
      if (resp.ok) {
        const data = await resp.json();
        if (data?.success && typeof data.pdfBase64 === 'string' && data.pdfBase64.length > 100) {
          const bytes = base64ToUint8ArraySafe(data.pdfBase64);
          await salvaPrestampatoBytesInIdb(item.slug, bytes);
          return bytes;
        }
      }
    } catch {}
  }

  // 4. Fallback dal modello corso che ha lo stesso nome file
  const targetNorm = normalizzaNomeFilePdf(item.fileName);
  const modelli = getModelliAttestatiCategoria();
  for (const mod of Object.values(modelli || {})) {
    if (mod?.hasPdfFile && mod.fileName && normalizzaNomeFilePdf(mod.fileName) === targetNorm) {
      const bytes = await caricaPdfPrestampatoBytes(mod, apiBaseUrl);
      if (bytes && bytes.length > 100) {
        await salvaPrestampatoBytesInIdb(item.slug, bytes);
        return bytes;
      }
    }
  }

  return null;
}

export async function eliminaPrestampatoArchivio(
  id: string,
  apiBaseUrl: string = ''
): Promise<{ lista: PrestampatoAttestatoArchivio[]; updatedAt: number }> {
  const current = getPrestampatiAttestati();
  const target = current.find((x) => x.id === id);
  if (target) {
    await eliminaPrestampatoBytesDaIdb(target.slug);
    if (typeof fetch === 'function') {
      try {
        const base = apiBaseUrl ? apiBaseUrl.replace(/\/$/, '') : '';
        await fetch(`${base}/api/prestampati-archivio/${encodeURIComponent(target.slug)}`, {
          method: 'DELETE'
        });
      } catch {}
    }
  }
  const next = current.filter((x) => x.id !== id);
  return salvaPrestampatiAttestati(next);
}

export function rinominaPrestampatoArchivio(
  id: string,
  nuovoNome: string,
  operatore?: string
): {
  ok: boolean;
  errore?: string;
  lista: PrestampatoAttestatoArchivio[];
  updatedAt: number;
} {
  const current = getPrestampatiAttestati();
  const fileNamePulito = assicuraEstensionePdf(nuovoNome);
  const nomeNorm = normalizzaNomeFilePdf(fileNamePulito);
  const duplicato = current.find(
    (x) => x.id !== id && normalizzaNomeFilePdf(x.fileName) === nomeNorm
  );
  if (duplicato) {
    return {
      ok: false,
      errore: `Esiste già un file PDF prestampato chiamato "${duplicato.fileName}".`,
      lista: current,
      updatedAt: getPrestampatiAttestatiUpdatedAt()
    };
  }
  const now = Date.now();
  const next = current.map((x) =>
    x.id === id
      ? {
          ...x,
          fileName: fileNamePulito,
          nomeNormalizzato: nomeNorm,
          updatedAt: now,
          ...(operatore ? { updatedBy: operatore } : {})
        }
      : x
  );
  const saved = salvaPrestampatiAttestati(next, now);
  return { ok: true, lista: saved.lista, updatedAt: saved.updatedAt };
}

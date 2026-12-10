import { Volontario } from '../components/DatabaseVolontariModal';

export type LivelloVisibilitaLink = 'direttivo' | 'volontari' | 'pubblico';

export type CategoriaLinkRisorsa =
  | 'Dropbox / Cloud'
  | 'CFR Toscana / Protezione Civile'
  | 'Modulistica & Documenti'
  | 'Formazione & Manuali'
  | 'Enti & Portali Istituzionali'
  | 'Altro';

export const CATEGORIE_LINK_RISORSA: CategoriaLinkRisorsa[] = [
  'Dropbox / Cloud',
  'CFR Toscana / Protezione Civile',
  'Modulistica & Documenti',
  'Formazione & Manuali',
  'Enti & Portali Istituzionali',
  'Altro',
];

export interface LinkRisorsaEsterna {
  id: string;
  titolo: string;
  url: string;
  descrizione?: string;
  categoria: CategoriaLinkRisorsa | string;
  visibilita: LivelloVisibilitaLink;
  /**
   * Valido solo quando visibilita === 'volontari':
   * - true: visibile a tutti i volontari e dipendenti con accesso app
   * - false: visibile SOLO ai volontari/dipendenti indicati in volontariAbilitatiIds (oltre a Direttivo/Admin/Presidente)
   */
  accessoTuttiVolontari?: boolean;
  /** Elenco ID volontari/dipendenti autorizzati da Admin o Presidente quando visibilita === 'volontari' e accessoTuttiVolontari === false */
  volontariAbilitatiIds?: string[];
  attivo: boolean;
  ordine?: number;
  creatoDa?: string;
  modificatoDa?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Versione strettamente sanitizzata Zero-PII per la pagina pubblica senza credenziali (/?view=link-pubblici).
 * NON contiene mai link di tipo 'direttivo' o 'volontari', né nomi/ID/email di operatori o volontari.
 */
export interface LinkPubblicoZeroPii {
  id: string;
  titolo: string;
  url: string;
  descrizione?: string;
  categoria: string;
  ordine?: number;
  updatedAt?: string;
}

export const LINK_RISORSE_STORAGE_KEY = 'CROCE_ORO_LINK_RISORSE_ESTERNE_V1';
export const LINK_RISORSE_UPDATED_AT_KEY = 'CROCE_ORO_LINK_RISORSE_UPDATED_AT_V1';
export const LINK_RISORSE_EVENT = 'croce-oro:link-risorse-updated';

/**
 * Valida e normalizza un URL esterno: ammette solo protocolli sicuri http:// o https://.
 * Se l'utente digita "www.dropbox.com/..." aggiunge automaticamente "https://".
 * Rifiuta schemi pericolosi (javascript:, data:, vbscript:, file:, ecc.).
 */
export function sanitizzaUrlEsterno(rawUrl: string): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file|blob):/i.test(trimmed)) return null;

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function normalizzaLinkRisorsa(raw: any): LinkRisorsaEsterna | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 100) : '';
  const titolo = typeof raw.titolo === 'string' ? raw.titolo.trim().slice(0, 140) : '';
  const url = sanitizzaUrlEsterno(raw.url || '');
  if (!id || !titolo || !url) return null;

  const vis: LivelloVisibilitaLink =
    raw.visibilita === 'direttivo' || raw.visibilita === 'volontari' || raw.visibilita === 'pubblico'
      ? raw.visibilita
      : 'direttivo';

  const idsPuliti: string[] = Array.isArray(raw.volontariAbilitatiIds)
    ? Array.from(
        new Set<string>(
          raw.volontariAbilitatiIds
            .filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
            .map((x: string) => x.trim().slice(0, 120))
        )
      )
    : [];

  const nowIso = new Date().toISOString();

  return {
    id,
    titolo,
    url,
    descrizione:
      typeof raw.descrizione === 'string' && raw.descrizione.trim()
        ? raw.descrizione.trim().slice(0, 420)
        : undefined,
    categoria:
      typeof raw.categoria === 'string' && raw.categoria.trim()
        ? raw.categoria.trim().slice(0, 80)
        : 'Altro',
    visibilita: vis,
    accessoTuttiVolontari:
      vis === 'volontari'
        ? raw.accessoTuttiVolontari === undefined
          ? idsPuliti.length === 0
          : Boolean(raw.accessoTuttiVolontari)
        : undefined,
    volontariAbilitatiIds: vis === 'volontari' ? idsPuliti : [],
    attivo: raw.attivo !== false,
    ordine: typeof raw.ordine === 'number' && Number.isFinite(raw.ordine) ? Math.round(raw.ordine) : 0,
    creatoDa:
      typeof raw.creatoDa === 'string' && raw.creatoDa.trim()
        ? raw.creatoDa.trim().slice(0, 120)
        : undefined,
    modificatoDa:
      typeof raw.modificatoDa === 'string' && raw.modificatoDa.trim()
        ? raw.modificatoDa.trim().slice(0, 120)
        : undefined,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt.trim() ? raw.createdAt.trim() : nowIso,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt.trim() ? raw.updatedAt.trim() : nowIso,
  };
}

export function normalizzaListaLinkRisorse(raw: unknown): LinkRisorsaEsterna[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: LinkRisorsaEsterna[] = [];
  for (const item of raw) {
    const clean = normalizzaLinkRisorsa(item);
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id);
      out.push(clean);
    }
  }
  out.sort((a, b) => {
    const ordA = typeof a.ordine === 'number' ? a.ordine : 0;
    const ordB = typeof b.ordine === 'number' ? b.ordine : 0;
    if (ordA !== ordB) return ordA - ordB;
    return (b.updatedAt || '').localeCompare(a.updatedAt || '');
  });
  return out.slice(0, 160);
}

/**
 * Estrae ESCLUSIVAMENTE i link pubblici attivi in formato Zero-PII per pubblicazione
 * sul documento pubblico Firestore `public_raspberry/display_v1` (config.linkPubblici).
 */
export function estraiLinkPubbliciZeroPii(lista: LinkRisorsaEsterna[]): LinkPubblicoZeroPii[] {
  return normalizzaListaLinkRisorse(lista)
    .filter((l) => l.attivo && l.visibilita === 'pubblico')
    .map((l) => ({
      id: l.id,
      titolo: l.titolo,
      url: l.url,
      ...(l.descrizione ? { descrizione: l.descrizione } : {}),
      categoria: l.categoria || 'Altro',
      ...(typeof l.ordine === 'number' ? { ordine: l.ordine } : {}),
      updatedAt: l.updatedAt,
    }));
}

export function normalizzaListaLinkPubbliciZeroPii(raw: unknown): LinkPubblicoZeroPii[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: LinkPubblicoZeroPii[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, any>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 100) : '';
    const titolo = typeof obj.titolo === 'string' ? obj.titolo.trim().slice(0, 140) : '';
    const url = sanitizzaUrlEsterno(obj.url || '');
    if (!id || !titolo || !url || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      titolo,
      url,
      ...(typeof obj.descrizione === 'string' && obj.descrizione.trim()
        ? { descrizione: obj.descrizione.trim().slice(0, 420) }
        : {}),
      categoria:
        typeof obj.categoria === 'string' && obj.categoria.trim()
          ? obj.categoria.trim().slice(0, 80)
          : 'Altro',
      ...(typeof obj.ordine === 'number' && Number.isFinite(obj.ordine) ? { ordine: Math.round(obj.ordine) } : {}),
      ...(typeof obj.updatedAt === 'string' && obj.updatedAt.trim() ? { updatedAt: obj.updatedAt.trim() } : {}),
    });
  }
  out.sort((a, b) => {
    const ordA = typeof a.ordine === 'number' ? a.ordine : 0;
    const ordB = typeof b.ordine === 'number' ? b.ordine : 0;
    if (ordA !== ordB) return ordA - ordB;
    return (b.updatedAt || '').localeCompare(a.updatedAt || '');
  });
  return out.slice(0, 120);
}

export function getLinkRisorse(): LinkRisorsaEsterna[] {
  try {
    const raw = localStorage.getItem(LINK_RISORSE_STORAGE_KEY);
    if (!raw) return [];
    return normalizzaListaLinkRisorse(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function getLinkRisorseUpdatedAt(): number {
  try {
    const raw = localStorage.getItem(LINK_RISORSE_UPDATED_AT_KEY);
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function salvaLinkRisorse(
  lista: LinkRisorsaEsterna[],
  updatedAtMs?: number,
  options?: { dispatchEvent?: boolean }
): LinkRisorsaEsterna[] {
  const clean = normalizzaListaLinkRisorse(lista);
  const ts = typeof updatedAtMs === 'number' && Number.isFinite(updatedAtMs) && updatedAtMs > 0 ? updatedAtMs : Date.now();
  try {
    localStorage.setItem(LINK_RISORSE_STORAGE_KEY, JSON.stringify(clean));
    localStorage.setItem(LINK_RISORSE_UPDATED_AT_KEY, String(ts));
  } catch {}
  if (options?.dispatchEvent !== false && typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(LINK_RISORSE_EVENT, { detail: { linkRisorse: clean, updatedAt: ts } }));
    } catch {}
  }
  return clean;
}

/**
 * Verifica se un profilo appartiene al Consiglio Direttivo, è Presidente o è Amministratore.
 */
export function isUtenteDirettivoOAdmin(params: {
  isAdmin?: boolean;
  isPresidente?: boolean;
  volontario?: {
    id?: string;
    pin?: string;
    caricaConsiglioDirettivo?: string;
    qualifica?: string;
  } | null;
}): boolean {
  if (params.isAdmin || params.isPresidente) return true;
  const v = params.volontario;
  if (!v) return false;
  if (v.pin === '4451' || v.id === 'admin-centrale-root') return true;
  const carica = String(v.caricaConsiglioDirettivo || '').trim().toLowerCase();
  if (
    carica &&
    !['nessuna', 'nessuna carica direttivo', 'nessun incarico', '-', 'nessuna carica'].includes(carica)
  ) {
    return true;
  }
  const qual = String(v.qualifica || '').trim().toLowerCase();
  if (qual.includes('presidente') || qual.includes('direttivo')) return true;
  return false;
}

/**
 * Filtra i link visibili in base al ruolo/identità dell'utente corrente:
 * - Direttivo / Admin / Presidente: vede TUTTI i link attivi (direttivo + volontari + pubblico)
 * - Volontario / Dipendente autenticato: vede TUTTI i link 'pubblico' attivi + i link 'volontari' attivi
 *   per cui `accessoTuttiVolontari === true` OPPURE il proprio `volontarioId` è incluso in `volontariAbilitatiIds`
 * - Ospite non autenticato (senza credenziali): vede SOLO i link 'pubblico' attivi
 */
export function filtraLinkVisibiliPerUtente(
  lista: LinkRisorsaEsterna[],
  utente: {
    autenticato: boolean;
    isDirettivoOAdmin?: boolean;
    volontarioId?: string | null;
  }
): LinkRisorsaEsterna[] {
  const clean = normalizzaListaLinkRisorse(lista).filter((l) => l.attivo);
  if (!utente.autenticato) {
    return clean.filter((l) => l.visibilita === 'pubblico');
  }
  if (utente.isDirettivoOAdmin) {
    return clean;
  }
  const volId = (utente.volontarioId || '').trim();
  return clean.filter((l) => {
    if (l.visibilita === 'pubblico') return true;
    if (l.visibilita === 'volontari') {
      if (l.accessoTuttiVolontari) return true;
      if (volId && Array.isArray(l.volontariAbilitatiIds) && l.volontariAbilitatiIds.includes(volId)) {
        return true;
      }
      return false;
    }
    return false;
  });
}

export function isDedicatedLinkPubbliciUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const search = window.location.search.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return (
    path.includes('/link-pubblici') ||
    path.includes('/risorse-pubbliche') ||
    search.includes('view=link-pubblici') ||
    search.includes('view=risorse-pubbliche') ||
    hash.includes('link-pubblici')
  );
}

export function buildLinkPubbliciUrl(baseUrl: string): string {
  const cleanBase = (baseUrl || '').replace(/\/+$/, '');
  return `${cleanBase}/?view=link-pubblici`;
}

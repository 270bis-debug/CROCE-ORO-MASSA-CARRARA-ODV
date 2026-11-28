import { buildPinResetHash } from './hashReset';
import { formatDateTimeItaly } from './italianTime';

/**
 * PIN fisso e non modificabile per tutti i Telefoni di Servizio.
 * Non può essere alterato né dal dispositivo né dall'interfaccia di gestione.
 */
export const PIN_TELEFONO_SERVIZIO = '0000' as const;

export const TELEFONI_SERVIZIO_STORAGE_KEY = 'CROCE_ORO_TELEFONI_SERVIZIO_V1';
export const TELEFONI_SERVIZIO_UPDATED_AT_KEY = 'CROCE_ORO_TELEFONI_SERVIZIO_UPDATED_AT_V1';
export const TELEFONI_SERVIZIO_SESSION_KEY = 'CROCE_ORO_SESSIONE_TELEFONO_SERVIZIO_V1';
export const TELEFONI_SERVIZIO_UPDATED_EVENT = 'croce-oro-telefoni-servizio-updated';

export interface TelefonoServizioProfile {
  id: string; // formato: tel-srv-...
  nome: string;
  sedeId?: string;
  sedeNome?: string;
  mezzoId?: string;
  mezzoSigla?: string;
  mezzoNome?: string;
  note?: string;
  attivo: boolean;
  pin: '0000';
  creatoDa?: string;
  createdAt: string;
  updatedAt: number;
}

export interface TelefonoServizioGpsState {
  telefonoId: string;
  telefonoNome: string;
  sedeNome?: string;
  mezzoSigla?: string;
  lat: number;
  lng: number;
  accuratezza?: number;
  velocita?: number;
  orario: string;
  updatedAtMs: number;
  online: boolean;
}

export interface SessioneTelefonoServizio {
  attivo: boolean;
  telefonoId: string;
  nome: string;
  sedeId?: string;
  sedeNome?: string;
  mezzoId?: string;
  mezzoSigla?: string;
  mezzoNome?: string;
  collegatoAlle: string;
}

export interface CopiaMissioneTelefonoServizio {
  codice: string;
  urgenza: 'ROSSO' | 'GIALLO' | 'VERDE' | 'BIANCO';
  orarioChiamata: string;
  dataInizioServizioSpecifico?: string;
  oraInizioServizioSpecifico?: string;
  dataArrivoRichiestaServizio?: string;
  oraArrivoRichiestaServizio?: string;
  chiamante?: string;
  telefono?: string;
  enteIstituzionale?: string;
  indirizzo: string;
  coordinate?: { lat: number; lng: number };
  destinazione?: string;
  codiceRientro?: string;
  ambito: string;
  sottoAmbitoVet?: string;
  tipologiaServizio?: string;
  numeroSegreteriaSoupRt?: string;
  allertaMeteo?: string;
  specifiche?: string;
  sintesi?: string;
  noteCritiche?: string;
  mezzoAssegnato: string;
  tipoAnimale?: string;
  tipoAnimaleAltro?: string;
  microchip?: string;
  annullata?: boolean;
  motivoAnnullamento?: string;
  completata?: boolean;
  telefoniServizioDestinatariIds?: string[];
  telefoniServizioDestinatariNomi?: string[];
  volontarioAssegnatoEsclusivoNome?: string;
  tempi?: {
    partenza?: string;
    sulPosto?: string;
    partenzaObiettivo?: string;
    arrivoDestinazione?: string;
    fineMissione?: string;
    rientro?: string;
  };
  updatedAtMs?: number;
}

export function isTelefonoServizioId(id: string | undefined | null): boolean {
  return typeof id === 'string' && /^tel-srv-[a-zA-Z0-9_-]{3,80}$/.test(id.trim());
}

export function generaIdTelefonoServizio(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `tel-srv-${Date.now().toString(36)}-${rand}`;
}

export function buildPinHashTelefonoServizio(phoneId: string): string {
  return buildPinResetHash(phoneId, PIN_TELEFONO_SERVIZIO);
}

export function verificaPinTelefonoServizio(pinInput: string): boolean {
  return String(pinInput || '').trim() === PIN_TELEFONO_SERVIZIO;
}

export function normalizzaTelefonoServizio(raw: any): TelefonoServizioProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const idRaw = String(raw.id || '').trim();
  if (!isTelefonoServizioId(idRaw)) return null;
  const nome = String(raw.nome || '').trim().slice(0, 80);
  if (!nome) return null;

  const sedeId = raw.sedeId ? String(raw.sedeId).trim().slice(0, 80) : undefined;
  const sedeNome = raw.sedeNome ? String(raw.sedeNome).trim().slice(0, 120) : undefined;
  const mezzoId = raw.mezzoId ? String(raw.mezzoId).trim().slice(0, 80) : undefined;
  const mezzoSigla = raw.mezzoSigla ? String(raw.mezzoSigla).trim().slice(0, 48) : undefined;
  const mezzoNome = raw.mezzoNome ? String(raw.mezzoNome).trim().slice(0, 120) : undefined;
  const note = raw.note ? String(raw.note).trim().slice(0, 300) : undefined;
  const attivo = raw.attivo !== false;
  const creatoDa = raw.creatoDa ? String(raw.creatoDa).trim().slice(0, 120) : undefined;
  const createdAt =
    typeof raw.createdAt === 'string' && raw.createdAt.trim()
      ? raw.createdAt.trim().slice(0, 40)
      : formatDateTimeItaly(undefined, false);
  const updatedAt =
    typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) && raw.updatedAt > 0
      ? Math.floor(raw.updatedAt)
      : Date.now();

  return {
    id: idRaw,
    nome,
    ...(sedeId ? { sedeId } : {}),
    ...(sedeNome ? { sedeNome } : {}),
    ...(mezzoId ? { mezzoId } : {}),
    ...(mezzoSigla ? { mezzoSigla } : {}),
    ...(mezzoNome ? { mezzoNome } : {}),
    ...(note ? { note } : {}),
    attivo,
    // PIN sempre bloccato su 0000
    pin: PIN_TELEFONO_SERVIZIO,
    ...(creatoDa ? { creatoDa } : {}),
    createdAt,
    updatedAt,
  };
}

export function normalizzaListaTelefoniServizio(list: any): TelefonoServizioProfile[] {
  if (!Array.isArray(list)) return [];
  const map = new Map<string, TelefonoServizioProfile>();
  for (const item of list) {
    const norm = normalizzaTelefonoServizio(item);
    if (!norm) continue;
    const prev = map.get(norm.id);
    if (!prev || norm.updatedAt >= prev.updatedAt) {
      map.set(norm.id, norm);
    }
  }
  return Array.from(map.values())
    .sort((a, b) => a.nome.localeCompare(b.nome, 'it'))
    .slice(0, 80);
}

export function getTelefoniServizio(): TelefonoServizioProfile[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(TELEFONI_SERVIZIO_STORAGE_KEY);
    if (!raw) return [];
    return normalizzaListaTelefoniServizio(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function getTelefoniServizioUpdatedAt(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const n = Number(localStorage.getItem(TELEFONI_SERVIZIO_UPDATED_AT_KEY) || 0);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function salvaTelefoniServizio(
  list: TelefonoServizioProfile[],
  updatedAt?: number,
  options?: { dispatchEvent?: boolean }
): TelefonoServizioProfile[] {
  const clean = normalizzaListaTelefoniServizio(list);
  const ts = typeof updatedAt === 'number' && Number.isFinite(updatedAt) && updatedAt > 0 ? Math.floor(updatedAt) : Date.now();
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(TELEFONI_SERVIZIO_STORAGE_KEY, JSON.stringify(clean));
      localStorage.setItem(TELEFONI_SERVIZIO_UPDATED_AT_KEY, String(ts));
      if (options?.dispatchEvent !== false) {
        window.dispatchEvent(new CustomEvent(TELEFONI_SERVIZIO_UPDATED_EVENT, { detail: { telefoni: clean, updatedAt: ts } }));
      }
    } catch {}
  }
  return clean;
}

export function getSessioneTelefonoServizio(): SessioneTelefonoServizio | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(TELEFONI_SERVIZIO_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.attivo || !isTelefonoServizioId(parsed.telefonoId)) {
      return null;
    }
    return {
      attivo: true,
      telefonoId: String(parsed.telefonoId).trim(),
      nome: String(parsed.nome || 'Telefono di Servizio').trim(),
      ...(parsed.sedeId ? { sedeId: String(parsed.sedeId).trim() } : {}),
      ...(parsed.sedeNome ? { sedeNome: String(parsed.sedeNome).trim() } : {}),
      ...(parsed.mezzoId ? { mezzoId: String(parsed.mezzoId).trim() } : {}),
      ...(parsed.mezzoSigla ? { mezzoSigla: String(parsed.mezzoSigla).trim() } : {}),
      ...(parsed.mezzoNome ? { mezzoNome: String(parsed.mezzoNome).trim() } : {}),
      collegatoAlle: String(parsed.collegatoAlle || formatDateTimeItaly(undefined, false)),
    };
  } catch {
    return null;
  }
}

export function salvaSessioneTelefonoServizio(sessione: SessioneTelefonoServizio | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!sessione || !sessione.attivo) {
      localStorage.removeItem(TELEFONI_SERVIZIO_SESSION_KEY);
    } else {
      localStorage.setItem(TELEFONI_SERVIZIO_SESSION_KEY, JSON.stringify(sessione));
    }
  } catch {}
}

function normalizzaSiglaMezzo(val?: string | null): string {
  const s = String(val || '').trim().toUpperCase();
  if (!s) return '';
  // Estrae la sigla iniziale prima di " - " o " (" se presente (es. "T4606 - Ambulanza Vet" -> "T4606")
  const primary = s.split(/\s+[-–—(]/)[0]?.trim() || s;
  return primary.replace(/\s+/g, ' ');
}

/**
 * Restituisce tutti i Telefoni di Servizio ATTIVI abbinati automaticamente al mezzo indicato.
 */
export function risolviTelefoniServizioPerMezzo(
  telefoni: TelefonoServizioProfile[],
  mezzoAssegnato?: string | null
): TelefonoServizioProfile[] {
  const targetNorm = normalizzaSiglaMezzo(mezzoAssegnato);
  const targetFull = String(mezzoAssegnato || '').trim().toUpperCase();
  if (!targetNorm && !targetFull) return [];

  return (Array.isArray(telefoni) ? telefoni : []).filter((t) => {
    if (!t || !t.attivo) return false;
    const tSigla = normalizzaSiglaMezzo(t.mezzoSigla);
    const tNome = String(t.mezzoNome || '').trim().toUpperCase();
    if (!tSigla && !tNome) return false;
    if (tSigla && (tSigla === targetNorm || targetFull === tSigla || targetFull.startsWith(`${tSigla} `) || targetFull.startsWith(`${tSigla}-`))) {
      return true;
    }
    if (tNome && (tNome === targetFull || targetFull.includes(tNome) || (targetNorm && tNome.startsWith(targetNorm)))) {
      return true;
    }
    return false;
  });
}

/**
 * Determina se una missione attiva deve essere visualizzata in copia (sola lettura)
 * su un determinato Telefono di Servizio.
 */
export function isMissioneVisibileATelefonoServizio(
  missione: {
    codice?: string;
    mezzoAssegnato?: string;
    archiviata?: boolean;
    telefoniServizioDestinatariIds?: string[];
  } | null | undefined,
  telefono: Pick<TelefonoServizioProfile, 'id' | 'mezzoSigla' | 'mezzoNome' | 'attivo'> | null | undefined
): boolean {
  if (!missione || !missione.codice || missione.archiviata) return false;
  if (!telefono || !telefono.id) return false;
  if (telefono.attivo === false) return false;

  // Se la Centrale ha specificato esplicitamente l'elenco dei Telefoni di Servizio destinatari (anche vuoto), rispetta quello
  if (Array.isArray(missione.telefoniServizioDestinatariIds)) {
    return missione.telefoniServizioDestinatariIds.includes(telefono.id);
  }

  // Fallback per missioni create senza array esplicito: abbina automaticamente per mezzo
  const matched = risolviTelefoniServizioPerMezzo(
    [
      {
        id: telefono.id,
        nome: telefono.id,
        mezzoSigla: telefono.mezzoSigla,
        mezzoNome: telefono.mezzoNome,
        attivo: true,
        pin: PIN_TELEFONO_SERVIZIO,
        createdAt: '',
        updatedAt: 0,
      },
    ],
    missione.mezzoAssegnato
  );
  return matched.length > 0;
}

/**
 * Crea uno snapshot pulito della missione da inviare in copia (sola lettura) al Telefono di Servizio.
 */
export function buildCopiaMissionePerTelefonoServizio(
  missione: any,
  tempi?: any
): CopiaMissioneTelefonoServizio | null {
  if (!missione || typeof missione !== 'object' || !missione.codice) return null;
  const cleanTempi =
    tempi && typeof tempi === 'object'
      ? {
          ...(tempi.partenza ? { partenza: String(tempi.partenza).slice(0, 32) } : {}),
          ...(tempi.sulPosto ? { sulPosto: String(tempi.sulPosto).slice(0, 32) } : {}),
          ...(tempi.partenzaObiettivo ? { partenzaObiettivo: String(tempi.partenzaObiettivo).slice(0, 32) } : {}),
          ...(tempi.arrivoDestinazione ? { arrivoDestinazione: String(tempi.arrivoDestinazione).slice(0, 32) } : {}),
          ...(tempi.fineMissione ? { fineMissione: String(tempi.fineMissione).slice(0, 32) } : {}),
          ...(tempi.rientro ? { rientro: String(tempi.rientro).slice(0, 32) } : {}),
        }
      : undefined;

  const coord =
    missione.coordinate &&
    typeof missione.coordinate.lat === 'number' &&
    typeof missione.coordinate.lng === 'number'
      ? { lat: Number(missione.coordinate.lat), lng: Number(missione.coordinate.lng) }
      : undefined;

  return {
    codice: String(missione.codice).slice(0, 48),
    urgenza: (['ROSSO', 'GIALLO', 'VERDE', 'BIANCO'].includes(String(missione.urgenza || '').toUpperCase())
      ? String(missione.urgenza).toUpperCase()
      : 'VERDE') as 'ROSSO' | 'GIALLO' | 'VERDE' | 'BIANCO',
    orarioChiamata: String(missione.orarioChiamata || '').slice(0, 32),
    ...(missione.dataInizioServizioSpecifico ? { dataInizioServizioSpecifico: String(missione.dataInizioServizioSpecifico).slice(0, 24) } : {}),
    ...(missione.oraInizioServizioSpecifico ? { oraInizioServizioSpecifico: String(missione.oraInizioServizioSpecifico).slice(0, 16) } : {}),
    ...(missione.dataArrivoRichiestaServizio ? { dataArrivoRichiestaServizio: String(missione.dataArrivoRichiestaServizio).slice(0, 24) } : {}),
    ...(missione.oraArrivoRichiestaServizio ? { oraArrivoRichiestaServizio: String(missione.oraArrivoRichiestaServizio).slice(0, 16) } : {}),
    ...(missione.chiamante ? { chiamante: String(missione.chiamante).slice(0, 120) } : {}),
    ...(missione.telefono ? { telefono: String(missione.telefono).slice(0, 40) } : {}),
    ...(missione.enteIstituzionale ? { enteIstituzionale: String(missione.enteIstituzionale).slice(0, 120) } : {}),
    indirizzo: String(missione.indirizzo || '').slice(0, 260),
    ...(coord ? { coordinate: coord } : {}),
    ...(missione.destinazione ? { destinazione: String(missione.destinazione).slice(0, 220) } : {}),
    ...(missione.codiceRientro ? { codiceRientro: String(missione.codiceRientro).slice(0, 40) } : {}),
    ambito: String(missione.ambito || '').slice(0, 120),
    ...(missione.sottoAmbitoVet ? { sottoAmbitoVet: String(missione.sottoAmbitoVet).slice(0, 120) } : {}),
    ...(missione.tipologiaServizio ? { tipologiaServizio: String(missione.tipologiaServizio).slice(0, 120) } : {}),
    ...(missione.numeroSegreteriaSoupRt ? { numeroSegreteriaSoupRt: String(missione.numeroSegreteriaSoupRt).slice(0, 64) } : {}),
    ...(missione.allertaMeteo ? { allertaMeteo: String(missione.allertaMeteo).slice(0, 80) } : {}),
    ...(missione.specifiche ? { specifiche: String(missione.specifiche).slice(0, 400) } : {}),
    ...(missione.sintesi ? { sintesi: String(missione.sintesi).slice(0, 500) } : {}),
    ...(missione.noteCritiche ? { noteCritiche: String(missione.noteCritiche).slice(0, 500) } : {}),
    mezzoAssegnato: String(missione.mezzoAssegnato || '').slice(0, 80),
    ...(missione.tipoAnimale ? { tipoAnimale: String(missione.tipoAnimale).slice(0, 60) } : {}),
    ...(missione.tipoAnimaleAltro ? { tipoAnimaleAltro: String(missione.tipoAnimaleAltro).slice(0, 80) } : {}),
    ...(missione.microchip ? { microchip: String(missione.microchip).slice(0, 40) } : {}),
    ...(missione.annullata ? { annullata: true } : {}),
    ...(missione.motivoAnnullamento ? { motivoAnnullamento: String(missione.motivoAnnullamento).slice(0, 200) } : {}),
    ...(missione.completata ? { completata: true } : {}),
    ...(Array.isArray(missione.telefoniServizioDestinatariIds)
      ? { telefoniServizioDestinatariIds: missione.telefoniServizioDestinatariIds.slice(0, 40) }
      : {}),
    ...(Array.isArray(missione.telefoniServizioDestinatariNomi)
      ? { telefoniServizioDestinatariNomi: missione.telefoniServizioDestinatariNomi.slice(0, 40) }
      : {}),
    ...(missione.volontarioAssegnatoEsclusivoNome
      ? { volontarioAssegnatoEsclusivoNome: String(missione.volontarioAssegnatoEsclusivoNome).slice(0, 100) }
      : {}),
    ...(cleanTempi && Object.keys(cleanTempi).length > 0 ? { tempi: cleanTempi } : {}),
    updatedAtMs: Date.now(),
  };
}

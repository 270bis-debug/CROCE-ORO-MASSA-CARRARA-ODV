import { SedeAssociativaCompleta, TimbraturaVolontario } from '../types/adminTypes';
import { sha256Hex } from './hashReset';
import { formatISODateItaly, formatTimeItaly, parseItalianDateTimeMs } from './italianTime';
import {
  isTimbraturaAttualmentePresente,
  parseTimbraturaDateTimeMs,
} from './raspberryDisplayConfig';

export const RASPBERRY_CODE_STORAGE_KEY = 'CROCE_ORO_RASPBERRY_SEDE_CODE_V1';
export const RASPBERRY_NFC_LOCAL_CACHE_KEY = 'CROCE_ORO_RASPBERRY_NFC_OPTIMISTIC_V1';

const ALPHANUM = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Genera un codice crittografico univoco per il Raspberry Pi della singola sede.
 * Formato: RPI-<PREFISSO_SEDE>-<12 CARATTERI RANDOM>.
 */
export function generaCodiceRaspberrySede(sedeCodiceOrId?: string): string {
  const rawPrefix = String(sedeCodiceOrId || 'SEDE')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^SEDE/, '')
    .slice(0, 6);
  const prefix = rawPrefix || 'SEDE';

  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let rand = '';
  for (let i = 0; i < bytes.length; i++) {
    rand += ALPHANUM[bytes[i] % ALPHANUM.length];
  }
  return `RPI-${prefix}-${rand.slice(0, 4)}-${rand.slice(4, 8)}-${rand.slice(8, 12)}`;
}

/**
 * Normalizza un codice Raspberry prima dell'hashing o della verifica.
 */
export function normalizzaCodiceRaspberry(codice?: string): string {
  return String(codice || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

/**
 * Calcola l'hash SHA-256 (64 hex chars) del codice univoco Raspberry di sede.
 * L'hash è sicuro da pubblicare sui display/board pubbliche; il codice in chiaro resta privato.
 */
export function calcolaHashCodiceRaspberry(codice?: string): string {
  const norm = normalizzaCodiceRaspberry(codice);
  if (!norm || norm.length < 8) return '';
  return sha256Hex(`croceoro:rpi:${norm}`);
}

/**
 * Maschera il codice Raspberry per visualizzazione/log sicuri (es. RPI-••••-X8Q2).
 */
export function maskCodiceRaspberry(codice?: string): string {
  const norm = normalizzaCodiceRaspberry(codice);
  if (!norm) return 'NON-CONFIG';
  if (norm.length <= 8) return `RPI-••••`;
  return `${norm.slice(0, 4)}••••${norm.slice(-4)}`;
}

/**
 * Garantisce che una sede abbia sempre un codice univoco Raspberry, il relativo hash SHA-256
 * e la configurazione lettore NFC inizializzata.
 */
export function ensureSedeRaspberryConfig(sede: SedeAssociativaCompleta): SedeAssociativaCompleta {
  const codiceEsistente = normalizzaCodiceRaspberry(sede.raspberryCodiceSede);
  const codice = codiceEsistente.length >= 10 ? codiceEsistente : generaCodiceRaspberrySede(sede.codice || sede.id);
  const hash = calcolaHashCodiceRaspberry(codice);
  const nfcAttivo = sede.raspberryNfcAttivo !== false;
  const modalita =
    sede.raspberryNfcModalitaLettore === 'hid_usb' ||
    sede.raspberryNfcModalitaLettore === 'pcsc_usb' ||
    sede.raspberryNfcModalitaLettore === 'entrambi'
      ? sede.raspberryNfcModalitaLettore
      : 'entrambi';

  if (
    sede.raspberryCodiceSede === codice &&
    sede.raspberryCodiceHash === hash &&
    sede.raspberryNfcAttivo === nfcAttivo &&
    sede.raspberryNfcModalitaLettore === modalita
  ) {
    return sede;
  }

  return {
    ...sede,
    raspberryCodiceSede: codice,
    raspberryCodiceHash: hash,
    raspberryNfcAttivo: nfcAttivo,
    raspberryNfcModalitaLettore: modalita,
  };
}

/**
 * Legge il codice Raspberry dalla query string (?rpi= / ?rpiCode= / ?codiceRaspberry=)
 * o dal localStorage del Raspberry stesso, salvandolo in locale quando presente in URL.
 */
export function getRaspberryCodeFromUrlOrStorage(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl =
      params.get('rpi') ||
      params.get('rpiCode') ||
      params.get('codiceRaspberry') ||
      params.get('raspberryCode');
    const cleanUrl = normalizzaCodiceRaspberry(fromUrl || '');
    if (cleanUrl.length >= 8) {
      try {
        localStorage.setItem(RASPBERRY_CODE_STORAGE_KEY, cleanUrl);
      } catch {}
      return cleanUrl;
    }
    const stored = normalizzaCodiceRaspberry(localStorage.getItem(RASPBERRY_CODE_STORAGE_KEY) || '');
    return stored.length >= 8 ? stored : null;
  } catch {
    return null;
  }
}

export function saveRaspberryCodeToStorage(codice: string): void {
  if (typeof window === 'undefined') return;
  const clean = normalizzaCodiceRaspberry(codice);
  try {
    if (clean.length >= 8) {
      localStorage.setItem(RASPBERRY_CODE_STORAGE_KEY, clean);
    }
  } catch {}
}

/**
 * Riconosce automaticamente la sede associativa corrispondente al codice univoco del Raspberry Pi
 * confrontando il digest SHA-256 (funziona sia su dati pubblici zero-PII sia su dati privati admin).
 */
export function riconosciSedeDaCodiceRaspberry(
  rpiCode: string | null | undefined,
  sedi: SedeAssociativaCompleta[]
): SedeAssociativaCompleta | null {
  const clean = normalizzaCodiceRaspberry(rpiCode || '');
  if (!clean || clean.length < 8 || !Array.isArray(sedi) || sedi.length === 0) return null;
  const targetHash = calcolaHashCodiceRaspberry(clean);
  if (!targetHash) return null;

  for (const s of sedi) {
    if (!s) continue;
    const storedHash = typeof s.raspberryCodiceHash === 'string' ? s.raspberryCodiceHash.trim().toLowerCase() : '';
    if (storedHash && storedHash === targetHash) {
      return s;
    }
    if (typeof s.raspberryCodiceSede === 'string' && s.raspberryCodiceSede.trim()) {
      if (calcolaHashCodiceRaspberry(s.raspberryCodiceSede) === targetHash) {
        return s;
      }
    }
  }
  return null;
}

// ============================================================================
// IDENTIFICAZIONE NFC VOLONTARIO / DIPENDENTE (SMARTPHONE NFC O BADGE)
// ============================================================================

export function normalizzaTokenNfc(raw?: string): string {
  const cleaned = String(raw || '')
    .replace(/[\r\n\t\u0000-\u001f]/g, '')
    .trim()
    .toUpperCase();
  if (!cleaned) return '';
  // Se è un UID esadecimale separato da : o spazi (es. 04:A1:2B:3C), compatta
  if (/^[0-9A-F]{2}([:\-\s][0-9A-F]{2}){2,15}$/.test(cleaned)) {
    return cleaned.replace(/[:\-\s]/g, '');
  }
  return cleaned;
}

export function calcolaHashTokenNfc(token?: string): string {
  const norm = normalizzaTokenNfc(token);
  if (!norm || norm.length < 3) return '';
  return sha256Hex(`croceoro:nfc:${norm}`);
}

export function getCodiceNfcPersonaleVolontario(vol: {
  id: string;
  matricola?: string;
  codiceNfcBadge?: string;
}): string {
  const custom = normalizzaTokenNfc(vol.codiceNfcBadge);
  if (custom) return custom;
  const mat = normalizzaTokenNfc(vol.matricola);
  if (mat && mat.length >= 2) return `CO-NFC-${mat}`;
  const cleanId = normalizzaTokenNfc(vol.id).replace(/^VOL-/, '');
  return `CO-NFC-${cleanId || 'USR'}`;
}

export interface VolontarioNfcMatchCandidate {
  id: string;
  nome: string;
  cognome: string;
  qualifica?: string;
  matricola?: string;
  codiceNfcBadge?: string;
  nfcBadgeHash?: string;
  nfcPersonalCodeHash?: string;
  approvato?: boolean;
  bloccatoPerTentativi?: boolean;
}

export function matchVolontarioDaScanNfc<T extends VolontarioNfcMatchCandidate>(
  scanRaw: string,
  candidati: T[]
): T | null {
  const norm = normalizzaTokenNfc(scanRaw);
  if (!norm || norm.length < 3 || !Array.isArray(candidati) || candidati.length === 0) return null;

  // Supporta prefissi NDEF (es. "CROCEORO:NFC:...", URL con ?nfc=..., ecc.)
  let extracted = norm;
  if (extracted.includes('NFC=')) {
    const m = /NFC=([A-Z0-9_\-:]+)/.exec(extracted);
    if (m?.[1]) extracted = normalizzaTokenNfc(m[1]);
  } else if (extracted.startsWith('CROCEORO:NFC:')) {
    extracted = normalizzaTokenNfc(extracted.slice('CROCEORO:NFC:'.length));
  }

  const scanHashes = new Set<string>();
  const addHash = (val: string) => {
    const h = calcolaHashTokenNfc(val);
    if (h) scanHashes.add(h);
  };
  addHash(norm);
  addHash(extracted);
  if (extracted.startsWith('CO-NFC-')) {
    addHash(extracted.slice('CO-NFC-'.length));
  } else {
    addHash(`CO-NFC-${extracted}`);
  }

  // 1. Match diretto su codiceNfcBadge o nfcBadgeHash / nfcPersonalCodeHash
  for (const v of candidati) {
    if (!v || !v.id) continue;
    if (v.codiceNfcBadge && normalizzaTokenNfc(v.codiceNfcBadge) === extracted) return v;
    if (v.nfcBadgeHash && scanHashes.has(v.nfcBadgeHash.toLowerCase())) return v;
    if (v.nfcPersonalCodeHash && scanHashes.has(v.nfcPersonalCodeHash.toLowerCase())) return v;

    const personal = getCodiceNfcPersonaleVolontario(v);
    if (personal === extracted || personal === norm) return v;
    if (v.matricola && normalizzaTokenNfc(v.matricola) === extracted) return v;
    if (normalizzaTokenNfc(v.id) === extracted || `CO-NFC-${normalizzaTokenNfc(v.id)}` === extracted) return v;
  }

  return null;
}

export function maskNfcScanTag(raw?: string): string {
  const norm = normalizzaTokenNfc(raw);
  if (!norm) return 'NFC-TAG';
  if (norm.length <= 6) return `•••${norm.slice(-2)}`;
  return `${norm.slice(0, 3)}••••${norm.slice(-3)}`;
}

// ============================================================================
// COSTRUZIONE TIMBRATURA NFC VALIDA (GEOLOCALIZZAZIONE SEDE CERTIFICATA)
// ============================================================================

export function formatDurataOreMinutiSecondi(diffSeconds: number): {
  oreTotali: number;
  oreEMinuti: string;
} {
  const safeSec = Math.max(0, Math.round(diffSeconds));
  const oreTotali = Math.round((safeSec / 3600) * 100) / 100;
  const hh = Math.floor(safeSec / 3600);
  const mm = Math.floor((safeSec % 3600) / 60);
  const ss = safeSec % 60;
  const oreEMinuti = `${hh}h ${String(mm).padStart(2, '0')}m ${String(ss).padStart(2, '0')}s`;
  return { oreTotali, oreEMinuti };
}

export interface EsitoTimbraturaNfc {
  tipo: 'entrata' | 'uscita';
  record: TimbraturaVolontario;
  listaAggiornata: TimbraturaVolontario[];
  messaggio: string;
}

/**
 * Registra o chiude una timbratura NFC validata fisicamente dal lettore NFC del Raspberry Pi di sede.
 * Poiché il passaggio avviene sul computer Raspberry fisicamente installato nella sede riconosciuta,
 * le coordinate GPS e la sede vengono certificate automaticamente dalla sede ufficiale (distanza 0 m).
 */
export function costruisciTimbraturaNfcDaSede(params: {
  volontario: { id: string; nome: string; cognome?: string; qualifica?: string };
  sede: SedeAssociativaCompleta;
  timbratureEsistenti: TimbraturaVolontario[];
  nowDate?: Date;
  raspberryCodiceMascherato?: string;
  origineTesto?: string;
  forcedTipo?: 'entrata' | 'uscita';
  forcedData?: string;
  forcedOrario?: string;
  checkinId?: string;
}): EsitoTimbraturaNfc {
  const now = params.nowDate || new Date();
  const dataCorrente = params.forcedData || formatISODateItaly(now);
  const orarioCorrente = params.forcedOrario || formatTimeItaly(now, true);
  const volId = String(params.volontario.id || '').trim();
  const nomeCompleto = `${params.volontario.nome || ''} ${params.volontario.cognome || ''}`.trim() || 'Volontario';
  const qualifica = String(params.volontario.qualifica || 'Volontario').trim() || 'Volontario';
  const sedeNome = String(params.sede.nome || 'Sede Associativa').trim();
  const coords = {
    lat: Number(params.sede.coordinate?.lat ?? 44.017),
    lng: Number(params.sede.coordinate?.lng ?? 10.15121),
  };
  const rpiLabel = params.raspberryCodiceMascherato || maskCodiceRaspberry(params.sede.raspberryCodiceSede);
  const origine = params.origineTesto || `Lettore NFC Raspberry Sede (${rpiLabel})`;

  const lista = Array.isArray(params.timbratureEsistenti) ? [...params.timbratureEsistenti] : [];

  // Evita duplicati se lo stesso checkinId è già stato applicato
  if (params.checkinId) {
    const dup = lista.find(
      (t) =>
        t &&
        (String(t.id) === `timb-${params.checkinId}` ||
          String(t.note || '').includes(params.checkinId!))
    );
    if (dup) {
      const tipoEsistente: 'entrata' | 'uscita' = dup.orarioUscita ? 'uscita' : 'entrata';
      return {
        tipo: tipoEsistente,
        record: dup,
        listaAggiornata: lista,
        messaggio: `Timbratura NFC già registrata per ${nomeCompleto} presso ${sedeNome}.`,
      };
    }
  }

  // Trova eventuale timbratura aperta (presente) per questo volontario/dipendente
  const openIdx = lista.findIndex((t) => {
    if (!t) return false;
    const samePerson =
      (t.volontarioId && volId && t.volontarioId === volId) ||
      (t.volontarioNome &&
        t.volontarioNome.trim().toLowerCase() === nomeCompleto.toLowerCase());
    if (!samePerson) return false;
    return isTimbraturaAttualmentePresente(t, now);
  });

  const deveChiudere =
    params.forcedTipo === 'uscita'
      ? openIdx >= 0
      : params.forcedTipo === 'entrata'
      ? false
      : openIdx >= 0;

  if (deveChiudere && openIdx >= 0) {
    const aperta = lista[openIdx];
    const startMs =
      parseItalianDateTimeMs(aperta.data, aperta.orarioIngresso) ??
      parseTimbraturaDateTimeMs(aperta.data, aperta.orarioIngresso);
    const endMs =
      parseItalianDateTimeMs(dataCorrente, orarioCorrente) ??
      parseTimbraturaDateTimeMs(dataCorrente, orarioCorrente) ??
      now.getTime();
    let diffSec = startMs !== null ? Math.floor((endMs - startMs) / 1000) : 0;
    if (diffSec < 0) diffSec = 0;
    const { oreTotali, oreEMinuti } = formatDurataOreMinutiSecondi(diffSec);

    const notaExit = `[NFC] Timbratura USCITA validata alle ${orarioCorrente} presso ${sedeNome} tramite ${origine} (Geolocalizzazione sede certificata 0m)${params.checkinId ? ` [${params.checkinId}]` : ''}`;
    const chiusa: TimbraturaVolontario = {
      ...aperta,
      dataUscita: dataCorrente,
      orarioUscita: orarioCorrente,
      sedeUscita: sedeNome,
      coordinateUscita: coords,
      oreTotali,
      oreEMinuti,
      metodoTimbratura: 'nfc',
      raspberrySedeId: params.sede.id,
      raspberryCodiceMascherato: rpiLabel,
      note: aperta.note ? `${aperta.note} • ${notaExit}` : notaExit,
    };
    lista[openIdx] = chiusa;

    return {
      tipo: 'uscita',
      record: chiusa,
      listaAggiornata: lista,
      messaggio: `📡 NFC USCITA VALIDA: ${nomeCompleto} ha timbrato l'uscita alle ${orarioCorrente} presso ${sedeNome} (Totale: ${oreEMinuti} • Geolocalizzazione Sede Certificata).`,
    };
  }

  // Nuova timbratura di ENTRATA
  const newId = params.checkinId
    ? `timb-${params.checkinId}`
    : `timb-nfc-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const nuova: TimbraturaVolontario = {
    id: newId,
    volontarioId: volId,
    volontarioNome: nomeCompleto,
    qualifica,
    data: dataCorrente,
    orarioIngresso: orarioCorrente,
    sede: sedeNome,
    coordinateIngresso: coords,
    modificataDaAdmin: false,
    attivitaSvolta: `Presenza in Sede — ${sedeNome} (NFC)`,
    tipoAttivita: 'manuale',
    metodoTimbratura: 'nfc',
    raspberrySedeId: params.sede.id,
    raspberryCodiceMascherato: rpiLabel,
    note: `[NFC] Timbratura INGRESSO validata alle ${orarioCorrente} presso ${sedeNome} tramite ${origine} (Geolocalizzazione sede certificata 0m)${params.checkinId ? ` [${params.checkinId}]` : ''}`,
  };
  lista.unshift(nuova);

  return {
    tipo: 'entrata',
    record: nuova,
    listaAggiornata: lista,
    messaggio: `📡 NFC ENTRATA VALIDA: ${nomeCompleto} ha timbrato l'ingresso alle ${orarioCorrente} presso ${sedeNome} (Geolocalizzazione Sede Certificata).`,
  };
}

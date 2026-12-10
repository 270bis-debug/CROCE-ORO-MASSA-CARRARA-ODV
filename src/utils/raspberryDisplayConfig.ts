import {
  ComunicazioneBacheca,
  SedeAssociativaCompleta,
  TimbraturaVolontario,
  TurnoSedeOperativa,
} from '../types/adminTypes';
import { addDaysISODate, formatISODateItaly, formatTimeItaly, parseItalianDateTimeMs } from './italianTime';

export interface RaspberryDisplayConfig {
  sezionePredefinitaId: string;
  mostraBachecaAssociativa: boolean;
  mostraBachecaSezione: boolean;
  mostraPresenzeSezione: boolean;
  soloImportantiAssociativa: boolean;
  soloImportantiSezione: boolean;
  finestraUsciti: 'oggi' | '12h' | '24h';
  autoScrollAttivo: boolean;
  velocitaScroll: 'lento' | 'medio' | 'veloce';
  refreshSecondi: number;
  tickerAvvisoCentrale: string;
  updatedBy?: string;
  updatedAtIso?: string;
}

export const RASPBERRY_CONFIG_STORAGE_KEY = 'CROCE_ORO_RASPBERRY_DISPLAY_CONFIG';

export const DEFAULT_RASPBERRY_DISPLAY_CONFIG: RaspberryDisplayConfig = {
  sezionePredefinitaId: 'sede-carrara-fossone',
  mostraBachecaAssociativa: true,
  mostraBachecaSezione: true,
  mostraPresenzeSezione: true,
  soloImportantiAssociativa: false,
  soloImportantiSezione: false,
  finestraUsciti: 'oggi',
  autoScrollAttivo: true,
  velocitaScroll: 'lento',
  refreshSecondi: 30,
  tickerAvvisoCentrale: '',
};

export function sanitizeRaspberryDisplayConfig(
  raw: any,
  fallbackSedeId?: string
): RaspberryDisplayConfig {
  const base = {
    ...DEFAULT_RASPBERRY_DISPLAY_CONFIG,
    ...(fallbackSedeId ? { sezionePredefinitaId: fallbackSedeId } : {}),
  };
  if (!raw || typeof raw !== 'object') return base;

  const finestra =
    raw.finestraUsciti === '12h' || raw.finestraUsciti === '24h' || raw.finestraUsciti === 'oggi'
      ? raw.finestraUsciti
      : base.finestraUsciti;

  const velocita =
    raw.velocitaScroll === 'lento' || raw.velocitaScroll === 'medio' || raw.velocitaScroll === 'veloce'
      ? raw.velocitaScroll
      : base.velocitaScroll;

  const refreshRaw = Number(raw.refreshSecondi);
  const refreshSecondi =
    Number.isFinite(refreshRaw) && refreshRaw >= 15 && refreshRaw <= 300
      ? Math.round(refreshRaw)
      : base.refreshSecondi;

  return {
    sezionePredefinitaId:
      typeof raw.sezionePredefinitaId === 'string' && raw.sezionePredefinitaId.trim()
        ? raw.sezionePredefinitaId.trim().slice(0, 128)
        : base.sezionePredefinitaId,
    mostraBachecaAssociativa:
      typeof raw.mostraBachecaAssociativa === 'boolean'
        ? raw.mostraBachecaAssociativa
        : base.mostraBachecaAssociativa,
    mostraBachecaSezione:
      typeof raw.mostraBachecaSezione === 'boolean'
        ? raw.mostraBachecaSezione
        : base.mostraBachecaSezione,
    mostraPresenzeSezione:
      typeof raw.mostraPresenzeSezione === 'boolean'
        ? raw.mostraPresenzeSezione
        : base.mostraPresenzeSezione,
    soloImportantiAssociativa:
      typeof raw.soloImportantiAssociativa === 'boolean'
        ? raw.soloImportantiAssociativa
        : base.soloImportantiAssociativa,
    soloImportantiSezione:
      typeof raw.soloImportantiSezione === 'boolean'
        ? raw.soloImportantiSezione
        : base.soloImportantiSezione,
    finestraUsciti: finestra,
    autoScrollAttivo:
      typeof raw.autoScrollAttivo === 'boolean' ? raw.autoScrollAttivo : base.autoScrollAttivo,
    velocitaScroll: velocita,
    refreshSecondi,
    tickerAvvisoCentrale:
      typeof raw.tickerAvvisoCentrale === 'string'
        ? raw.tickerAvvisoCentrale.trim().slice(0, 320)
        : '',
    ...(typeof raw.updatedBy === 'string' && raw.updatedBy.trim()
      ? { updatedBy: raw.updatedBy.trim().slice(0, 120) }
      : {}),
    ...(typeof raw.updatedAtIso === 'string' && raw.updatedAtIso.trim()
      ? { updatedAtIso: raw.updatedAtIso.trim().slice(0, 64) }
      : {}),
  };
}

export function loadRaspberryDisplayConfig(fallbackSedeId?: string): RaspberryDisplayConfig {
  try {
    const raw = localStorage.getItem(RASPBERRY_CONFIG_STORAGE_KEY);
    if (raw) {
      return sanitizeRaspberryDisplayConfig(JSON.parse(raw), fallbackSedeId);
    }
  } catch {}
  return sanitizeRaspberryDisplayConfig(null, fallbackSedeId);
}

export function saveRaspberryDisplayConfigLocal(config: RaspberryDisplayConfig): RaspberryDisplayConfig {
  const clean = sanitizeRaspberryDisplayConfig(config);
  try {
    localStorage.setItem(RASPBERRY_CONFIG_STORAGE_KEY, JSON.stringify(clean));
  } catch {}
  return clean;
}

export function buildRaspberryKioskUrl(
  baseUrl: string,
  sedeId?: string,
  raspberryCodiceSede?: string
): string {
  const cleanBase = (baseUrl || '').replace(/\/+$/, '');
  const params = new URLSearchParams();
  params.set('view', 'raspberry');
  if (sedeId && sedeId.trim()) {
    params.set('sede', sedeId.trim());
  }
  if (raspberryCodiceSede && raspberryCodiceSede.trim()) {
    params.set('rpi', raspberryCodiceSede.trim().toUpperCase());
  }
  return `${cleanBase}/?${params.toString()}`;
}

export function isDedicatedRaspberryUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const search = window.location.search.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return (
    path.includes('/raspberry') ||
    path.includes('/display-sezione') ||
    search.includes('view=raspberry') ||
    search.includes('view=display-sezione') ||
    search.includes('raspberry=1') ||
    hash.includes('raspberry')
  );
}

export function getRaspberrySedeIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const s = params.get('sede') || params.get('sezione') || params.get('sedeId');
    return s && s.trim() ? s.trim() : null;
  } catch {
    return null;
  }
}

const GENERIC_SEDE_STOPWORDS = new Set([
  'sede',
  'sedi',
  'sezione',
  'sezioni',
  'operativa',
  'operativo',
  'territoriale',
  'legale',
  'centrale',
  'direzione',
  'generale',
  'autoparco',
  'emergenze',
  'presidio',
  'postazione',
  'croce',
  'oro',
  'massa',
  'odv',
  'h24',
  'localita',
  'via',
  'della',
  'delle',
  'degli',
  'del',
  'di',
  'da',
  'per',
  'con',
  'presso',
]);

function normalizeText(value?: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function extractDistinctiveTokens(sede: Partial<SedeAssociativaCompleta>): string[] {
  const combined = `${sede.id || ''} ${sede.codice || ''} ${sede.nome || ''} ${sede.comune || ''}`;
  const rawTokens = normalizeText(combined).split(' ').filter(Boolean);
  const out = new Set<string>();
  for (const tok of rawTokens) {
    if (tok.length < 4) continue;
    if (/^\d+$/.test(tok)) continue;
    if (GENERIC_SEDE_STOPWORDS.has(tok)) continue;
    out.add(tok);
    // Gestione varianti "lejare" <-> "jare"
    if (tok === 'lejare') out.add('jare');
  }
  return Array.from(out);
}

/**
 * Determina se una comunicazione appartiene alla Bacheca Associativa (Sede Centrale / Tutte le Sezioni).
 */
export function isComunicazioneAssociativaCentrale(com: ComunicazioneBacheca): boolean {
  const tid = normalizeText(com.sezioneTargetId);
  const tnome = normalizeText(com.sezioneTargetNome);
  return (
    !tid ||
    tid === 'tutte' ||
    tid === 'all' ||
    tid === 'generale' ||
    tid === 'associazione' ||
    tid === 'sede centrale' ||
    tnome.includes('tutte le sezioni') ||
    tnome.includes('sede centrale')
  );
}

/**
 * Determina se una comunicazione appartiene alla Bacheca della singola Sezione specificata.
 */
export function matchesComunicazioneSezione(
  com: ComunicazioneBacheca,
  sede: SedeAssociativaCompleta | null | undefined
): boolean {
  if (!sede) return false;
  if (isComunicazioneAssociativaCentrale(com)) return false;

  const targetId = String(com.sezioneTargetId || '').trim().toLowerCase();
  const sedeId = String(sede.id || '').trim().toLowerCase();
  if (targetId && sedeId && targetId === sedeId) return true;

  const normTargetNome = normalizeText(com.sezioneTargetNome);
  const normSedeNome = normalizeText(sede.nome);
  if (normTargetNome && normSedeNome) {
    if (normTargetNome === normSedeNome || normTargetNome.includes(normSedeNome) || normSedeNome.includes(normTargetNome)) {
      return true;
    }
  }

  const sedeTokens = extractDistinctiveTokens(sede);
  if (sedeTokens.length > 0) {
    const haystack = `${normalizeText(com.sezioneTargetId)} ${normTargetNome}`;
    return sedeTokens.some((tok) => haystack.includes(tok));
  }

  return false;
}

/**
 * Abbina in modo intelligente una timbratura (campo `sede` / `sedeUscita`) alla singola Sezione selezionata.
 * Gestisce automaticamente nomi abbreviati o storici (es. "Le Jare", "Ronchi", "Fossone", "Carrara", "Monteverde").
 */
export function matchesSedeTimbratura(
  timbratura: Pick<TimbraturaVolontario, 'sede' | 'sedeUscita'>,
  sede: SedeAssociativaCompleta | null | undefined
): boolean {
  if (!sede) return true;
  const testoSedeTimb = normalizeText(`${timbratura.sede || ''} ${timbratura.sedeUscita || ''}`);
  if (!testoSedeTimb) return false;

  const normSedeNome = normalizeText(sede.nome);
  const normSedeId = normalizeText(sede.id);
  const normSedeCodice = normalizeText(sede.codice);

  if (normSedeNome && (testoSedeTimb.includes(normSedeNome) || normSedeNome.includes(testoSedeTimb))) {
    return true;
  }
  if (normSedeId && testoSedeTimb.includes(normSedeId)) return true;
  if (normSedeCodice && testoSedeTimb.includes(normSedeCodice)) return true;

  const sedeTokens = extractDistinctiveTokens(sede);
  if (sedeTokens.length > 0) {
    return sedeTokens.some((tok) => testoSedeTimb.includes(tok));
  }

  // Fallback sul comune se la sede non ha token distintivi più specifici
  const normComune = normalizeText(sede.comune);
  if (normComune && normComune.length >= 4 && testoSedeTimb.includes(normComune)) {
    return true;
  }

  return false;
}

/**
 * Verifica se una timbratura chiusa (con uscita) rientra nella finestra temporale configurata sul Raspberry.
 */
export function isTimbraturaUscitaInFinestra(
  timbratura: Pick<TimbraturaVolontario, 'data' | 'orarioIngresso' | 'orarioUscita'>,
  finestra: RaspberryDisplayConfig['finestraUsciti'],
  nowDate: Date = new Date()
): boolean {
  if (!timbratura.orarioUscita) return false;
  const oggiIT = formatISODateItaly(nowDate);

  if (finestra === 'oggi') {
    return timbratura.data === oggiIT;
  }

  const maxOre = finestra === '12h' ? 12 : 24;
  try {
    const timePart = timbratura.orarioUscita.length === 5
      ? `${timbratura.orarioUscita}:00`
      : timbratura.orarioUscita.slice(0, 8);
    const dt = new Date(`${timbratura.data}T${timePart}`);
    if (!Number.isNaN(dt.getTime())) {
      const diffMs = nowDate.getTime() - dt.getTime();
      return diffMs >= -3600_000 && diffMs <= maxOre * 3600_000;
    }
  } catch {}

  return timbratura.data === oggiIT;
}

/**
 * Calcola la durata trascorsa dall'ingresso (per volontari attualmente presenti di turno).
 */
export function calcolaDurataLiveDaIngresso(
  dataIso: string,
  orarioIngresso: string,
  nowDate: Date = new Date()
): string {
  try {
    const timePart = orarioIngresso.length === 5 ? `${orarioIngresso}:00` : orarioIngresso.slice(0, 8);
    const start = new Date(`${dataIso}T${timePart}`);
    if (Number.isNaN(start.getTime())) return '';
    const diffMin = Math.max(0, Math.floor((nowDate.getTime() - start.getTime()) / 60000));
    const ore = Math.floor(diffMin / 60);
    const min = diffMin % 60;
    if (ore <= 0) return `${min}m`;
    return `${ore}h ${String(min).padStart(2, '0')}m`;
  } catch {
    return '';
  }
}

export function formatOraBreve(orario?: string): string {
  if (!orario) return '--:--';
  const clean = String(orario).trim();
  if (clean.length >= 5) return clean.slice(0, 5);
  return clean;
}

export const NFC_AUTO_CHIUSURA_MS = 24 * 60 * 60 * 1000;

/**
 * Riconosce se una timbratura è stata effettuata tramite lettore NFC.
 */
export function isTimbraturaNfc(
  t?: Partial<TimbraturaVolontario> | null
): boolean {
  if (!t) return false;
  if (t.metodoTimbratura === 'nfc') return true;
  const noteNorm = String(t.note || '').toLowerCase();
  if (noteNorm.includes('[nfc]') || noteNorm.includes('lettore nfc')) return true;
  return false;
}

/**
 * Converte data (YYYY-MM-DD) + orario (HH:mm[:ss]) in timestamp ms.
 */
export function parseTimbraturaDateTimeMs(dataIso?: string, orario?: string): number | null {
  if (!dataIso || !orario) return null;
  const d = String(dataIso).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const rawTime = String(orario).trim();
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(rawTime);
  if (!m) return null;
  const hh = m[1].padStart(2, '0');
  const mm = m[2].padStart(2, '0');
  const ss = (m[3] || '00').padStart(2, '0');
  const dt = new Date(`${d}T${hh}:${mm}:${ss}`);
  return Number.isNaN(dt.getTime()) ? null : dt.getTime();
}

/**
 * Determina se una timbratura NFC in ingresso senza uscita ha superato le 24 ore:
 * in tal caso viene considerata chiusa automaticamente lato presenza/display,
 * MA senza scrivere orarioUscita sul file timbrature e con validità ZERO sui conteggi presenze.
 */
export function isTimbraturaNfcScaduta24h(
  t?: Partial<TimbraturaVolontario> | null,
  nowDate: Date = new Date()
): boolean {
  if (!t) return false;
  if (t.orarioUscita && String(t.orarioUscita).trim() !== '') return false;
  if (t.autoChiusuraNfc24h === true) return true;
  if (!isTimbraturaNfc(t)) return false;
  const startMs = parseTimbraturaDateTimeMs(t.data, t.orarioIngresso);
  if (startMs === null) return false;
  return nowDate.getTime() - startMs >= NFC_AUTO_CHIUSURA_MS;
}

/**
 * Verifica se la timbratura è stata chiusa automaticamente dal sistema dopo 12 ore dalla fine del turno
 * (o comunque contrassegnata non idonea al conteggio delle ore regolarmente timbrate).
 */
export function isTimbraturaAutoChiusa12hNonIdonea(
  t?: Partial<TimbraturaVolontario> | null
): boolean {
  if (!t) return false;
  return Boolean(t.autoChiusuraUscita12h === true || t.nonIdoneaConteggioOre === true);
}

/**
 * Verifica se un volontario/dipendente è attualmente PRESENTE in sede/turno
 * (ha badgiato l'entrata via App o NFC, non ha ancora timbrato l'uscita,
 * non è stato auto-chiuso dopo 12h dalla fine turno e se NFC non ha superato 24h).
 */
export function isTimbraturaAttualmentePresente(
  t?: Partial<TimbraturaVolontario> | null,
  nowDate: Date = new Date()
): boolean {
  if (!t) return false;
  if (t.orarioUscita && String(t.orarioUscita).trim() !== '') return false;
  if (isTimbraturaAutoChiusa12hNonIdonea(t)) return false;
  if (isTimbraturaNfcScaduta24h(t, nowDate)) return false;
  return true;
}

/**
 * Verifica se una timbratura ha una timbratura di uscita valida ai fini del conteggio delle ore
 * (esclude sia le chiusure automatiche NFC >24h sia le auto-uscite +12h da fine turno non idonee).
 */
export function isTimbraturaConUscitaValida(
  t?: Partial<TimbraturaVolontario> | null
): boolean {
  if (!t) return false;
  if (t.autoChiusuraNfc24h === true) return false;
  if (isTimbraturaAutoChiusa12hNonIdonea(t)) return false;
  return Boolean(t.orarioUscita && String(t.orarioUscita).trim() !== '');
}

function normalizzaNomeAutoUscita(str?: string): string {
  return String(str || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function turnoContienePersonaAutoUscita(
  turno: TurnoSedeOperativa,
  volId?: string,
  volNomeNorm?: string
): boolean {
  const matchSlot = (slot?: { id?: string; nome?: string }) => {
    if (!slot) return false;
    if (volId && slot.id && slot.id === volId) return true;
    if (volNomeNorm && slot.nome && normalizzaNomeAutoUscita(slot.nome) === volNomeNorm) return true;
    return false;
  };
  if (
    matchSlot(turno.autista) ||
    matchSlot(turno.caposervizio) ||
    matchSlot(turno.soccorritore2) ||
    matchSlot(turno.terzoSoccorritore) ||
    matchSlot(turno.operatoreCentrale) ||
    matchSlot(turno.centralinista) ||
    matchSlot(turno.osservatore)
  ) {
    return true;
  }
  if (Array.isArray(turno.richiesteIscrizione)) {
    return turno.richiesteIscrizione.some(
      (r) =>
        r.stato === 'Approvato' &&
        ((volId && r.volontarioId === volId) ||
          (volNomeNorm && r.volontarioNome && normalizzaNomeAutoUscita(r.volontarioNome) === volNomeNorm))
    );
  }
  return false;
}

function resolveFineTurnoMsPerTimbratura(
  t: TimbraturaVolontario,
  turni: TurnoSedeOperativa[]
): number | null {
  const startEntryMs = parseItalianDateTimeMs(t.data, t.orarioIngresso) ?? parseTimbraturaDateTimeMs(t.data, t.orarioIngresso);

  const calcolaEndDaOrari = (dataIso: string, inizioStr?: string, fineStr?: string): { startMs: number; endMs: number } | null => {
    if (!dataIso || !inizioStr || !fineStr) return null;
    const sMs = parseItalianDateTimeMs(dataIso, inizioStr) ?? parseTimbraturaDateTimeMs(dataIso, inizioStr);
    let eMs = parseItalianDateTimeMs(dataIso, fineStr) ?? parseTimbraturaDateTimeMs(dataIso, fineStr);
    if (sMs === null || eMs === null) return null;
    if (eMs <= sMs) eMs += 24 * 60 * 60 * 1000;
    return { startMs: sMs, endMs: eMs };
  };

  const resolveOrariTurno = (turno: TurnoSedeOperativa): { start: string; end: string } | null => {
    if (turno.orarioInizio && turno.orarioFine) {
      return { start: turno.orarioInizio, end: turno.orarioFine };
    }
    const fascia = (turno.fasciaOraria || '').toLowerCase();
    if (fascia.includes('mattin')) return { start: '08:00', end: '14:00' };
    if (fascia.includes('pomerigg')) return { start: '14:00', end: '20:00' };
    if (fascia.includes('nott')) return { start: '20:00', end: '08:00' };
    if (fascia.includes('h24')) return { start: '08:00', end: '08:00' };
    return null;
  };

  // 1. Match diretto tramite turnoId
  if (t.turnoId && Array.isArray(turni) && turni.length > 0) {
    const matchedTurno = turni.find((tr) => tr && tr.id === t.turnoId);
    if (matchedTurno && matchedTurno.data) {
      const orari = resolveOrariTurno(matchedTurno);
      const bounds = orari ? calcolaEndDaOrari(matchedTurno.data, orari.start, orari.end) : null;
      if (bounds) return bounds.endMs;
    }
  }

  // 2. Match su tabellone turni per volontario/dipendente nella stessa data (o giorno precedente per turni notturni)
  if (Array.isArray(turni) && turni.length > 0 && t.data) {
    const volId = (t.volontarioId || '').trim();
    const volNomeNorm = normalizzaNomeAutoUscita(t.volontarioNome);
    const dataNorm = String(t.data).trim().slice(0, 10);
    const prevDay = /^\d{4}-\d{2}-\d{2}$/.test(dataNorm) ? addDaysISODate(dataNorm, -1) : '';
    const candidati = turni.filter(
      (tr) =>
        tr &&
        (tr.data === dataNorm || (prevDay && tr.data === prevDay)) &&
        turnoContienePersonaAutoUscita(tr, volId, volNomeNorm)
    );
    let bestEndMs: number | null = null;
    let bestDiff = Infinity;
    for (const tr of candidati) {
      const orari = resolveOrariTurno(tr);
      const bounds = orari ? calcolaEndDaOrari(tr.data, orari.start, orari.end) : null;
      if (!bounds) continue;
      if (startEntryMs !== null) {
        const diff = Math.abs(startEntryMs - bounds.startMs);
        if (startEntryMs >= bounds.startMs - 2 * 3600 * 1000 && startEntryMs <= bounds.endMs + 2 * 3600 * 1000) {
          if (diff < bestDiff) {
            bestDiff = diff;
            bestEndMs = bounds.endMs;
          }
        }
      } else if (bestEndMs === null) {
        bestEndMs = bounds.endMs;
      }
    }
    if (bestEndMs !== null) return bestEndMs;
  }

  // 3. Fallback da fascia oraria esplicita presente in attivitaSvolta (es. "(08:00-14:00)" o "(20:00 - 08:00)")
  if (t.attivitaSvolta && t.data) {
    const matchFascia = String(t.attivitaSvolta).match(/(\d{1,2}:\d{2})\s*[-–—]\s*(\d{1,2}:\d{2})/);
    if (matchFascia) {
      const bounds = calcolaEndDaOrari(String(t.data).trim().slice(0, 10), matchFascia[1], matchFascia[2]);
      if (bounds) return bounds.endMs;
    }
  }

  // 4. Fallback generico per timbrature senza turno collegato: dopo 12h dall'ingresso si assume turno standard concluso (+12h extra = 24h totali dall'ingresso)
  if (startEntryMs !== null) {
    return startEntryMs + 12 * 60 * 60 * 1000;
  }

  return null;
}

/**
 * Regola automatica: se il volontario o dipendente dopo `oreSoglia` ore (default 12h) dalla fine del turno
 * non ha ancora timbrato l'uscita, registra automaticamente la timbratura di uscita e la contrassegna
 * come NON idonea ai fini del conteggio delle ore regolarmente timbrate.
 */
export function applicaAutoUscita12hFineTurnoSuLista(
  lista: TimbraturaVolontario[],
  turni: TurnoSedeOperativa[] = [],
  nowDate: Date = new Date(),
  oreSoglia = 12
): { listaAggiornata: TimbraturaVolontario[]; modificateCount: number } {
  if (!Array.isArray(lista) || lista.length === 0) {
    return { listaAggiornata: lista || [], modificateCount: 0 };
  }
  const sogliaOre = Number.isFinite(oreSoglia) && oreSoglia >= 1 ? oreSoglia : 12;
  const sogliaMs = sogliaOre * 60 * 60 * 1000;
  const nowMs = nowDate.getTime();
  let modificateCount = 0;

  const listaAggiornata = lista.map((t) => {
    if (!t) return t;
    if (t.orarioUscita && String(t.orarioUscita).trim() !== '') return t;
    if (t.autoChiusuraNfc24h === true || t.autoChiusuraUscita12h === true) return t;

    const fineTurnoMs = resolveFineTurnoMsPerTimbratura(t, turni);
    if (fineTurnoMs === null) return t;

    const scadenzaAutoUscitaMs = fineTurnoMs + sogliaMs;
    if (nowMs >= scadenzaAutoUscitaMs) {
      modificateCount += 1;
      const autoExitDate = new Date(scadenzaAutoUscitaMs);
      const dataUscitaAuto = formatISODateItaly(autoExitDate);
      const orarioUscitaAuto = formatTimeItaly(autoExitDate, true);
      const notaBase = (t.note || '').trim();
      const notaAuto = `USCITA AUTOMATICA (+${sogliaOre}h da fine turno) alle ${orarioUscitaAuto} del ${dataUscitaAuto}: timbratura NON idonea al conteggio delle ore regolarmente timbrate.`;
      return {
        ...t,
        dataUscita: dataUscitaAuto,
        orarioUscita: orarioUscitaAuto,
        sedeUscita: `Chiusura Automatica (+${sogliaOre}h fine turno)`,
        oreTotali: 0,
        oreEMinuti: 'Non idonea',
        autoChiusuraUscita12h: true,
        autoChiusuraUscita12hAt: autoExitDate.toISOString(),
        nonIdoneaConteggioOre: true,
        note: notaBase ? `${notaBase} • ${notaAuto}` : notaAuto,
      };
    }

    return t;
  });

  return { listaAggiornata, modificateCount };
}

/**
 * Applica la chiusura automatica presenza >24h sulle timbrature NFC rimaste aperte.
 * NON imposta orarioUscita, NON imposta sedeUscita, NON imposta oreTotali/oreEMinuti:
 * così sul file timbrature compare regolarmente l'entrata SENZA uscita e con validità 0 nei conteggi.
 */
export function applicaAutoChiusuraNfc24hSuLista(
  lista: TimbraturaVolontario[],
  nowDate: Date = new Date()
): { listaAggiornata: TimbraturaVolontario[]; modificateCount: number } {
  if (!Array.isArray(lista) || lista.length === 0) {
    return { listaAggiornata: lista || [], modificateCount: 0 };
  }
  let modificateCount = 0;
  const listaAggiornata = lista.map((t) => {
    if (!t || (t.orarioUscita && String(t.orarioUscita).trim() !== '')) return t;
    if (t.autoChiusuraNfc24h === true) return t;
    if (!isTimbraturaNfc(t)) return t;
    const startMs = parseTimbraturaDateTimeMs(t.data, t.orarioIngresso);
    if (startMs === null) return t;
    if (nowDate.getTime() - startMs >= NFC_AUTO_CHIUSURA_MS) {
      modificateCount += 1;
      const clean: TimbraturaVolontario = {
        ...t,
        orarioUscita: undefined,
        sedeUscita: undefined,
        oreTotali: undefined,
        oreEMinuti: undefined,
        autoChiusuraNfc24h: true,
        autoChiusuraNfc24hAt: new Date(startMs + NFC_AUTO_CHIUSURA_MS).toISOString(),
      };
      return clean;
    }
    return t;
  });
  return { listaAggiornata, modificateCount };
}

/**
 * Deduce la data di uscita effettiva (gestendo automaticamente i turni notturni che superano la mezzanotte).
 */
export function inferDataUscitaTimbratura(
  t: Pick<TimbraturaVolontario, 'data' | 'dataUscita' | 'orarioIngresso' | 'orarioUscita'>
): string {
  if (t.dataUscita && /^\d{4}-\d{2}-\d{2}$/.test(t.dataUscita.trim())) {
    return t.dataUscita.trim();
  }
  const baseData = String(t.data || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(baseData)) return baseData;
  if (t.orarioIngresso && t.orarioUscita) {
    const inPart = t.orarioIngresso.trim().slice(0, 5);
    const outPart = t.orarioUscita.trim().slice(0, 5);
    if (outPart < inPart) {
      return addDaysISODate(baseData, 1);
    }
  }
  return baseData;
}

/**
 * Formatta una data ISO (YYYY-MM-DD) con giorno della settimana abbreviato + data italiana (es. "Dom 22/11/2026").
 */
export function formatGiornoDataBreveIt(iso?: string): string {
  const clean = String(iso || '').trim().slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!m) return clean || '—';
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0));
  const giorni = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];
  const g = giorni[dt.getUTCDay()] || '';
  return `${g} ${m[3]}/${m[2]}/${m[1]}`;
}

// ============================================================================
// GENERAZIONE FILE CONFIGURAZIONE WI-FI PER RASPBERRY PI (PER SINGOLA SEZIONE)
// ============================================================================

export function slugifyNomeSedeFile(nome?: string): string {
  return (
    String(nome || 'sezione')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'sezione'
  );
}

function escapeWpaQuoted(val: string): string {
  return String(val || '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\r\n]/g, '');
}

function escapeShellSingleQuote(val: string): string {
  return `'${String(val || '').replace(/'/g, `'\\''`)}'`;
}

function buildDeterministicUuid(seed: string): string {
  let h1 = 0xdeadbeef ^ seed.length;
  let h2 = 0x41c6ce57 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const part = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  const hex = `${part(h1)}${part(h2)}${part(h1 ^ h2)}${part(h1 + h2)}`;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export interface RaspberryWifiParams {
  ssid: string;
  password: string;
  sicurezza?: 'WPA-PSK' | 'SAE' | 'NONE';
  country?: string;
  sedeId?: string;
  sedeNome?: string;
  kioskUrl?: string;
  baseUrl?: string;
  raspberryCodiceSede?: string;
  raspberryNfcAttivo?: boolean;
  raspberryNfcModalitaLettore?: 'entrambi' | 'hid_usb' | 'pcsc_usb';
}

/**
 * Genera il file di identificazione della sede `/etc/croceoro-raspberry.conf`
 * contenente il codice univoco generato dall'app per il riconoscimento automatico del Raspberry
 * e le impostazioni del lettore NFC USB collegato.
 */
export function generaContenutoRaspberryConf(params: {
  sedeId?: string;
  sedeNome?: string;
  raspberryCodiceSede?: string;
  raspberryNfcAttivo?: boolean;
  raspberryNfcModalitaLettore?: 'entrambi' | 'hid_usb' | 'pcsc_usb';
  baseUrl?: string;
  kioskUrl?: string;
}): string {
  const safeVal = (v?: string) =>
    String(v || '')
      .replace(/[\r\n"`$\\]/g, ' ')
      .trim();
  const sedeId = safeVal(params.sedeId);
  const sedeNome = safeVal(params.sedeNome || 'Sezione');
  const code = safeVal(params.raspberryCodiceSede).toUpperCase();
  const nfcEnabled = params.raspberryNfcAttivo !== false ? '1' : '0';
  const nfcMode =
    params.raspberryNfcModalitaLettore === 'hid_usb' ||
    params.raspberryNfcModalitaLettore === 'pcsc_usb' ||
    params.raspberryNfcModalitaLettore === 'entrambi'
      ? params.raspberryNfcModalitaLettore
      : 'entrambi';
  const baseUrl = safeVal(params.baseUrl);
  const kioskUrl = safeVal(params.kioskUrl);

  return [
    `# ==============================================================================`,
    `# CONFIGURAZIONE IDENTITA' SEDE & LETTORE NFC — CROCE ORO MASSA CARRARA OdV`,
    `# File installato in: /etc/croceoro-raspberry.conf (permessi 600)`,
    `# Il codice univoco consente al gestionale di riconoscere automaticamente`,
    `# questa sede e validare le timbrature NFC con geolocalizzazione sede (0 m).`,
    `# ==============================================================================`,
    `SEDE_ID="${sedeId}"`,
    `SEDE_NOME="${sedeNome}"`,
    `RASPBERRY_SEDE_CODE="${code}"`,
    `NFC_ENABLED="${nfcEnabled}"`,
    `NFC_READER_MODE="${nfcMode}"`,
    ...(baseUrl ? [`APP_BASE_URL="${baseUrl}"`] : []),
    ...(kioskUrl ? [`KIOSK_URL="${kioskUrl}"`] : []),
    ``,
  ].join('\n');
}

/**
 * Genera il file standard Raspberry Pi `wpa_supplicant.conf` (LF Unix)
 * pronto da copiare nella partizione /boot della microSD.
 */
export function generaContenutoWpaSupplicant(params: RaspberryWifiParams): string {
  const ssid = escapeWpaQuoted(params.ssid.trim());
  const password = escapeWpaQuoted(params.password);
  const country = (params.country || 'IT').trim().toUpperCase().slice(0, 2) || 'IT';
  const sec = params.sicurezza || (params.password ? 'WPA-PSK' : 'NONE');

  const lines: string[] = [
    `# Configurazione Wi-Fi Raspberry Pi - Croce Oro Massa Carrara OdV`,
    ...(params.sedeNome ? [`# Sezione: ${params.sedeNome.replace(/[\r\n]/g, ' ')}`] : []),
    `ctrl_interface=DIR=/var/run/wpa_supplicant GROUP=netdev`,
    `update_config=1`,
    `country=${country}`,
    ``,
    `network={`,
    `    ssid="${ssid}"`,
  ];

  if (sec === 'NONE' || !params.password) {
    lines.push(`    key_mgmt=NONE`);
  } else if (sec === 'SAE') {
    lines.push(`    psk="${password}"`);
    lines.push(`    key_mgmt=SAE`);
    lines.push(`    ieee80211w=2`);
  } else {
    lines.push(`    psk="${password}"`);
    lines.push(`    key_mgmt=WPA-PSK`);
  }

  lines.push(`    scan_ssid=1`);
  lines.push(`    priority=10`);
  lines.push(`}`);
  lines.push(``);
  return lines.join('\n');
}

/**
 * Genera il profilo NetworkManager `.nmconnection` per Raspberry Pi OS Bookworm / Trixie
 * pronto per /etc/NetworkManager/system-connections/ (permessi 600).
 */
export function generaContenutoNmConnection(params: RaspberryWifiParams): string {
  const ssidClean = params.ssid.trim().replace(/[\r\n]/g, '');
  const passClean = params.password.replace(/[\r\n]/g, '');
  const slug = slugifyNomeSedeFile(params.sedeNome || ssidClean);
  const connId = `CroceOro-WiFi-${slug}`;
  const uuid = buildDeterministicUuid(`${connId}:${ssidClean}`);
  const sec = params.sicurezza || (passClean ? 'WPA-PSK' : 'NONE');

  const lines: string[] = [
    `[connection]`,
    `id=${connId}`,
    `uuid=${uuid}`,
    `type=wifi`,
    `autoconnect=true`,
    `autoconnect-priority=10`,
    ``,
    `[wifi]`,
    `mode=infrastructure`,
    `ssid=${ssidClean}`,
    ``,
  ];

  if (sec !== 'NONE' && passClean) {
    lines.push(`[wifi-security]`);
    lines.push(`key-mgmt=${sec === 'SAE' ? 'sae' : 'wpa-psk'}`);
    lines.push(`psk=${passClean}`);
    lines.push(``);
  }

  lines.push(`[ipv4]`);
  lines.push(`method=auto`);
  lines.push(``);
  lines.push(`[ipv6]`);
  lines.push(`addr-gen-mode=default`);
  lines.push(`method=auto`);
  lines.push(``);
  return lines.join('\n');
}

/**
 * Genera script Bash automatico (compatibile sia con Raspberry Pi OS Bookworm/NetworkManager che Bullseye/wpa_supplicant)
 * per collegare il Raspberry al Wi-Fi associativo della singola sezione in un solo comando.
 */
export function generaScriptSetupWifiRaspberry(params: RaspberryWifiParams): string {
  const ssid = params.ssid.trim();
  const password = params.password;
  const country = (params.country || 'IT').trim().toUpperCase().slice(0, 2) || 'IT';
  const sec = params.sicurezza || (password ? 'WPA-PSK' : 'NONE');
  const slug = slugifyNomeSedeFile(params.sedeNome || ssid);
  const wpaContent = generaContenutoWpaSupplicant(params);
  const nmContent = generaContenutoNmConnection(params);

  const lines: string[] = [
    `#!/usr/bin/env bash`,
    `# Script configurazione automatica Wi-Fi Raspberry Pi - Croce Oro Massa Carrara OdV`,
    `# Sezione: ${(params.sedeNome || 'Sezione').replace(/[\r\n]/g, ' ')}`,
    `# Uso sul Raspberry: sudo bash setup-wifi-raspberry-${slug}.sh`,
    `set -euo pipefail`,
    ``,
    `if [ "$(id -u)" -ne 0 ]; then`,
    `  echo "Esegui con sudo: sudo bash $0"`,
    `  exit 1`,
    `fi`,
    ``,
    `echo "==> Configurazione Wi-Fi associativo (${(params.sedeNome || slug).replace(/["`$\\]/g, '')})..."`,
    `if command -v raspi-config >/dev/null 2>&1; then`,
    `  raspi-config nonint do_wifi_country ${country} || true`,
    `fi`,
    `rfkill unblock wifi || true`,
    ``,
    `# 1) Raspberry Pi OS Bookworm / Trixie (NetworkManager)`,
    `if command -v nmcli >/dev/null 2>&1 && systemctl is-active --quiet NetworkManager; then`,
    `  NM_FILE="/etc/NetworkManager/system-connections/CroceOro-WiFi-${slug}.nmconnection"`,
    `  cat <<'EOF_NM' > "$NM_FILE"`,
    nmContent.trimEnd(),
    `EOF_NM`,
    `  chmod 600 "$NM_FILE"`,
    `  chown root:root "$NM_FILE"`,
    `  nmcli connection reload || true`,
    `  nmcli device wifi rescan || true`,
    ...(sec === 'NONE' || !password
      ? [`  nmcli device wifi connect ${escapeShellSingleQuote(ssid)} || nmcli connection up "CroceOro-WiFi-${slug}" || true`]
      : [`  nmcli connection up "CroceOro-WiFi-${slug}" || nmcli device wifi connect ${escapeShellSingleQuote(ssid)} password ${escapeShellSingleQuote(password)} || true`]),
    `  echo "OK: Profilo NetworkManager installato in $NM_FILE"`,
    `else`,
    `  # 2) Raspberry Pi OS Legacy / Bullseye (wpa_supplicant)`,
    `  cat <<'EOF_WPA' > /etc/wpa_supplicant/wpa_supplicant.conf`,
    wpaContent.trimEnd(),
    `EOF_WPA`,
    `  chmod 600 /etc/wpa_supplicant/wpa_supplicant.conf`,
    `  wpa_cli -i wlan0 reconfigure || systemctl restart dhcpcd || true`,
    `  echo "OK: File /etc/wpa_supplicant/wpa_supplicant.conf aggiornato"`,
    `fi`,
    ``,
    ...(params.raspberryCodiceSede
      ? [
          `# 3) INSTALLAZIONE FILE IDENTITA' SEDE & CODICE RICONOSCIMENTO RASPBERRY NFC`,
          `cat <<'EOF_RPI_CONF' > /etc/croceoro-raspberry.conf`,
          generaContenutoRaspberryConf({
            sedeId: params.sedeId,
            sedeNome: params.sedeNome,
            raspberryCodiceSede: params.raspberryCodiceSede,
            raspberryNfcAttivo: params.raspberryNfcAttivo,
            raspberryNfcModalitaLettore: params.raspberryNfcModalitaLettore,
            baseUrl: params.baseUrl,
            kioskUrl: params.kioskUrl,
          }).trimEnd(),
          `EOF_RPI_CONF`,
          `chmod 600 /etc/croceoro-raspberry.conf`,
          `chown root:root /etc/croceoro-raspberry.conf`,
          `echo "OK: Codice riconoscimento sede Raspberry salvato in /etc/croceoro-raspberry.conf"`,
          ``,
        ]
      : []),
    ...(params.kioskUrl
      ? [
          `echo ""`,
          `echo "Link Display Sezione pronto per Chromium Kiosk:"`,
          `echo "  ${params.kioskUrl}"`,
        ]
      : []),
    `echo "Configurazione Wi-Fi e identità sede completata!"`,
    ``,
  ];

  return lines.join('\n');
}

/**
 * Scarica un file di testo con fine riga Unix LF (\n) garantito per Raspberry Pi / Linux.
 */
export function scaricaFileTestoLinux(filename: string, content: string): void {
  const unixContent = String(content || '').replace(/\r\n/g, '\n');
  const blob = new Blob([unixContent], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ============================================================================
// SCRIPT AUTOCONFIGURANTI RASPBERRY PI KIOSK (BACHECA SEZIONE / TABELLONE TURNI / DISPLAY)
// ============================================================================

export type RaspberryKioskTargetMode =
  | 'bacheca_sezione'
  | 'tabellone_turni'
  | 'display_completo';

export function buildBachecaSezioneKioskUrl(
  baseUrl: string,
  sedeId?: string,
  raspberryCodiceSede?: string
): string {
  const cleanBase = (baseUrl || '').replace(/\/+$/, '');
  const params = new URLSearchParams();
  params.set('view', 'bacheca-sezione');
  if (sedeId && sedeId.trim()) {
    params.set('sede', sedeId.trim());
  }
  if (raspberryCodiceSede && raspberryCodiceSede.trim()) {
    params.set('rpi', raspberryCodiceSede.trim().toUpperCase());
  }
  return `${cleanBase}/?${params.toString()}`;
}

export function buildTabelloneSezioneUrl(
  baseUrl: string,
  sedeId?: string,
  raspberryCodiceSede?: string
): string {
  const cleanBase = (baseUrl || '').replace(/\/+$/, '');
  const params = new URLSearchParams();
  params.set('view', 'tabellone');
  if (sedeId && sedeId.trim()) {
    params.set('sede', sedeId.trim());
  }
  if (raspberryCodiceSede && raspberryCodiceSede.trim()) {
    params.set('rpi', raspberryCodiceSede.trim().toUpperCase());
  }
  return `${cleanBase}/?${params.toString()}`;
}

export function buildRaspberryTargetUrl(
  baseUrl: string,
  mode: RaspberryKioskTargetMode,
  sedeId?: string,
  raspberryCodiceSede?: string
): string {
  if (mode === 'bacheca_sezione') return buildBachecaSezioneKioskUrl(baseUrl, sedeId, raspberryCodiceSede);
  if (mode === 'tabellone_turni') return buildTabelloneSezioneUrl(baseUrl, sedeId, raspberryCodiceSede);
  return buildRaspberryKioskUrl(baseUrl, sedeId, raspberryCodiceSede);
}

export function getRaspberryScriptFilename(
  mode: RaspberryKioskTargetMode,
  sedeNome?: string
): string {
  const slug = slugifyNomeSedeFile(sedeNome);
  if (mode === 'bacheca_sezione') return `setup-raspberry-bacheca-${slug}.sh`;
  if (mode === 'tabellone_turni') return `setup-raspberry-turni-${slug}.sh`;
  return `setup-raspberry-display-${slug}.sh`;
}

export interface RaspberryAutoconfigOptions {
  mode: RaspberryKioskTargetMode;
  sedeId?: string;
  sedeNome: string;
  baseUrl: string;
  raspberryCodiceSede?: string;
  includiLettoreNfc?: boolean;
  nfcModalitaLettore?: 'entrambi' | 'hid_usb' | 'pcsc_usb';
  includiWifi?: boolean;
  wifiSsid?: string;
  wifiPassword?: string;
  wifiSicurezza?: 'WPA-PSK' | 'SAE' | 'NONE';
  wifiCountry?: string;
  zoomPercent?: number;
  rotazioneSchermo?: '0' | '90' | '180' | '270';
  disattivaScreensaver?: boolean;
  nascondiCursore?: boolean;
  riavvioNotturno?: boolean;
}

/**
 * Genera uno script Bash autoconfigurante completo per Raspberry Pi (Bookworm Wayland & Bullseye X11)
 * che configura opzionalmente il Wi-Fi, installa l'avvio automatico a schermo intero (Chromium Kiosk)
 * sulla Bacheca di Sezione, sul Tabellone Turni di Sezione o sul Display Completo, disattiva lo screensaver
 * e imposta il riavvio notturno opzionale.
 */
export function generaScriptAutoconfigRaspberry(opts: RaspberryAutoconfigOptions): string {
  const sedeNomeSafe = (opts.sedeNome || 'Sezione').replace(/[\r\n"`$\\]/g, ' ').trim();
  const slug = slugifyNomeSedeFile(opts.sedeNome);
  const filename = getRaspberryScriptFilename(opts.mode, opts.sedeNome);
  const raspberryCode = (opts.raspberryCodiceSede || '').trim().toUpperCase();
  const includiLettoreNfc = opts.includiLettoreNfc !== false;
  const nfcMode = opts.nfcModalitaLettore || 'entrambi';
  const targetUrl = buildRaspberryTargetUrl(opts.baseUrl, opts.mode, opts.sedeId, raspberryCode || undefined);
  const cleanBaseUrl = (opts.baseUrl || '').replace(/\/+$/, '');

  const labelMode =
    opts.mode === 'bacheca_sezione'
      ? 'Bacheca di Sezione (Schermo Diviso 20s)'
      : opts.mode === 'tabellone_turni'
      ? 'Tabellone Turni di Sezione'
      : 'Display Completo di Sezione (Bacheche + Presenze)';

  const zoomRaw = Number(opts.zoomPercent ?? 100);
  const zoomClamped = Number.isFinite(zoomRaw) ? Math.min(200, Math.max(50, Math.round(zoomRaw))) : 100;
  const scaleFactor = (zoomClamped / 100).toFixed(2);
  const rot = opts.rotazioneSchermo || '0';
  const disattivaScreensaver = opts.disattivaScreensaver !== false;
  const nascondiCursore = opts.nascondiCursore !== false;
  const riavvioNotturno = opts.riavvioNotturno !== false;

  const includiWifi = Boolean(opts.includiWifi && (opts.wifiSsid || '').trim());
  const wifiSsid = (opts.wifiSsid || '').trim();
  const wifiPassword = opts.wifiSicurezza === 'NONE' ? '' : (opts.wifiPassword || '');
  const wifiSicurezza = opts.wifiSicurezza || (wifiPassword ? 'WPA-PSK' : 'NONE');
  const wifiCountry = (opts.wifiCountry || 'IT').trim().toUpperCase().slice(0, 2) || 'IT';

  const wlrTransform =
    rot === '90' ? '90' : rot === '180' ? '180' : rot === '270' ? '270' : 'normal';
  const xrandrRotate =
    rot === '90' ? 'right' : rot === '180' ? 'inverted' : rot === '270' ? 'left' : 'normal';

  const lines: string[] = [
    `#!/usr/bin/env bash`,
    `# ==============================================================================`,
    `# SCRIPT AUTOCONFIGURANTE RASPBERRY PI — CROCE ORO MASSA CARRARA OdV`,
    `# Modalità : ${labelMode}`,
    `# Sezione  : ${sedeNomeSafe}`,
    `# Link     : ${targetUrl}`,
    `# Uso      : sudo bash ${filename}`,
    `# ==============================================================================`,
    `set -euo pipefail`,
    ``,
    `if [ "$(id -u)" -ne 0 ]; then`,
    `  echo "ERRORE: esegui lo script con sudo -> sudo bash $0"`,
    `  exit 1`,
    `fi`,
    ``,
    `TARGET_URL=${escapeShellSingleQuote(targetUrl)}`,
    `SCALE_FACTOR="${scaleFactor}"`,
    `TARGET_USER="\${SUDO_USER:-pi}"`,
    `if ! id "$TARGET_USER" >/dev/null 2>&1; then`,
    `  TARGET_USER="$(awk -F: '$3>=1000 && $3<60000 {print $1; exit}' /etc/passwd || echo pi)"`,
    `fi`,
    `TARGET_HOME="$(eval echo "~$TARGET_USER")"`,
    ``,
    `echo "============================================================"`,
    `echo " Croce Oro Massa Carrara OdV — Setup Raspberry Kiosk"`,
    `echo " Sezione  : ${sedeNomeSafe}"`,
    `echo " Modalità : ${labelMode}"`,
    `echo " Utente   : $TARGET_USER ($TARGET_HOME)"`,
    `echo " URL      : $TARGET_URL"`,
    `echo "============================================================"`,
    ``,
  ];

  if (includiWifi) {
    const wifiParams: RaspberryWifiParams = {
      ssid: wifiSsid,
      password: wifiPassword,
      sicurezza: wifiSicurezza,
      country: wifiCountry,
      sedeNome: opts.sedeNome,
      kioskUrl: targetUrl,
    };
    const wpaContent = generaContenutoWpaSupplicant(wifiParams);
    const nmContent = generaContenutoNmConnection(wifiParams);

    lines.push(
      `# 1) CONFIGURAZIONE AUTOMATICA WI-FI DELLA SEZIONE`,
      `echo "==> Configurazione Wi-Fi associativo (${sedeNomeSafe})..."`,
      `if command -v raspi-config >/dev/null 2>&1; then`,
      `  raspi-config nonint do_wifi_country ${wifiCountry} || true`,
      `fi`,
      `rfkill unblock wifi || true`,
      `if command -v nmcli >/dev/null 2>&1 && systemctl is-active --quiet NetworkManager; then`,
      `  NM_FILE="/etc/NetworkManager/system-connections/CroceOro-WiFi-${slug}.nmconnection"`,
      `  cat <<'EOF_NM' > "$NM_FILE"`,
      nmContent.trimEnd(),
      `EOF_NM`,
      `  chmod 600 "$NM_FILE"`,
      `  chown root:root "$NM_FILE"`,
      `  nmcli connection reload || true`,
      `  nmcli device wifi rescan || true`,
      ...(wifiSicurezza === 'NONE' || !wifiPassword
        ? [`  nmcli device wifi connect ${escapeShellSingleQuote(wifiSsid)} || nmcli connection up "CroceOro-WiFi-${slug}" || true`]
        : [`  nmcli connection up "CroceOro-WiFi-${slug}" || nmcli device wifi connect ${escapeShellSingleQuote(wifiSsid)} password ${escapeShellSingleQuote(wifiPassword)} || true`]),
      `  echo "OK: Profilo Wi-Fi NetworkManager salvato in $NM_FILE"`,
      `else`,
      `  cat <<'EOF_WPA' > /etc/wpa_supplicant/wpa_supplicant.conf`,
      wpaContent.trimEnd(),
      `EOF_WPA`,
      `  chmod 600 /etc/wpa_supplicant/wpa_supplicant.conf`,
      `  wpa_cli -i wlan0 reconfigure || systemctl restart dhcpcd || true`,
      `  echo "OK: File /etc/wpa_supplicant/wpa_supplicant.conf aggiornato"`,
      `fi`,
      ``
    );
  } else {
    lines.push(
      `# 1) RETE: Wi-Fi non incluso nello script (usa connessione Ethernet/Wi-Fi già configurata)`,
      ``
    );
  }

  lines.push(
    `# 2) VERIFICA BROWSER CHROMIUM (e unclutter opzionale)`,
    `CHROMIUM_BIN=""`,
    `if command -v chromium >/dev/null 2>&1; then`,
    `  CHROMIUM_BIN="$(command -v chromium)"`,
    `elif command -v chromium-browser >/dev/null 2>&1; then`,
    `  CHROMIUM_BIN="$(command -v chromium-browser)"`,
    `else`,
    `  echo "==> Installazione Chromium..."`,
    `  apt-get update -y || true`,
    `  apt-get install -y chromium || apt-get install -y chromium-browser || true`,
    `  CHROMIUM_BIN="$(command -v chromium || command -v chromium-browser || echo /usr/bin/chromium)"`,
    `fi`,
    ...(nascondiCursore
      ? [
          `if ! command -v unclutter >/dev/null 2>&1; then`,
          `  apt-get install -y unclutter || true`,
          `fi`,
        ]
      : []),
    ``,
    `# 3) CREAZIONE LAUNCHER KIOSK AUTO-RIPRISTINANTE (/usr/local/bin/croceoro-kiosk.sh)`,
    `cat <<'EOF_LAUNCHER' > /usr/local/bin/croceoro-kiosk.sh`,
    `#!/usr/bin/env bash`,
    `URL=${escapeShellSingleQuote(targetUrl)}`,
    `SCALE="${scaleFactor}"`,
    `CHROMIUM_CMD="$(command -v chromium || command -v chromium-browser || echo /usr/bin/chromium)"`,
    ``,
    `# Attende qualche secondo l'avvio del desktop e della rete`,
    `sleep 4`,
    `for i in $(seq 1 20); do`,
    `  if ping -c 1 -W 1 1.1.1.1 >/dev/null 2>&1 || ping -c 1 -W 1 8.8.8.8 >/dev/null 2>&1; then`,
    `    break`,
    `  fi`,
    `  sleep 1`,
    `done`,
    ``,
    ...(disattivaScreensaver
      ? [
          `# Disattiva spegnimento schermo e screensaver (X11)`,
          `if command -v xset >/dev/null 2>&1 && [ -n "\${DISPLAY:-}" ]; then`,
          `  xset s off || true`,
          `  xset -dpms || true`,
          `  xset s noblank || true`,
          `fi`,
        ]
      : []),
    ...(rot !== '0'
      ? [
          `# Applica rotazione schermo configurata (${rot}°)`,
          `if command -v wlr-randr >/dev/null 2>&1 && [ -n "\${WAYLAND_DISPLAY:-}" ]; then`,
          `  OUT_W="$(wlr-randr | awk '/^[^ ]/{print $1; exit}')"`,
          `  [ -n "$OUT_W" ] && wlr-randr --output "$OUT_W" --transform ${wlrTransform} || true`,
          `elif command -v xrandr >/dev/null 2>&1 && [ -n "\${DISPLAY:-}" ]; then`,
          `  OUT_X="$(xrandr | awk '/ connected/{print $1; exit}')"`,
          `  [ -n "$OUT_X" ] && xrandr --output "$OUT_X" --rotate ${xrandrRotate} || true`,
          `fi`,
        ]
      : []),
    ...(nascondiCursore
      ? [
          `# Nasconde cursore mouse quando inattivo`,
          `if command -v unclutter >/dev/null 2>&1 && [ -n "\${DISPLAY:-}" ]; then`,
          `  unclutter -idle 2 -root >/dev/null 2>&1 &`,
          `fi`,
        ]
      : []),
    ``,
    `# Pulisce eventuali avvisi crash precedenti di Chromium`,
    `PREFS="$HOME/.config/chromium/Default/Preferences"`,
    `if [ -f "$PREFS" ]; then`,
    `  sed -i 's/"exited_cleanly":false/"exited_cleanly":true/g' "$PREFS" || true`,
    `  sed -i 's/"exit_type":"Crashed"/"exit_type":"Normal"/g' "$PREFS" || true`,
    `fi`,
    ``,
    `# Loop di avvio Chromium Kiosk (riparte automaticamente se chiuso)`,
    `while true; do`,
    `  "$CHROMIUM_CMD" \\`,
    `    --kiosk \\`,
    `    --noerrdialogs \\`,
    `    --disable-infobars \\`,
    `    --no-first-run \\`,
    `    --disable-session-crashed-bubble \\`,
    `    --disable-features=TranslateUI \\`,
    `    --overscroll-history-navigation=0 \\`,
    `    --autoplay-policy=no-user-gesture-required \\`,
    `    --force-device-scale-factor="$SCALE" \\`,
    `    --check-for-update-interval=31536000 \\`,
    `    "$URL" || true`,
    `  sleep 3`,
    `done`,
    `EOF_LAUNCHER`,
    `chmod +x /usr/local/bin/croceoro-kiosk.sh`,
    ``,
    `# 4) CONFIGURAZIONE AVVIO AUTOMATICO ALL'ACCENSIONE (XDG / LXDE / Wayfire / labwc)`,
    `mkdir -p /etc/xdg/autostart "$TARGET_HOME/.config/autostart"`,
    `cat <<'EOF_DESKTOP' > /etc/xdg/autostart/croceoro-kiosk.desktop`,
    `[Desktop Entry]`,
    `Type=Application`,
    `Name=Croce Oro Display Kiosk (${sedeNomeSafe})`,
    `Exec=/usr/local/bin/croceoro-kiosk.sh`,
    `X-GNOME-Autostart-enabled=true`,
    `EOF_DESKTOP`,
    `cp /etc/xdg/autostart/croceoro-kiosk.desktop "$TARGET_HOME/.config/autostart/croceoro-kiosk.desktop"`,
    `chown -R "$TARGET_USER:$TARGET_USER" "$TARGET_HOME/.config/autostart"`,
    ``,
    `# Compatibilità Raspberry Pi OS Bookworm (labwc)`,
    `if [ -d "$TARGET_HOME/.config/labwc" ] || command -v labwc >/dev/null 2>&1; then`,
    `  mkdir -p "$TARGET_HOME/.config/labwc"`,
    `  LABWC_AUTO="$TARGET_HOME/.config/labwc/autostart"`,
    `  touch "$LABWC_AUTO"`,
    `  sed -i '/croceoro-kiosk\.sh/d' "$LABWC_AUTO" || true`,
    `  echo "/usr/local/bin/croceoro-kiosk.sh &" >> "$LABWC_AUTO"`,
    `  chown -R "$TARGET_USER:$TARGET_USER" "$TARGET_HOME/.config/labwc"`,
    `fi`,
    ``,
    `# Compatibilità Raspberry Pi OS Bookworm (Wayfire)`,
    `WAYFIRE_INI="$TARGET_HOME/.config/wayfire.ini"`,
    `if [ -f "$WAYFIRE_INI" ]; then`,
    `  if ! grep -q "croceoro-kiosk.sh" "$WAYFIRE_INI"; then`,
    `    printf '\\n[autostart]\\ncroceoro = /usr/local/bin/croceoro-kiosk.sh\\n' >> "$WAYFIRE_INI"`,
    `    chown "$TARGET_USER:$TARGET_USER" "$WAYFIRE_INI"`,
    `  fi`,
    `fi`,
    ``,
    `# Abilita autologin desktop e disattiva blanking via raspi-config se disponibile`,
    `if command -v raspi-config >/dev/null 2>&1; then`,
    `  raspi-config nonint do_boot_behaviour B4 || true`,
    ...(disattivaScreensaver ? [`  raspi-config nonint do_blanking 1 || true`] : []),
    `fi`,
    ``,
    `# 5) IDENTITA' SEDE RASPBERRY (/etc/croceoro-raspberry.conf) & SERVIZIO LETTORE NFC USB`,
    `cat <<'EOF_RPI_CONF' > /etc/croceoro-raspberry.conf`,
    generaContenutoRaspberryConf({
      sedeId: opts.sedeId,
      sedeNome: opts.sedeNome,
      raspberryCodiceSede: raspberryCode,
      raspberryNfcAttivo: includiLettoreNfc,
      raspberryNfcModalitaLettore: nfcMode,
      baseUrl: cleanBaseUrl,
      kioskUrl: targetUrl,
    }).trimEnd(),
    `EOF_RPI_CONF`,
    `chmod 600 /etc/croceoro-raspberry.conf`,
    `chown root:root /etc/croceoro-raspberry.conf`,
    `echo "OK: Codice univoco sede salvato in /etc/croceoro-raspberry.conf"`,
    ``,
    ...(includiLettoreNfc && (nfcMode === 'pcsc_usb' || nfcMode === 'entrambi')
      ? [
          `# 5b) SUPPORTO LETTORE NFC USB PC/SC (ACR122U / PN532 / ACS) + BRIDGE TIMBRATURE`,
          `echo "==> Configurazione servizio Lettore NFC USB (${nfcMode})..."`,
          `apt-get update -y || true`,
          `apt-get install -y pcscd python3 python3-pyscard || true`,
          `systemctl enable pcscd || true`,
          `systemctl start pcscd || true`,
          `cat <<'EOF_NFC_PY' > /usr/local/bin/croceoro-nfc-reader.py`,
          `#!/usr/bin/env python3`,
          `"""Bridge Lettore NFC PC/SC -> Croce Oro Massa Carrara OdV (Auto-Riconoscimento Sede)"""`,
          `import json, os, time, urllib.request`,
          ``,
          `CONF_PATH = "/etc/croceoro-raspberry.conf"`,
          `def load_conf():`,
          `    cfg = {}`,
          `    if os.path.exists(CONF_PATH):`,
          `        with open(CONF_PATH, "r", encoding="utf-8") as f:`,
          `            for line in f:`,
          `                line = line.strip()`,
          `                if not line or line.startswith("#") or "=" not in line:`,
          `                    continue`,
          `                k, v = line.split("=", 1)`,
          `                cfg[k.strip()] = v.strip().strip('"').strip("'")`,
          `    return cfg`,
          ``,
          `def send_tap(cfg, nfc_token):`,
          `    base_url = cfg.get("APP_BASE_URL", "").rstrip("/")`,
          `    code = cfg.get("RASPBERRY_SEDE_CODE", "")`,
          `    sede_id = cfg.get("SEDE_ID", "")`,
          `    if not base_url or not code or not nfc_token:`,
          `        return`,
          `    url = f"{base_url}/api/raspberry-nfc-timbratura"`,
          `    payload = json.dumps({"sedeId": sede_id, "raspberryCodiceSede": code, "nfcToken": nfc_token}).encode("utf-8")`,
          `    req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json", "X-Raspberry-Sede-Code": code}, method="POST")`,
          `    try:`,
          `        with urllib.request.urlopen(req, timeout=8) as resp:`,
          `            print("NFC OK:", resp.status, nfc_token)`,
          `    except Exception as exc:`,
          `        print("NFC WARN:", exc)`,
          ``,
          `def main():`,
          `    try:`,
          `        from smartcard.System import readers`,
          `    except Exception:`,
          `        print("pyscard non installato: usare lettore USB HID plug-and-play in Chromium.")`,
          `        return`,
          `    last_uid = ""`,
          `    last_ts = 0.0`,
          `    while True:`,
          `        try:`,
          `            cfg = load_conf()`,
          `            if cfg.get("NFC_ENABLED", "1") != "1":`,
          `                time.sleep(5)`,
          `                continue`,
          `            rlist = readers()`,
          `            if not rlist:`,
          `                time.sleep(2)`,
          `                continue`,
          `            conn = rlist[0].createConnection()`,
          `            conn.connect()`,
          `            data, sw1, sw2 = conn.transmit([0xFF, 0xCA, 0x00, 0x00, 0x00])`,
          `            if sw1 == 0x90 and sw2 == 0x00 and data:`,
          `                uid = "".join(f"{b:02X}" for b in data)`,
          `                now = time.time()`,
          `                if uid != last_uid or (now - last_ts) > 4.0:`,
          `                    last_uid = uid`,
          `                    last_ts = now`,
          `                    send_tap(cfg, uid)`,
          `            time.sleep(0.5)`,
          `        except Exception:`,
          `            time.sleep(0.6)`,
          ``,
          `if __name__ == "__main__":`,
          `    main()`,
          `EOF_NFC_PY`,
          `chmod 755 /usr/local/bin/croceoro-nfc-reader.py`,
          `cat <<'EOF_NFC_SVC' > /etc/systemd/system/croceoro-nfc.service`,
          `[Unit]`,
          `Description=Croce Oro Raspberry NFC Reader Bridge (${sedeNomeSafe})`,
          `After=network-online.target pcscd.service`,
          `Wants=network-online.target`,
          ``,
          `[Service]`,
          `Type=simple`,
          `ExecStart=/usr/bin/python3 /usr/local/bin/croceoro-nfc-reader.py`,
          `Restart=always`,
          `RestartSec=4`,
          ``,
          `[Install]`,
          `WantedBy=multi-user.target`,
          `EOF_NFC_SVC`,
          `systemctl daemon-reload || true`,
          `systemctl enable croceoro-nfc.service || true`,
          `systemctl restart croceoro-nfc.service || true`,
          `echo "OK: Servizio croceoro-nfc.service attivo (PC/SC + HID USB pronti per timbrature NFC)"`,
          ``,
        ]
      : [
          `# 5b) Lettore NFC configurato in modalità ${includiLettoreNfc ? 'USB HID Plug & Play (gestito direttamente da Chromium Kiosk)' : 'Disattivato'}`,
          `systemctl disable --now croceoro-nfc.service >/dev/null 2>&1 || true`,
          ``,
        ]),
    ...(riavvioNotturno
      ? [
          `# 6) RIAVVIO NOTTURNO AUTOMATICO (04:00) PER DISPLAY H24 SEMPRE FLUIDO`,
          `cat <<'EOF_CRON' > /etc/cron.d/croceoro-kiosk-reboot`,
          `0 4 * * * root /sbin/reboot`,
          `EOF_CRON`,
          `chmod 644 /etc/cron.d/croceoro-kiosk-reboot`,
          ``,
        ]
      : [
          `# 6) Rimuove eventuale vecchio cron di riavvio notturno`,
          `rm -f /etc/cron.d/croceoro-kiosk-reboot`,
          ``,
        ]),
    `echo ""`,
    `echo "============================================================"`,
    `echo " ✅ CONFIGURAZIONE COMPLETATA CON SUCCESSO!"`,
    `echo " Sezione  : ${sedeNomeSafe}"`,
    `echo " Modalità : ${labelMode}"`,
    `echo " NFC Sede : ${includiLettoreNfc ? `ATTIVO (${nfcMode}) — Riconoscimento Automatico Sede` : 'Disattivato'}"`,
    `echo " Config   : /etc/croceoro-raspberry.conf"`,
    `echo " URL      : $TARGET_URL"`,
    `echo " Riavvia il Raspberry con: sudo reboot"`,
    `echo "============================================================"`,
    ``,
  );

  return lines.join('\n');
}



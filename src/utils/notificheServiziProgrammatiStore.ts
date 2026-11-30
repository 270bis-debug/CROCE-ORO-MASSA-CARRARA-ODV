import { useEffect, useState } from 'react';
import { formatDateTimeItaly } from './italianTime';

export interface AnimaleCoinvoltoServizio {
  id: string;
  tipoAnimale: string;
  tipoAnimaleAltro?: string;
  razzaTagliaCondizioni?: string;
}

export interface NotificaServizioProgrammato {
  id: string;
  codice: string;
  createdAt: number;
  updatedAt: number;
  inviataDa: string;
  destinatariVolontariIds: string[];
  destinatariVolontariNomi: string[];
  dataInizioServizioSpecifico?: string;
  oraInizioServizioSpecifico?: string;
  inizioTimestampMs?: number;
  richiedePromemoria10Min: boolean;
  promemoria10MinInviato: boolean;
  promemoria10MinAt?: number;
  servizioIniziato: boolean;
  iniziatoAt?: number;
  iniziatoDaNome?: string;
  lettoDa: Record<string, { nome: string; lettoAt: number; dataOra: string }>;
  promemoriaLettoDa: Record<string, { nome: string; lettoAt: number; dataOra: string }>;
  missione: Record<string, any>;
}

export const NOTIFICHE_SERVIZI_PROG_STORAGE_KEY = 'CROCE_ORO_NOTIFICHE_SERVIZI_PROGRAMMATI_V1';
export const NOTIFICHE_SERVIZI_PROG_UPDATED_AT_KEY = 'CROCE_ORO_NOTIFICHE_SERVIZI_PROGRAMMATI_UPDATED_AT';
export const NOTIFICHE_SERVIZI_PROG_EVENT = 'croceoro_notifiche_servizi_programmati_updated';

export function calcolaTimestampInizioServizioItaly(
  dataIso?: string,
  oraHHmm?: string
): number | undefined {
  const d = String(dataIso || '').trim();
  const o = String(oraHHmm || '').trim();
  if (!d || !o) return undefined;
  const dm = d.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const om = o.match(/^(\d{1,2}):(\d{2})/);
  if (!dm || !om) return undefined;
  const year = Number(dm[1]);
  const month = Number(dm[2]);
  const day = Number(dm[3]);
  const hour = Number(om[1]);
  const minute = Number(om[2]);
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    !Number.isFinite(hour) ||
    !Number.isFinite(minute)
  ) {
    return undefined;
  }
  const dt = new Date(year, month - 1, day, hour, minute, 0, 0);
  const ms = dt.getTime();
  return Number.isFinite(ms) ? ms : undefined;
}

export function sanitizeNotificaServizioProgrammato(raw: any): NotificaServizioProgrammato | null {
  if (!raw || typeof raw !== 'object') return null;
  const codice = String(raw.codice || raw.missione?.codice || '').trim();
  if (!codice) return null;
  const id = String(raw.id || `notif-srv-${codice}`).slice(0, 140);
  const destIds = Array.isArray(raw.destinatariVolontariIds)
    ? raw.destinatariVolontariIds.map((x: any) => String(x || '').trim()).filter(Boolean)
    : [];
  const destNomi = Array.isArray(raw.destinatariVolontariNomi)
    ? raw.destinatariVolontariNomi.map((x: any) => String(x || '').trim()).filter(Boolean)
    : [];

  const createdAt =
    typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now();
  const updatedAt =
    typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : createdAt;

  const dataInizio = raw.dataInizioServizioSpecifico
    ? String(raw.dataInizioServizioSpecifico).trim()
    : raw.missione?.dataInizioServizioSpecifico
      ? String(raw.missione.dataInizioServizioSpecifico).trim()
      : undefined;
  const oraInizio = raw.oraInizioServizioSpecifico
    ? String(raw.oraInizioServizioSpecifico).trim()
    : raw.missione?.oraInizioServizioSpecifico
      ? String(raw.missione.oraInizioServizioSpecifico).trim()
      : undefined;

  const inizioTimestampMs =
    typeof raw.inizioTimestampMs === 'number' && Number.isFinite(raw.inizioTimestampMs)
      ? raw.inizioTimestampMs
      : calcolaTimestampInizioServizioItaly(dataInizio, oraInizio);

  const richiedePromemoria10Min =
    typeof raw.richiedePromemoria10Min === 'boolean'
      ? raw.richiedePromemoria10Min
      : Boolean(inizioTimestampMs && inizioTimestampMs - createdAt >= 10 * 60 * 1000);

  return {
    id,
    codice,
    createdAt,
    updatedAt,
    inviataDa: String(raw.inviataDa || raw.missione?.operatoreMittenteNome || 'Centrale Operativa').slice(0, 140),
    destinatariVolontariIds: destIds,
    destinatariVolontariNomi: destNomi,
    ...(dataInizio ? { dataInizioServizioSpecifico: dataInizio } : {}),
    ...(oraInizio ? { oraInizioServizioSpecifico: oraInizio } : {}),
    ...(inizioTimestampMs ? { inizioTimestampMs } : {}),
    richiedePromemoria10Min,
    promemoria10MinInviato: Boolean(raw.promemoria10MinInviato),
    ...(typeof raw.promemoria10MinAt === 'number' ? { promemoria10MinAt: raw.promemoria10MinAt } : {}),
    servizioIniziato: Boolean(raw.servizioIniziato),
    ...(typeof raw.iniziatoAt === 'number' ? { iniziatoAt: raw.iniziatoAt } : {}),
    ...(raw.iniziatoDaNome ? { iniziatoDaNome: String(raw.iniziatoDaNome).slice(0, 140) } : {}),
    lettoDa: raw.lettoDa && typeof raw.lettoDa === 'object' ? raw.lettoDa : {},
    promemoriaLettoDa: raw.promemoriaLettoDa && typeof raw.promemoriaLettoDa === 'object' ? raw.promemoriaLettoDa : {},
    missione: raw.missione && typeof raw.missione === 'object' ? raw.missione : { codice },
  };
}

export function mergeNotificheServiziProgrammati(
  localList: NotificaServizioProgrammato[],
  incomingList: any[]
): NotificaServizioProgrammato[] {
  const map = new Map<string, NotificaServizioProgrammato>();
  const absorb = (raw: any) => {
    const clean = sanitizeNotificaServizioProgrammato(raw);
    if (!clean) return;
    const prev = map.get(clean.codice);
    if (!prev) {
      map.set(clean.codice, clean);
      return;
    }
    const newer = clean.updatedAt >= prev.updatedAt ? clean : prev;
    const older = clean.updatedAt >= prev.updatedAt ? prev : clean;
    map.set(clean.codice, {
      ...older,
      ...newer,
      servizioIniziato: Boolean(prev.servizioIniziato || clean.servizioIniziato),
      iniziatoAt: clean.iniziatoAt || prev.iniziatoAt,
      iniziatoDaNome: clean.iniziatoDaNome || prev.iniziatoDaNome,
      promemoria10MinInviato: Boolean(prev.promemoria10MinInviato || clean.promemoria10MinInviato),
      promemoria10MinAt: clean.promemoria10MinAt || prev.promemoria10MinAt,
      lettoDa: { ...(older.lettoDa || {}), ...(newer.lettoDa || {}) },
      promemoriaLettoDa: { ...(older.promemoriaLettoDa || {}), ...(newer.promemoriaLettoDa || {}) },
      missione: { ...(older.missione || {}), ...(newer.missione || {}) },
      updatedAt: Math.max(prev.updatedAt, clean.updatedAt),
    });
  };
  (Array.isArray(localList) ? localList : []).forEach(absorb);
  (Array.isArray(incomingList) ? incomingList : []).forEach(absorb);
  return Array.from(map.values())
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 80);
}

export function getNotificheServiziProgrammatiUpdatedAt(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(NOTIFICHE_SERVIZI_PROG_UPDATED_AT_KEY);
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

export function loadNotificheServiziProgrammati(): NotificaServizioProgrammato[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(NOTIFICHE_SERVIZI_PROG_STORAGE_KEY);
    if (raw) {
      return mergeNotificheServiziProgrammati([], JSON.parse(raw));
    }
  } catch {}
  return [];
}

export function saveNotificheServiziProgrammati(
  lista: NotificaServizioProgrammato[],
  dispatch = true,
  updatedAt?: number
): { lista: NotificaServizioProgrammato[]; updatedAt: number } {
  const norm = mergeNotificheServiziProgrammati([], lista);
  const ts = typeof updatedAt === 'number' && Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : Date.now();
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(NOTIFICHE_SERVIZI_PROG_STORAGE_KEY, JSON.stringify(norm));
      localStorage.setItem(NOTIFICHE_SERVIZI_PROG_UPDATED_AT_KEY, String(ts));
      if (dispatch) {
        window.dispatchEvent(new CustomEvent(NOTIFICHE_SERVIZI_PROG_EVENT, { detail: norm }));
      }
    } catch {}
  }
  return { lista: norm, updatedAt: ts };
}

export function applicaNotificheServiziProgrammatiDaSync(
  incoming?: any[],
  updatedAt?: number
): NotificaServizioProgrammato[] {
  if (typeof window === 'undefined' || !Array.isArray(incoming)) return loadNotificheServiziProgrammati();
  const current = loadNotificheServiziProgrammati();
  const merged = mergeNotificheServiziProgrammati(current, incoming);
  const prevRaw = JSON.stringify(current);
  const nextRaw = JSON.stringify(merged);
  const ts = Math.max(
    getNotificheServiziProgrammatiUpdatedAt(),
    typeof updatedAt === 'number' && Number.isFinite(updatedAt) ? updatedAt : Date.now()
  );
  if (prevRaw !== nextRaw) {
    saveNotificheServiziProgrammati(merged, true, ts);
  }
  return merged;
}

export function creaNotificaServizioProgrammato(params: {
  missione: Record<string, any>;
  inviataDa: string;
  destinatariVolontariIds: string[];
  destinatariVolontariNomi: string[];
}): NotificaServizioProgrammato {
  const now = Date.now();
  const dataInizio = params.missione?.dataInizioServizioSpecifico;
  const oraInizio = params.missione?.oraInizioServizioSpecifico;
  const inizioTimestampMs = calcolaTimestampInizioServizioItaly(dataInizio, oraInizio);
  // Regola: invia seconda notifica 10 minuti prima SOLO se ci sono almeno 10 minuti prima dell'orario di inizio servizio
  const richiedePromemoria10Min = Boolean(
    inizioTimestampMs && inizioTimestampMs - now >= 10 * 60 * 1000
  );
  return {
    id: `notif-srv-${params.missione?.codice || now}`,
    codice: String(params.missione?.codice || `SRV-${now}`),
    createdAt: now,
    updatedAt: now,
    inviataDa: params.inviataDa || 'Centrale Operativa',
    destinatariVolontariIds: params.destinatariVolontariIds,
    destinatariVolontariNomi: params.destinatariVolontariNomi,
    ...(dataInizio ? { dataInizioServizioSpecifico: dataInizio } : {}),
    ...(oraInizio ? { oraInizioServizioSpecifico: oraInizio } : {}),
    ...(inizioTimestampMs ? { inizioTimestampMs } : {}),
    richiedePromemoria10Min,
    promemoria10MinInviato: false,
    servizioIniziato: false,
    lettoDa: {},
    promemoriaLettoDa: {},
    missione: { ...params.missione },
  };
}

export function segnaNotificaServizioLetta(
  lista: NotificaServizioProgrammato[],
  codice: string,
  volontarioId: string,
  volontarioNome: string,
  isPromemoria10Min = false
): NotificaServizioProgrammato[] {
  const now = Date.now();
  const dataOra = formatDateTimeItaly(now);
  return lista.map((n) => {
    if (n.codice !== codice) return n;
    if (isPromemoria10Min) {
      return {
        ...n,
        promemoriaLettoDa: {
          ...(n.promemoriaLettoDa || {}),
          [volontarioId]: { nome: volontarioNome, lettoAt: now, dataOra },
        },
        updatedAt: now,
      };
    }
    return {
      ...n,
      lettoDa: {
        ...(n.lettoDa || {}),
        [volontarioId]: { nome: volontarioNome, lettoAt: now, dataOra },
      },
      updatedAt: now,
    };
  });
}

export function segnaServizioProgrammatoIniziato(
  lista: NotificaServizioProgrammato[],
  codice: string,
  volontarioNome?: string
): NotificaServizioProgrammato[] {
  const now = Date.now();
  return lista.map((n) => {
    if (n.codice !== codice) return n;
    return {
      ...n,
      servizioIniziato: true,
      iniziatoAt: n.iniziatoAt || now,
      iniziatoDaNome: volontarioNome || n.iniziatoDaNome,
      updatedAt: now,
    };
  });
}

export function useNotificheServiziProgrammati(): NotificaServizioProgrammato[] {
  const [lista, setLista] = useState<NotificaServizioProgrammato[]>(() => loadNotificheServiziProgrammati());

  useEffect(() => {
    const onUpdate = () => setLista(loadNotificheServiziProgrammati());
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === NOTIFICHE_SERVIZI_PROG_STORAGE_KEY) {
        setLista(loadNotificheServiziProgrammati());
      }
    };
    window.addEventListener(NOTIFICHE_SERVIZI_PROG_EVENT, onUpdate);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(NOTIFICHE_SERVIZI_PROG_EVENT, onUpdate);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return lista;
}

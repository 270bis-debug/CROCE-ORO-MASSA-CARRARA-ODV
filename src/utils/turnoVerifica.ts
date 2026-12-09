import { TurnoSedeOperativa, TimbraturaVolontario, CorsoFormazione } from '../types/adminTypes';
import { Volontario } from '../components/DatabaseVolontariModal';
import { addDaysISODate, getItalianDateParts, parseItalianDateTimeMs } from './italianTime';
import { getCapoServizioTurno, getVolontariAssegnatiTurno } from './tipiTurno';
import { isTimbraturaAttualmentePresente } from './raspberryDisplayConfig';

export interface EsitoVerificaTurno {
  isDiTurno: boolean;
  haTurnoProgrammato?: boolean;
  motivo: string;
  dettaglioTurno?: {
    turnoId?: string;
    sedeNome?: string;
    nomeTurno?: string;
    fasciaOraria?: string;
    orarioInizio?: string;
    orarioFine?: string;
    ruoloAssegnato?: string;
    mezzoAssegnato?: string;
    checklistObbligatoria?: boolean;
  };
}

export interface AttivitaRilevataTimbratura {
  trovata: boolean;
  tipo: 'turno' | 'corso' | 'entrambi' | 'servizio' | null;
  titolo: string;
  mezzoAssegnato?: string;
  turnoId?: string;
  corsoId?: string;
  lezioneId?: string;
  titoloTurno?: string;
  titoloCorso?: string;
}

const ANTICIPO_INGRESSO_MS = 30 * 60 * 1000;
const ESTENSIONE_USCITA_MS = 120 * 60 * 1000;
export const RITARDO_MAX_USCITA_MS = 24 * 60 * 60 * 1000;

/**
 * Normalizza date in "YYYY-MM-DD".
 */
function normalizzaDataIsoSemplice(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return s;
}

/**
 * Normalizza il nome completo per confronti case-insensitive e spazi multipli.
 */
function normalizzaNome(str?: string): string {
  if (!str) return '';
  return str.trim().toLowerCase().replace(/\s+/g, ' ');
}

function resolveOrariTurno(t: TurnoSedeOperativa): { start: string; end: string; isH24: boolean } | null {
  const fascia = (t.fasciaOraria || '').toLowerCase();
  const isH24 = fascia.includes('h24') || fascia.includes('reperibilit');
  if (t.orarioInizio && t.orarioFine) {
    return { start: t.orarioInizio, end: t.orarioFine, isH24 };
  }
  if (fascia.includes('mattin')) return { start: '08:00', end: '14:00', isH24: false };
  if (fascia.includes('pomerigg')) return { start: '14:00', end: '20:00', isH24: false };
  if (fascia.includes('nott')) return { start: '20:00', end: '08:00', isH24: false };
  if (isH24) return { start: '00:00', end: '24:00', isH24: true };
  return null;
}

function resolveBoundsTurnoMs(t: TurnoSedeOperativa): { startMs: number; endMs: number; isH24: boolean } | null {
  const dataNorm = normalizzaDataIsoSemplice(t.data);
  if (!dataNorm) return null;
  const orari = resolveOrariTurno(t);
  if (!orari) return null;

  const startMs = parseItalianDateTimeMs(dataNorm, orari.start);
  let endMs = parseItalianDateTimeMs(dataNorm, orari.end);
  if (startMs === null || endMs === null) return null;

  if (endMs <= startMs) {
    endMs += 24 * 60 * 60 * 1000;
  }
  return { startMs, endMs, isH24: orari.isH24 };
}

function loadTurniFallback(listaTurni?: TurnoSedeOperativa[]): TurnoSedeOperativa[] {
  if (listaTurni && Array.isArray(listaTurni) && listaTurni.length > 0) {
    return listaTurni;
  }
  try {
    const raw = localStorage.getItem('CROCE_ORO_TURNI_SEDI');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

/**
 * Verifica se un volontario (per id o nome completo) è assegnato a un determinato turno di sede.
 */
function trovaAssegnazioneVolontario(
  turno: TurnoSedeOperativa,
  volId?: string,
  volNomeCompleto?: string
): string | null {
  const normNome = normalizzaNome(volNomeCompleto);

  const check = (slot?: { id?: string; nome?: string }): boolean => {
    if (!slot) return false;
    if (volId && slot.id && slot.id === volId) return true;
    if (normNome && slot.nome && normalizzaNome(slot.nome) === normNome) return true;
    return false;
  };

  if (check(turno.autista)) return 'Autista';
  if (check(turno.caposervizio)) return 'Caposervizio';
  if (check(turno.soccorritore2)) return 'Secondo Soccorritore';
  if (check(turno.terzoSoccorritore)) return 'Terzo Soccorritore';
  if (check(turno.operatoreCentrale)) return 'Operatore Centrale';
  if (check(turno.centralinista)) return 'Centralinista';
  if (check(turno.osservatore)) return 'Osservatore';

  if (turno.richiesteIscrizione && turno.richiesteIscrizione.length > 0) {
    const approvata = turno.richiesteIscrizione.find(r =>
      r.stato === 'Approvato' &&
      ((volId && r.volontarioId === volId) || (normNome && normalizzaNome(r.volontarioNome) === normNome))
    );
    if (approvata) {
      return approvata.ruoloRichiesto ? String(approvata.ruoloRichiesto) : 'Soccorritore';
    }
  }

  return null;
}

/**
 * Cerca nel calendario Turni di tutte le sedi operative un turno attivo adesso per il volontario.
 */
function trovaTurnoAttivoNeiTabelloni(
  volId: string | undefined,
  volNomeCompleto: string,
  listaTurni: TurnoSedeOperativa[]
): { turno: TurnoSedeOperativa; ruoloAssegnato: string; motivo: string } | null {
  const nowMs = Date.now();
  const nowItaly = getItalianDateParts(nowMs);
  const oggiStr = nowItaly.isoDate;
  const ieriStr = nowItaly.yesterdayIsoDate;
  const domaniStr = nowItaly.tomorrowIsoDate;

  const turni = loadTurniFallback(listaTurni);
  if (turni.length === 0) return null;

  for (const t of turni) {
    const ruoloAssegnato = trovaAssegnazioneVolontario(t, volId, volNomeCompleto);
    if (!ruoloAssegnato) continue;

    const turnoDataStr = normalizzaDataIsoSemplice(t.data);
    const isOggi = turnoDataStr === oggiStr;
    const isIeri = turnoDataStr === ieriStr;
    const isDomani = turnoDataStr === domaniStr;

    if (!isOggi && !isIeri && !isDomani) continue;

    const bounds = resolveBoundsTurnoMs(t);
    if (bounds) {
      const { startMs, endMs, isH24 } = bounds;
      if (nowMs >= startMs - ANTICIPO_INGRESSO_MS && nowMs <= endMs + ESTENSIONE_USCITA_MS) {
        if (isH24 && isOggi) {
          return {
            turno: t,
            ruoloAssegnato,
            motivo: `Turno Reperibilità H24 attivo oggi (${t.sedeNome}) - Ruolo: ${ruoloAssegnato}`
          };
        }
        if (isIeri && endMs > startMs) {
          return {
            turno: t,
            ruoloAssegnato,
            motivo: `Turno in corso iniziato ieri (${t.sedeNome}, ${t.orarioInizio || ''} - ${t.orarioFine || ''}) - Ruolo: ${ruoloAssegnato}`
          };
        }
        return {
          turno: t,
          ruoloAssegnato,
          motivo: `Turno in corso adesso (${t.sedeNome}, ${t.orarioInizio || ''} - ${t.orarioFine || ''}) - Ruolo: ${ruoloAssegnato}`
        };
      }
    } else if (isOggi) {
      return {
        turno: t,
        ruoloAssegnato,
        motivo: `Turno programmato per la giornata di oggi (${t.sedeNome}) - Ruolo: ${ruoloAssegnato}`
      };
    }
  }

  return null;
}

/**
 * Formatta il nome leggibile di un turno per "Cosa stai facendo?" nella timbratura.
 */
function formatNomeTurnoPerTimbratura(t: TurnoSedeOperativa): string {
  const orario = t.orarioInizio && t.orarioFine
    ? `${t.orarioInizio}-${t.orarioFine}`
    : (t.fasciaOraria || '');
  const mezzoStr = t.mezzoAssegnato ? ` • ${t.mezzoAssegnato}` : '';
  if (t.nomeTurno && t.nomeTurno.trim()) {
    return `${t.nomeTurno.trim()} — ${t.sedeNome}${orario ? ` (${orario})` : ''}${mezzoStr}`;
  }
  return `Turno ${t.sedeNome}${orario ? ` (${orario})` : ''}${mezzoStr}`;
}

export interface EsitoFinestraTimbratura {
  consentita: boolean;
  motivo?: string;
  turnoAssociato?: TurnoSedeOperativa;
}

/**
 * Verifica che il ritardo sulla timbratura di uscita non superi il limite massimo di 24 ore.
 */
export function verificaRitardoMassimoUscita24h(
  referenceEndMs: number | null,
  nowMs: number = Date.now(),
  contestoLabel?: string
): EsitoFinestraTimbratura {
  if (referenceEndMs === null || !Number.isFinite(referenceEndMs)) {
    return { consentita: true };
  }
  if (nowMs > referenceEndMs + RITARDO_MAX_USCITA_MS) {
    return {
      consentita: false,
      motivo: contestoLabel
        ? `⛔ Timbratura di uscita non più disponibile: è stato superato il ritardo massimo di 24 ore ${contestoLabel}. Contatta la Centrale Operativa.`
        : '⛔ Timbratura di uscita non più disponibile: è stato superato il ritardo massimo di 24 ore. Contatta la Centrale Operativa.'
    };
  }
  return { consentita: true };
}

/**
 * Verifica silenziosa delle regole temporali di sistema per timbratura entrata/uscita.
 * Regola uscita: qualsiasi timbratura in uscita è consentita con un ritardo massimo di 24 ore.
 */
export function verificaFinestraTimbraturaTurno(params: {
  tipo: 'entrata' | 'uscita';
  volontarioId?: string;
  volontarioNome?: string;
  turni?: TurnoSedeOperativa[];
  corsiFormazione?: CorsoFormazione[];
  timbraturaAperta?: TimbraturaVolontario | null;
  nowMs?: number;
}): EsitoFinestraTimbratura {
  const {
    tipo,
    volontarioId,
    volontarioNome = '',
    turni: turniParam,
    corsiFormazione = [],
    timbraturaAperta,
    nowMs = Date.now()
  } = params;

  const turni = loadTurniFallback(turniParam);
  const nowItaly = getItalianDateParts(nowMs);
  const oggiStr = nowItaly.isoDate;
  const ieriStr = nowItaly.yesterdayIsoDate;
  const domaniStr = nowItaly.tomorrowIsoDate;

  if (tipo === 'entrata') {
    if (turni.length === 0) {
      return { consentita: true };
    }

    const turniCandidati: Array<{ turno: TurnoSedeOperativa; startMs: number; endMs: number }> = [];

    for (const t of turni) {
      if (!trovaAssegnazioneVolontario(t, volontarioId, volontarioNome)) continue;
      const dataNorm = normalizzaDataIsoSemplice(t.data);
      if (dataNorm !== oggiStr && dataNorm !== ieriStr && dataNorm !== domaniStr) continue;
      const bounds = resolveBoundsTurnoMs(t);
      if (!bounds) continue;
      turniCandidati.push({ turno: t, startMs: bounds.startMs, endMs: bounds.endMs });
    }

    if (turniCandidati.length === 0) {
      return { consentita: true };
    }

    // 1. Se esiste un turno attualmente nella finestra ammessa per l'ingresso (o in corso fino al termine turno)
    const turnoAttivoIngresso = turniCandidati.find(
      c => nowMs >= c.startMs - ANTICIPO_INGRESSO_MS && nowMs <= c.endMs
    );
    if (turnoAttivoIngresso) {
      return { consentita: true, turnoAssociato: turnoAttivoIngresso.turno };
    }

    // 2. Se esiste un turno programmato per oggi (o in arrivo) il cui ingresso non è ancora aperto
    const turnoOggiNonAperto = turniCandidati
      .filter(c => {
        const d = normalizzaDataIsoSemplice(c.turno.data);
        return (d === oggiStr || (d === domaniStr && nowMs < c.startMs)) && nowMs < c.startMs - ANTICIPO_INGRESSO_MS;
      })
      .sort((a, b) => a.startMs - b.startMs)[0];

    if (turnoOggiNonAperto) {
      return {
        consentita: false,
        turnoAssociato: turnoOggiNonAperto.turno,
        motivo: '⛔ Timbratura di ingresso non ancora disponibile per questo turno.'
      };
    }

    // 3. Se esiste solo un turno odierno già concluso
    const turnoGiaTerminato = turniCandidati
      .filter(c => normalizzaDataIsoSemplice(c.turno.data) === oggiStr && nowMs > c.endMs)
      .sort((a, b) => b.endMs - a.endMs)[0];

    if (turnoGiaTerminato) {
      return {
        consentita: false,
        turnoAssociato: turnoGiaTerminato.turno,
        motivo: '⛔ Timbratura di ingresso non disponibile: questo turno risulta già concluso.'
      };
    }

    return { consentita: true };
  }

  // USCITA — Qualsiasi timbratura in uscita è consentita entro un ritardo massimo di 24 ore
  if (!timbraturaAperta) {
    return { consentita: true };
  }

  const dataTimbNorm = normalizzaDataIsoSemplice(timbraturaAperta.data) || oggiStr;
  const entryMs = parseItalianDateTimeMs(dataTimbNorm, timbraturaAperta.orarioIngresso);

  // Calcolo eventuale orario fine lezione se collegata ad un corso di formazione
  let lessonEndMs: number | null = null;
  if (timbraturaAperta.corsoId && Array.isArray(corsiFormazione) && corsiFormazione.length > 0) {
    const corso = corsiFormazione.find(c => c.id === timbraturaAperta.corsoId);
    const lez = timbraturaAperta.lezioneId
      ? corso?.lezioni?.find(l => l.id === timbraturaAperta.lezioneId)
      : corso?.lezioni?.find(l => normalizzaDataIsoSemplice(l.data) === dataTimbNorm);
    if (lez && lez.orarioFine) {
      const lezData = normalizzaDataIsoSemplice(lez.data) || dataTimbNorm;
      const lStart = lez.orarioInizio ? parseItalianDateTimeMs(lezData, lez.orarioInizio) : null;
      let lEnd = parseItalianDateTimeMs(lezData, lez.orarioFine);
      if (lEnd !== null && lStart !== null && lEnd <= lStart) {
        lEnd += 24 * 60 * 60 * 1000;
      }
      lessonEndMs = lEnd;
    }
  }

  // Ricerca eventuale turno associato alla timbratura aperta (anche in caso di timbratura simultanea turno + corso)
  let turnoMatch: TurnoSedeOperativa | undefined;
  if (turni.length > 0 && timbraturaAperta.tipoAttivita !== 'manuale') {
    if (timbraturaAperta.turnoId) {
      turnoMatch = turni.find(t => t.id === timbraturaAperta.turnoId);
    }

    if (!turnoMatch && !timbraturaAperta.corsoId) {
      const giornoPrecTimb = addDaysISODate(dataTimbNorm, -1);
      const giornoSuccTimb = addDaysISODate(dataTimbNorm, 1);

      const turniDelVolontario = turni.filter(t => {
        if (!trovaAssegnazioneVolontario(t, volontarioId, volontarioNome)) return false;
        const d = normalizzaDataIsoSemplice(t.data);
        return d === dataTimbNorm || d === giornoPrecTimb || d === giornoSuccTimb || d === oggiStr || d === ieriStr;
      });

      if (turniDelVolontario.length === 1) {
        turnoMatch = turniDelVolontario[0];
      } else if (turniDelVolontario.length > 1) {
        if (timbraturaAperta.attivitaSvolta) {
          turnoMatch = turniDelVolontario.find(
            t => formatNomeTurnoPerTimbratura(t) === timbraturaAperta.attivitaSvolta
          );
        }
        if (!turnoMatch && entryMs !== null) {
          turnoMatch = turniDelVolontario.find(t => {
            const b = resolveBoundsTurnoMs(t);
            return b ? entryMs >= b.startMs - 60 * 60 * 1000 && entryMs <= b.endMs : false;
          });
        }
        if (!turnoMatch) {
          turnoMatch = turniDelVolontario[0];
        }
      }
    }
  }

  const turnoBounds = turnoMatch ? resolveBoundsTurnoMs(turnoMatch) : null;

  // Riferimento temporale per il ritardo massimo di 24 ore:
  // usa il massimo tra fine turno/lezione programmata (se presente) e orario di ingresso effettivo.
  const candidatiRif: number[] = [];
  if (turnoBounds) candidatiRif.push(turnoBounds.endMs);
  if (lessonEndMs !== null) candidatiRif.push(lessonEndMs);
  if (entryMs !== null) candidatiRif.push(entryMs);

  const referenceEndMs = candidatiRif.length > 0 ? Math.max(...candidatiRif) : null;
  const contestoLabel = turnoBounds
    ? 'dal termine del turno'
    : lessonEndMs !== null
    ? 'dal termine della lezione'
    : "dall'ingresso";

  const esito24h = verificaRitardoMassimoUscita24h(referenceEndMs, nowMs, contestoLabel);
  if (!esito24h.consentita) {
    return {
      ...esito24h,
      turnoAssociato: turnoMatch
    };
  }

  return { consentita: true, turnoAssociato: turnoMatch };
}

/**
 * Verifica se un account/volontario ha una timbratura di ingresso attualmente aperta (senza orarioUscita).
 * Un account è "di turno" SOLO quando ha effettuato la timbratura.
 */
export function hasTimbraturaApertaPerVolontario(
  vol?: { id?: string; nome?: string; cognome?: string } | null,
  listaTimbrature: TimbraturaVolontario[] = []
): TimbraturaVolontario | undefined {
  if (!vol || !Array.isArray(listaTimbrature) || listaTimbrature.length === 0) return undefined;
  const nomeCompletoNorm = normalizzaNome(`${vol.nome || ''} ${vol.cognome || ''}`);
  const cognomeNomeNorm = normalizzaNome(`${vol.cognome || ''} ${vol.nome || ''}`);
  return listaTimbrature.find((t) => {
    if (!isTimbraturaAttualmentePresente(t)) return false;
    if (vol.id && t.volontarioId === vol.id) return true;
    const tNomeNorm = normalizzaNome(t.volontarioNome);
    if (tNomeNorm && (tNomeNorm === nomeCompletoNorm || (cognomeNomeNorm && tNomeNorm === cognomeNomeNorm))) {
      return true;
    }
    return false;
  });
}

/**
 * Determina se il volontario specificato è di turno in questo preciso momento.
 * Regola operativa: un account è considerato "di turno" SOLO quando ha effettuato la timbratura (timbratura aperta).
 * Il semplice accesso/login o la sola presenza sul tabellone turni non rendono l'account di turno finché non timbra.
 */
export function verificaVolontarioInTurnoAdesso(
  vol: Volontario,
  listaTurni: TurnoSedeOperativa[] = [],
  listaTimbrature: TimbraturaVolontario[] = []
): EsitoVerificaTurno {
  if (!vol) {
    return { isDiTurno: false, haTurnoProgrammato: false, motivo: 'Nessun nominativo selezionato' };
  }

  const volNomeCompleto = `${vol.nome} ${vol.cognome}`.trim();
  const matchTabellone = trovaTurnoAttivoNeiTabelloni(vol.id, volNomeCompleto, listaTurni);

  const dettaglioDaTabellone = matchTabellone
    ? {
        turnoId: matchTabellone.turno.id,
        sedeNome: matchTabellone.turno.sedeNome,
        nomeTurno: matchTabellone.turno.nomeTurno,
        fasciaOraria: matchTabellone.turno.fasciaOraria,
        orarioInizio: matchTabellone.turno.orarioInizio || '00:00',
        orarioFine: matchTabellone.turno.orarioFine || '24:00',
        ruoloAssegnato: matchTabellone.ruoloAssegnato,
        mezzoAssegnato: matchTabellone.turno.mezzoAssegnato,
        checklistObbligatoria: matchTabellone.turno.checklistObbligatoria !== false
      }
    : undefined;

  // 1. Controllo timbrature di presenza del volontario (unico stato valido per "In Turno")
  const timbraturaAperta = hasTimbraturaApertaPerVolontario(vol, listaTimbrature);
  if (timbraturaAperta) {
    return {
      isDiTurno: true,
      haTurnoProgrammato: Boolean(matchTabellone),
      motivo: `Timbratura ingresso attiva dalle ore ${timbraturaAperta.orarioIngresso || 'inizio servizio'} presso ${timbraturaAperta.sede || 'la sede operativa'}`,
      dettaglioTurno: dettaglioDaTabellone
    };
  }

  // 2. Se programmato sul tabellone turni ma non ancora timbrato: non è ancora di turno!
  if (matchTabellone && dettaglioDaTabellone) {
    return {
      isDiTurno: false,
      haTurnoProgrammato: true,
      motivo: `${matchTabellone.motivo} • Effettua il login e timbra per risultare di turno`,
      dettaglioTurno: dettaglioDaTabellone
    };
  }

  return {
    isDiTurno: false,
    haTurnoProgrammato: false,
    motivo: 'Nessuna timbratura attiva al momento'
  };
}

/**
 * Rileva automaticamente l'attività ("Cosa stai facendo?") per la timbratura del volontario/operatore:
 * - Turno in cui è segnato in app (su qualsiasi tabellone attivo ora o programmato oggi)
 * - Oppure Corso / Formazione a cui è iscritto in app (lezione di oggi o corso attivo / punto GPS corso)
 * - Altrimenti restituisce { trovata: false } per mostrare il campo editabile manuale.
 */
export function rilevaAttivitaProgrammataPerTimbratura(params: {
  volontarioId?: string;
  volontarioNome?: string;
  turni?: TurnoSedeOperativa[];
  corsiFormazione?: CorsoFormazione[];
  targetCorsoId?: string;
  targetLezioneId?: string;
  servizioAttivo?: {
    ambito?: string;
    sottoAmbitoVet?: string;
    tipologiaServizio?: string;
    mezzoAssegnato?: string;
  } | null;
}): AttivitaRilevataTimbratura {
  const {
    volontarioId,
    volontarioNome = '',
    turni: turniParam,
    corsiFormazione = [],
    targetCorsoId,
    targetLezioneId,
    servizioAttivo
  } = params;

  const nowMs = Date.now();
  const nowItaly = getItalianDateParts(nowMs);
  const oggiStr = nowItaly.isoDate;
  const volNorm = normalizzaNome(volontarioNome);

  // 1. Ricerca su tutti i tabelloni turni in app
  const turni = loadTurniFallback(turniParam);
  let turnoRilevato: { titolo: string; mezzoAssegnato?: string; turnoId: string } | null = null;

  if (turni.length > 0) {
    // A) Priorità al turno attivo in questa fascia oraria (inclusi notturni e anticipo pre-turno)
    const turnoAttivoAdesso = trovaTurnoAttivoNeiTabelloni(volontarioId, volontarioNome, turni);
    if (turnoAttivoAdesso) {
      turnoRilevato = {
        titolo: formatNomeTurnoPerTimbratura(turnoAttivoAdesso.turno),
        mezzoAssegnato: turnoAttivoAdesso.turno.mezzoAssegnato,
        turnoId: turnoAttivoAdesso.turno.id
      };
    } else {
      // B) Eventuale altro turno programmato per la data di oggi su qualsiasi tabellone
      const turniOggi = turni
        .filter(t => {
          const dataNorm = normalizzaDataIsoSemplice(t.data);
          if (dataNorm !== oggiStr) return false;
          return Boolean(trovaAssegnazioneVolontario(t, volontarioId, volontarioNome));
        })
        .sort((a, b) => {
          const ba = resolveBoundsTurnoMs(a);
          const bb = resolveBoundsTurnoMs(b);
          const aFuture = ba && ba.endMs >= nowMs ? 0 : 1;
          const bFuture = bb && bb.endMs >= nowMs ? 0 : 1;
          if (aFuture !== bFuture) return aFuture - bFuture;
          if (ba && bb) return Math.abs(ba.startMs - nowMs) - Math.abs(bb.startMs - nowMs);
          return 0;
        });

      const turnoOggi = turniOggi[0];
      if (turnoOggi) {
        turnoRilevato = {
          titolo: formatNomeTurnoPerTimbratura(turnoOggi),
          mezzoAssegnato: turnoOggi.mezzoAssegnato,
          turnoId: turnoOggi.id
        };
      }
    }
  }

  // 2. Ricerca nei Corsi / Formazione (da punto GPS oppure da iscrizione)
  let corsoRilevato: { titolo: string; corsoId: string; lezioneId?: string } | null = null;

  if (targetCorsoId && corsiFormazione.length > 0) {
    const corsoGps = corsiFormazione.find(c => c.id === targetCorsoId);
    if (corsoGps) {
      const lezGps = targetLezioneId
        ? corsoGps.lezioni?.find(l => l.id === targetLezioneId)
        : corsoGps.lezioni?.find(l => normalizzaDataIsoSemplice(l.data) === oggiStr);
      const lezDesc = lezGps
        ? ` — Lez. #${lezGps.numero}${lezGps.titolo ? `: ${lezGps.titolo}` : ''}`
        : '';
      corsoRilevato = {
        titolo: `Corso: ${corsoGps.titolo}${lezDesc}`,
        corsoId: corsoGps.id,
        lezioneId: lezGps?.id
      };
    }
  }

  if (!corsoRilevato && corsiFormazione && corsiFormazione.length > 0) {
    const corsiIscritto = corsiFormazione.filter(c =>
      c.stato !== 'Annullato' &&
      c.stato !== 'Concluso' &&
      Array.isArray(c.iscritti) &&
      c.iscritti.some(p =>
        (volontarioId && p.volontarioId === volontarioId) ||
        (volNorm && p.volontarioNome && normalizzaNome(p.volontarioNome) === volNorm)
      )
    );

    for (const c of corsiIscritto) {
      const lezOggi = c.lezioni?.find(l => normalizzaDataIsoSemplice(l.data) === oggiStr);
      if (lezOggi) {
        const orarioLez = lezOggi.orarioInizio && lezOggi.orarioFine ? ` (${lezOggi.orarioInizio}-${lezOggi.orarioFine})` : '';
        corsoRilevato = {
          titolo: `Corso: ${c.titolo} — Lez. #${lezOggi.numero}${lezOggi.titolo ? `: ${lezOggi.titolo}` : ''}${orarioLez}`,
          corsoId: c.id,
          lezioneId: lezOggi.id
        };
        break;
      }
    }

    if (!corsoRilevato) {
      const corsoAttivoOggi = corsiIscritto.find(c => {
        const di = normalizzaDataIsoSemplice(c.dataInizio);
        const df = normalizzaDataIsoSemplice(c.dataFine);
        return c.stato === 'In Corso' || (di && df && oggiStr >= di && oggiStr <= df);
      });
      if (corsoAttivoOggi) {
        corsoRilevato = {
          titolo: `Corso: ${corsoAttivoOggi.titolo}${corsoAttivoOggi.tipologia ? ` (${corsoAttivoOggi.tipologia})` : ''}`,
          corsoId: corsoAttivoOggi.id
        };
      }
    }
  }

  // 3. Se presenti CONTEMPORANEAMENTE Corso/Formazione e Turno, il volontario timbra per entrambi!
  if (turnoRilevato && corsoRilevato) {
    return {
      trovata: true,
      tipo: 'entrambi',
      titolo: `${turnoRilevato.titolo} + ${corsoRilevato.titolo}`,
      mezzoAssegnato: turnoRilevato.mezzoAssegnato,
      turnoId: turnoRilevato.turnoId,
      corsoId: corsoRilevato.corsoId,
      lezioneId: corsoRilevato.lezioneId,
      titoloTurno: turnoRilevato.titolo,
      titoloCorso: corsoRilevato.titolo
    };
  }

  if (corsoRilevato) {
    return {
      trovata: true,
      tipo: 'corso',
      titolo: corsoRilevato.titolo,
      corsoId: corsoRilevato.corsoId,
      lezioneId: corsoRilevato.lezioneId,
      titoloCorso: corsoRilevato.titolo
    };
  }

  if (turnoRilevato) {
    return {
      trovata: true,
      tipo: 'turno',
      titolo: turnoRilevato.titolo,
      mezzoAssegnato: turnoRilevato.mezzoAssegnato,
      turnoId: turnoRilevato.turnoId,
      titoloTurno: turnoRilevato.titolo
    };
  }

  // 4. Se il volontario non ricade in un turno dove è segnato, ma ha un servizio assegnato dalla Centrale Operativa:
  //    auto-compila "Cosa stai facendo?" con Ambito d'Intervento seguito dalla Sottocategoria Veterinaria (se presente)
  if (servizioAttivo) {
    const ambitoStr = String(servizioAttivo.ambito || servizioAttivo.tipologiaServizio || '').trim();
    const sottoVetStr = String(servizioAttivo.sottoAmbitoVet || '').trim();
    if (ambitoStr) {
      const titoloServizio = sottoVetStr ? `${ambitoStr} — ${sottoVetStr}` : ambitoStr;
      return {
        trovata: true,
        tipo: 'servizio',
        titolo: titoloServizio,
        mezzoAssegnato: servizioAttivo.mezzoAssegnato,
      };
    }
  }

  // 5. Nessun turno, corso o servizio trovato -> campo editabile libero
  return {
    trovata: false,
    tipo: null,
    titolo: ''
  };
}

/**
 * Verifica se un volontario (per ID o nome completo) coincide con il Capo Servizio indicato.
 */
export function isVolontarioCapoServizio(
  capo?: { id?: string; nome?: string } | null,
  volId?: string,
  volNome?: string
): boolean {
  if (!capo) return false;
  if (volId && capo.id && String(volId).trim() === String(capo.id).trim()) return true;
  const nCapo = normalizzaNome(capo.nome);
  const nVol = normalizzaNome(volNome);
  if (nCapo && nVol && nCapo === nVol) return true;
  return false;
}

/**
 * Trova il turno operativo attualmente attivo collegato a un servizio (per mezzo, volontario o destinatari),
 * restituendo anche l'elenco dei volontari assegnati e il Capo Servizio designato (badge).
 */
export function trovaTurnoAttivoPerServizio(params: {
  turni?: TurnoSedeOperativa[];
  mezzo?: string;
  volontarioId?: string;
  volontarioNome?: string;
  destinatariIds?: string[];
  nowMs?: number;
}): {
  turno: TurnoSedeOperativa | null;
  capoServizio: { id: string; nome: string } | null;
  volontariAssegnati: Array<{ id: string; nome: string; ruoloLabel: string }>;
} {
  const turni = loadTurniFallback(params.turni);
  if (turni.length === 0) {
    return { turno: null, capoServizio: null, volontariAssegnati: [] };
  }

  const nowMs = params.nowMs ?? Date.now();
  const nowItaly = getItalianDateParts(nowMs);
  const oggiStr = nowItaly.isoDate;
  const ieriStr = nowItaly.yesterdayIsoDate;
  const domaniStr = nowItaly.tomorrowIsoDate;
  const mezzoNorm = normalizzaNome(params.mezzo);
  const destSet = new Set((params.destinatariIds || []).filter(Boolean).map((x) => String(x).trim()));

  const scored: Array<{ turno: TurnoSedeOperativa; score: number }> = [];

  for (const t of turni) {
    const dataNorm = normalizzaDataIsoSemplice(t.data);
    if (dataNorm !== oggiStr && dataNorm !== ieriStr && dataNorm !== domaniStr) continue;

    const bounds = resolveBoundsTurnoMs(t);
    const inFinestra = bounds
      ? nowMs >= bounds.startMs - ANTICIPO_INGRESSO_MS && nowMs <= bounds.endMs + ESTENSIONE_USCITA_MS
      : dataNorm === oggiStr;
    if (!inFinestra && dataNorm !== oggiStr) continue;

    const assegnati = getVolontariAssegnatiTurno(t);
    let score = inFinestra ? 100 : 20;

    if (mezzoNorm && t.mezzoAssegnato && normalizzaNome(t.mezzoAssegnato) === mezzoNorm) {
      score += 80;
    }
    if (
      (params.volontarioId || params.volontarioNome) &&
      trovaAssegnazioneVolontario(t, params.volontarioId, params.volontarioNome)
    ) {
      score += 60;
    }
    if (destSet.size > 0 && assegnati.some((a) => a.id && destSet.has(a.id))) {
      score += 50;
    }
    if (getCapoServizioTurno(t)) {
      score += 15;
    }

    // Serve almeno una corrispondenza su mezzo, volontario o destinatari
    if (score >= 70) {
      scored.push({ turno: t, score });
    }
  }

  if (scored.length === 0) {
    return { turno: null, capoServizio: null, volontariAssegnati: [] };
  }

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0].turno;
  return {
    turno: best,
    capoServizio: getCapoServizioTurno(best) ?? null,
    volontariAssegnati: getVolontariAssegnatiTurno(best),
  };
}


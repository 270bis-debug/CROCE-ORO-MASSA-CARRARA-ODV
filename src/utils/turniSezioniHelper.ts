import { SedeAssociativaCompleta, TurnoSedeOperativa } from '../types/adminTypes';

export interface VolontarioSezioneMin {
  sezioneAppartenenzaId?: string;
  sezioneAppartenenzaNome?: string;
  sezioniAppartenenzaIds?: string[];
  sezioniAppartenenzaNomi?: string[];
  sediTurniAbilitate?: string[];
}

function dedupeIds(ids: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

/**
 * Restituisce tutti gli ID delle sezioni territoriali assegnate a un volontario o dipendente
 * (supporta assegnazione singola o multipla tramite sezioniAppartenenzaIds / sediTurniAbilitate).
 */
export function getSezioniAppartenenzaVolontarioIds(
  vol: VolontarioSezioneMin | null | undefined,
  includiSediTurniAbilitate = false
): string[] {
  if (!vol) return [];
  return dedupeIds([
    ...(Array.isArray(vol.sezioniAppartenenzaIds) ? vol.sezioniAppartenenzaIds : []),
    vol.sezioneAppartenenzaId,
    ...(includiSediTurniAbilitate && Array.isArray(vol.sediTurniAbilitate) ? vol.sediTurniAbilitate : []),
  ]);
}

/**
 * Verifica se un volontario o dipendente è assegnato alla sezione territoriale indicata.
 */
export function isVolontarioInSezione(
  vol: VolontarioSezioneMin | null | undefined,
  targetSezioneId?: string | null,
  includiSediTurniAbilitate = false
): boolean {
  const targetClean = String(targetSezioneId || '').trim();
  if (!targetClean || targetClean.toLowerCase() === 'tutte') return true;
  if (!vol) return false;
  const targetLow = targetClean.toLowerCase();
  const sezIds = getSezioniAppartenenzaVolontarioIds(vol, includiSediTurniAbilitate);
  if (sezIds.length === 0) return false;
  return sezIds.some((id) => id.toLowerCase() === targetLow);
}

/**
 * Restituisce gli ID delle sezioni i cui volontari sono destinatari del turno.
 * Retrocompatibile: se non configurato, ritorna [turno.sedeId].
 */
export function getSezioniVolontariDestinatarieTurno(
  turno: Pick<TurnoSedeOperativa, 'sedeId' | 'sezioniVolontariDestinatariIds'>
): string[] {
  if (Array.isArray(turno.sezioniVolontariDestinatariIds) && turno.sezioniVolontariDestinatariIds.length > 0) {
    return dedupeIds(turno.sezioniVolontariDestinatariIds);
  }
  return dedupeIds([turno.sedeId]);
}

/**
 * Restituisce gli ID delle bacheche/tabelloni di sezione su cui il turno è visibile.
 * Retrocompatibile: se non configurato, ritorna [turno.sedeId].
 */
export function getSezioniBachecaTurno(
  turno: Pick<TurnoSedeOperativa, 'sedeId' | 'sezioniBachecaVisibilitaIds'>
): string[] {
  if (Array.isArray(turno.sezioniBachecaVisibilitaIds) && turno.sezioniBachecaVisibilitaIds.length > 0) {
    return dedupeIds(turno.sezioniBachecaVisibilitaIds);
  }
  return dedupeIds([turno.sedeId]);
}

/**
 * Verifica se il turno deve comparire sulla bacheca/tabellone di una determinata sezione.
 */
export function isTurnoVisibileSuBachecaSezione(
  turno: Pick<TurnoSedeOperativa, 'sedeId' | 'sedeNome' | 'sezioniBachecaVisibilitaIds'>,
  targetSedeId: string,
  targetSedeNome?: string
): boolean {
  const targetClean = String(targetSedeId || '').trim();
  if (!targetClean || targetClean === 'tutte') return true;
  const targetLow = targetClean.toLowerCase();

  const bacheche = getSezioniBachecaTurno(turno);
  if (bacheche.some((id) => id.toLowerCase() === targetLow)) {
    return true;
  }

  // Fallback legacy per nome sede solo quando non sono state impostate bacheche esplicite diverse
  if (
    (!turno.sezioniBachecaVisibilitaIds || turno.sezioniBachecaVisibilitaIds.length === 0) &&
    targetSedeNome &&
    turno.sedeNome &&
    turno.sedeNome.trim().toLowerCase() === targetSedeNome.trim().toLowerCase()
  ) {
    return true;
  }

  return false;
}

/**
 * Verifica se un volontario o dipendente è tra i destinatari di sezione del turno (o abilitato ad almeno una
 * delle sezioni destinatarie / bacheche su cui il turno è pubblicato).
 */
export function isVolontarioDestinatarioTurno(
  turno: Pick<TurnoSedeOperativa, 'sedeId' | 'sedeNome' | 'sezioniVolontariDestinatariIds' | 'sezioniBachecaVisibilitaIds'>,
  vol: VolontarioSezioneMin | null | undefined,
  sedi?: SedeAssociativaCompleta[]
): boolean {
  if (!vol) return true;

  const destIds = getSezioniVolontariDestinatarieTurno(turno);
  if (destIds.length === 0) return true;
  const destLowSet = new Set(destIds.map((id) => id.toLowerCase()));

  const volTuttiSezIds = getSezioniAppartenenzaVolontarioIds(vol, true).map((id) => id.toLowerCase());
  const volSezNomi = dedupeIds([
    vol.sezioneAppartenenzaNome,
    ...(Array.isArray(vol.sezioniAppartenenzaNomi) ? vol.sezioniAppartenenzaNomi : []),
  ]).map((n) => n.toLowerCase());

  // Se il volontario/dipendente non ha alcuna sezione impostata, rimane compatibile
  if (volTuttiSezIds.length === 0 && volSezNomi.length === 0) {
    return true;
  }

  if (volTuttiSezIds.some((id) => destLowSet.has(id))) return true;

  // Verifica anche eventuale match sul nome della sezione destinataria
  if (volSezNomi.length > 0) {
    const nomiDest = new Set<string>();
    if (turno.sedeNome && destLowSet.has(String(turno.sedeId || '').trim().toLowerCase())) {
      nomiDest.add(turno.sedeNome.trim().toLowerCase());
    }
    if (Array.isArray(sedi)) {
      sedi.forEach((s) => {
        if (s?.id && destLowSet.has(s.id.toLowerCase()) && s.nome) {
          nomiDest.add(s.nome.trim().toLowerCase());
        }
      });
    }
    for (const volNome of volSezNomi) {
      for (const nd of nomiDest) {
        if (volNome === nd || volNome.includes(nd) || nd.includes(volNome)) {
          return true;
        }
      }
    }
  }

  return false;
}

/**
 * Restituisce un'etichetta sintetica per i luoghi GPS di timbratura entrata/uscita assegnati al turno.
 */
export function getLabelLuoghiTimbraturaTurno(
  turno: Pick<
    TurnoSedeOperativa,
    'luogoTimbraturaEntrataId' | 'luogoTimbraturaEntrataNome' | 'luogoTimbraturaUscitaId' | 'luogoTimbraturaUscitaNome'
  >
): string | null {
  const entId = (turno.luogoTimbraturaEntrataId || '').trim();
  const uscId = (turno.luogoTimbraturaUscitaId || '').trim();
  const entNome = (turno.luogoTimbraturaEntrataNome || '').trim();
  const uscNome = (turno.luogoTimbraturaUscitaNome || '').trim();

  if (!entId && !uscId) return null;
  if (entId && (!uscId || uscId === entId)) {
    return entNome ? `Entrata/Uscita: ${entNome}` : 'Luogo GPS dedicato (Entrata/Uscita)';
  }
  if (!entId && uscId) {
    return uscNome ? `Uscita: ${uscNome}` : 'Luogo GPS dedicato (Uscita)';
  }
  return `Entrata: ${entNome || 'Dedicato'} → Uscita: ${uscNome || 'Dedicato'}`;
}

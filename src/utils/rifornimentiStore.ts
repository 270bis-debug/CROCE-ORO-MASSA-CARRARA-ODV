import { RifornimentoCarburante } from '../types/consumiTypes';
import { VoceCostoGestione } from '../types/adminTypes';
import { filtraRifornimentiProvaRimossi } from './rimozioneDatiProva';

const STORAGE_KEY = 'CROCE_ORO_RIFORNIMENTI_MEZZI';
const UPDATED_AT_KEY = 'CROCE_ORO_RIFORNIMENTI_UPDATED_AT';
export const RIFORNIMENTI_UPDATED_EVENT = 'croce_oro_rifornimenti_updated';
const MAX_RIFORNIMENTI = 350;

export function getRifornimentiMezzi(): RifornimentoCarburante[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const { lista, rimossi } = filtraRifornimentiProvaRimossi(parsed);
        if (rimossi) {
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(lista)); } catch {}
        }
        return lista;
      }
    }
  } catch {}
  return [];
}

export function getRifornimentiUpdatedAt(): number {
  try {
    return Number(localStorage.getItem(UPDATED_AT_KEY) || 0) || 0;
  } catch {
    return 0;
  }
}

export function salvaRifornimentiMezzi(
  lista: RifornimentoCarburante[],
  updatedAt: number = Date.now()
): { lista: RifornimentoCarburante[]; updatedAt: number } {
  const ordered = [...(lista || [])]
    .sort((a, b) => `${b.data} ${b.orario || ''}`.localeCompare(`${a.data} ${a.orario || ''}`))
    .slice(0, MAX_RIFORNIMENTI);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ordered));
    localStorage.setItem(UPDATED_AT_KEY, String(updatedAt));
  } catch {}
  try {
    window.dispatchEvent(new CustomEvent(RIFORNIMENTI_UPDATED_EVENT, { detail: { lista: ordered, updatedAt } }));
  } catch {}
  return { lista: ordered, updatedAt };
}

/**
 * Applica lo stato autorevole dei rifornimenti proveniente dal cloud/server.
 * Rispetta rigorosamente le eliminazioni (incluso array vuoto `[]`) confrontando il timestamp:
 * se i dati locali sono più recenti, vengono preservati; altrimenti la lista cloud sostituisce quella locale
 * senza mai riesumare rifornimenti eliminati o record demo.
 */
export function mergeRifornimentiCloud(
  remoti: RifornimentoCarburante[],
  remoteUpdatedAt: number = 0
): { lista: RifornimentoCarburante[]; updatedAt: number } {
  const localTs = getRifornimentiUpdatedAt();
  const incomingTs =
    typeof remoteUpdatedAt === 'number' && Number.isFinite(remoteUpdatedAt) && remoteUpdatedAt > 0
      ? remoteUpdatedAt
      : 0;

  if (!Array.isArray(remoti)) {
    return { lista: getRifornimentiMezzi(), updatedAt: localTs };
  }

  // Non sovrascrivere modifiche/cancellazioni locali più recenti
  if (localTs > 0 && (incomingTs === 0 || localTs > incomingTs)) {
    return { lista: getRifornimentiMezzi(), updatedAt: localTs };
  }

  const dedup = new Map<string, RifornimentoCarburante>();
  for (const r of remoti) {
    if (r?.id) dedup.set(r.id, r);
  }
  const { lista: puliti } = filtraRifornimentiProvaRimossi(Array.from(dedup.values()));
  const nextTs = incomingTs || Date.now();
  return salvaRifornimentiMezzi(puliti, nextTs);
}

/**
 * Aggiunge o aggiorna un singolo rifornimento arrivato dalla coda operativa di un volontario.
 */
export function aggiungiRifornimentoDaCodaVolontario(
  item: RifornimentoCarburante,
  ts: number = Date.now()
): { lista: RifornimentoCarburante[]; updatedAt: number } {
  const locali = getRifornimentiMezzi();
  if (!item?.id) return { lista: locali, updatedAt: getRifornimentiUpdatedAt() };
  const next = [item, ...locali.filter((r) => r?.id !== item.id)];
  return salvaRifornimentiMezzi(next, Math.max(getRifornimentiUpdatedAt(), ts));
}

/**
 * Verifica se un mezzo ha già almeno un rifornimento carburante di autotrazione
 * confermato come "pieno completo" (baseline valida per avviare l'analisi consumi).
 */
export function hasPrimoPienoCompletoConfermato(
  storico: RifornimentoCarburante[],
  mezzoSigla: string
): boolean {
  const target = String(mezzoSigla || '').trim().toUpperCase();
  if (!target) return false;
  return (storico || []).some(
    (r) =>
      String(r?.mezzoSigla || '').trim().toUpperCase() === target &&
      r.tipoCarburante !== 'AdBlue' &&
      !r.inAttesaDichiarazionePienoCentrale &&
      r.pienoCompleto !== false
  );
}

/**
 * Registra la dichiarazione dell'Operatore di Centrale su un rifornimento
 * (Pieno Completo vs Rifornimento Parziale) e salva nello store locale.
 */
export function dichiaraPienoCompletoRifornimento(
  rifornimentoId: string,
  pienoCompleto: boolean,
  operatoreNome: string
): { lista: RifornimentoCarburante[]; updatedAt: number; aggiornato?: RifornimentoCarburante } {
  const locali = getRifornimentiMezzi();
  const now = Date.now();
  const dataOraIt = new Date(now).toLocaleString('it-IT', {
    timeZone: 'Europe/Rome',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  let aggiornato: RifornimentoCarburante | undefined;
  const next = locali.map((r) => {
    if (r.id !== rifornimentoId) return r;
    aggiornato = {
      ...r,
      pienoCompleto,
      inAttesaDichiarazionePienoCentrale: false,
      dichiarazionePienoOperatore: operatoreNome || 'Operatore di Centrale',
      dichiarazionePienoDataOra: dataOraIt,
      dichiarazionePienoAt: now,
      updatedAt: now,
    };
    return aggiornato;
  });
  const saved = salvaRifornimentiMezzi(next, now);
  return { ...saved, aggiornato };
}

/**
 * Controllo automatico anomalie di rifornimento/consumo rispetto allo storico del mezzo:
 * - Chilometraggio inferiore all'ultimo rifornimento registrato
 * - Litri superiori alla capacità massima del serbatoio del mezzo (o > 115 L se non configurata)
 * - Consumo calcolato molto peggiore (> 35% sopra la media storica o > 26 L/100km)
 * - Prezzo al litro anomalo (> 2.50 €/L o < 0.80 €/L)
 */
export function analizzaAnomaliaRifornimento(
  nuovo: RifornimentoCarburante,
  storico: RifornimentoCarburante[],
  capacitaSerbatoio?: number
): { anomalo: boolean; nota?: string } {
  const motivi: string[] = [];
  const delMezzo = (storico || [])
    .filter((r) => r.mezzoSigla === nuovo.mezzoSigla && r.tipoCarburante !== 'AdBlue')
    .sort((a, b) => `${b.data} ${b.orario || ''}`.localeCompare(`${a.data} ${a.orario || ''}`));

  const prezzoL = nuovo.litri > 0 ? nuovo.costoTotale / nuovo.litri : 0;
  if (nuovo.tipoCarburante !== 'AdBlue' && (prezzoL > 2.5 || prezzoL < 0.8)) {
    motivi.push(`Prezzo al litro fuori range (${prezzoL.toFixed(3)} €/L)`);
  }
  if (nuovo.tipoCarburante !== 'AdBlue' && capacitaSerbatoio && capacitaSerbatoio > 0) {
    if (nuovo.litri > capacitaSerbatoio * 1.05) {
      motivi.push(`Litri riforniti (${nuovo.litri} L) superiori alla capacità serbatoio (${capacitaSerbatoio} L)`);
    }
  } else if (nuovo.litri > 115) {
    motivi.push(`Quantità molto elevata in un unico rifornimento (${nuovo.litri} L)`);
  }

  const precedente = delMezzo[0];
  if (precedente && nuovo.tipoCarburante !== 'AdBlue') {
    const deltaKm = nuovo.chilometraggio - precedente.chilometraggio;
    if (deltaKm < 0) {
      motivi.push(`Km inferiori al rifornimento precedente (${nuovo.chilometraggio} vs ${precedente.chilometraggio} km)`);
    } else if (deltaKm > 25) {
      const lPer100 = (nuovo.litri / deltaKm) * 100;
      // Calcola media storica del mezzo se disponibili almeno 2 rifornimenti precedenti
      let mediaStoricaL100 = 0;
      if (delMezzo.length >= 2) {
        const kmSpan = delMezzo[0].chilometraggio - delMezzo[delMezzo.length - 1].chilometraggio;
        const litriSum = delMezzo.slice(0, -1).reduce((s, r) => s + r.litri, 0);
        if (kmSpan > 50 && litriSum > 0) {
          mediaStoricaL100 = (litriSum / kmSpan) * 100;
        }
      }
      if (lPer100 > 26) {
        motivi.push(`Consumo elevato: ${lPer100.toFixed(1)} L/100km (${deltaKm} km con ${nuovo.litri} L)`);
      } else if (mediaStoricaL100 > 0 && lPer100 > mediaStoricaL100 * 1.35) {
        motivi.push(`Consumo +${Math.round(((lPer100 / mediaStoricaL100) - 1) * 100)}% sopra la media del mezzo (${lPer100.toFixed(1)} vs ${mediaStoricaL100.toFixed(1)} L/100km)`);
      }
    }
  }

  return {
    anomalo: motivi.length > 0,
    nota: motivi.length > 0 ? motivi.join(' • ') : undefined,
  };
}

/**
 * Converte un rifornimento carburante in una voce di Costi di Gestione (Database Contabilità)
 * con ID deterministico e collegamento `rifornimentoId` per evitare duplicazioni nel Prospetto Commercialista.
 */
export function creaVoceCostoGestioneDaRifornimento(r: RifornimentoCarburante): VoceCostoGestione {
  const litriFmt = Number(r.litri || 0).toFixed(1).replace('.', ',');
  const kmFmt = Number(r.chilometraggio || 0).toLocaleString('it-IT');
  const tipoCarb = r.tipoCarburante || 'Carburante';
  const noteParts = [
    r.creatoDaTurno ? 'Registrato da Turno' : 'Registrato da Consumi Mezzi',
    r.orario ? `Ore ${r.orario}` : '',
    r.note || '',
  ].filter(Boolean);

  return {
    id: `cgest-rif-${r.id}`,
    rifornimentoId: r.id,
    origineAutomatica: 'rifornimento_carburante',
    data: r.data,
    tipo: 'uscita',
    categoria: 'Carburante Flotta',
    descrizione: `Rifornimento Mezzo ${r.mezzoSigla} (${litriFmt} L ${tipoCarb} • Km ${kmFmt})`,
    importo: Math.round((Number(r.costoTotale) || 0) * 100) / 100,
    metodoPagamento: r.metodoPagamento || 'Carta Carburante',
    fornitore: r.distributore || undefined,
    operatoreRegistrazione: r.volontarioNome || 'Operatore',
    note: noteParts.join(' • ') || undefined,
    createdAt: r.updatedAt || Date.now(),
  };
}


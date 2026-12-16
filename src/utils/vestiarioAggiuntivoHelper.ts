import type { Volontario } from '../components/DatabaseVolontariModal';
import {
  ArticoloVestiarioMagazzino,
  ChiaveVestiarioAccount,
  MovimentoMagazzino,
} from '../types/adminTypes';
import { MAGAZZINO_VESTIARIO_INIZIALE } from '../data/adminMockData';
import {
  CAUZIONE_GIUBBETTO,
  CAUZIONE_PANTALONI,
  CapoAggiuntivoVestiario,
  calcolaCauzioneTotale,
} from '../data/vestiarioDocumenti';
import { formatDateTimeItaly } from './italianTime';
import { generaSchedaVestiarioPDFBase64 } from './pdfSchedaVestiario';
import { getRegolaVestiarioAggiuntivoDaImpostazioni } from './impostazioniMacroCategorieStore';
import { authFetch } from './apiAuthFetch';
import { realtime } from '../services/realtime';

export interface VoceVestiarioSistema {
  id: string;
  nome: string;
  categoria: string;
  tagliaPredefinita?: string;
  cauzioneDefault: number;
  giacenzaAttuale?: number;
  scortaMinima?: number;
  articoloMagazzinoId?: string;
  chiaveVestiarioAccount?: ChiaveVestiarioAccount;
  isMagazzino: boolean;
}

const VOCI_STANDARD_SISTEMA: VoceVestiarioSistema[] = [
  {
    id: 'sys-std-tshirt',
    nome: 'T-Shirt / Polo Istituzionale Alta Visibilità',
    categoria: 'T-Shirt & Polo',
    tagliaPredefinita: 'L',
    cauzioneDefault: 0,
    chiaveVestiarioAccount: 'tshirt',
    isMagazzino: false,
  },
  {
    id: 'sys-std-felpa',
    nome: 'Felpa con Zip & Loghi Istituzionali Croce Oro',
    categoria: 'Felpe & Pile',
    tagliaPredefinita: 'L',
    cauzioneDefault: 0,
    chiaveVestiarioAccount: 'felpa',
    isMagazzino: false,
  },
  {
    id: 'sys-std-pile',
    nome: 'Pile Tecnico Termico Alta Visibilità',
    categoria: 'Felpe & Pile',
    tagliaPredefinita: 'L',
    cauzioneDefault: 0,
    chiaveVestiarioAccount: 'pile',
    isMagazzino: false,
  },
  {
    id: 'sys-std-pantaloni',
    nome: 'Pantaloni Operativi Alta Visibilità',
    categoria: 'Pantaloni',
    tagliaPredefinita: 'L',
    cauzioneDefault: CAUZIONE_PANTALONI,
    chiaveVestiarioAccount: 'pantaloni',
    isMagazzino: false,
  },
  {
    id: 'sys-std-giubbetto',
    nome: 'Giubbetto Operativo / Gilet Mezza Stagione',
    categoria: 'Giacche & Giubbotti',
    tagliaPredefinita: 'L',
    cauzioneDefault: CAUZIONE_GIUBBETTO,
    chiaveVestiarioAccount: 'giubbetto',
    isMagazzino: false,
  },
  {
    id: 'sys-std-giubbotto-inv',
    nome: 'Giubbotto Invernale Termico Impermeabile Alta Visibilità D.P.I.',
    categoria: 'Giacche & Giubbotti',
    tagliaPredefinita: 'L',
    cauzioneDefault: 0,
    chiaveVestiarioAccount: 'giubbottoInvernale',
    isMagazzino: false,
  },
  {
    id: 'sys-std-scarpe',
    nome: 'Scarpe Antinfortunistiche S3 Idrorepellenti',
    categoria: 'Calzature',
    tagliaPredefinita: '42',
    cauzioneDefault: 0,
    chiaveVestiarioAccount: 'dpi',
    isMagazzino: false,
  },
  {
    id: 'sys-std-casco-dpi',
    nome: 'Casco & Kit DPI Operativi (Occhiali + Guanti + Mascherine)',
    categoria: 'DPI & Caschi',
    tagliaPredefinita: 'Taglia Unica',
    cauzioneDefault: 0,
    chiaveVestiarioAccount: 'dpi',
    isMagazzino: false,
  },
];

/**
 * Costruisce il catalogo unificato delle voci Vestiario & DPI già presenti a sistema
 * (combinando articoli reali del Magazzino Vestiario con eventuali voci standard non presenti).
 */
export function creaCatalogoVociVestiarioSistema(
  magazzinoVestiario: ArticoloVestiarioMagazzino[] = []
): VoceVestiarioSistema[] {
  const sourceMagazzino =
    Array.isArray(magazzinoVestiario) && magazzinoVestiario.length > 0
      ? magazzinoVestiario
      : MAGAZZINO_VESTIARIO_INIZIALE;

  const list: VoceVestiarioSistema[] = [];
  const seenKey = new Set<string>();

  sourceMagazzino.forEach((art) => {
    const key = `${(art.nome || '').trim().toLowerCase()}|${(art.taglia || '').trim().toLowerCase()}`;
    if (!art.nome || seenKey.has(key)) return;
    seenKey.add(key);
    list.push({
      id: art.id,
      nome: art.nome,
      categoria: art.categoria || 'Altro Vestiario',
      tagliaPredefinita: art.taglia || 'L',
      cauzioneDefault: typeof art.cauzione === 'number' && !Number.isNaN(art.cauzione) ? Math.max(0, art.cauzione) : 0,
      giacenzaAttuale: art.giacenzaAttuale,
      scortaMinima: art.scortaMinima,
      articoloMagazzinoId: art.id,
      chiaveVestiarioAccount: art.chiaveVestiarioAccount,
      isMagazzino: true,
    });
  });

  // Aggiunge le voci standard solo se nessuna voce con nome simile è già in magazzino
  VOCI_STANDARD_SISTEMA.forEach((std) => {
    const stdNorm = std.nome.toLowerCase();
    const alreadyExists = list.some((it) => {
      const n = it.nome.toLowerCase();
      if (std.chiaveVestiarioAccount && std.chiaveVestiarioAccount !== 'dpi' && it.chiaveVestiarioAccount === std.chiaveVestiarioAccount) {
        return true;
      }
      return n === stdNorm || n.includes(stdNorm.slice(0, 12));
    });
    if (!alreadyExists) {
      list.push(std);
    }
  });

  return list;
}

/**
 * Trova l'articolo di magazzino più adatto per una voce selezionata + taglia scelta,
 * così da scaricare la giacenza corretta in Magazzino Vestiario & DPI.
 */
export function trovaArticoloMagazzinoPerVoce(
  magazzinoVestiario: ArticoloVestiarioMagazzino[] = [],
  voce: Pick<VoceVestiarioSistema, 'articoloMagazzinoId' | 'nome' | 'chiaveVestiarioAccount'>,
  tagliaScelta?: string
): ArticoloVestiarioMagazzino | undefined {
  if (!Array.isArray(magazzinoVestiario) || magazzinoVestiario.length === 0) return undefined;

  const normTaglia = String(tagliaScelta || '').trim().toUpperCase();
  const normNome = String(voce.nome || '').trim().toLowerCase();

  // 1. Corrispondenza esatta nome + taglia scelta
  if (normNome && normTaglia) {
    const exactMatch = magazzinoVestiario.find(
      (a) =>
        a.nome.trim().toLowerCase() === normNome &&
        String(a.taglia || '').trim().toUpperCase() === normTaglia
    );
    if (exactMatch) return exactMatch;
  }

  // 2. ArticoloId diretto
  if (voce.articoloMagazzinoId) {
    const byId = magazzinoVestiario.find((a) => a.id === voce.articoloMagazzinoId);
    if (byId) return byId;
  }

  // 3. Corrispondenza chiaveVestiarioAccount + taglia
  if (voce.chiaveVestiarioAccount) {
    const byKey = magazzinoVestiario.filter(
      (a) => a.chiaveVestiarioAccount === voce.chiaveVestiarioAccount
    );
    if (byKey.length > 0) {
      if (normTaglia) {
        const tagliaMatch = byKey.find(
          (a) => String(a.taglia || '').trim().toUpperCase() === normTaglia
        );
        if (tagliaMatch) return tagliaMatch;
      }
      return byKey[0];
    }
  }

  // 4. Corrispondenza per nome parziale
  if (normNome) {
    return magazzinoVestiario.find((a) => a.nome.toLowerCase().includes(normNome.slice(0, 12)));
  }

  return undefined;
}

/**
 * Applica lo scarico a Magazzino Vestiario & DPI per una lista di capi aggiuntivi appena consegnati
 * e produce i relativi movimenti di magazzino.
 */
export function elaboraScaricoMagazzinoPerCapiAggiuntivi(params: {
  capiInseriti: CapoAggiuntivoVestiario[];
  magazzinoVestiario: ArticoloVestiarioMagazzino[];
  movimentiMagazzino: MovimentoMagazzino[];
  destinatarioNome: string;
  operatoreNome: string;
}): {
  magazzinoAggiornato: ArticoloVestiarioMagazzino[];
  movimentiAggiornati: MovimentoMagazzino[];
  numeroMovimentiCreati: number;
} {
  let nextMag = [...(params.magazzinoVestiario || [])];
  const nuoviMov: MovimentoMagazzino[] = [];
  const oraMov = formatDateTimeItaly(undefined, false).slice(0, 16);

  params.capiInseriti.forEach((capo, idx) => {
    if (nextMag.length === 0) return;
    const qty = Math.max(1, Number(capo.quantita) || 1);
    const art = trovaArticoloMagazzinoPerVoce(
      nextMag,
      {
        articoloMagazzinoId: capo.articoloMagazzinoId,
        nome: capo.nome,
      },
      capo.taglia
    );
    if (art) {
      nextMag = nextMag.map((item) =>
        item.id === art.id
          ? { ...item, giacenzaAttuale: Math.max(0, (item.giacenzaAttuale || 0) - qty) }
          : item
      );
      nuoviMov.push({
        id: `mov-scarico-extra-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        data: oraMov,
        tipo: 'Scarico / Assegnazione',
        articoloNome: `${art.nome}${capo.taglia ? ` (Tg. ${capo.taglia})` : ''}`,
        quantita: qty,
        destinatarioOOrigine: params.destinatarioNome,
        operatore: params.operatoreNome || 'Operatore Vestiario & DPI',
        note: `Ulteriore consegna Vestiario & DPI (${capo.nome})${capo.note ? ` — ${capo.note}` : ''}`,
      });
    }
  });

  return {
    magazzinoAggiornato: nextMag,
    movimentiAggiornati: [...nuoviMov, ...(params.movimentiMagazzino || [])],
    numeroMovimentiCreati: nuoviMov.length,
  };
}

/**
 * Genera l'allegato PDF aggiornato della Scheda Vestiario & DPI ed invia
 * automaticamente la notifica email a presidenza@croceoro.org secondo la regola
 * configurata nella macro categoria Gestione Volontari.
 */
export async function inviaEmailConsegnaVestiarioAggiuntivo(params: {
  volontarioAggiornato: Volontario;
  capiInseriti: CapoAggiuntivoVestiario[];
  operatoreNome: string;
  operatoreRuolo?: string;
  onNotificaRadio?: (testo: string, tipo?: 'centrale' | 'mezzo' | 'sistema' | 'allarme') => void;
}): Promise<{
  success: boolean;
  inviataEmail: boolean;
  destinatari: string[];
  nomeFile?: string;
  error?: string;
}> {
  const regola = getRegolaVestiarioAggiuntivoDaImpostazioni();
  const { volontarioAggiornato, capiInseriti, operatoreNome, operatoreRuolo, onNotificaRadio } = params;

  if (!capiInseriti || capiInseriti.length === 0) {
    return { success: false, inviataEmail: false, destinatari: [] };
  }

  const volNome = `${volontarioAggiornato.nome} ${volontarioAggiornato.cognome}`.trim();
  const riepilogoCapiTxt = capiInseriti
    .map((c) => `${c.quantita}x ${c.nome}${c.taglia ? ` (Tg. ${c.taglia})` : ''}`)
    .join(', ');

  if (regola.attiva && regola.inviaInApp && onNotificaRadio) {
    onNotificaRadio(
      `👕 VESTIARIO & DPI: ${operatoreNome || 'Operatore'} ha consegnato ulteriori capi a ${volNome}: ${riepilogoCapiTxt} (Email con allegato PDF a presidenza@croceoro.org)`,
      'centrale'
    );
  }

  const destinatari = Array.isArray(regola.destinatari) ? regola.destinatari : [];
  if (!regola.attiva || !regola.inviaEmail || destinatari.length === 0) {
    return {
      success: true,
      inviataEmail: false,
      destinatari: [],
    };
  }

  try {
    const { pdfBase64, nomeFile } = generaSchedaVestiarioPDFBase64(volontarioAggiornato);
    const cauzioneTotaleAggiornata = calcolaCauzioneTotale(volontarioAggiornato.vestiario).totale;

    const response = await authFetch(`${realtime.getApiBaseUrl()}/api/notifica-consegna-vestiario-aggiuntivo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        operatoreNome: operatoreNome || 'Operatore Vestiario & DPI',
        operatoreRuolo: operatoreRuolo || 'Accesso Vestiario & DPI',
        volontarioId: volontarioAggiornato.id,
        volontarioNome: volNome,
        volontarioMatricola: volontarioAggiornato.matricola || '',
        volontarioQualifica: volontarioAggiornato.qualifica || '',
        isDipendente: Boolean(volontarioAggiornato.isDipendente),
        capiInseriti: capiInseriti.map((c) => ({
          nome: c.nome,
          categoria: c.categoria || '',
          taglia: c.taglia || '',
          quantita: Math.max(1, Number(c.quantita) || 1),
          dataConsegna: c.dataConsegna,
          cauzioneApplicata: c.cauzioneApplicata || 0,
          esenteCauzione: Boolean(c.esenteCauzione),
          note: c.note || '',
        })),
        totaleCapiAggiunti: capiInseriti.reduce((s, c) => s + Math.max(1, Number(c.quantita) || 1), 0),
        cauzioneTotaleAggiornata,
        destinatari,
        dataOra: formatDateTimeItaly(),
        pdfBase64,
        nomeFile,
      }),
    });

    const json = await response.json().catch(() => ({}));
    return {
      success: Boolean(response.ok && (json.success || json.ok)),
      inviataEmail: Boolean(json.speditoViaSmtp || json.inviata || json.success),
      destinatari: Array.isArray(json.destinatari) ? json.destinatari : destinatari,
      nomeFile,
      error: json.error,
    };
  } catch (err: any) {
    return {
      success: false,
      inviataEmail: false,
      destinatari: ['presidenza@croceoro.org'],
      error: err?.message || 'Errore invio email notifica consegna vestiario',
    };
  }
}

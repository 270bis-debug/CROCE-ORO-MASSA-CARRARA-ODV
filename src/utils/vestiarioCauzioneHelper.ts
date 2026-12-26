import type { RicevutaContabile } from '../types/adminTypes';
import type { Volontario } from '../components/DatabaseVolontariModal';
import {
  CAUZIONE_GIUBBETTO,
  CAUZIONE_PANTALONI,
  CapoAggiuntivoVestiario,
  CapoVestiario,
  DotazioneVestiario,
  PezzoTShirt,
} from '../data/vestiarioDocumenti';
import { formatISODateItaly, getCurrentYearItaly } from './italianTime';
import { getTesoriereAttivo } from './pdfRicevutaTesseramento';
import { scaricaRicevutaContabilePDF } from './pdfRicevutaContabile';

/**
 * Le ricevute automatiche di cauzione vestiario e il promemoria obbligatorio di incasso
 * si attivano esclusivamente per le consegne con data strettamente successiva al 27/12/2026
 * (quindi dal 28/12/2026 compreso in poi).
 */
export const DATA_CUTOFF_RICEVUTE_VESTIARIO = '2026-12-27';

export function isDataConsegnaSoggettaARicevutaCauzione(dataConsegna?: string): boolean {
  const clean = String(dataConsegna || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return false;
  return clean > DATA_CUTOFF_RICEVUTE_VESTIARIO;
}

export function isRicevutaVestiario(r?: Partial<RicevutaContabile> | null): boolean {
  if (!r) return false;
  if (r.origineDocumento === 'vestiario_cauzione') return true;
  if (String(r.tipologia || '').toLowerCase().includes('cauzione vestiario')) return true;
  return false;
}

export interface VoceCauzioneConsegna {
  id: string;
  nome: string;
  taglia?: string;
  quantita: number;
  dataConsegna: string;
  importoCauzione: number;
}

function getImportoCapoStandard(capo: CapoVestiario | PezzoTShirt | undefined, defaultCauzione: number): number {
  if (!capo?.consegnato || capo.esenteCauzione) return 0;
  if (typeof capo.cauzioneApplicata === 'number' && !Number.isNaN(capo.cauzioneApplicata)) {
    return Math.max(0, capo.cauzioneApplicata);
  }
  return defaultCauzione;
}

/**
 * Confronta la dotazione precedente con quella nuova e restituisce esclusivamente
 * i capi appena consegnati (o appena assoggettati a cauzione > 0) la cui dataConsegna
 * è strettamente successiva al 27/12/2026.
 */
export function calcolaNuoveVociConCauzionePostCutoff(
  nuova?: DotazioneVestiario,
  precedente?: DotazioneVestiario
): VoceCauzioneConsegna[] {
  if (!nuova) return [];
  const voci: VoceCauzioneConsegna[] = [];

  const valutaCapoStandard = (
    id: string,
    nome: string,
    defaultCauzione: number,
    nowCapo?: CapoVestiario | PezzoTShirt,
    oldCapo?: CapoVestiario | PezzoTShirt
  ) => {
    if (!nowCapo?.consegnato) return;
    const data = String(nowCapo.dataConsegna || formatISODateItaly()).trim().slice(0, 10);
    if (!isDataConsegnaSoggettaARicevutaCauzione(data)) return;

    const nowImporto = getImportoCapoStandard(nowCapo, defaultCauzione);
    if (nowImporto <= 0) return;

    const oldImporto = oldCapo?.consegnato ? getImportoCapoStandard(oldCapo, defaultCauzione) : 0;
    const appenaConsegnato = !oldCapo?.consegnato;
    const deltaImporto = nowImporto - oldImporto;

    if (appenaConsegnato) {
      voci.push({
        id,
        nome,
        taglia: nowCapo.taglia,
        quantita: 1,
        dataConsegna: data,
        importoCauzione: nowImporto,
      });
    } else if (deltaImporto > 0.009) {
      voci.push({
        id,
        nome: `${nome} (integrazione cauzione)`,
        taglia: nowCapo.taglia,
        quantita: 1,
        dataConsegna: data,
        importoCauzione: Math.round(deltaImporto * 100) / 100,
      });
    }
  };

  (nuova.tshirt || []).forEach((t, idx) => {
    valutaCapoStandard(`tshirt-${idx + 1}`, `T-Shirt #${idx + 1}`, 0, t, precedente?.tshirt?.[idx]);
  });
  valutaCapoStandard('felpa', 'Felpa Operativa', 0, nuova.felpa, precedente?.felpa);
  valutaCapoStandard('pile', 'Pile Operativo', 0, nuova.pile, precedente?.pile);
  valutaCapoStandard('pantaloni', 'Pantaloni Operativi', CAUZIONE_PANTALONI, nuova.pantaloni, precedente?.pantaloni);
  valutaCapoStandard('giubbetto', 'Giubbetto Mezza Stagione', CAUZIONE_GIUBBETTO, nuova.giubbetto, precedente?.giubbetto);
  valutaCapoStandard('giubbottoInvernale', 'Giubbotto Invernale', 0, nuova.giubbottoInvernale, precedente?.giubbottoInvernale);

  const prevExtraIds = new Set((precedente?.capiAggiuntivi || []).map((c) => c.id));
  (nuova.capiAggiuntivi || []).forEach((c: CapoAggiuntivoVestiario) => {
    if (!c || prevExtraIds.has(c.id)) return;
    if (c.esenteCauzione) return;
    const importo = Math.max(0, Number(c.cauzioneApplicata || 0));
    if (importo <= 0) return;
    const data = String(c.dataConsegna || formatISODateItaly()).trim().slice(0, 10);
    if (!isDataConsegnaSoggettaARicevutaCauzione(data)) return;
    voci.push({
      id: c.id,
      nome: c.nome,
      taglia: c.taglia,
      quantita: Math.max(1, Number(c.quantita) || 1),
      dataConsegna: data,
      importoCauzione: importo,
    });
  });

  return voci;
}

export function calcolaVociDaCapiAggiuntiviPostCutoff(capi: CapoAggiuntivoVestiario[]): VoceCauzioneConsegna[] {
  const voci: VoceCauzioneConsegna[] = [];
  for (const c of capi || []) {
    if (!c || c.esenteCauzione) continue;
    const importo = Math.max(0, Number(c.cauzioneApplicata || 0));
    if (importo <= 0) continue;
    const data = String(c.dataConsegna || formatISODateItaly()).trim().slice(0, 10);
    if (!isDataConsegnaSoggettaARicevutaCauzione(data)) continue;
    voci.push({
      id: c.id,
      nome: c.nome,
      taglia: c.taglia,
      quantita: Math.max(1, Number(c.quantita) || 1),
      dataConsegna: data,
      importoCauzione: importo,
    });
  }
  return voci;
}

export function generaRicevutaCauzioneVestiario(params: {
  volontario: Volontario;
  voci: VoceCauzioneConsegna[];
  ricevuteEsistenti: RicevutaContabile[];
  operatoreCorrente: string;
  metodoPagamento?: string;
}): RicevutaContabile {
  const { volontario, voci, ricevuteEsistenti, operatoreCorrente, metodoPagamento = 'Contanti' } = params;
  const anno = getCurrentYearItaly();
  const maxProg = (ricevuteEsistenti || []).reduce((acc, r) => {
    const m = String(r?.numeroProgressivo || '').match(new RegExp(`RIC-VEST-${anno}/(\\d+)`));
    const num = m ? parseInt(m[1], 10) : 0;
    return num > acc ? num : acc;
  }, 0);
  const numeroProgressivo = `RIC-VEST-${anno}/${String(maxProg + 1).padStart(3, '0')}`;

  const importoTotale = Math.round(voci.reduce((s, v) => s + Number(v.importoCauzione || 0), 0) * 100) / 100;
  const dataEmissione = voci
    .map((v) => v.dataConsegna)
    .sort()
    .slice(-1)[0] || formatISODateItaly();

  const dettagliCapiVestiario = voci.map((v) => {
    const qtyPrefix = v.quantita > 1 ? `${v.quantita}x ` : '';
    const tgSuffix = v.taglia ? ` (Tg. ${v.taglia})` : '';
    return `${qtyPrefix}${v.nome}${tgSuffix} — € ${v.importoCauzione.toFixed(2).replace('.', ',')}`;
  });

  const dataIt = /^\d{4}-\d{2}-\d{2}$/.test(dataEmissione)
    ? `${dataEmissione.slice(8, 10)}/${dataEmissione.slice(5, 7)}/${dataEmissione.slice(0, 4)}`
    : dataEmissione;

  const email = (volontario.email || '').trim();
  const nominativo = `${volontario.cognome || ''} ${volontario.nome || ''}`.trim() || 'Volontario';

  return {
    id: `ric-vest-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    numeroProgressivo,
    dataEmissione,
    tipologia: 'Cauzione Vestiario & DPI',
    origineDocumento: 'vestiario_cauzione',
    volontarioCollegatoId: volontario.id,
    dettagliCapiVestiario,
    intestatario: nominativo,
    codiceFiscalePartitaIva: (volontario.codiceFiscale || '').trim().toUpperCase() || 'NON SPECIFICATO',
    indirizzoIntestatario: (volontario.indirizzoResidenza || '').trim() || 'N.D.',
    telefonoIntestatario: (volontario.telefono || '').trim() || undefined,
    emailDestinatario: email || undefined,
    emailNonDisponibile: !email,
    pecNonDisponibile: true,
    causale: `Deposito cauzionale restituibile per consegna Vestiario & DPI del ${dataIt} (${voci.map((v) => `${v.quantita > 1 ? `${v.quantita}x ` : ''}${v.nome}${v.taglia ? ` Tg. ${v.taglia}` : ''}`).join(', ')})`,
    importoTotale,
    metodoPagamento,
    stato: 'Emessa',
    operatoreEmissione: operatoreCorrente || 'Operatore Vestiario & DPI',
    note: 'Somma incassata a titolo di cauzione restituibile alla riconsegna integra dei capi.',
    createdAt: Date.now(),
  };
}

export function scaricaPdfRicevutaVestiario(ricevuta: RicevutaContabile, volontari: Volontario[] = []): void {
  const tesoriere = getTesoriereAttivo(volontari);
  scaricaRicevutaContabilePDF(ricevuta, tesoriere);
}

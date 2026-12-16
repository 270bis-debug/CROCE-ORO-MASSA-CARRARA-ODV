import React, { useMemo, useState } from 'react';
import {
  PawPrint,
  Building2,
  User,
  Receipt,
  FileText,
  Search,
  Download,
  Printer,
  Edit2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  Filter,
  Sparkles,
  Eye,
  EyeOff
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import {
  CategoriaContabilitaVeterinaria,
  NotaDiDebito,
  RicevutaContabile
} from '../../types/adminTypes';
import {
  disegnaHeaderIstituzionale,
  disegnaFooterIstituzionale,
  sanitizeWinAnsi
} from '../../utils/pdfInstitutionalLayout';
import { formatISODateItaly } from '../../utils/italianTime';

export type TipoDocumentoVeterinario = 'ricevuta' | 'nota_debito';
export type GruppoVeterinario = 'privati' | 'enti_istituzioni';

export interface DocumentoContabileVeterinario {
  uid: string;
  tipo: TipoDocumentoVeterinario;
  idOriginale: string;
  numeroProgressivo: string;
  dataEmissione: string;
  intestatario: string;
  cfPiva: string;
  causale: string;
  codiceServizio?: string;
  servizioCollegato?: any;
  importoTotale: number;
  stato: string;
  metodoPagamento: string;
  gruppo: GruppoVeterinario;
  classificazioneManuale: boolean;
  categoriaManuale?: CategoriaContabilitaVeterinaria;
  motivoRilevamento: string;
  notaOriginale?: NotaDiDebito;
  ricevutaOriginale?: RicevutaContabile;
}

const KEYWORDS_VETERINARIO = [
  'veterinar',
  'ambulanza vet',
  'soccorso animal',
  'trasporto animal',
  'recupero animal',
  'servizio vet',
  'clinica vet',
  'ambulatorio vet',
  'asl vet',
  'canile',
  'gattile',
  'fauna',
  'animale',
  'animali',
  'cane',
  'gatto',
  'cucciolo',
  'randag',
  'zampa',
  'pet '
];

const KEYWORDS_ENTI_ISTITUZIONI = [
  'comune',
  'asl',
  'ausl',
  'usl',
  'azienda sanitaria',
  'regione',
  'provincia',
  'prefettura',
  'questura',
  'polizia',
  'carabinieri',
  'vigili del fuoco',
  'guardia di finanza',
  'guardia costiera',
  'capitaneria',
  'ente ',
  'enti ',
  'istituzion',
  'ministero',
  'protezione civile',
  'corpo forestale',
  'arpa',
  'ospedale',
  'canile comunale',
  'canile sanitario',
  'enpa',
  'oipa',
  'lav ',
  'wwf',
  'associazione',
  'fondazione',
  'consorzio',
  'unione dei comuni',
  'municipio',
  'clinica',
  'ambulatorio',
  'universit',
  'istituto',
  'parco nazionale',
  'parco regionale',
  's.r.l',
  'srl',
  's.p.a',
  'spa',
  's.n.c',
  'onlus',
  'odv',
  'aps'
];

function trovaServizioCollegato(
  serviziArchivio: any[],
  servizioCollegatoId?: string,
  codiceServizioRiferimento?: string
): any | undefined {
  if (!Array.isArray(serviziArchivio) || serviziArchivio.length === 0) return undefined;
  const idNorm = String(servizioCollegatoId || '').trim().toLowerCase();
  const codNorm = String(codiceServizioRiferimento || '').trim().toLowerCase();
  if (!idNorm && !codNorm) return undefined;
  return serviziArchivio.find((s) => {
    const sId = String(s?.id || '').trim().toLowerCase();
    const sCod = String(s?.codice || '').trim().toLowerCase();
    return (idNorm && (sId === idNorm || sCod === idNorm)) || (codNorm && sCod === codNorm);
  });
}

function rilevaVeterinarioAutomatico(params: {
  codiceServizio?: string;
  causale?: string;
  note?: string;
  tipologia?: string;
  servizioCollegato?: any;
}): { isVet: boolean; motivo: string } {
  const codice = String(params.codiceServizio || params.servizioCollegato?.codice || '').trim().toUpperCase();
  if (codice.startsWith('CO-VET') || codice.includes('-VET-')) {
    return { isVet: true, motivo: `Codice servizio ${codice}` };
  }

  const ambitoServ = `${params.servizioCollegato?.ambito || ''} ${params.servizioCollegato?.sottoAmbito || ''} ${params.servizioCollegato?.tipologiaServizio || ''}`.toLowerCase();
  if (ambitoServ.includes('veterin') || ambitoServ.includes('animal')) {
    return { isVet: true, motivo: 'Foglio di viaggio veterinario' };
  }

  const testo = `${params.causale || ''} ${params.note || ''} ${params.tipologia || ''}`.toLowerCase();
  const matchKw = KEYWORDS_VETERINARIO.find((kw) => testo.includes(kw));
  if (matchKw) {
    return { isVet: true, motivo: 'Rilevato da causale / descrizione' };
  }

  return { isVet: false, motivo: '' };
}

function rilevaGruppoAutomatico(params: {
  intestatario?: string;
  cfPiva?: string;
  causale?: string;
  note?: string;
  servizioCollegato?: any;
}): GruppoVeterinario {
  const cfClean = String(params.cfPiva || '').replace(/\s+/g, '').toUpperCase();
  const isPartitaIva11Cifre = /^\d{11}$/.test(cfClean);
  const isCodiceFiscalePersona = /^[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]$/.test(cfClean);

  const testoEnte = `${params.intestatario || ''} ${params.servizioCollegato?.richiedente || ''} ${params.servizioCollegato?.enteRichiedente || ''} ${params.causale || ''} ${params.note || ''}`.toLowerCase();
  const matchEnte = KEYWORDS_ENTI_ISTITUZIONI.some((kw) => testoEnte.includes(kw));

  if (matchEnte) return 'enti_istituzioni';
  if (isPartitaIva11Cifre && !isCodiceFiscalePersona) return 'enti_istituzioni';
  return 'privati';
}

export function contaDocumentiContabilitaVeterinaria(
  ricevute: RicevutaContabile[] = [],
  noteDiDebito: NotaDiDebito[] = [],
  serviziArchivio: any[] = []
): number {
  let count = 0;
  for (const r of ricevute || []) {
    if (r.categoriaContabilitaVeterinaria === 'escluso') continue;
    if (r.categoriaContabilitaVeterinaria === 'privati' || r.categoriaContabilitaVeterinaria === 'enti_istituzioni') {
      count++;
      continue;
    }
    const srv = trovaServizioCollegato(serviziArchivio, r.servizioCollegatoId, r.codiceServizioRiferimento);
    if (rilevaVeterinarioAutomatico({ codiceServizio: r.codiceServizioRiferimento, causale: r.causale, note: r.note, tipologia: r.tipologia, servizioCollegato: srv }).isVet) {
      count++;
    }
  }
  for (const n of noteDiDebito || []) {
    if (n.categoriaContabilitaVeterinaria === 'escluso') continue;
    if (n.categoriaContabilitaVeterinaria === 'privati' || n.categoriaContabilitaVeterinaria === 'enti_istituzioni') {
      count++;
      continue;
    }
    const srv = trovaServizioCollegato(serviziArchivio, n.servizioCollegatoId, n.codiceServizioRiferimento);
    if (rilevaVeterinarioAutomatico({ codiceServizio: n.codiceServizioRiferimento, causale: n.causale, note: n.note, servizioCollegato: srv }).isVet) {
      count++;
    }
  }
  return count;
}

interface SezioneContabilitaVeterinariaProps {
  ricevute: RicevutaContabile[];
  noteDiDebito: NotaDiDebito[];
  serviziArchivio?: any[];
  onAggiornaCategoriaRicevuta: (ricevutaId: string, categoria: CategoriaContabilitaVeterinaria | undefined) => void;
  onAggiornaCategoriaNota: (notaId: string, categoria: CategoriaContabilitaVeterinaria | undefined) => void;
  onScaricaPdfRicevuta: (ricevuta: RicevutaContabile) => void;
  onScaricaPdfNota: (nota: NotaDiDebito) => void;
  onModificaRicevuta: (ricevuta: RicevutaContabile) => void;
  onModificaNota: (nota: NotaDiDebito) => void;
  puoModificare?: boolean;
}

const MESI_ITALIANI = [
  { val: '01', label: 'Gennaio' },
  { val: '02', label: 'Febbraio' },
  { val: '03', label: 'Marzo' },
  { val: '04', label: 'Aprile' },
  { val: '05', label: 'Maggio' },
  { val: '06', label: 'Giugno' },
  { val: '07', label: 'Luglio' },
  { val: '08', label: 'Agosto' },
  { val: '09', label: 'Settembre' },
  { val: '10', label: 'Ottobre' },
  { val: '11', label: 'Novembre' },
  { val: '12', label: 'Dicembre' }
];

export const SezioneContabilitaVeterinaria: React.FC<SezioneContabilitaVeterinariaProps> = ({
  ricevute,
  noteDiDebito,
  serviziArchivio = [],
  onAggiornaCategoriaRicevuta,
  onAggiornaCategoriaNota,
  onScaricaPdfRicevuta,
  onScaricaPdfNota,
  onModificaRicevuta,
  onModificaNota,
  puoModificare = true
}) => {
  const [filtroGruppo, setFiltroGruppo] = useState<'tutti' | GruppoVeterinario>('tutti');
  const [filtroTipoDoc, setFiltroTipoDoc] = useState<'tutti' | TipoDocumentoVeterinario>('tutti');
  const [filtroAnno, setFiltroAnno] = useState<string>('tutti');
  const [filtroMese, setFiltroMese] = useState<string>('tutti');
  const [filtroStato, setFiltroStato] = useState<string>('tutti');
  const [ricerca, setRicerca] = useState<string>('');
  const [mostraAltriDocumenti, setMostraAltriDocumenti] = useState<boolean>(false);
  const [ricercaAltri, setRicercaAltri] = useState<string>('');

  // Costruisce l'elenco unificato dei documenti veterinari + lista dei non veterinari (per eventuale inclusione manuale)
  const { documentiVeterinari, altriDocumenti } = useMemo(() => {
    const vet: DocumentoContabileVeterinario[] = [];
    const altri: Array<{
      uid: string;
      tipo: TipoDocumentoVeterinario;
      idOriginale: string;
      numeroProgressivo: string;
      dataEmissione: string;
      intestatario: string;
      causale: string;
      importoTotale: number;
      esclusoManualmente: boolean;
    }> = [];

    for (const r of ricevute || []) {
      const srv = trovaServizioCollegato(serviziArchivio, r.servizioCollegatoId, r.codiceServizioRiferimento);
      const catMan = r.categoriaContabilitaVeterinaria;

      if (catMan === 'escluso') {
        altri.push({
          uid: `ric-${r.id}`,
          tipo: 'ricevuta',
          idOriginale: r.id,
          numeroProgressivo: r.numeroProgressivo,
          dataEmissione: r.dataEmissione,
          intestatario: r.intestatario,
          causale: r.causale,
          importoTotale: Number(r.importoTotale || 0),
          esclusoManualmente: true
        });
        continue;
      }

      const auto = rilevaVeterinarioAutomatico({
        codiceServizio: r.codiceServizioRiferimento,
        causale: r.causale,
        note: r.note,
        tipologia: r.tipologia,
        servizioCollegato: srv
      });

      if (catMan === 'privati' || catMan === 'enti_istituzioni' || auto.isVet) {
        const gruppo: GruppoVeterinario =
          catMan === 'privati' || catMan === 'enti_istituzioni'
            ? catMan
            : rilevaGruppoAutomatico({
                intestatario: r.intestatario,
                cfPiva: r.codiceFiscalePartitaIva,
                causale: r.causale,
                note: r.note,
                servizioCollegato: srv
              });

        vet.push({
          uid: `ric-${r.id}`,
          tipo: 'ricevuta',
          idOriginale: r.id,
          numeroProgressivo: r.numeroProgressivo,
          dataEmissione: r.dataEmissione,
          intestatario: r.intestatario,
          cfPiva: r.codiceFiscalePartitaIva || '',
          causale: r.causale,
          codiceServizio: r.codiceServizioRiferimento || srv?.codice,
          servizioCollegato: srv,
          importoTotale: Number(r.importoTotale || 0),
          stato: r.stato || 'Emessa',
          metodoPagamento: r.metodoPagamento || '',
          gruppo,
          classificazioneManuale: catMan === 'privati' || catMan === 'enti_istituzioni',
          categoriaManuale: catMan,
          motivoRilevamento:
            catMan === 'privati' || catMan === 'enti_istituzioni'
              ? 'Classificato manualmente'
              : auto.motivo,
          ricevutaOriginale: r
        });
      } else {
        altri.push({
          uid: `ric-${r.id}`,
          tipo: 'ricevuta',
          idOriginale: r.id,
          numeroProgressivo: r.numeroProgressivo,
          dataEmissione: r.dataEmissione,
          intestatario: r.intestatario,
          causale: r.causale,
          importoTotale: Number(r.importoTotale || 0),
          esclusoManualmente: false
        });
      }
    }

    for (const n of noteDiDebito || []) {
      const srv = trovaServizioCollegato(serviziArchivio, n.servizioCollegatoId, n.codiceServizioRiferimento);
      const catMan = n.categoriaContabilitaVeterinaria;

      if (catMan === 'escluso') {
        altri.push({
          uid: `nd-${n.id}`,
          tipo: 'nota_debito',
          idOriginale: n.id,
          numeroProgressivo: n.numeroProgressivo,
          dataEmissione: n.dataEmissione,
          intestatario: n.debitoreIntestatario,
          causale: n.causale,
          importoTotale: Number(n.importoTotale || 0),
          esclusoManualmente: true
        });
        continue;
      }

      const auto = rilevaVeterinarioAutomatico({
        codiceServizio: n.codiceServizioRiferimento,
        causale: n.causale,
        note: n.note,
        servizioCollegato: srv
      });

      if (catMan === 'privati' || catMan === 'enti_istituzioni' || auto.isVet) {
        const gruppo: GruppoVeterinario =
          catMan === 'privati' || catMan === 'enti_istituzioni'
            ? catMan
            : rilevaGruppoAutomatico({
                intestatario: n.debitoreIntestatario,
                cfPiva: n.partitaIvaCodiceFiscale,
                causale: n.causale,
                note: n.note,
                servizioCollegato: srv
              });

        vet.push({
          uid: `nd-${n.id}`,
          tipo: 'nota_debito',
          idOriginale: n.id,
          numeroProgressivo: n.numeroProgressivo,
          dataEmissione: n.dataEmissione,
          intestatario: n.debitoreIntestatario,
          cfPiva: n.partitaIvaCodiceFiscale || '',
          causale: n.causale,
          codiceServizio: n.codiceServizioRiferimento || srv?.codice,
          servizioCollegato: srv,
          importoTotale: Number(n.importoTotale || 0),
          stato: n.stato || 'Emessa',
          metodoPagamento: n.metodoPagamento || '',
          gruppo,
          classificazioneManuale: catMan === 'privati' || catMan === 'enti_istituzioni',
          categoriaManuale: catMan,
          motivoRilevamento:
            catMan === 'privati' || catMan === 'enti_istituzioni'
              ? 'Classificato manualmente'
              : auto.motivo,
          notaOriginale: n
        });
      } else {
        altri.push({
          uid: `nd-${n.id}`,
          tipo: 'nota_debito',
          idOriginale: n.id,
          numeroProgressivo: n.numeroProgressivo,
          dataEmissione: n.dataEmissione,
          intestatario: n.debitoreIntestatario,
          causale: n.causale,
          importoTotale: Number(n.importoTotale || 0),
          esclusoManualmente: false
        });
      }
    }

    vet.sort((a, b) => (b.dataEmissione || '').localeCompare(a.dataEmissione || '') || b.numeroProgressivo.localeCompare(a.numeroProgressivo));
    altri.sort((a, b) => (b.dataEmissione || '').localeCompare(a.dataEmissione || ''));
    return { documentiVeterinari: vet, altriDocumenti: altri };
  }, [ricevute, noteDiDebito, serviziArchivio]);

  const anniDisponibili = useMemo(() => {
    const set = new Set<string>();
    for (const d of documentiVeterinari) {
      const y = String(d.dataEmissione || '').slice(0, 4);
      if (/^\d{4}$/.test(y)) set.add(y);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [documentiVeterinari]);

  const documentiFiltrati = useMemo(() => {
    const q = ricerca.trim().toLowerCase();
    return documentiVeterinari.filter((d) => {
      if (filtroGruppo !== 'tutti' && d.gruppo !== filtroGruppo) return false;
      if (filtroTipoDoc !== 'tutti' && d.tipo !== filtroTipoDoc) return false;
      if (filtroAnno !== 'tutti' && !String(d.dataEmissione || '').startsWith(filtroAnno)) return false;
      if (filtroMese !== 'tutti' && String(d.dataEmissione || '').slice(5, 7) !== filtroMese) return false;
      if (filtroStato !== 'tutti' && d.stato !== filtroStato) return false;
      if (q) {
        const hay = `${d.numeroProgressivo} ${d.intestatario} ${d.cfPiva} ${d.causale} ${d.codiceServizio || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [documentiVeterinari, filtroGruppo, filtroTipoDoc, filtroAnno, filtroMese, filtroStato, ricerca]);

  // Riepilogo KPI sui documenti filtrati (per periodo/ricerca, escludendo gli annullati dai totali economici)
  const kpi = useMemo(() => {
    const validi = documentiFiltrati.filter((d) => d.stato !== 'Annullata');
    const privati = validi.filter((d) => d.gruppo === 'privati');
    const enti = validi.filter((d) => d.gruppo === 'enti_istituzioni');
    const noteAperte = validi.filter(
      (d) => d.tipo === 'nota_debito' && (d.stato === 'Emessa' || d.stato === 'Sollecitata')
    );

    const somma = (arr: DocumentoContabileVeterinario[]) =>
      Math.round(arr.reduce((acc, x) => acc + x.importoTotale, 0) * 100) / 100;

    return {
      totalePrivati: somma(privati),
      countPrivati: privati.length,
      totaleEnti: somma(enti),
      countEnti: enti.length,
      totaleGenerale: somma(validi),
      countValidi: validi.length,
      totaleDaIncassare: somma(noteAperte),
      countDaIncassare: noteAperte.length
    };
  }, [documentiFiltrati]);

  const altriFiltrati = useMemo(() => {
    const q = ricercaAltri.trim().toLowerCase();
    return altriDocumenti.filter((d) => {
      if (!q) return true;
      return `${d.numeroProgressivo} ${d.intestatario} ${d.causale}`.toLowerCase().includes(q);
    });
  }, [altriDocumenti, ricercaAltri]);

  const handleCambiaCategoria = (
    tipo: TipoDocumentoVeterinario,
    idOriginale: string,
    valore: CategoriaContabilitaVeterinaria | undefined
  ) => {
    if (tipo === 'ricevuta') {
      onAggiornaCategoriaRicevuta(idOriginale, valore);
    } else {
      onAggiornaCategoriaNota(idOriginale, valore);
    }
  };

  const handleEsportaCSV = () => {
    if (documentiFiltrati.length === 0) return;
    const headers = [
      'Tipo Documento',
      'Categoria Veterinaria',
      'Numero Progressivo',
      'Data Emissione',
      'Intestatario / Ente',
      'CF / P.IVA',
      'Codice Servizio',
      'Causale',
      'Stato',
      'Importo (€)',
      'Modalità Pagamento'
    ];
    const rows = documentiFiltrati.map((d) => [
      `"${d.tipo === 'ricevuta' ? 'Ricevuta' : 'Nota di Debito'}"`,
      `"${d.gruppo === 'privati' ? 'Privati' : 'Enti & Istituzioni'}"`,
      `"${d.numeroProgressivo}"`,
      `"${d.dataEmissione}"`,
      `"${(d.intestatario || '').replace(/"/g, '""')}"`,
      `"${d.cfPiva}"`,
      `"${d.codiceServizio || ''}"`,
      `"${(d.causale || '').replace(/"/g, '""')}"`,
      `"${d.stato}"`,
      d.importoTotale.toFixed(2).replace('.', ','),
      `"${(d.metodoPagamento || '').replace(/"/g, '""')}"`
    ]);
    const csv = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `contabilita_veterinaria_croceoro_${formatISODateItaly()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleStampaRiepilogoPDF = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = 210;
    const pageHeight = 297;
    const margin = 12;
    const contentWidth = pageWidth - margin * 2;
    let pageNum = 1;

    const periodoLabel =
      filtroAnno === 'tutti'
        ? 'Tutti gli anni'
        : filtroMese === 'tutti'
          ? `Anno ${filtroAnno}`
          : `${MESI_ITALIANI.find((m) => m.val === filtroMese)?.label || filtroMese} ${filtroAnno}`;

    const drawHeader = () => {
      disegnaHeaderIstituzionale(doc, {
        titoloDocumento: 'RIEPILOGO CONTABILITA SERVIZI VETERINARI (PRIVATI & ENTI)',
        badge: {
          riga1Tag: 'CONTABILITA VET.',
          riga2Valore: sanitizeWinAnsi(periodoLabel),
          riga3Sotto: sanitizeWinAnsi(`Generato il ${formatISODateItaly()}`)
        },
        pageWidth,
        margin
      });
      return 36;
    };

    let y = drawHeader();

    // Box riepilogo KPI
    const boxW = (contentWidth - 6) / 3;
    const cards = [
      { label: 'SERVIZI VETERINARI PRIVATI', value: `EUR ${kpi.totalePrivati.toFixed(2)}`, sub: `${kpi.countPrivati} documenti validi` },
      { label: 'ENTI & ISTITUZIONI', value: `EUR ${kpi.totaleEnti.toFixed(2)}`, sub: `${kpi.countEnti} documenti validi` },
      { label: 'TOTALE GENERALE (DA INCASSARE)', value: `EUR ${kpi.totaleGenerale.toFixed(2)}`, sub: `Da incassare: EUR ${kpi.totaleDaIncassare.toFixed(2)}` }
    ];
    cards.forEach((c, idx) => {
      const x = margin + idx * (boxW + 3);
      doc.setFillColor(245, 247, 250);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(x, y, boxW, 18, 2, 2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(71, 85, 105);
      doc.text(sanitizeWinAnsi(c.label), x + 3, y + 5.5);
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizeWinAnsi(c.value), x + 3, y + 11.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(sanitizeWinAnsi(c.sub), x + 3, y + 15.8);
    });
    y += 23;

    // Intestazione tabella
    const drawTableHeader = () => {
      doc.setFillColor(30, 41, 59);
      doc.rect(margin, y, contentWidth, 7, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(255, 255, 255);
      doc.text('DATA / DOC.', margin + 2, y + 4.7);
      doc.text('AMBITO', margin + 32, y + 4.7);
      doc.text('INTESTATARIO / ENTE', margin + 56, y + 4.7);
      doc.text('CAUSALE / SERVIZIO', margin + 106, y + 4.7);
      doc.text('STATO', margin + 152, y + 4.7);
      doc.text('IMPORTO', margin + contentWidth - 2, y + 4.7, { align: 'right' });
      y += 8.5;
    };

    drawTableHeader();

    for (const d of documentiFiltrati) {
      if (y > pageHeight - 25) {
        disegnaFooterIstituzionale(doc, {
          pageWidth,
          pageHeight,
          margin,
          dicituraArchiviazione: `Pagina ${pageNum} • Riepilogo Contabilità Servizi Veterinari • Archiviazione Amministrativa`
        });
        doc.addPage();
        pageNum++;
        y = drawHeader();
        drawTableHeader();
      }
      const intestLines = doc.splitTextToSize(sanitizeWinAnsi(d.intestatario || '—'), 47);
      const causaleTxt = `${d.codiceServizio ? `[${d.codiceServizio}] ` : ''}${d.causale || ''}`;
      const causaleLines = doc.splitTextToSize(sanitizeWinAnsi(causaleTxt), 44);
      const rowH = Math.max(8, Math.max(intestLines.length, causaleLines.length) * 3.5 + 3);

      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + rowH - 1, margin + contentWidth, y + rowH - 1);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizeWinAnsi(d.numeroProgressivo), margin + 2, y + 3.2);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(100, 116, 139);
      doc.text(sanitizeWinAnsi(`${d.dataEmissione} (${d.tipo === 'ricevuta' ? 'Ric.' : 'N.D.'})`), margin + 2, y + 6.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(d.gruppo === 'privati' ? 16 : 37, d.gruppo === 'privati' ? 120 : 99, d.gruppo === 'privati' ? 80 : 200);
      doc.text(d.gruppo === 'privati' ? 'Privati' : 'Enti / Istituz.', margin + 32, y + 3.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(15, 23, 42);
      doc.text(intestLines, margin + 56, y + 3.5);
      doc.text(causaleLines, margin + 106, y + 3.5);

      doc.setFontSize(7);
      doc.text(sanitizeWinAnsi(d.stato), margin + 152, y + 3.8);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text(sanitizeWinAnsi(`EUR ${d.importoTotale.toFixed(2)}`), margin + contentWidth - 2, y + 3.8, { align: 'right' });

      y += rowH;
    }

    disegnaFooterIstituzionale(doc, {
      pageWidth,
      pageHeight,
      margin,
      dicituraArchiviazione: `Pagina ${pageNum} • Riepilogo Contabilità Servizi Veterinari • Archiviazione Amministrativa`
    });
    doc.save(`Riepilogo_Contabilita_Veterinaria_${formatISODateItaly()}.pdf`);
  };

  return (
    <div className="space-y-4">
      {/* HEADER SEZIONE */}
      <div className="bg-slate-900 p-4 rounded-2xl border border-teal-500/40 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 shadow-xl">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-teal-500 text-slate-950">
              Modulo Isolato • Settore Veterinario
            </span>
            <span className="text-xs font-mono font-bold text-teal-300">
              Ricevute + Note di Debito
            </span>
          </div>
          <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wide mt-1 flex items-center gap-2">
            <PawPrint className="w-5 h-5 text-teal-400 shrink-0" />
            <span>Contabilità Servizi Veterinari (Privati &amp; Enti / Istituzioni)</span>
          </h3>
          <p className="text-xs text-slate-300 mt-0.5 max-w-3xl">
            Raggruppa automaticamente tutte le ricevute e le note di debito relative a servizi veterinari su privati e su richiesta di enti o istituzioni, senza duplicare o alterare gli archivi originali.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleEsportaCSV}
            disabled={documentiFiltrati.length === 0}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            <span>Esporta CSV</span>
          </button>
          <button
            type="button"
            onClick={handleStampaRiepilogoPDF}
            disabled={documentiFiltrati.length === 0}
            className="px-3.5 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-slate-950 font-black text-xs uppercase flex items-center gap-1.5 shadow-lg cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Riepilogo PDF</span>
          </button>
        </div>
      </div>

      {/* 4 CARD KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-950 p-4 rounded-2xl border-2 border-emerald-500/40 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[10px] uppercase font-bold tracking-wider">Veterinari su Privati</span>
            <User className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-emerald-400 font-mono">
            € {kpi.totalePrivati.toLocaleString('it-IT', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {kpi.countPrivati} {kpi.countPrivati === 1 ? 'documento valido' : 'documenti validi'}
          </div>
        </div>

        <div className="bg-slate-950 p-4 rounded-2xl border-2 border-sky-500/40 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[10px] uppercase font-bold tracking-wider">Enti &amp; Istituzioni</span>
            <Building2 className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-black text-sky-400 font-mono">
            € {kpi.totaleEnti.toLocaleString('it-IT', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {kpi.countEnti} {kpi.countEnti === 1 ? 'documento valido' : 'documenti validi'}
          </div>
        </div>

        <div className="bg-slate-950 p-4 rounded-2xl border-2 border-teal-500/40 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[10px] uppercase font-bold tracking-wider">Totale Veterinario</span>
            <PawPrint className="w-4 h-4 text-teal-400" />
          </div>
          <div className="text-2xl font-black text-teal-300 font-mono">
            € {kpi.totaleGenerale.toLocaleString('it-IT', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {kpi.countValidi} documenti (al netto annullati)
          </div>
        </div>

        <div className="bg-slate-950 p-4 rounded-2xl border-2 border-amber-500/40 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[10px] uppercase font-bold tracking-wider">Da Incassare (N.D. Aperte)</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-black text-amber-400 font-mono">
            € {kpi.totaleDaIncassare.toLocaleString('it-IT', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {kpi.countDaIncassare} {kpi.countDaIncassare === 1 ? 'nota di debito aperta' : 'note di debito aperte'}
          </div>
        </div>
      </div>

      {/* BARRA FILTRI RAPIDI */}
      <div className="bg-slate-900 p-3.5 rounded-2xl border border-slate-800 space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
          {/* Switch Privati / Enti */}
          <div className="flex flex-wrap items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => setFiltroGruppo('tutti')}
              className={`px-3 py-1.5 rounded-lg font-black transition-all cursor-pointer ${
                filtroGruppo === 'tutti'
                  ? 'bg-teal-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Tutti ({documentiVeterinari.length})
            </button>
            <button
              type="button"
              onClick={() => setFiltroGruppo('privati')}
              className={`px-3 py-1.5 rounded-lg font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                filtroGruppo === 'privati'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Privati ({documentiVeterinari.filter((d) => d.gruppo === 'privati').length})</span>
            </button>
            <button
              type="button"
              onClick={() => setFiltroGruppo('enti_istituzioni')}
              className={`px-3 py-1.5 rounded-lg font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                filtroGruppo === 'enti_istituzioni'
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Enti &amp; Istituzioni ({documentiVeterinari.filter((d) => d.gruppo === 'enti_istituzioni').length})</span>
            </button>
          </div>

          {/* Ricerca */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={ricerca}
              onChange={(e) => setRicerca(e.target.value)}
              placeholder="Cerca intestatario, ente, progressivo, codice servizio..."
              className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-teal-400"
            />
          </div>
        </div>

        {/* Seconda riga filtri */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[10px] font-black uppercase text-slate-400 inline-flex items-center gap-1">
            <Filter className="w-3.5 h-3.5 text-teal-400" />
            <span>Filtri:</span>
          </span>

          <select
            value={filtroTipoDoc}
            onChange={(e) => setFiltroTipoDoc(e.target.value as any)}
            className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-teal-400"
          >
            <option value="tutti">Ricevute + Note di Debito</option>
            <option value="ricevuta">Solo Ricevute</option>
            <option value="nota_debito">Solo Note di Debito</option>
          </select>

          <select
            value={filtroAnno}
            onChange={(e) => setFiltroAnno(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-teal-400"
          >
            <option value="tutti">Tutti gli anni</option>
            {anniDisponibili.map((a) => (
              <option key={a} value={a}>Anno {a}</option>
            ))}
          </select>

          <select
            value={filtroMese}
            onChange={(e) => setFiltroMese(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-teal-400"
          >
            <option value="tutti">Tutti i mesi</option>
            {MESI_ITALIANI.map((m) => (
              <option key={m.val} value={m.val}>{m.label}</option>
            ))}
          </select>

          <select
            value={filtroStato}
            onChange={(e) => setFiltroStato(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-teal-400"
          >
            <option value="tutti">Tutti gli stati</option>
            <option value="Emessa">Emessa</option>
            <option value="Saldata">Saldata</option>
            <option value="Sollecitata">Sollecitata</option>
            <option value="Annullata">Annullata</option>
          </select>

          {puoModificare && (
            <button
              type="button"
              onClick={() => setMostraAltriDocumenti((v) => !v)}
              className="ml-auto px-3 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-teal-300 border border-teal-500/40 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {mostraAltriDocumenti ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>
                {mostraAltriDocumenti
                  ? 'Nascondi altri documenti'
                  : `Includi manualmente altri documenti (${altriDocumenti.length})`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* TABELLA UNIFICATA RICEVUTE + NOTE DI DEBITO VETERINARIE */}
      <div className="bg-slate-950 rounded-2xl border border-slate-800 overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-900/90 text-slate-400 uppercase text-[10px] font-black border-b border-slate-800">
                <th className="py-3 px-4">Documento &amp; Data</th>
                <th className="py-3 px-4">Ambito</th>
                <th className="py-3 px-4">Intestatario / Ente</th>
                <th className="py-3 px-4">Servizio &amp; Causale</th>
                <th className="py-3 px-4 text-center">Stato</th>
                <th className="py-3 px-4 text-right font-mono">Importo</th>
                <th className="py-3 px-4 text-right">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {documentiFiltrati.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-slate-400">
                    <PawPrint className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                    <div className="font-bold text-slate-300">
                      Nessuna ricevuta o nota di debito veterinaria trovata con i filtri selezionati.
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      I documenti collegati a servizi <span className="font-mono text-teal-400">CO-VET-...</span> o con causale veterinaria compaiono qui automaticamente; puoi anche includere manualmente altri documenti dal pulsante sopra.
                    </p>
                  </td>
                </tr>
              ) : (
                documentiFiltrati.map((d) => {
                  const isAnnullata = d.stato === 'Annullata';
                  return (
                    <tr
                      key={d.uid}
                      className={`hover:bg-slate-900/50 transition-colors ${isAnnullata ? 'opacity-60' : ''}`}
                    >
                      {/* Documento & Data */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9.5px] font-black uppercase inline-flex items-center gap-1 ${
                              d.tipo === 'ricevuta'
                                ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/60'
                                : 'bg-purple-950 text-purple-300 border border-purple-700/60'
                            }`}
                          >
                            {d.tipo === 'ricevuta' ? <Receipt className="w-3 h-3" /> : <FileText className="w-3 h-3" />}
                            <span>{d.tipo === 'ricevuta' ? 'Ricevuta' : 'Nota Debito'}</span>
                          </span>
                        </div>
                        <div className="font-mono font-black text-white mt-1">{d.numeroProgressivo}</div>
                        <div className="text-[10px] text-slate-400">{d.dataEmissione}</div>
                      </td>

                      {/* Ambito Privati vs Enti (modificabile al volo) */}
                      <td className="py-3 px-4">
                        <div className="space-y-1">
                          {puoModificare ? (
                            <select
                              value={d.categoriaManuale || `auto_${d.gruppo}`}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === 'auto') {
                                  handleCambiaCategoria(d.tipo, d.idOriginale, undefined);
                                } else if (val === 'privati' || val === 'enti_istituzioni' || val === 'escluso') {
                                  handleCambiaCategoria(d.tipo, d.idOriginale, val);
                                }
                              }}
                              className={`px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer focus:outline-none ${
                                d.gruppo === 'privati'
                                  ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700/60'
                                  : 'bg-sky-950/80 text-sky-300 border-sky-700/60'
                              }`}
                              title={d.motivoRilevamento}
                            >
                              {!d.classificazioneManuale && (
                                <option value={`auto_${d.gruppo}`}>
                                  {d.gruppo === 'privati' ? '👤 Privati (Auto)' : '🏛️ Enti / Istituzioni (Auto)'}
                                </option>
                              )}
                              <option value="privati">👤 Privati</option>
                              <option value="enti_istituzioni">🏛️ Enti &amp; Istituzioni</option>
                              {d.classificazioneManuale && (
                                <option value="auto">✨ Ripristina Automatico</option>
                              )}
                              <option value="escluso">✕ Escludi da Veterinaria</option>
                            </select>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border ${
                                d.gruppo === 'privati'
                                  ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700/60'
                                  : 'bg-sky-950/80 text-sky-300 border-sky-700/60'
                              }`}
                            >
                              {d.gruppo === 'privati' ? <User className="w-3 h-3" /> : <Building2 className="w-3 h-3" />}
                              <span>{d.gruppo === 'privati' ? 'Privati' : 'Enti & Istituzioni'}</span>
                            </span>
                          )}
                          <div className="text-[9.5px] text-slate-500">{d.motivoRilevamento}</div>
                        </div>
                      </td>

                      {/* Intestatario / Ente */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-white">{d.intestatario || '—'}</div>
                        {d.cfPiva && <div className="text-[10px] font-mono text-slate-400">{d.cfPiva}</div>}
                      </td>

                      {/* Servizio & Causale */}
                      <td className="py-3 px-4 max-w-xs">
                        {d.codiceServizio && (
                          <span className="inline-block font-mono text-[10px] font-black text-amber-300 bg-amber-500/10 border border-amber-500/40 px-1.5 py-0.5 rounded mb-1">
                            {d.codiceServizio}
                          </span>
                        )}
                        <div className="text-slate-200 line-clamp-2">{d.causale || '—'}</div>
                      </td>

                      {/* Stato */}
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase border ${
                            d.stato === 'Saldata'
                              ? 'bg-emerald-950 text-emerald-300 border-emerald-600/50'
                              : d.stato === 'Sollecitata'
                              ? 'bg-amber-950 text-amber-300 border-amber-500/50'
                              : d.stato === 'Annullata'
                              ? 'bg-rose-950 text-rose-300 border-rose-600/50'
                              : 'bg-sky-950 text-sky-300 border-sky-600/50'
                          }`}
                        >
                          {d.stato === 'Saldata' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : d.stato === 'Sollecitata' ? (
                            <AlertTriangle className="w-3 h-3" />
                          ) : d.stato === 'Annullata' ? (
                            <XCircle className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          <span>{d.stato}</span>
                        </span>
                      </td>

                      {/* Importo */}
                      <td className="py-3 px-4 text-right font-mono">
                        <div className={`font-black text-sm ${isAnnullata ? 'line-through text-slate-500' : 'text-amber-400'}`}>
                          € {d.importoTotale.toLocaleString('it-IT', { minimumFractionDigits: 2 })}
                        </div>
                      </td>

                      {/* Azioni */}
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (d.tipo === 'ricevuta' && d.ricevutaOriginale) {
                                onScaricaPdfRicevuta(d.ricevutaOriginale);
                              } else if (d.tipo === 'nota_debito' && d.notaOriginale) {
                                onScaricaPdfNota(d.notaOriginale);
                              }
                            }}
                            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-teal-600 text-slate-200 hover:text-white border border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            title="Scarica / Stampa PDF del documento"
                          >
                            <Download className="w-3 h-3" />
                            <span>PDF</span>
                          </button>

                          {puoModificare && (
                            <button
                              type="button"
                              onClick={() => {
                                if (d.tipo === 'ricevuta' && d.ricevutaOriginale) {
                                  onModificaRicevuta(d.ricevutaOriginale);
                                } else if (d.tipo === 'nota_debito' && d.notaOriginale) {
                                  onModificaNota(d.notaOriginale);
                                }
                              }}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-amber-500 text-slate-300 hover:text-slate-950 border border-slate-700 cursor-pointer"
                              title="Modifica documento originale"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* PANNELLO OPZIONALE: INCLUDI MANUALMENTE ALTRI DOCUMENTI (NON RILEVATI AUTOMATICAMENTE O ESCLUSI) */}
      {mostraAltriDocumenti && puoModificare && (
        <div className="bg-slate-950 p-4 rounded-2xl border border-teal-500/40 space-y-3 shadow-lg">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-black uppercase text-teal-300 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" />
                <span>Altri Documenti in Archivio ({altriDocumenti.length})</span>
              </h4>
              <p className="text-[11px] text-slate-400">
                Se una ricevuta o una nota di debito veterinaria non è stata riconosciuta automaticamente, assegnala qui a «Privati» o «Enti &amp; Istituzioni».
              </p>
            </div>
            <input
              type="text"
              value={ricercaAltri}
              onChange={(e) => setRicercaAltri(e.target.value)}
              placeholder="Filtra per nome, numero o causale..."
              className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-teal-400 sm:w-64"
            />
          </div>

          <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
            {altriFiltrati.length === 0 ? (
              <div className="text-xs text-slate-500 text-center py-4">
                Nessun altro documento disponibile.
              </div>
            ) : (
              altriFiltrati.map((d) => (
                <div
                  key={d.uid}
                  className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-white">{d.numeroProgressivo}</span>
                      <span className="text-[10px] text-slate-400">{d.dataEmissione}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        {d.tipo === 'ricevuta' ? 'Ricevuta' : 'Nota di Debito'}
                      </span>
                      {d.esclusoManualmente && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-700/50">
                          Escluso manualmente
                        </span>
                      )}
                      <span className="font-mono font-bold text-amber-400">€ {d.importoTotale.toFixed(2)}</span>
                    </div>
                    <div className="text-[11px] text-slate-300 truncate">
                      <strong>{d.intestatario}</strong> — {d.causale}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCambiaCategoria(d.tipo, d.idOriginale, 'privati')}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 text-[10.5px] font-bold cursor-pointer"
                    >
                      + Privati
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCambiaCategoria(d.tipo, d.idOriginale, 'enti_istituzioni')}
                      className="px-2.5 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600 text-sky-300 hover:text-white border border-sky-500/40 text-[10.5px] font-bold cursor-pointer"
                    >
                      + Enti &amp; Istituzioni
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

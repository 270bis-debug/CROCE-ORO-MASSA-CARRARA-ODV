import { RicevutaContabile } from '../types/adminTypes';
import { formatISODateItaly } from './italianTime';

let pdfJsRecoveryPromise: Promise<any> | null = null;

async function loadPdfJsForRecovery(): Promise<any> {
  if (!pdfJsRecoveryPromise) {
    pdfJsRecoveryPromise = (async () => {
      const [pdfjsLib, workerModule] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
      ]);
      const workerUrl = workerModule?.default;
      if (typeof window !== 'undefined' && pdfjsLib?.GlobalWorkerOptions && workerUrl) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
      }
      return pdfjsLib;
    })().catch((err) => {
      pdfJsRecoveryPromise = null;
      throw err;
    });
  }
  return pdfJsRecoveryPromise;
}

interface TextItemMM {
  page: number;
  xMm: number;
  yMm: number;
  text: string;
}

interface TextRowMM {
  page: number;
  yMm: number;
  items: TextItemMM[];
  text: string;
}

export interface RisultatoParsingRicevutaPdf {
  ricevuta: RicevutaContabile;
  avvisi: string[];
  campiEstratti: number;
  nomeFile: string;
}

function parseNumeroEuro(raw?: string | null): number | null {
  if (!raw) return null;
  let cleaned = String(raw)
    .replace(/EUR|€|\s+/gi, '')
    .trim();
  if (!cleaned) return null;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.replace(',', '.');
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function groupItemsIntoRows(items: TextItemMM[], yToleranceMm = 1.9): TextRowMM[] {
  const sorted = [...items].sort((a, b) => {
    if (a.page !== b.page) return a.page - b.page;
    if (Math.abs(a.yMm - b.yMm) > yToleranceMm) return a.yMm - b.yMm;
    return a.xMm - b.xMm;
  });

  const rows: TextRowMM[] = [];
  for (const item of sorted) {
    const clean = item.text.trim();
    if (!clean) continue;
    const prev = rows[rows.length - 1];
    if (prev && prev.page === item.page && Math.abs(prev.yMm - item.yMm) <= yToleranceMm) {
      prev.items.push(item);
      prev.items.sort((a, b) => a.xMm - b.xMm);
      prev.text = prev.items.map((i) => i.text.trim()).filter(Boolean).join(' ');
    } else {
      rows.push({
        page: item.page,
        yMm: item.yMm,
        items: [item],
        text: clean,
      });
    }
  }
  return rows;
}

function joinWithSmartSpaces(parts: string[]): string {
  return parts
    .map((p) => p.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizzaIsoData(raw?: string | null): string | null {
  if (!raw) return null;
  const s = raw.trim();
  const isoMatch = s.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1];
  const itMatch = s.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
  if (itMatch) return `${itMatch[3]}-${itMatch[2]}-${itMatch[1]}`;
  return null;
}

/**
 * Estrae in modo deterministico (locale nel browser, senza servizi esterni) i dati di una
 * Ricevuta Contabile precedentemente generata dal sistema Croce Oro a partire dal PDF ufficiale.
 */
export async function estraiRicevutaDaPdf(
  file: File,
  operatoreFallback: string
): Promise<RisultatoParsingRicevutaPdf> {
  if (!file || (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf')) {
    throw new Error('Seleziona un file PDF valido (.pdf).');
  }

  const buffer = await file.arrayBuffer();
  const pdfjsLib = await loadPdfJsForRecovery();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  if (!pdf || pdf.numPages < 1) {
    throw new Error('Il PDF selezionato risulta vuoto o non leggibile.');
  }

  const allItems: TextItemMM[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const mmPerPtX = 210 / (viewport.width || 595.28);
    const mmPerPtY = 297 / (viewport.height || 841.89);
    const textContent = await page.getTextContent();
    for (const rawItem of textContent.items || []) {
      const str = typeof rawItem?.str === 'string' ? rawItem.str : '';
      if (!str.trim()) continue;
      const tr = rawItem.transform || [1, 0, 0, 1, 0, 0];
      const xPt = Number(tr[4]) || 0;
      const yPtFromBottom = Number(tr[5]) || 0;
      const xMm = xPt * mmPerPtX;
      const yMm = (viewport.height - yPtFromBottom) * mmPerPtY;
      allItems.push({ page: p, xMm, yMm, text: str });
    }
  }

  const allRows = groupItemsIntoRows(allItems, 1.8);
  const fullText = allRows.map((r) => r.text).join('\n');
  const avvisi: string[] = [];

  const looksLikeRicevuta =
    /RICEVUTA\s+(?:UFFICIALE|CAUZIONE|VESTIARIO|N\.|ANNULLATA)/i.test(fullText) ||
    /INTESTATARIO\s+RICEVUTA/i.test(fullText) ||
    /IMPORTO\s+TOTALE\s+QUIETANZATO/i.test(fullText);

  if (!looksLikeRicevuta) {
    throw new Error(
      'Questo PDF non sembra una Ricevuta Contabile generata dal sistema. Verifica il file oppure usa la compilazione manuale.'
    );
  }

  // 1. Badge in alto a destra (pagina 1)
  const badgeItems = allItems.filter((i) => i.page === 1 && i.xMm >= 132 && i.yMm <= 36);
  const badgeText = badgeItems.map((i) => i.text).join(' ');
  const numeroRegex = /\b(RIC(?:-[A-Z0-9]+)?-\d{4}\/\d+[A-Z0-9_-]*)\b/i;
  const numeroFromBadge = badgeText.match(numeroRegex)?.[1];
  const dataFromBadge = normalizzaIsoData(
    badgeText.match(/Emessa\s+il\s+(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})/i)?.[1]
  );
  const isVestiarioFromBadge = /RICEVUTA\s+VESTIARIO|CAUZIONE\s+VESTIARIO/i.test(`${badgeText}\n${fullText}`);

  // 2. Eventuale banner ANNULLATA
  let stato: RicevutaContabile['stato'] = 'Emessa';
  let motivoAnnullamento: string | undefined;
  const annRow = allRows.find((r) => /DOCUMENTO\s+ANNULLATO/i.test(r.text));
  if (annRow || /RICEVUTA\s+ANNULLATA/i.test(badgeText)) {
    stato = 'Annullata';
    const motivoMatch = annRow?.text.match(/Motivo:\s*(.+)$/i);
    if (motivoMatch?.[1]?.trim()) {
      motivoAnnullamento = motivoMatch[1].trim();
    }
  }

  // 3. Barra protocollo ("RICEVUTA N. / DATA EMISSIONE / TIPOLOGIA / MODALITA DI INCASSO")
  const protoHeaderRow = allRows.find(
    (r) =>
      r.page === 1 &&
      /RICEVUTA\s+N\./i.test(r.text) &&
      /DATA\s+EMISSIONE/i.test(r.text) &&
      /MODALITA\s+DI\s+INCASSO/i.test(r.text)
  );
  let numeroFromProto = '';
  let dataFromProto: string | null = null;
  let tipologiaFromProto = '';
  let metodoFromProto = '';

  if (protoHeaderRow) {
    const protoRows = allRows.filter(
      (r) =>
        r.page === 1 &&
        r.yMm > protoHeaderRow.yMm + 1 &&
        r.yMm <= protoHeaderRow.yMm + 22 &&
        !/CAUSALE\s*\/\s*DESCRIZIONE/i.test(r.text) &&
        !/IMPORTO\s*\(EUR\)/i.test(r.text)
    );
    const numParts: string[] = [];
    const dataParts: string[] = [];
    const tipoParts: string[] = [];
    const metodoParts: string[] = [];
    for (const row of protoRows) {
      for (const it of row.items) {
        if (it.xMm < 46) numParts.push(it.text);
        else if (it.xMm < 79) dataParts.push(it.text);
        else if (it.xMm < 125) tipoParts.push(it.text);
        else metodoParts.push(it.text);
      }
    }
    numeroFromProto = joinWithSmartSpaces(numParts);
    dataFromProto = normalizzaIsoData(joinWithSmartSpaces(dataParts));
    tipologiaFromProto = joinWithSmartSpaces(tipoParts);
    metodoFromProto = joinWithSmartSpaces(metodoParts);
  }

  const numeroProgressivo =
    numeroFromBadge ||
    numeroFromProto.match(numeroRegex)?.[1] ||
    fullText.match(numeroRegex)?.[1] ||
    numeroFromProto ||
    '';
  const dataEmissione = dataFromBadge || dataFromProto || '';

  // 4. Riquadro destinatario (metà destra, pagina 1)
  const intHeaderRow = allRows.find(
    (r) => r.page === 1 && /INTESTATARIO\s+RICEVUTA/i.test(r.text)
  );
  let intestatario = '';
  let indirizzoIntestatario = '';
  let codiceFiscalePartitaIva = '';
  let telefonoIntestatario = '';
  let emailDestinatario = '';
  let emailNonDisponibile = false;
  let pecDestinatario = '';
  let pecNonDisponibile = false;
  let codiceServizioRiferimento = '';
  let servizioCollegatoData: string | undefined;
  let servizioCollegatoMezzo: string | undefined;

  if (intHeaderRow) {
    const maxIntY = protoHeaderRow ? protoHeaderRow.yMm - 4 : 112;
    const rightColItems = allItems.filter(
      (i) => i.page === 1 && i.xMm >= 103 && i.yMm > intHeaderRow.yMm + 1.5 && i.yMm < maxIntY
    );
    const intRows = groupItemsIntoRows(rightColItems, 1.8);
    const sections: Array<{ key: string; lines: string[] }> = [];
    let currentKey = 'nome';
    const labelMatchers: Array<{ key: string; regex: RegExp }> = [
      { key: 'indirizzo', regex: /^Indirizzo:\s*/i },
      { key: 'cf', regex: /^C\.?F\.?\s*\/\s*P\.?IVA:\s*/i },
      { key: 'telefono', regex: /^Telefono:\s*/i },
      { key: 'email', regex: /^Email:\s*/i },
      { key: 'pec', regex: /^PEC:\s*/i },
      { key: 'rif', regex: /^(?:Servizio\s+Collegato|Rif\.?\s*Servizio\s*\/\s*Pratica):\s*/i },
    ];
    for (const r of intRows) {
      let matched = false;
      for (const m of labelMatchers) {
        if (m.regex.test(r.text)) {
          currentKey = m.key;
          const val = r.text.replace(m.regex, '').trim();
          sections.push({ key: m.key, lines: val ? [val] : [] });
          matched = true;
          break;
        }
      }
      if (!matched) {
        const last = sections[sections.length - 1];
        if (last && last.key === currentKey) {
          last.lines.push(r.text);
        } else {
          sections.push({ key: currentKey, lines: [r.text] });
        }
      }
    }
    const getSec = (k: string) =>
      joinWithSmartSpaces(sections.filter((s) => s.key === k).flatMap((s) => s.lines));

    intestatario = getSec('nome');
    const indRaw = getSec('indirizzo');
    indirizzoIntestatario = indRaw && indRaw.toUpperCase() !== 'N.D.' ? indRaw : '';
    const cfRaw = getSec('cf');
    codiceFiscalePartitaIva = cfRaw && cfRaw.toUpperCase() !== 'N.D.' ? cfRaw : '';
    const telRaw = getSec('telefono');
    telefonoIntestatario = telRaw && telRaw.toUpperCase() !== 'N.D.' ? telRaw : '';

    const emailRaw = getSec('email');
    if (/non\s+disponibile/i.test(emailRaw)) {
      emailNonDisponibile = true;
    } else if (emailRaw && emailRaw.includes('@')) {
      emailDestinatario = emailRaw.split(/\s+/)[0].trim();
    }

    const pecRaw = getSec('pec');
    if (/non\s+disponibile/i.test(pecRaw)) {
      pecNonDisponibile = true;
    } else if (pecRaw && pecRaw.includes('@')) {
      pecDestinatario = pecRaw.split(/\s+/)[0].trim();
    }

    const rifRaw = getSec('rif');
    if (rifRaw) {
      const parenMatch = rifRaw.match(/^([^(]+?)(?:\s*\(([^)]*)\))?$/);
      if (parenMatch) {
        codiceServizioRiferimento = parenMatch[1].trim();
        const extra = parenMatch[2] || '';
        const dataMatch = extra.match(/del\s+(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})/i);
        if (dataMatch) servizioCollegatoData = normalizzaIsoData(dataMatch[1]) || dataMatch[1];
        const mezzoMatch = extra.match(/Mezzo\s+([^•|]+)/i);
        if (mezzoMatch) servizioCollegatoMezzo = mezzoMatch[1].trim();
      } else {
        codiceServizioRiferimento = rifRaw;
      }
    }
  }

  // 5. Riquadro Causale, Capi Vestiario, Note e Importo
  let causale = '';
  let note = '';
  const dettagliCapiVestiario: string[] = [];
  let importoTotale = 0;
  let operatoreEmissione = '';

  const causaleHeaderIdx = allRows.findIndex(
    (r) => /CAUSALE\s*\/\s*DESCRIZIONE\s+DEL\s+VERSAMENTO/i.test(r.text)
  );
  if (causaleHeaderIdx >= 0) {
    const causaleLines: string[] = [];
    const noteLines: string[] = [];
    let mode: 'causale' | 'note' | 'footer' = 'causale';

    for (let i = causaleHeaderIdx + 1; i < allRows.length; i++) {
      const r = allRows[i];
      if (/IMPORTO\s+TOTALE\s+QUIETANZATO/i.test(r.text)) break;
      if (/REGIME\s+FISCALE/i.test(r.text)) break;
      if (r.yMm > 276) continue;

      const rightText = r.items
        .filter((it) => it.xMm >= 152)
        .map((it) => it.text.trim())
        .join(' ');
      const eurMatchRight = rightText.match(/EUR\s*([0-9.,]+)/i);
      if (eurMatchRight && importoTotale <= 0) {
        const val = parseNumeroEuro(eurMatchRight[1]);
        if (val !== null && val > 0) importoTotale = val;
      }

      const leftText = r.items
        .filter((it) => it.xMm < 152)
        .map((it) => it.text.trim())
        .filter(Boolean)
        .join(' ')
        .trim();
      if (!leftText) continue;

      if (/Operatore\s+di\s+emissione:/i.test(leftText)) {
        operatoreEmissione = leftText.replace(/^.*Operatore\s+di\s+emissione:\s*/i, '').trim();
        mode = 'footer';
        continue;
      }
      if (/Si\s+rilascia\s+la\s+presente\s+ricevuta/i.test(leftText)) {
        mode = 'footer';
        continue;
      }
      if (mode === 'footer') continue;

      if (/^Note:\s*/i.test(leftText)) {
        mode = 'note';
        const v = leftText.replace(/^Note:\s*/i, '').trim();
        if (v) noteLines.push(v);
        continue;
      }

      if (mode === 'note') {
        noteLines.push(leftText);
        continue;
      }

      if (/^[•\u2022\-]\s+/.test(leftText) && isVestiarioFromBadge) {
        dettagliCapiVestiario.push(leftText.replace(/^[•\u2022\-]\s+/, '').trim());
        continue;
      }

      if (mode === 'causale') {
        if (/^[•\u2022]\s+/.test(leftText)) {
          dettagliCapiVestiario.push(leftText.replace(/^[•\u2022]\s+/, '').trim());
        } else {
          causaleLines.push(leftText);
        }
      }
    }

    causale = joinWithSmartSpaces(causaleLines);
    note = joinWithSmartSpaces(noteLines);
  }

  // Fallback Importo dal box "IMPORTO TOTALE QUIETANZATO"
  const totRow = allRows.find((r) => /IMPORTO\s+TOTALE\s+QUIETANZATO/i.test(r.text));
  if (totRow) {
    const m = totRow.text.match(/EUR\s*([0-9.,]+)/i);
    const val = parseNumeroEuro(m?.[1]);
    if (val !== null && val > 0) importoTotale = val;
  }

  // Fallback Operatore dal box firma Tesoriere
  if (!operatoreEmissione) {
    const firmaIdx = allRows.findIndex((r) => /A\s+CURA\s+E\s+FIRMA\s+DEL\s+TESORIERE/i.test(r.text));
    if (firmaIdx >= 0 && allRows[firmaIdx + 1]) {
      const candidate = allRows[firmaIdx + 1].text.trim();
      if (candidate && !/Emesso\s+il|Tesoriere\s*-/i.test(candidate)) {
        operatoreEmissione = candidate;
      }
    }
  }

  // Inferenza conto accredito da metodo pagamento
  const metodoPagamentoFinal = metodoFromProto || 'Contanti';
  const metodoLower = metodoPagamentoFinal.toLowerCase();
  let contoAccredito: string | undefined;
  if (metodoLower.includes('poste') || metodoLower.includes('00001007035676') || metodoLower.includes('bollettino')) {
    contoAccredito = 'Poste Italiane';
  } else if (metodoLower.includes('credit') || metodoLower.includes('agricole')) {
    contoAccredito = 'Credit Agricole';
  } else {
    contoAccredito = metodoPagamentoFinal;
  }

  // Avvisi per campi eventualmente mancanti
  if (!numeroProgressivo) {
    avvisi.push('Numero ricevuta non rilevato automaticamente: verificalo prima di salvare.');
  }
  if (!dataEmissione) {
    avvisi.push('Data di emissione non rilevata: è stata impostata quella odierna.');
  }
  if (!intestatario) {
    avvisi.push('Nominativo dell’intestatario non rilevato automaticamente.');
  }
  if (importoTotale <= 0) {
    avvisi.push('Importo totale non rilevato automaticamente.');
  }
  if (!emailDestinatario && !emailNonDisponibile) {
    avvisi.push('Indirizzo Email non rilevato: controlla prima di salvare nel modulo.');
  }
  if (!pecDestinatario && !pecNonDisponibile) {
    avvisi.push('Indirizzo PEC non rilevato: controlla prima di salvare nel modulo.');
  }

  const campiEstratti = [
    numeroProgressivo,
    dataEmissione,
    tipologiaFromProto,
    intestatario,
    codiceFiscalePartitaIva,
    indirizzoIntestatario,
    causale,
    importoTotale > 0 ? 'ok' : '',
    metodoFromProto,
    emailDestinatario || (emailNonDisponibile ? 'nd' : ''),
    pecDestinatario || (pecNonDisponibile ? 'nd' : ''),
  ].filter(Boolean).length;

  const isVestiario =
    isVestiarioFromBadge ||
    /^RIC-VEST-/i.test(numeroProgressivo) ||
    tipologiaFromProto.toLowerCase().includes('cauzione vestiario');

  const ricevuta: RicevutaContabile = {
    id: `ric-rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    numeroProgressivo:
      numeroProgressivo || `RIC-${formatISODateItaly().slice(0, 4)}/REC`,
    dataEmissione: dataEmissione || formatISODateItaly(),
    tipologia: tipologiaFromProto || 'Erogazione Liberale / Donazione',
    intestatario: intestatario || 'Intestatario da verificare',
    codiceFiscalePartitaIva: codiceFiscalePartitaIva || '',
    indirizzoIntestatario: indirizzoIntestatario || '',
    ...(telefonoIntestatario ? { telefonoIntestatario } : {}),
    ...(emailNonDisponibile
      ? { emailNonDisponibile: true }
      : emailDestinatario
        ? { emailDestinatario, emailNonDisponibile: false }
        : { emailNonDisponibile: true }),
    ...(pecNonDisponibile
      ? { pecNonDisponibile: true }
      : pecDestinatario
        ? { pecDestinatario, pecNonDisponibile: false }
        : { pecNonDisponibile: true }),
    causale: causale || 'Versamento da ricevuta ripristinata',
    ...(codiceServizioRiferimento ? { codiceServizioRiferimento } : {}),
    ...(servizioCollegatoData ? { servizioCollegatoData } : {}),
    ...(servizioCollegatoMezzo ? { servizioCollegatoMezzo } : {}),
    importoTotale,
    metodoPagamento: metodoPagamentoFinal,
    ...(contoAccredito ? { contoAccredito } : {}),
    stato,
    ...(motivoAnnullamento ? { motivoAnnullamento } : {}),
    operatoreEmissione: operatoreEmissione || operatoreFallback || 'Amministrazione',
    note: note
      ? `${note} (Ripristinata da PDF originale: ${file.name})`
      : `Ripristinata da PDF originale: ${file.name}`,
    createdAt: Date.now(),
    ...(isVestiario ? { origineDocumento: 'vestiario_cauzione' as const } : {}),
    ...(dettagliCapiVestiario.length > 0 ? { dettagliCapiVestiario } : {}),
  };

  return {
    ricevuta,
    avvisi,
    campiEstratti,
    nomeFile: file.name,
  };
}

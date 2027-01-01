import { MetodoPagamentoSelezionatoNota, NotaDiDebito, VoceNotaDiDebito } from '../types/adminTypes';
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
  xMm: number; // da sinistra in mm (su scala A4 210mm)
  yMm: number; // dall'alto in mm (su scala A4 297mm)
  text: string;
}

interface TextRowMM {
  page: number;
  yMm: number;
  items: TextItemMM[];
  text: string;
}

export interface RisultatoParsingNotaPdf {
  nota: NotaDiDebito;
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
  // Gestisce sia formato italiano "1.517,40" che formato punto "1517.40"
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

function groupItemsIntoRows(items: TextItemMM[], yToleranceMm = 2.0): TextRowMM[] {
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
        text: clean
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
 * Nota di Debito precedentemente generata dal sistema Croce Oro a partire dal file PDF ufficiale.
 */
export async function estraiNotaDiDebitoDaPdf(
  file: File,
  operatoreFallback: string
): Promise<RisultatoParsingNotaPdf> {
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

  if (!/NOTA\s+DI\s+DEBITO/i.test(fullText)) {
    throw new Error(
      'Questo PDF non sembra una Nota di Debito generata dal sistema. Verifica il file oppure usa la compilazione manuale.'
    );
  }

  // 1. Numero documento e data emissione dal badge in alto a destra (pagina 1)
  const badgeItems = allItems.filter((i) => i.page === 1 && i.xMm >= 132 && i.yMm <= 36);
  const badgeText = badgeItems.map((i) => i.text).join(' ');
  const numeroFromBadge = badgeText.match(/\b(ND-\d{4}\/\d+[A-Z0-9_-]*)\b/i)?.[1];
  const dataFromBadge = normalizzaIsoData(badgeText.match(/Emessa\s+il\s+(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})/i)?.[1]);

  // 2. Protocol bar ("DOCUMENTO / DATA EMISSIONE / SCADENZA / MODALITA DI PAGAMENTO SELEZIONATE")
  const protoHeaderRow = allRows.find(
    (r) => r.page === 1 && /DOCUMENTO/i.test(r.text) && /DATA\s+EMISSIONE/i.test(r.text) && /SCADENZA/i.test(r.text)
  );
  let numeroFromProto = '';
  let dataFromProto: string | null = null;
  let scadenzaPagamento = '';
  let metodoHeader = '';
  let codiceServizioFromProto = '';
  let kmPercorsiServizio: number | undefined;
  let oreImpiegoServizio: number | undefined;

  if (protoHeaderRow) {
    const protoRows = allRows.filter(
      (r) =>
        r.page === 1 &&
        r.yMm > protoHeaderRow.yMm + 1 &&
        r.yMm <= protoHeaderRow.yMm + 22 &&
        !/Causale\s+Generale/i.test(r.text) &&
        !/DESCRIZIONE\s+PRESTAZIONE/i.test(r.text) &&
        !/^SIGLA\b/i.test(r.text)
    );
    const protoDocParts: string[] = [];
    const protoDataParts: string[] = [];
    const protoScadParts: string[] = [];
    const protoMetodoParts: string[] = [];
    for (const row of protoRows) {
      if (/Servizio\s+Collegato:/i.test(row.text)) {
        const srvMatch = row.text.match(/Servizio\s+Collegato:\s*([^|]+)/i);
        const kmMatch = row.text.match(/KM\s+Percorsi:\s*([0-9.,]+)\s*KM/i);
        const oreMatch = row.text.match(/Ore\s+Impiego:\s*([0-9.,]+)\s*ore/i);
        if (srvMatch && srvMatch[1].trim() !== 'N/D') codiceServizioFromProto = srvMatch[1].trim();
        if (kmMatch) {
          const parsedKm = parseNumeroEuro(kmMatch[1]);
          if (parsedKm !== null) kmPercorsiServizio = parsedKm;
        }
        if (oreMatch) {
          const parsedOre = parseNumeroEuro(oreMatch[1]);
          if (parsedOre !== null) oreImpiegoServizio = parsedOre;
        }
        continue;
      }
      for (const it of row.items) {
        if (it.xMm < 48) protoDocParts.push(it.text);
        else if (it.xMm < 84) protoDataParts.push(it.text);
        else if (it.xMm < 118) protoScadParts.push(it.text);
        else protoMetodoParts.push(it.text);
      }
    }
    numeroFromProto = joinWithSmartSpaces(protoDocParts);
    dataFromProto = normalizzaIsoData(joinWithSmartSpaces(protoDataParts));
    const scadRaw = joinWithSmartSpaces(protoScadParts);
    scadenzaPagamento = normalizzaIsoData(scadRaw) || scadRaw;
    metodoHeader = joinWithSmartSpaces(protoMetodoParts);
  }

  const numeroProgressivo =
    numeroFromBadge ||
    numeroFromProto.match(/\b(ND-\d{4}\/\d+[A-Z0-9_-]*)\b/i)?.[1] ||
    fullText.match(/\b(ND-\d{4}\/\d+[A-Z0-9_-]*)\b/i)?.[1] ||
    '';
  const dataEmissione = dataFromBadge || dataFromProto || '';

  // 3. Riquadro destinatario (metà destra, pagina 1, tra "SPETT.LE DEBITORE" e riga protocollo)
  const debHeaderRow = allRows.find((r) => r.page === 1 && /SPETT\.LE\s+DEBITORE/i.test(r.text));
  let debitoreIntestatario = '';
  let indirizzoDebitore = '';
  let partitaIvaCodiceFiscale = '';
  let telefonoDebitore = '';
  let emailDestinatario = '';
  let emailNonDisponibile = false;
  let pecDestinatario = '';
  let pecNonDisponibile = false;
  let codiceServizioRiferimento = codiceServizioFromProto;
  let proprietarioImmobile: NotaDiDebito['proprietarioImmobile'];

  if (debHeaderRow) {
    const maxDebY = protoHeaderRow ? protoHeaderRow.yMm - 4 : 112;
    const rightColItems = allItems.filter(
      (i) => i.page === 1 && i.xMm >= 103 && i.yMm > debHeaderRow.yMm + 1.5 && i.yMm < maxDebY
    );
    const debRows = groupItemsIntoRows(rightColItems, 1.8);
    const sections: Array<{ key: string; lines: string[] }> = [];
    let currentKey = 'nome';
    const labelMatchers: Array<{ key: string; regex: RegExp }> = [
      { key: 'indirizzo', regex: /^Indirizzo\s+Sede:\s*/i },
      { key: 'piva', regex: /^P\.?IVA\s*\/\s*Cod\.?\s*Fiscale:\s*/i },
      { key: 'telefono', regex: /^Telefono:\s*/i },
      { key: 'email', regex: /^Email:\s*/i },
      { key: 'pec', regex: /^PEC:\s*/i },
      { key: 'rif', regex: /^Rif\.?\s*Servizio\s*\/\s*Codice:\s*/i },
      { key: 'prop', regex: /^Proprietario\s+Immobile:\s*/i },
    ];
    for (const r of debRows) {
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
      joinWithSmartSpaces(
        sections.filter((s) => s.key === k).flatMap((s) => s.lines)
      );

    debitoreIntestatario = getSec('nome');
    const indRaw = getSec('indirizzo');
    indirizzoDebitore = indRaw && indRaw.toUpperCase() !== 'N.D.' ? indRaw : '';
    const pivaRaw = getSec('piva');
    partitaIvaCodiceFiscale = pivaRaw && pivaRaw.toUpperCase() !== 'N.D.' ? pivaRaw : '';
    const telRaw = getSec('telefono');
    telefonoDebitore = telRaw && telRaw.toUpperCase() !== 'N.D.' ? telRaw : '';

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
    if (rifRaw) codiceServizioRiferimento = rifRaw;

    const propRaw = getSec('prop');
    if (propRaw) {
      const m = propRaw.match(/^([^|]*)\|\s*CF\s*\/\s*P\.IVA:\s*([^|]*)\|\s*Res\.?:\s*(.*)$/i);
      if (m) {
        proprietarioImmobile = {
          nomeCognome: m[1].trim() === '-' ? '' : m[1].trim(),
          codiceFiscale: m[2].trim() === '-' ? '' : m[2].trim(),
          indirizzoResidenza: m[3].trim() === '-' ? '' : m[3].trim(),
        };
      }
    }
  }

  // 4. Causale Generale o singola
  let causale = '';
  const causaleTopIdx = allRows.findIndex((r) => /Causale\s+Generale:/i.test(r.text));
  if (causaleTopIdx >= 0) {
    const cLines: string[] = [
      allRows[causaleTopIdx].text.replace(/^.*Causale\s+Generale:\s*/i, '').trim()
    ];
    for (let i = causaleTopIdx + 1; i < allRows.length; i++) {
      const r = allRows[i];
      if (r.page !== allRows[causaleTopIdx].page) break;
      if (/^SIGLA\b/i.test(r.text) && /TOTALE/i.test(r.text)) break;
      if (/^DESCRIZIONE\s+PRESTAZIONE/i.test(r.text)) break;
      if (r.yMm - allRows[i - 1].yMm > 8) break;
      cLines.push(r.text);
    }
    causale = joinWithSmartSpaces(cLines);
  }

  // 5. Tabella voci dettagliate (multi-pagina sicura)
  const vociDettaglio: VoceNotaDiDebito[] = [];
  const tableHeaderIdx = allRows.findIndex(
    (r) => /\bSIGLA\b/i.test(r.text) && /DESCRIZIONE\s+VOCE/i.test(r.text) && /TOTALE/i.test(r.text)
  );
  if (tableHeaderIdx >= 0) {
    // Raggruppa righe tra header tabella e subtotale/totale
    const rowBuckets: Array<{
      sigla: string[];
      descrizione: string[];
      qta: string[];
      unit: string[];
      tot: string[];
    }> = [];

    for (let i = tableHeaderIdx + 1; i < allRows.length; i++) {
      const r = allRows[i];
      if (/Imponibile\s*\/\s*Subtotale\s*Lordo/i.test(r.text)) break;
      if (/TOTALE\s+DOVUTO\s+A\s+SALDO/i.test(r.text)) break;
      if (/MODALITA\s+E\s+COORDINATE\s+DI\s+PAGAMENTO/i.test(r.text)) break;
      // Salta header ripetuti e footer istituzionali su cambi pagina
      if (r.yMm < 34 || r.yMm > 276) continue;
      if (/\bSIGLA\b/i.test(r.text) && /DESCRIZIONE\s+VOCE/i.test(r.text)) continue;

      const siglaParts: string[] = [];
      const descParts: string[] = [];
      const qtaParts: string[] = [];
      const unitParts: string[] = [];
      const totParts: string[] = [];

      // Coordinate generate in pdfNotaDiDebito.ts (margin=14mm):
      // SIGLA: [16.5..34] | DESC: [35.5..111.5] | Q.TA right: 141 | UNIT right: 167 | TOT right: 193.5
      for (const it of r.items) {
        if (it.xMm < 34.5) siglaParts.push(it.text);
        else if (it.xMm < 113) descParts.push(it.text);
        else if (it.xMm < 146) qtaParts.push(it.text);
        else if (it.xMm < 171) unitParts.push(it.text);
        else totParts.push(it.text);
      }

      const hasUnitOrTot = unitParts.length > 0 || totParts.length > 0;
      if (hasUnitOrTot && (siglaParts.length > 0 || descParts.length > 0)) {
        rowBuckets.push({
          sigla: siglaParts,
          descrizione: descParts,
          qta: qtaParts,
          unit: unitParts,
          tot: totParts
        });
      } else if (rowBuckets.length > 0) {
        const last = rowBuckets[rowBuckets.length - 1];
        last.sigla.push(...siglaParts);
        last.descrizione.push(...descParts);
        last.qta.push(...qtaParts);
      }
    }

    rowBuckets.forEach((b, idx) => {
      const sigla = joinWithSmartSpaces(b.sigla) || 'VOCE';
      const descrizione = joinWithSmartSpaces(b.descrizione);
      const qtaRaw = joinWithSmartSpaces(b.qta);
      const qtaMatch = qtaRaw.match(/^([0-9.,]+)\s*(.*)$/);
      const quantita = qtaMatch ? parseNumeroEuro(qtaMatch[1]) ?? 1 : 1;
      const unitaMisura = qtaMatch ? qtaMatch[2].trim() : '';
      const prezzoUnitario = parseNumeroEuro(joinWithSmartSpaces(b.unit)) ?? 0;
      const totaleRiga =
        parseNumeroEuro(joinWithSmartSpaces(b.tot)) ?? Number((quantita * prezzoUnitario).toFixed(2));
      if (!descrizione && totaleRiga <= 0) return;
      vociDettaglio.push({
        id: `voce-rec-${Date.now()}-${idx}`,
        siglaBreve: sigla,
        sigla,
        descrizioneVoce: descrizione || sigla,
        descrizione: descrizione || sigla,
        quantita,
        unitaMisura,
        unita: unitaMisura,
        prezzoUnitario,
        subtotale: totaleRiga,
        totaleRiga,
        editabile: true,
        completamenteEditabile: true
      });
    });
  } else {
    // Modalità causale singola
    const singleHeaderIdx = allRows.findIndex((r) => /DESCRIZIONE\s+PRESTAZIONE\s*\/\s*CAUSALE/i.test(r.text));
    if (singleHeaderIdx >= 0) {
      const cLines: string[] = [];
      for (let i = singleHeaderIdx + 1; i < allRows.length; i++) {
        const r = allRows[i];
        if (
          /Riferimento\s+scheda\s+operativa/i.test(r.text) ||
          /Servizio\s+reso\s+conformemente/i.test(r.text) ||
          /Operatore\s+di\s+emissione/i.test(r.text) ||
          /Imponibile\s*\/\s*Subtotale\s*Lordo/i.test(r.text) ||
          /TOTALE\s+DOVUTO\s+A\s+SALDO/i.test(r.text)
        ) {
          if (/Riferimento\s+scheda\s+operativa/i.test(r.text) && !codiceServizioRiferimento) {
            codiceServizioRiferimento = r.text.replace(/^.*intervento:\s*/i, '').trim();
          }
          break;
        }
        const leftText = r.items
          .filter((it) => it.xMm < 152)
          .map((it) => it.text.trim())
          .filter(Boolean)
          .join(' ');
        if (leftText) cLines.push(leftText);
      }
      if (!causale && cLines.length > 0) {
        causale = joinWithSmartSpaces(cLines);
      }
    }
  }

  // 6. Subtotale, sconto, totale
  let imponibileLordo: number | undefined;
  let scontoImportoCalcolato: number | undefined;
  let scontoDescrizione: string | undefined;
  let importoTotale = 0;

  const impRow = allRows.find((r) => /Imponibile\s*\/\s*Subtotale\s*Lordo/i.test(r.text));
  if (impRow) {
    const m = impRow.text.match(/EUR\s*([0-9.,]+)/i);
    const val = parseNumeroEuro(m?.[1]);
    if (val !== null) imponibileLordo = val;
  }

  const scontoRow = allRows.find((r) => /-\s*EUR\s*[0-9.,]+/i.test(r.text));
  if (scontoRow) {
    const m = scontoRow.text.match(/-\s*EUR\s*([0-9.,]+)/i);
    const val = parseNumeroEuro(m?.[1]);
    if (val !== null && val > 0) {
      scontoImportoCalcolato = val;
      const descLeft = scontoRow.text.replace(/-\s*EUR\s*[0-9.,]+/i, '').trim();
      scontoDescrizione = descLeft || 'Scontistica applicata';
    }
  }

  const totRow = allRows.find((r) => /TOTALE\s+DOVUTO\s+A\s+SALDO/i.test(r.text));
  if (totRow) {
    const m = totRow.text.match(/EUR\s*([0-9.,]+)/i);
    const val = parseNumeroEuro(m?.[1]);
    if (val !== null) importoTotale = val;
  }

  if (importoTotale <= 0 && vociDettaglio.length > 0) {
    const sumVoci = vociDettaglio.reduce((acc, v) => acc + (Number(v.totaleRiga) || 0), 0);
    imponibileLordo = imponibileLordo ?? Number(sumVoci.toFixed(2));
    importoTotale = Number(Math.max(0, imponibileLordo - (scontoImportoCalcolato || 0)).toFixed(2));
  } else if (imponibileLordo === undefined && importoTotale > 0) {
    imponibileLordo = Number((importoTotale + (scontoImportoCalcolato || 0)).toFixed(2));
  }

  // 7. Coordinate e modalità di pagamento
  let ibanAccredito: string | undefined;
  let ccPostaleAccredito: string | undefined;
  let contoAccredito: string | undefined;
  const metodoLower = `${metodoHeader} ${fullText}`.toLowerCase();

  const payHeaderIdx = allRows.findIndex((r) => /MODALITA\s+E\s+COORDINATE\s+DI\s+PAGAMENTO/i.test(r.text));
  const payText =
    payHeaderIdx >= 0
      ? allRows
          .slice(payHeaderIdx, payHeaderIdx + 12)
          .filter((r) => !/REGIME\s+FISCALE/i.test(r.text))
          .map((r) => r.text)
          .join('\n')
      : fullText;

  const ibanMatch = payText.match(/IBAN:\s*([A-Z]{2}[0-9A-Z]{13,30})/i);
  if (ibanMatch) ibanAccredito = ibanMatch[1].toUpperCase();
  const ccMatch = payText.match(/C\/c\s*Postale:\s*([0-9]{4,20})/i);
  if (ccMatch) ccPostaleAccredito = ccMatch[1].trim();

  if (ccPostaleAccredito || /poste\s+italiane|bollettino/i.test(metodoHeader || payText)) {
    contoAccredito = 'Poste Italiane';
  } else if (/credit\s+agricole/i.test(metodoHeader || payText)) {
    contoAccredito = 'Credit Agricole';
  }

  const metodoPagamentoFinal =
    metodoHeader ||
    (contoAccredito === 'Poste Italiane'
      ? `Bonifico Bancario / Postale - POSTE ITALIANE`
      : contoAccredito === 'Credit Agricole'
        ? 'Bonifico Bancario - Credit Agricole'
        : 'Da verificare');

  const metodiPagamentoSelezionati: MetodoPagamentoSelezionatoNota[] = [];
  if (contoAccredito === 'Poste Italiane') {
    metodiPagamentoSelezionati.push({
      id: /bollettino/i.test(metodoPagamentoFinal) ? 'poste_bollettino' : 'poste_bonifico',
      etichetta: metodoPagamentoFinal,
      tipo: 'posta',
      iban: ibanAccredito,
      ccPostale: ccPostaleAccredito
    });
  } else if (contoAccredito === 'Credit Agricole') {
    metodiPagamentoSelezionati.push({
      id: /riba/i.test(metodoPagamentoFinal) ? 'credit_agricole_riba' : 'credit_agricole_bonifico',
      etichetta: metodoPagamentoFinal,
      tipo: 'banca',
      iban: ibanAccredito
    });
  }

  // 8. Operatore / Tesoriere di emissione
  let operatoreEmissione = '';
  const opMatchSingle = fullText.match(/Operatore\s+di\s+emissione:\s*([^\n]+)/i);
  if (opMatchSingle) {
    operatoreEmissione = opMatchSingle[1].trim();
  } else {
    const firmaIdx = allRows.findIndex((r) => /A\s+CURA\s+E\s+FIRMA\s+DEL\s+TESORIERE/i.test(r.text));
    if (firmaIdx >= 0 && allRows[firmaIdx + 1]) {
      const candidate = allRows[firmaIdx + 1].text.trim();
      if (candidate && !/Emesso\s+il|Tesoriere\s*-/i.test(candidate)) {
        operatoreEmissione = candidate;
      }
    }
  }

  // 9. Avvisi sui campi eventualmente mancanti
  if (!numeroProgressivo) avvisi.push('Numero documento non rilevato automaticamente: verificalo prima di salvare.');
  if (!dataEmissione) avvisi.push('Data di emissione non rilevata: è stata impostata quella odierna.');
  if (!debitoreIntestatario) avvisi.push('Nome debitore/ente non rilevato automaticamente.');
  if (importoTotale <= 0) avvisi.push('Importo totale non rilevato automaticamente.');
  if (!scadenzaPagamento) avvisi.push('Data scadenza non rilevata: verificala nel modulo.');
  if (!metodoHeader && !ibanAccredito && !ccPostaleAccredito && !metodoLower.includes('contant') && !metodoLower.includes('assegno')) {
    avvisi.push('Modalità di pagamento non rilevata: selezionala prima di salvare.');
  }

  const campiEstratti = [
    numeroProgressivo,
    dataEmissione,
    scadenzaPagamento,
    debitoreIntestatario,
    partitaIvaCodiceFiscale,
    indirizzoDebitore,
    causale,
    importoTotale > 0 ? 'ok' : '',
    vociDettaglio.length > 0 ? 'ok' : '',
    ibanAccredito || ccPostaleAccredito || metodoHeader
  ].filter(Boolean).length;

  const nota: NotaDiDebito = {
    id: `nd-rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    numeroProgressivo: numeroProgressivo || `ND-${formatISODateItaly().slice(0, 4)}/REC`,
    dataEmissione: dataEmissione || formatISODateItaly(),
    debitoreIntestatario: debitoreIntestatario || 'Debitore da verificare',
    partitaIvaCodiceFiscale: partitaIvaCodiceFiscale || '',
    indirizzoDebitore: indirizzoDebitore || '',
    ...(telefonoDebitore ? { telefonoDebitore } : {}),
    ...(emailNonDisponibile
      ? { emailNonDisponibile: true }
      : emailDestinatario
        ? { emailDestinatario }
        : {}),
    ...(pecNonDisponibile
      ? { pecNonDisponibile: true }
      : pecDestinatario
        ? { pecDestinatario }
        : {}),
    causale: causale || 'Prestazione da nota di debito ripristinata',
    ...(codiceServizioRiferimento ? { codiceServizioRiferimento } : {}),
    ...(kmPercorsiServizio !== undefined ? { kmPercorsiServizio } : {}),
    ...(oreImpiegoServizio !== undefined ? { oreImpiegoServizio } : {}),
    ...(proprietarioImmobile ? { proprietarioImmobile } : {}),
    ...(vociDettaglio.length > 0 ? { vociDettaglio } : {}),
    ...(imponibileLordo !== undefined ? { imponibileLordo } : {}),
    ...(scontoImportoCalcolato && scontoImportoCalcolato > 0
      ? {
          scontoTipo: 'fisso' as const,
          scontoValore: scontoImportoCalcolato,
          scontoImportoCalcolato,
          scontoDescrizione: scontoDescrizione || 'Scontistica applicata'
        }
      : {}),
    importoTotale,
    scadenzaPagamento: scadenzaPagamento || dataEmissione || formatISODateItaly(),
    metodoPagamento: metodoPagamentoFinal,
    ...(metodiPagamentoSelezionati.length > 0 ? { metodiPagamentoSelezionati } : {}),
    ...(contoAccredito ? { contoAccredito } : {}),
    ...(ibanAccredito ? { ibanAccredito } : {}),
    ...(ccPostaleAccredito ? { ccPostaleAccredito } : {}),
    stato: 'Emessa',
    operatoreEmissione: operatoreEmissione || operatoreFallback || 'Amministrazione',
    note: `Ripristinata da PDF originale: ${file.name}`
  };

  return {
    nota,
    avvisi,
    campiEstratti,
    nomeFile: file.name
  };
}

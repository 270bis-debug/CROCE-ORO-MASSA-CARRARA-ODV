import { jsPDF } from 'jspdf';
import { NotaDiDebito } from '../types/adminTypes';
import {
  disegnaHeaderIstituzionale,
  disegnaFooterIstituzionale,
  sanitizeWinAnsi
} from './pdfInstitutionalLayout';
import { getDatiCartaIntestata } from './cartaIntestataStore';
import { formatISODateItaly } from './italianTime';
import { DatiTesorierePDF, disegnaBoxFirmaTesoriere } from './pdfRicevutaTesseramento';

/**
 * Genera il documento PDF ufficiale per la Nota di Debito con carta intestata istituzionale
 * Croce Oro Massa Carrara OdV, senza caratteri sovrapposti e con supporto completo a voci dettagliate,
 * servizio collegato, proprietario immobile (Assistenza Atto Esecutivo) e scontistiche.
 */
export function generaNotaDiDebitoPDF(nota: NotaDiDebito, tesoriere?: DatiTesorierePDF): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const safeBottomY = pageHeight - 20;
  const info = getDatiCartaIntestata();

  const renderHeader = () => {
    disegnaHeaderIstituzionale(doc, {
      titoloDocumento: 'AMMINISTRAZIONE - NOTA DI DEBITO UFFICIALE FUORI CAMPO IVA',
      badge: {
        riga1Tag: 'NOTA DI DEBITO',
        riga2Valore: sanitizeWinAnsi(nota.numeroProgressivo || 'ND-2026/001'),
        riga3Sotto: sanitizeWinAnsi(`Emessa il ${nota.dataEmissione || formatISODateItaly()}`)
      },
      pageWidth,
      margin
    });
  };

  renderHeader();
  let currentY = 36;

  const ensureSpace = (neededH: number) => {
    if (currentY + neededH > safeBottomY) {
      doc.addPage();
      renderHeader();
      currentY = 36;
    }
  };

  // 2. Griglia a due riquadri: Mittente (Associazione) a sinistra, Destinatario (Debitore) a destra
  const colW = (contentWidth - 6) / 2;
  const boxInnerW = colW - 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  const denomLines = doc.splitTextToSize(
    sanitizeWinAnsi(info.denominazione || 'CROCE ORO MASSA CARRARA OdV').toUpperCase(),
    boxInnerW
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.0);
  const sedeLegLines = doc.splitTextToSize(sanitizeWinAnsi(`Sede Legale: ${info.sedeLegale}`), boxInnerW);
  const sedeOpLines = doc.splitTextToSize(sanitizeWinAnsi(`Sede Operativa: ${info.sedeMassa}`), boxInnerW);
  const mittEmailLines = doc.splitTextToSize(sanitizeWinAnsi(`Email: ${info.email}`), boxInnerW);
  const mittPecLines = doc.splitTextToSize(sanitizeWinAnsi(`PEC: ${info.pec}`), boxInnerW);
  const mittenteH =
    11.5 +
    denomLines.length * 4.0 +
    1.2 +
    sedeLegLines.length * 3.5 +
    0.8 +
    sedeOpLines.length * 3.5 +
    0.8 +
    4.2 +
    4.2 +
    mittEmailLines.length * 3.6 +
    0.8 +
    mittPecLines.length * 3.6 +
    4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.0);
  const debNomeLines = doc.splitTextToSize(sanitizeWinAnsi(nota.debitoreIntestatario || 'Ente / Azienda'), boxInnerW);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const debIndLines = doc.splitTextToSize(sanitizeWinAnsi(`Indirizzo Sede: ${nota.indirizzoDebitore || 'N.D.'}`), boxInnerW);
  const debCfLines = doc.splitTextToSize(sanitizeWinAnsi(`P.IVA / Cod. Fiscale: ${nota.partitaIvaCodiceFiscale || 'N.D.'}`), boxInnerW);
  const debTelLines = doc.splitTextToSize(sanitizeWinAnsi(`Telefono: ${nota.telefonoDebitore?.trim() || 'N.D.'}`), boxInnerW);
  const emailLabel = nota.emailNonDisponibile
    ? "Email: Non disponibile (dichiarato non in possesso all'emissione)"
    : nota.emailDestinatario
      ? `Email: ${nota.emailDestinatario}`
      : '';
  const pecLabel = nota.pecNonDisponibile
    ? "PEC: Non disponibile (dichiarato non in possesso all'emissione)"
    : nota.pecDestinatario
      ? `PEC: ${nota.pecDestinatario}`
      : '';
  doc.setFont('helvetica', nota.emailNonDisponibile ? 'italic' : 'normal');
  doc.setFontSize(7.2);
  const debEmailLines = emailLabel ? doc.splitTextToSize(sanitizeWinAnsi(emailLabel), boxInnerW) : [];
  doc.setFont('helvetica', nota.pecNonDisponibile ? 'italic' : 'normal');
  doc.setFontSize(7.2);
  const debPecLines = pecLabel ? doc.splitTextToSize(sanitizeWinAnsi(pecLabel), boxInnerW) : [];
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  const debRifLines = nota.codiceServizioRiferimento
    ? doc.splitTextToSize(sanitizeWinAnsi(`Rif. Servizio / Codice: ${nota.codiceServizioRiferimento}`), boxInnerW)
    : [];
  const propImm = nota.datiProprietarioImmobile || nota.proprietarioImmobile;
  const hasPropImm = Boolean(propImm && (propImm.nomeCognome || propImm.codiceFiscale || propImm.indirizzoResidenza));
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  const propImmLines = hasPropImm
    ? doc.splitTextToSize(
        sanitizeWinAnsi(
          `Proprietario Immobile: ${propImm?.nomeCognome || '-'} | CF / P.IVA: ${propImm?.codiceFiscale || '-'} | Res.: ${propImm?.indirizzoResidenza || '-'}`
        ),
        boxInnerW
      )
    : [];

  const destH =
    11.5 +
    debNomeLines.length * 4.2 +
    1.5 +
    debIndLines.length * 3.6 +
    1.0 +
    debCfLines.length * 3.6 +
    1.0 +
    debTelLines.length * 3.6 +
    1.0 +
    (debEmailLines.length > 0 ? debEmailLines.length * 3.5 + 1.0 : 0) +
    (debPecLines.length > 0 ? debPecLines.length * 3.5 + 1.0 : 0) +
    (debRifLines.length > 0 ? debRifLines.length * 3.6 + 1.0 : 0) +
    (propImmLines.length > 0 ? propImmLines.length * 3.4 + 1.5 : 0) +
    5;

  const topBoxH = Math.max(46, mittenteH, destH);

  // Box Mittente
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, currentY, colW, topBoxH, 2, 2, 'FD');

  let yM = currentY + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(29, 26, 96);
  doc.text('EMITTENTE / CREDITORE', margin + 4, yM);
  yM += 5.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(denomLines, margin + 4, yM);
  yM += denomLines.length * 4.0 + 1.2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.0);
  doc.setTextColor(71, 85, 105);
  doc.text(sedeLegLines, margin + 4, yM);
  yM += sedeLegLines.length * 3.5 + 0.8;
  doc.text(sedeOpLines, margin + 4, yM);
  yM += sedeOpLines.length * 3.5 + 0.8;
  doc.text(sanitizeWinAnsi(`Codice Fiscale / Partita IVA: ${info.codiceFiscale}`), margin + 4, yM, { maxWidth: boxInnerW });
  yM += 4.2;
  doc.text(sanitizeWinAnsi(`Telefono: ${info.centraleTel}`), margin + 4, yM, { maxWidth: boxInnerW });
  yM += 4.2;
  doc.text(mittEmailLines, margin + 4, yM);
  yM += mittEmailLines.length * 3.6 + 0.8;
  doc.text(mittPecLines, margin + 4, yM);

  // Box Destinatario (Debitore / Ente Intestatario)
  const colRightX = margin + colW + 6;
  doc.setFillColor(254, 252, 232);
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.4);
  doc.roundedRect(colRightX, currentY, colW, topBoxH, 2, 2, 'FD');

  let yD = currentY + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(180, 83, 9);
  doc.text('SPETT.LE DEBITORE / ENTE INTESTATARIO', colRightX + 4, yD);
  yD += 5.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.0);
  doc.setTextColor(15, 23, 42);
  doc.text(debNomeLines, colRightX + 4, yD);
  yD += debNomeLines.length * 4.2 + 1.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  doc.text(debIndLines, colRightX + 4, yD);
  yD += debIndLines.length * 3.6 + 1.0;

  doc.text(debCfLines, colRightX + 4, yD);
  yD += debCfLines.length * 3.6 + 1.0;

  doc.text(debTelLines, colRightX + 4, yD);
  yD += debTelLines.length * 3.6 + 1.0;

  if (debEmailLines.length > 0) {
    doc.setFont('helvetica', nota.emailNonDisponibile ? 'italic' : 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(nota.emailNonDisponibile ? 146 : 51, nota.emailNonDisponibile ? 64 : 65, nota.emailNonDisponibile ? 14 : 85);
    doc.text(debEmailLines, colRightX + 4, yD);
    yD += debEmailLines.length * 3.5 + 1.0;
  }

  if (debPecLines.length > 0) {
    doc.setFont('helvetica', nota.pecNonDisponibile ? 'italic' : 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(nota.pecNonDisponibile ? 146 : 51, nota.pecNonDisponibile ? 64 : 65, nota.pecNonDisponibile ? 14 : 85);
    doc.text(debPecLines, colRightX + 4, yD);
    yD += debPecLines.length * 3.5 + 1.0;
  }

  if (debRifLines.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    doc.text(debRifLines, colRightX + 4, yD);
    yD += debRifLines.length * 3.6 + 1.0;
  }

  if (propImmLines.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(146, 64, 14);
    doc.text(propImmLines, colRightX + 4, yD);
  }

  currentY += topBoxH + 5;

  // 3. Barra Dati Protocollo & Pagamento
  const metodiRiepilogoHeader =
    Array.isArray(nota.metodiPagamentoSelezionati) && nota.metodiPagamentoSelezionati.length > 0
      ? nota.metodiPagamentoSelezionati.map((m) => m.etichetta).filter(Boolean).join(' / ')
      : nota.metodoPagamento || 'Da concordare';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.0);
  const metodoLines = doc.splitTextToSize(sanitizeWinAnsi(metodiRiepilogoHeader), contentWidth - 112);
  doc.setFontSize(8.0);
  const scadenzaLines = doc.splitTextToSize(sanitizeWinAnsi(nota.scadenzaPagamento || 'A vista'), 31);
  const haDatiServizioCollegato = Boolean(
    nota.servizioCollegatoId || nota.kmPercorsiServizio !== undefined || nota.oreImpiegoServizio !== undefined
  );
  const kmStr = nota.kmPercorsiServizio !== undefined ? `${nota.kmPercorsiServizio} KM` : '-';
  const oreStr = nota.oreImpiegoServizio !== undefined ? `${nota.oreImpiegoServizio} ore` : '-';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  const rifServizioLines = haDatiServizioCollegato
    ? doc.splitTextToSize(
        sanitizeWinAnsi(
          `Servizio Collegato: ${nota.codiceServizioRiferimento || nota.servizioCollegatoId || 'N/D'}   |   KM Percorsi: ${kmStr}   |   Ore Impiego: ${oreStr}`
        ),
        contentWidth - 8
      )
    : [];
  const topRowLines = Math.max(1, metodoLines.length, scadenzaLines.length);
  const protoBoxH = Math.max(
    15,
    9.5 + topRowLines * 3.6 + (rifServizioLines.length > 0 ? rifServizioLines.length * 3.5 + 2.2 : 1.5)
  );
  ensureSpace(protoBoxH + 6);

  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, currentY, contentWidth, protoBoxH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text('DOCUMENTO', margin + 4, currentY + 5);
  doc.text('DATA EMISSIONE', margin + 38, currentY + 5);
  doc.text('SCADENZA', margin + 74, currentY + 5);
  doc.text('MODALITA DI PAGAMENTO SELEZIONATE', margin + 108, currentY + 5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.0);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizeWinAnsi(nota.numeroProgressivo), margin + 4, currentY + 10.2, { maxWidth: 32 });
  doc.text(sanitizeWinAnsi(nota.dataEmissione), margin + 38, currentY + 10.2, { maxWidth: 34 });
  doc.text(scadenzaLines, margin + 74, currentY + 10.2);
  doc.setFontSize(7.0);
  doc.text(metodoLines, margin + 108, currentY + 10.2);

  if (rifServizioLines.length > 0) {
    const rifY = currentY + 10.2 + topRowLines * 3.6 + 1.4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(109, 40, 217);
    doc.text(rifServizioLines, margin + 4, rifY);
  }

  currentY += protoBoxH + 5;

  // 4. Tabella Dettaglio Prestazione / Voci Addebitate
  const voci = Array.isArray(nota.vociDettaglio) ? nota.vociDettaglio : [];

  if (voci.length > 0) {
    // Causale riepilogativa in testata (imposta font e dimensione ESATTI prima di splitTextToSize)
    if (nota.causale) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      const causaleTopLines = doc.splitTextToSize(sanitizeWinAnsi(`Causale Generale: ${nota.causale}`), contentWidth - 10);
      const cBoxH = causaleTopLines.length * 3.9 + 4.8;
      ensureSpace(cBoxH + 14);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(margin, currentY, contentWidth, cBoxH, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(15, 23, 42);
      doc.text(causaleTopLines, margin + 4, currentY + 4.8);
      currentY += cBoxH + 3.5;
    }

    // Geometria colonne rigorosamente non sovrapposte (contentWidth = 182mm):
    // SIGLA: [2.5..20.0] (17.5mm) | DESCRIZIONE: [21.5..97.5] (76mm) | gutter 3.5mm
    // Q.TA: [101.0..127.0] (26mm, right) | UNIT.: [130.0..153.0] (23mm, right) | TOTALE: [156.0..179.5] (23.5mm, right)
    const colSiglaX = margin + 2.5;
    const colSiglaW = 17.5;
    const colDescX = margin + 21.5;
    const colDescW = 76;
    const colQtaRightX = margin + 127;
    const colQtaW = 26;
    const colUnitRightX = margin + 153;
    const colTotRightX = margin + contentWidth - 2.5;

    const drawVociHeader = () => {
      doc.setFillColor(29, 26, 96);
      doc.rect(margin, currentY, contentWidth, 7.8, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(255, 255, 255);
      doc.text('SIGLA', colSiglaX, currentY + 5.2);
      doc.text('DESCRIZIONE VOCE / DETTAGLIO SIGLA', colDescX, currentY + 5.2);
      doc.text('Q.TA', colQtaRightX, currentY + 5.2, { align: 'right' });
      doc.text('UNIT. (EUR)', colUnitRightX, currentY + 5.2, { align: 'right' });
      doc.text('TOTALE (EUR)', colTotRightX, currentY + 5.2, { align: 'right' });
      currentY += 7.8;
    };

    ensureSpace(16);
    drawVociHeader();

    voci.forEach((v, idx) => {
      const siglaTesto = sanitizeWinAnsi(
        v.siglaBreve || v.sigla || (v.completamenteEditabile || v.editabile ? 'EDIT' : 'VOCE')
      );
      const descBase = v.descrizioneVoce || v.descrizione || '';
      const descrCompleta = sanitizeWinAnsi(
        v.descrizioneSigla ? `${descBase} (${v.descrizioneSigla})` : descBase
      );
      const qtaTesto = sanitizeWinAnsi(
        `${Number(v.quantita || 0).toFixed(2).replace(/\.00$/, '')} ${v.unitaMisura || v.unita || ''}`.trim()
      );

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.1);
      const siglaLines = doc.splitTextToSize(siglaTesto, colSiglaW);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      const descLines = doc.splitTextToSize(descrCompleta, colDescW);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      const qtaLines = doc.splitTextToSize(qtaTesto, colQtaW);

      const maxRowLines = Math.max(1, siglaLines.length, descLines.length, qtaLines.length);
      const rowH = Math.max(8.2, maxRowLines * 3.8 + 3.6);

      if (currentY + rowH > safeBottomY) {
        doc.addPage();
        renderHeader();
        currentY = 36;
        drawVociHeader();
      }

      doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
      doc.setDrawColor(226, 232, 240);
      doc.rect(margin, currentY, contentWidth, rowH, 'FD');

      const textStartY = currentY + 4.8;

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(29, 26, 96);
      doc.text(siglaLines, colSiglaX, textStartY);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(15, 23, 42);
      doc.text(descLines, colDescX, textStartY);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      doc.setTextColor(15, 23, 42);
      doc.text(qtaLines, colQtaRightX, textStartY, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.text(`${Number(v.prezzoUnitario || 0).toFixed(2)}`, colUnitRightX, textStartY, { align: 'right' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.text(`${Number(v.totaleRiga ?? v.subtotale ?? 0).toFixed(2)}`, colTotRightX, textStartY, { align: 'right' });

      currentY += rowH;
    });
  } else {
    // Modalita causale singola con altezza adattiva
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    const causaleLines = doc.splitTextToSize(
      sanitizeWinAnsi(nota.causale || 'Rimborso spese per servizio di trasporto e assistenza sanitaria'),
      contentWidth - 46
    );
    const causaleH = Math.max(30, causaleLines.length * 4.4 + 20);
    ensureSpace(causaleH + 12);

    doc.setFillColor(29, 26, 96);
    doc.rect(margin, currentY, contentWidth, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(255, 255, 255);
    doc.text('DESCRIZIONE PRESTAZIONE / CAUSALE DEL SERVIZIO', margin + 4, currentY + 5.5);
    doc.text('IMPORTO (EUR)', margin + contentWidth - 4, currentY + 5.5, { align: 'right' });
    currentY += 8;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.rect(margin, currentY, contentWidth, causaleH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(15, 23, 42);
    doc.text(causaleLines, margin + 4, currentY + 7);

    let subY = currentY + 7 + causaleLines.length * 4.4 + 2;
    if (nota.codiceServizioRiferimento) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(sanitizeWinAnsi(`Riferimento scheda operativa d'intervento: ${nota.codiceServizioRiferimento}`), margin + 4, subY);
      subY += 4.2;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.0);
    doc.setTextColor(100, 116, 139);
    doc.text('Servizio reso conformemente alle disposizioni associative e convenzioni vigenti.', margin + 4, subY);
    doc.text(sanitizeWinAnsi(`Operatore di emissione: ${nota.operatoreEmissione || 'Amministrazione Centrale'}`), margin + 4, subY + 4.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    const lordoDisplay = nota.imponibileLordo !== undefined ? nota.imponibileLordo : nota.importoTotale;
    doc.text(`EUR ${Number(lordoDisplay || 0).toFixed(2)}`, margin + contentWidth - 4, currentY + 11, { align: 'right' });

    currentY += causaleH;
  }

  // 4b. Subtotale e Scontistica se presente
  const hasSconto = Boolean(nota.scontoImportoCalcolato && nota.scontoImportoCalcolato > 0);
  if (hasSconto || (voci.length > 0 && nota.imponibileLordo !== undefined)) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    const scontoDesc = hasSconto
      ? sanitizeWinAnsi(
          nota.scontoDescrizione ||
            (nota.scontoTipo === 'percentuale' ? `Sconto applicato (${nota.scontoValore || 0}%)` : 'Sconto applicato')
        )
      : '';
    const scontoLines = hasSconto ? doc.splitTextToSize(scontoDesc, contentWidth - 48) : [];
    const scontoBoxH = hasSconto ? Math.max(13, 8.5 + scontoLines.length * 3.8 + 1.5) : 8.5;
    ensureSpace(scontoBoxH + 16);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, currentY, contentWidth, scontoBoxH, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    const imponibile = Number(nota.imponibileLordo ?? nota.importoTotale ?? 0);
    doc.text('Imponibile / Subtotale Lordo:', margin + 6, currentY + 5.2);
    doc.setFont('helvetica', 'bold');
    doc.text(`EUR ${imponibile.toFixed(2)}`, margin + contentWidth - 6, currentY + 5.2, { align: 'right' });

    if (hasSconto) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(185, 28, 28);
      doc.text(scontoLines, margin + 6, currentY + 10.2);
      doc.text(`- EUR ${Number(nota.scontoImportoCalcolato || 0).toFixed(2)}`, margin + contentWidth - 6, currentY + 10.2, {
        align: 'right'
      });
    }
    currentY += scontoBoxH;
  }

  // 5. Totale Dovuto
  ensureSpace(19);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(191, 163, 83);
  doc.setLineWidth(0.6);
  doc.rect(margin, currentY, contentWidth, 14, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(29, 26, 96);
  doc.text('TOTALE DOVUTO A SALDO:', margin + 6, currentY + 9);

  doc.setFontSize(13);
  doc.setTextColor(180, 83, 9);
  doc.text(`EUR ${Number(nota.importoTotale || 0).toFixed(2)}`, margin + contentWidth - 6, currentY + 9.5, {
    align: 'right'
  });

  currentY += 18;

  // 6. Box Metodi e Coordinate di Pagamento Selezionati (stampa ESCLUSIVAMENTE i metodi scelti dall'emittente)
  const intestatarioDefault = (info.intestatarioConti || info.denominazione || 'CROCE ORO MASSA CARRARA ODV').toUpperCase();
  type RigaMetodoPDF = {
    etichetta: string;
    dettaglioCoord?: string;
    richiedeCausale: boolean;
  };

  const righeMetodi: RigaMetodoPDF[] = [];

  if (Array.isArray(nota.metodiPagamentoSelezionati) && nota.metodiPagamentoSelezionati.length > 0) {
    nota.metodiPagamentoSelezionati.forEach((m) => {
      const partiCoord: string[] = [];
      if (m.iban && m.iban.trim()) partiCoord.push(`IBAN: ${m.iban.trim()}`);
      if (m.ccPostale && m.ccPostale.trim()) partiCoord.push(`C/c Postale: ${m.ccPostale.trim()}`);
      if (m.intestatario && m.intestatario.trim() && m.intestatario.trim().toUpperCase() !== intestatarioDefault) {
        partiCoord.push(`Intestatario: ${m.intestatario.trim()}`);
      }
      if (m.dettagli && m.dettagli.trim()) partiCoord.push(m.dettagli.trim());
      const labelLower = `${m.etichetta || ''} ${m.tipo || ''}`.toLowerCase();
      const richiedeCausale = Boolean(
        m.iban ||
          m.ccPostale ||
          labelLower.includes('bonifico') ||
          labelLower.includes('poste') ||
          labelLower.includes('bollettino') ||
          labelLower.includes('riba') ||
          labelLower.includes('banc')
      );
      righeMetodi.push({
        etichetta: m.etichetta || 'Metodo di pagamento',
        dettaglioCoord: partiCoord.length > 0 ? partiCoord.join('  |  ') : undefined,
        richiedeCausale,
      });
    });
  } else {
    // Fallback compatibilita per Note di Debito storiche: mostra SOLO il metodo effettivamente scelto
    const metodoRaw = (nota.metodoPagamento || '').trim();
    const metodoLower = metodoRaw.toLowerCase();
    const isPoste =
      nota.contoAccredito === 'Poste Italiane' ||
      metodoLower.includes('poste') ||
      metodoLower.includes('c/c postale') ||
      metodoLower.includes('bollettino');
    const isCreditAgricole =
      !isPoste &&
      (nota.contoAccredito === 'Credit Agricole' ||
        metodoLower.includes('credit agricole') ||
        metodoLower.includes('agricole') ||
        metodoLower.includes('bonifico') ||
        metodoLower.includes('riba'));

    if (isPoste) {
      const ibanP = nota.ibanAccredito || info.ibanPoste || 'IT40P0760113600001007035676';
      const ccP = nota.ccPostaleAccredito || info.ccPostale || '00001007035676';
      righeMetodi.push({
        etichetta: metodoRaw || 'Conto Postale Poste Italiane',
        dettaglioCoord: `IBAN: ${ibanP}  |  C/c Postale: ${ccP}`,
        richiedeCausale: true,
      });
    } else if (isCreditAgricole) {
      const ibanB = nota.ibanAccredito || info.ibanBanca || 'IT79M0623024500000046980317';
      righeMetodi.push({
        etichetta: metodoRaw || 'Bonifico Bancario - Credit Agricole',
        dettaglioCoord: `IBAN: ${ibanB}`,
        richiedeCausale: true,
      });
    } else if (metodoRaw) {
      const partiCoord: string[] = [];
      if (nota.ibanAccredito) partiCoord.push(`IBAN: ${nota.ibanAccredito}`);
      if (nota.ccPostaleAccredito) partiCoord.push(`C/c Postale: ${nota.ccPostaleAccredito}`);
      righeMetodi.push({
        etichetta: metodoRaw,
        dettaglioCoord: partiCoord.length > 0 ? partiCoord.join('  |  ') : undefined,
        richiedeCausale: Boolean(nota.ibanAccredito || nota.ccPostaleAccredito),
      });
    }
  }

  const mostraCausaleBonifico = righeMetodi.some((r) => r.richiedeCausale);
  const causaleBonificoText = sanitizeWinAnsi(`Causale Pagamento: Saldo ${nota.numeroProgressivo} - ${nota.debitoreIntestatario}`);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.0);
  const causaleBonificoLines = mostraCausaleBonifico ? doc.splitTextToSize(causaleBonificoText, contentWidth - 8) : [];

  // Pre-calcola righe wrappate con lo STESSO font bold usato in stampa
  const blocchiMetodiRender = righeMetodi.map((r, idx) => {
    const prefisso = righeMetodi.length > 1 ? `${idx + 1}) ` : '> ';
    const rigaTitolo = sanitizeWinAnsi(`${prefisso}${r.etichetta}`);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    const titoloLines = doc.splitTextToSize(rigaTitolo, contentWidth - 10);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    const coordLines = r.dettaglioCoord ? doc.splitTextToSize(sanitizeWinAnsi(r.dettaglioCoord), contentWidth - 14) : [];
    return { titoloLines, coordLines };
  });

  const metodiHeight = blocchiMetodiRender.reduce(
    (sum, b) => sum + b.titoloLines.length * 3.6 + (b.coordLines.length > 0 ? b.coordLines.length * 3.4 + 0.6 : 0) + 1.8,
    0
  );
  const boxCoordH = Math.max(
    18,
    13.5 + metodiHeight + (causaleBonificoLines.length > 0 ? causaleBonificoLines.length * 3.6 + 2.5 : 1.5)
  );
  ensureSpace(boxCoordH + 4);

  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(34, 197, 94);
  doc.setLineWidth(0.4);
  doc.roundedRect(margin, currentY, contentWidth, boxCoordH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(21, 128, 61);
  doc.text(
    righeMetodi.length > 1
      ? 'MODALITA E COORDINATE DI PAGAMENTO SELEZIONATE'
      : 'MODALITA E COORDINATE DI PAGAMENTO SELEZIONATA',
    margin + 4,
    currentY + 5.2
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.0);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizeWinAnsi(`Intestatario Ufficiale: ${intestatarioDefault}`), margin + 4, currentY + 10.0);

  let yMet = currentY + 14.8;
  blocchiMetodiRender.forEach((b) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(22, 101, 52);
    doc.text(b.titoloLines, margin + 4, yMet);
    yMet += b.titoloLines.length * 3.6;

    if (b.coordLines.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(29, 26, 96);
      doc.text(b.coordLines, margin + 8, yMet + 0.3);
      yMet += b.coordLines.length * 3.4 + 0.6;
    }
    yMet += 1.8;
  });

  if (causaleBonificoLines.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.0);
    doc.setTextColor(180, 83, 9);
    doc.text(causaleBonificoLines, margin + 4, yMet + 0.6);
  }

  currentY += boxCoordH + 4;

  // 7. Dicitura Regime Fiscale OdV (Esente IVA)
  const fiscaleTxt =
    "Operazione fuori campo IVA ai sensi dell'art. 2 e 4 del D.P.R. 633/1972 e successive modifiche. " +
    'Attivita istituzionale non commerciale resa da Organizzazione di Volontariato (OdV) iscritta al Registro Unico Nazionale del Terzo Settore (RUNTS). ' +
    "Imposta di bollo assolta sull'originale ove previsto ai sensi dell'art. 82, comma 5 del D.Lgs. 117/2017 (Codice del Terzo Settore).";
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  const fiscaleLines = doc.splitTextToSize(sanitizeWinAnsi(fiscaleTxt), contentWidth - 8);
  const boxFiscH = 8 + fiscaleLines.length * 3.1;
  ensureSpace(boxFiscH + 28);

  doc.setFillColor(254, 242, 242);
  doc.setDrawColor(248, 113, 113);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, currentY, contentWidth, boxFiscH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(153, 27, 27);
  doc.text('REGIME FISCALE ED ESENZIONE IVA:', margin + 4, currentY + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(80, 20, 20);
  doc.text(fiscaleLines, margin + 4, currentY + 8.3);

  currentY += boxFiscH + 4;

  // 8. Box Firma Ufficiale del Tesoriere (rimossa la firma del Presidente)
  const boxFirmaH = 41;
  ensureSpace(boxFirmaH + 4);
  const boxFirmaW = 92;
  const boxFirmaX = margin + contentWidth - boxFirmaW;

  disegnaBoxFirmaTesoriere(doc, {
    x: boxFirmaX,
    y: currentY,
    width: boxFirmaW,
    height: boxFirmaH,
    tesoriere,
    denominazioneEnte: info.denominazione || 'Croce Oro Massa Carrara OdV',
    dataDocumento: nota.dataEmissione || formatISODateItaly()
  });

  // 9. Footer Istituzionale su tutte le pagine
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    disegnaFooterIstituzionale(doc, {
      dicituraArchiviazione: `Nota di Debito ${sanitizeWinAnsi(nota.numeroProgressivo)} - Archivio Fiscale & Contabile Ufficiale - Pagina ${p} di ${totalPages}`,
      pageWidth,
      pageHeight,
      margin
    });
  }

  return doc;
}

/**
 * Scarica il file PDF della Nota di Debito senza usare popup esterni bloccati.
 */
export function scaricaNotaDiDebitoPDF(nota: NotaDiDebito, tesoriere?: DatiTesorierePDF): void {
  const doc = generaNotaDiDebitoPDF(nota, tesoriere);
  const nomeFile = `Nota_Di_Debito_${(nota.numeroProgressivo || 'ND-2026').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  doc.save(nomeFile);
}

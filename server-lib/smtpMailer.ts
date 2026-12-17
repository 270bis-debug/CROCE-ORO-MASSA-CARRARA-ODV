// Shared Serverless SMTP Mailer for Croce Oro Massa Carrara (Vercel + Cloud Run)
// Reads SMTP credentials strictly from process.env (zero hardcoded passwords)
import nodemailer from 'nodemailer';

const MITTENTE_UFFICIALE = 'CROCE ORO MASSA CARRARA OdV - Sistemi Automatizzati';
const DEFAULT_FROM_ADDR = 'sistemiautomatizzati@croceoro.org';
const DEFAULT_SMTP_HOST = 'mail.tophost.it';
const CCN_OBBLIGATORIO_CONTABILITA = 'noemiricci@virgilio.it';
const ITALY_TIMEZONE = 'Europe/Rome';

const CF_MESI_MAP: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, H: 6,
  L: 7, M: 8, P: 9, R: 10, S: 11, T: 12,
};

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHeaderValue(value: unknown, maxLen = 180): string {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function isValidEmail(email: unknown): email is string {
  return (
    typeof email === 'string' &&
    /^[^\s@<>(),;:"\\[\]\r\n]+@[^\s@<>(),;:"\\[\]\r\n]+\.[^\s@<>(),;:"\\[\]\r\n]{2,}$/.test(
      email.trim()
    )
  );
}

function normalizeEmailList(input: unknown, maxItems = 80): string[] {
  const rawList: string[] = Array.isArray(input)
    ? input.flatMap((v) => {
        if (typeof v === 'string') return [v];
        if (v && typeof v === 'object') {
          return [
            String((v as any).email || ''),
            String((v as any).emailNotifiche || ''),
            String((v as any).indirizzo || ''),
          ];
        }
        return [];
      })
    : typeof input === 'string'
      ? input.split(/[,;\n\r]+/)
      : [];

  const valid = new Set<string>();
  for (const item of rawList) {
    const clean = String(item || '')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .toLowerCase()
      .slice(0, 254);
    if (clean && isValidEmail(clean)) {
      valid.add(clean);
      if (valid.size >= maxItems) break;
    }
  }
  return Array.from(valid);
}

function parseEmailListSafe(input: unknown): { validi: string[]; invalidi: string[] } {
  const rawList: string[] = Array.isArray(input)
    ? input.map((v) => String(v ?? ''))
    : typeof input === 'string'
      ? input.split(/[,;\n\r]+/)
      : [];
  const validiSet = new Set<string>();
  const invalidi: string[] = [];
  for (const item of rawList) {
    const clean = String(item || '')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .toLowerCase()
      .slice(0, 254);
    if (!clean) continue;
    if (isValidEmail(clean)) validiSet.add(clean);
    else invalidi.push(clean);
  }
  return { validi: Array.from(validiSet).slice(0, 20), invalidi };
}

function collectRecipients(body: any, fallbackEmails: string[] = []): string[] {
  const found = new Set<string>();
  const tryAdd = (v: unknown) => {
    if (isValidEmail(v)) found.add(v.trim().toLowerCase());
  };

  if (body && typeof body === 'object') {
    tryAdd(body.email);
    tryAdd(body.destinatario);
    tryAdd(body.to);
    tryAdd(body.emailDestinatario);
    tryAdd(body.destinatarioEmail);
    tryAdd(body.destinatarioPec);
    tryAdd(body.emailVolontario);
    tryAdd(body.emailTesoreria);
    tryAdd(body.emailPresidente);
    tryAdd(body.emailAmministratore);

    // Note: intentionally NOT blindly iterating body.volontari (which may contain the whole roster)
    const arrays = [
      body.destinatari,
      body.emails,
      body.toList,
      body.destinatariEmail,
      body.destinatariEmails,
      body.destinatariExtra,
      body.destinatariEmailAggiuntivi,
      body.destinatariLista,
    ];
    for (const arr of arrays) {
      if (!Array.isArray(arr)) continue;
      for (const item of arr) {
        if (typeof item === 'string') {
          tryAdd(item);
        } else if (item && typeof item === 'object') {
          tryAdd((item as any).email);
          tryAdd((item as any).emailNotifiche);
          tryAdd((item as any).indirizzo);
        }
      }
    }
  }

  if (found.size === 0) {
    for (const fb of fallbackEmails) tryAdd(fb);
  }
  return Array.from(found).slice(0, 80);
}

function getItalianDateInfo(now = new Date()): {
  todayStr: string;
  tomorrowStr: string;
  todayFormatted: string;
  dateTimeFormatted: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: ITALY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const y = Number(get('year'));
  const m = Number(get('month'));
  const d = Number(get('day'));
  const h = Number(get('hour')) % 24;
  const min = Number(get('minute'));

  const todayStr = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const tomorrowUtc = new Date(Date.UTC(y, m - 1, d + 1, 12, 0, 0));
  const tomorrowStr = `${tomorrowUtc.getUTCFullYear()}-${String(tomorrowUtc.getUTCMonth() + 1).padStart(2, '0')}-${String(tomorrowUtc.getUTCDate()).padStart(2, '0')}`;
  const todayFormatted = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
  const dateTimeFormatted = `${todayFormatted} ${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;

  return {
    todayStr,
    tomorrowStr,
    todayFormatted,
    dateTimeFormatted,
    year: y,
    month: m,
    day: d,
    hour: h,
    minute: min,
  };
}

function formatIsoToItalianDate(iso: unknown): string {
  const s = String(iso || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s || 'N/D';
}

function estraiDataNascitaCompleta(
  vol: any,
  currentYear: number
): { day: number; month: number; year?: number; formatted?: string } | null {
  if (!vol || typeof vol !== 'object') return null;
  const raw = String(vol.dataNascita || '').trim();
  if (raw) {
    const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (iso) {
      const y = parseInt(iso[1], 10);
      const m = parseInt(iso[2], 10);
      const d = parseInt(iso[3], 10);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return {
          day: d,
          month: m,
          year: y,
          formatted: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`,
        };
      }
    }
    const itMatch = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
    if (itMatch) {
      const d = parseInt(itMatch[1], 10);
      const m = parseInt(itMatch[2], 10);
      let y = parseInt(itMatch[3], 10);
      if (y < 100) y += y > currentYear % 100 ? 1900 : 2000;
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return {
          day: d,
          month: m,
          year: y,
          formatted: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`,
        };
      }
    }
  }

  const cf = String(vol.codiceFiscale || '').trim().toUpperCase();
  if (/^[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]$/.test(cf)) {
    const yy = parseInt(cf.slice(6, 8), 10);
    const month = CF_MESI_MAP[cf[8]];
    let day = parseInt(cf.slice(9, 11), 10);
    if (day > 40) day -= 40;
    const fullYear = yy <= currentYear % 100 ? 2000 + yy : 1900 + yy;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return {
        day,
        month,
        year: fullYear,
        formatted: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${fullYear}`,
      };
    }
  }
  return null;
}

function normalizzaChiaveNome(nome: string): string {
  return String(nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function stripWrappingQuotes(raw: string): string {
  const s = raw.trim();
  if (s.length >= 2 && ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")))) {
    return s.slice(1, -1).trim();
  }
  return s;
}

function getSmtpConfig(): {
  host: string;
  port: number;
  pass: string;
  candidatePasses: string[];
  from: string;
  candidateUsers: string[];
  error?: string;
} {
  const host = stripWrappingQuotes(process.env.SMTP_HOST || '') || DEFAULT_SMTP_HOST;
  const port = Number(stripWrappingQuotes(process.env.SMTP_PORT || '')) || 587;
  const rawPass = (process.env.SMTP_PASS || '').trim();
  const unquotedPass = stripWrappingQuotes(rawPass);
  const candidatePasses = Array.from(new Set([rawPass, unquotedPass].filter(Boolean)));
  const pass = unquotedPass || rawPass;
  const from =
    stripWrappingQuotes(process.env.SMTP_FROM || '') ||
    `"${MITTENTE_UFFICIALE}" <${DEFAULT_FROM_ADDR}>`;

  const candidateUsers = Array.from(
    new Set(
      [
        stripWrappingQuotes(process.env.SMTP_USER || ''),
        DEFAULT_FROM_ADDR,
        'croceoro.org10175',
        'croceoro.org',
      ].filter(Boolean)
    )
  );

  if (!host || candidatePasses.length === 0 || candidateUsers.length === 0) {
    return {
      host,
      port,
      pass,
      candidatePasses,
      from,
      candidateUsers,
      error:
        'Servizio SMTP non configurato sul server. Imposta SMTP_PASS (e opzionalmente SMTP_HOST, SMTP_PORT, SMTP_USER) nelle variabili d’ambiente.',
    };
  }

  return { host, port, pass, candidatePasses, from, candidateUsers };
}

async function sendMailWithFallback(
  mailOptions: {
    from?: string;
    to: string | string[];
    cc?: string | string[];
    bcc?: string | string[];
    replyTo?: string;
    subject: string;
    text?: string;
    html: string;
    attachments?: Array<{ filename: string; content: Buffer; contentType?: string; contentDisposition?: 'attachment' | 'inline' }>;
  }
): Promise<{ ok: boolean; error?: string }> {
  const cfg = getSmtpConfig();
  if (cfg.error) {
    return { ok: false, error: cfg.error };
  }

  let lastErr: any = null;
  for (const candidateUser of cfg.candidateUsers) {
    for (const candidatePass of cfg.candidatePasses) {
      try {
        const t = nodemailer.createTransport({
          host: cfg.host,
          port: cfg.port,
          secure: cfg.port === 465,
          auth: { user: candidateUser, pass: candidatePass },
          tls: { rejectUnauthorized: false },
          connectionTimeout: 10_000,
          greetingTimeout: 10_000,
          socketTimeout: 15_000,
        });
        await t.sendMail({
          from: mailOptions.from || cfg.from,
          sender: DEFAULT_FROM_ADDR,
          replyTo: mailOptions.replyTo || DEFAULT_FROM_ADDR,
          to: mailOptions.to,
          ...(mailOptions.cc ? { cc: mailOptions.cc } : {}),
          ...(mailOptions.bcc ? { bcc: mailOptions.bcc } : {}),
          subject: sanitizeHeaderValue(mailOptions.subject, 200),
          ...(mailOptions.text ? { text: mailOptions.text } : {}),
          html: mailOptions.html,
          ...(mailOptions.attachments && mailOptions.attachments.length > 0
            ? { attachments: mailOptions.attachments }
            : {}),
        });
        return { ok: true };
      } catch (err: any) {
        lastErr = err;
      }
    }
  }
  return {
    ok: false,
    error: `${lastErr?.message || 'Errore invio SMTP'} [host: ${cfg.host}, porta: ${cfg.port}, utenti: ${cfg.candidateUsers.join(', ')}]`,
  };
}

async function createVerifiedBulkSmtpTransporter(): Promise<{
  transporter: ReturnType<typeof nodemailer.createTransport> | null;
  from: string;
  error?: string;
}> {
  const cfg = getSmtpConfig();
  if (cfg.error) {
    return { transporter: null, from: cfg.from, error: cfg.error };
  }

  const candidatePorts =
    stripWrappingQuotes(process.env.SMTP_PORT || '')
      ? [cfg.port]
      : Array.from(new Set([cfg.port, 465]));

  let lastErr: any = null;
  for (const port of candidatePorts) {
    for (const candidateUser of cfg.candidateUsers) {
      for (const candidatePass of cfg.candidatePasses) {
        const t = nodemailer.createTransport({
          host: cfg.host,
          port,
          secure: port === 465,
          pool: true,
          maxConnections: 1,
          maxMessages: 100,
          auth: { user: candidateUser, pass: candidatePass },
          tls: { rejectUnauthorized: false },
          connectionTimeout: 10_000,
          greetingTimeout: 10_000,
          socketTimeout: 15_000,
        });
        try {
          await t.verify();
          return { transporter: t, from: cfg.from };
        } catch (err: any) {
          lastErr = err;
          try {
            t.close();
          } catch {}
        }
      }
    }
  }

  return {
    transporter: null,
    from: cfg.from,
    error: `${lastErr?.message || 'Errore verifica connessione SMTP'} [host: ${cfg.host}, porte: ${candidatePorts.join('/')}, utenti: ${cfg.candidateUsers.join(', ')}]`,
  };
}

function wrapBrandedEmail(
  title: string,
  badge: string,
  bodyHtml: string,
  headerBg = '#1d1a60',
  footerExtra = ''
): string {
  return `<!DOCTYPE html>
<html lang="it">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:18px;background:#f4f6f9;font-family:Arial,Helvetica,sans-serif;color:#1e293b;">
  <div style="max-width:720px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
    <div style="background:${headerBg};padding:20px 24px;color:#ffffff;border-bottom:4px solid #e7b80b;">
      <div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#fde047;font-weight:bold;">${escapeHtml(badge)}</div>
      <div style="font-size:18px;font-weight:bold;margin-top:5px;line-height:1.3;">${escapeHtml(title)}</div>
    </div>
    <div style="padding:22px 24px;font-size:14px;line-height:1.55;color:#334155;">
      ${bodyHtml}
    </div>
    <div style="background:#f8fafc;padding:12px 22px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;text-align:center;">
      Croce Oro Massa Carrara OdV &bull; Centrale Operativa H24: 0585 625410 &bull; Messaggio inviato da ${DEFAULT_FROM_ADDR}
      ${footerExtra ? `<div style="margin-top:4px;color:#475569;">${footerExtra}</div>` : ''}
    </div>
  </div>
</body>
</html>`;
}

function safeHttpsUrl(raw: unknown, fallback = 'https://www.croceoro.org'): string {
  const s = String(raw || '').trim();
  if (/^https?:\/\//i.test(s)) return s.slice(0, 500);
  return fallback;
}

export function isServerlessEmailPathname(pathname: string): boolean {
  const p = pathname.toLowerCase();
  return (
    p.includes('/notifica-') ||
    p.includes('/invia-email') ||
    p.includes('/invia-sollecito-firma-pin') ||
    p.includes('/promemoria-turni/') ||
    p.includes('/elimina-note-debito-notifica')
  );
}

export async function handleServerlessEmailRoute(
  pathname: string,
  body: any
): Promise<{ status: number; payload: Record<string, any> }> {
  const p = pathname.toLowerCase();

  // Sync-log endpoints are local-storage/Firestore log acknowledgments
  if (p.endsWith('/sync-log')) {
    return { status: 200, payload: { ok: true, success: true, mode: 'cloud-firestore' } };
  }

  const defaultAdminEmail = (process.env.SMTP_ADMIN_EMAIL || 'presidenza@croceoro.org').trim();
  const defaultTreasuryEmail = (process.env.SMTP_TREASURY_EMAIL || 'tesoreria@croceoro.org').trim();
  const nowInfo = getItalianDateInfo();

  // =========================================================================
  // 1. DOCUMENTO CONTABILE (Note di Debito & Ricevute con PDF, CC & CCN)
  // =========================================================================
  if (p.endsWith('/invia-email-documento-contabile')) {
    const tipoNorm = body?.tipoDocumento === 'nota_debito' ? 'nota_debito' : 'ricevuta';
    const etichettaDoc = tipoNorm === 'nota_debito' ? 'Nota di Debito' : 'Ricevuta';
    const emailDestRaw = String(body?.destinatarioEmail || '').replace(/[\r\n]+/g, ' ').trim().toLowerCase();
    const pecDestRaw = String(body?.destinatarioPec || '').replace(/[\r\n]+/g, ' ').trim().toLowerCase();

    if (emailDestRaw && !isValidEmail(emailDestRaw)) {
      return { status: 400, payload: { ok: false, success: false, error: `Indirizzo email destinatario non valido: ${emailDestRaw}` } };
    }
    if (pecDestRaw && !isValidEmail(pecDestRaw)) {
      return { status: 400, payload: { ok: false, success: false, error: `Indirizzo PEC destinatario non valido: ${pecDestRaw}` } };
    }

    const parsedToExtra = parseEmailListSafe(body?.destinatariEmailAggiuntivi);
    const parsedBccExtra = parseEmailListSafe(body?.destinatariCcnAggiuntivi);
    if (parsedToExtra.invalidi.length > 0) {
      return { status: 400, payload: { ok: false, success: false, error: `Indirizzi email aggiuntivi nel campo A: non validi: ${parsedToExtra.invalidi.join(', ')}` } };
    }
    if (parsedBccExtra.invalidi.length > 0) {
      return { status: 400, payload: { ok: false, success: false, error: `Indirizzi email nel campo CCN: non validi: ${parsedBccExtra.invalidi.join(', ')}` } };
    }

    const toList = Array.from(new Set([emailDestRaw, pecDestRaw, ...parsedToExtra.validi].filter((v) => isValidEmail(v))));
    if (toList.length === 0) {
      return { status: 400, payload: { ok: false, success: false, error: 'Nessun indirizzo email o PEC destinatario valido specificato.' } };
    }
    const toSet = new Set(toList);

    const rawTesoriere = String(body?.tesoriereEmail || '').replace(/[\r\n]+/g, ' ').trim().toLowerCase();
    const ccTesoriere = isValidEmail(rawTesoriere) ? rawTesoriere : defaultTreasuryEmail;

    const bccCandidates = Array.from(new Set([CCN_OBBLIGATORIO_CONTABILITA, ...parsedBccExtra.validi]));
    const bccList = bccCandidates.filter((addr) =>
      addr === CCN_OBBLIGATORIO_CONTABILITA ? !toSet.has(addr) : !toSet.has(addr) && addr !== ccTesoriere.toLowerCase()
    );

    const numDoc = String(body?.numeroProgressivo || (tipoNorm === 'nota_debito' ? 'ND-2026' : 'RIC-2026')).trim().slice(0, 60);
    const dataDoc = String(body?.dataEmissione || '').trim().slice(0, 40);
    const nomeDest = String(body?.destinatarioNome || 'Gentile Intestatario').trim().slice(0, 160);
    const nomeTesoriere = String(body?.tesoriereNome || 'Tesoriere').trim().slice(0, 120);
    const importoVal = Number(body?.importoTotale) || 0;
    const causaleDoc = String(body?.causale || '').trim().slice(0, 1000);
    const scadenzaDoc = String(body?.scadenzaPagamento || '').trim().slice(0, 40);
    const metodoDoc = String(body?.metodoPagamento || '').trim().slice(0, 160);
    const tipologiaDoc = String(body?.tipologia || '').trim().slice(0, 120);
    const isReinvio = Boolean(body?.isReinvio);

    const safeFileBase = String(body?.nomeFile || `${tipoNorm === 'nota_debito' ? 'Nota_Di_Debito' : 'Ricevuta'}_${numDoc}.pdf`)
      .trim()
      .slice(0, 120)
      .replace(/[^a-zA-Z0-9._-]/g, '_');
    const filename = safeFileBase.toLowerCase().endsWith('.pdf') ? safeFileBase : `${safeFileBase}.pdf`;

    let pdfBuffer: Buffer | null = null;
    const pdfB64 = typeof body?.pdfBase64 === 'string' ? body.pdfBase64.trim() : '';
    if (pdfB64.length > 50 && pdfB64.length < 14_000_000) {
      try {
        const cleanB64 = (pdfB64.includes('base64,') ? pdfB64.substring(pdfB64.indexOf('base64,') + 7) : pdfB64).replace(/[\r\n\s]/g, '');
        const decoded = Buffer.from(cleanB64, 'base64');
        if (decoded.length > 200 && decoded.slice(0, 4).toString() === '%PDF') {
          pdfBuffer = decoded;
        }
      } catch {}
    }

    const subject = sanitizeHeaderValue(`[${isReinvio ? 'REINVIO ' : ''}${etichettaDoc.toUpperCase()} ${numDoc}] ${nomeDest} - Croce Oro Massa Carrara OdV`);
    const bodyHtml = `
      <p style="margin-top:0;">Gentile <strong>${escapeHtml(nomeDest)}</strong>,</p>
      <p>si trasmette in allegato il documento contabile ufficiale emesso dall'Ufficio Tesoreria:</p>
      <div style="background:#f8fafc;border-left:4px solid #bfa353;padding:12px 16px;border-radius:6px;margin:14px 0;font-size:13px;">
        <p style="margin:4px 0;"><strong>&bull; Documento:</strong> <span style="font-family:monospace;font-weight:bold;color:#1d1a60;">${escapeHtml(etichettaDoc)} ${escapeHtml(numDoc)}</span></p>
        ${dataDoc ? `<p style="margin:4px 0;"><strong>&bull; Data Emissione:</strong> ${escapeHtml(dataDoc)}</p>` : ''}
        ${tipologiaDoc ? `<p style="margin:4px 0;"><strong>&bull; Tipologia:</strong> ${escapeHtml(tipologiaDoc)}</p>` : ''}
        <p style="margin:4px 0;"><strong>&bull; Importo:</strong> <strong style="color:#15803d;">&euro; ${importoVal.toFixed(2)}</strong></p>
        ${metodoDoc ? `<p style="margin:4px 0;"><strong>&bull; Modalit&agrave; Pagamento:</strong> ${escapeHtml(metodoDoc)}</p>` : ''}
        ${scadenzaDoc ? `<p style="margin:4px 0;"><strong>&bull; Scadenza:</strong> ${escapeHtml(scadenzaDoc)}</p>` : ''}
        ${causaleDoc ? `<p style="margin:4px 0;"><strong>&bull; Causale:</strong> ${escapeHtml(causaleDoc)}</p>` : ''}
        <p style="margin:4px 0;"><strong>&bull; Firmato dal Tesoriere:</strong> ${escapeHtml(nomeTesoriere)}</p>
      </div>
      <p style="font-size:13px;color:#475569;">In allegato il file PDF originale (<strong>${escapeHtml(filename)}</strong>). In copia conoscenza (CC): <strong>${escapeHtml(ccTesoriere)}</strong>.</p>
    `;
    const html = wrapBrandedEmail(`${etichettaDoc} ${numDoc}`, 'TESORERIA & CONTABILITÀ', bodyHtml);
    const text =
      `Gentile ${nomeDest},\n\n` +
      `Si trasmette in allegato il documento ufficiale (${etichettaDoc} n. ${numDoc}) per l'importo di € ${importoVal.toFixed(2)}.\n` +
      (causaleDoc ? `Causale: ${causaleDoc}\n` : '') +
      `In copia conoscenza (CC): ${ccTesoriere}.\n\nCordiali saluti,\nUfficio Tesoreria — Croce Oro Massa Carrara OdV`;

    const resSend = await sendMailWithFallback({
      to: toList.join(', '),
      cc: ccTesoriere && !toSet.has(ccTesoriere.toLowerCase()) ? ccTesoriere : undefined,
      bcc: bccList.length > 0 ? bccList.join(', ') : undefined,
      replyTo: ccTesoriere,
      subject,
      text,
      html,
      attachments: pdfBuffer ? [{ filename, content: pdfBuffer, contentType: 'application/pdf' }] : undefined,
    });

    return {
      status: 200,
      payload: {
        ok: true,
        success: true,
        destinatario: toList[0],
        toList,
        destinatariEmailAggiuntivi: parsedToExtra.validi,
        ccTesoriere,
        bccList,
        mittente: DEFAULT_FROM_ADDR,
        tesoriereNome: nomeTesoriere,
        speditoViaSmtp: resSend.ok,
        erroreSmtp: resSend.ok ? '' : resSend.error || 'Errore invio SMTP',
        filename,
        dimensioneAllegatoBytes: pdfBuffer ? pdfBuffer.length : 0,
      },
    };
  }

  // =========================================================================
  // 2. SCADENZE FLOTTA MEZZI (Assicurazione, Bollo, Revisione, Tagliando, Collaudo)
  // =========================================================================
  if (p.endsWith('/notifica-scadenze-mezzi')) {
    const rawAlerts: any[] = Array.isArray(body?.alerts) && body.alerts.length > 0
      ? body.alerts
      : Array.isArray(body?.scadenze) && body.scadenze.length > 0
        ? body.scadenze
        : body?.alert
          ? [body.alert]
          : body?.scadenza
            ? [body.scadenza]
            : [];

    if (rawAlerts.length === 0) {
      return { status: 400, payload: { ok: false, success: false, error: 'Nessuna scadenza mezzo fornita per la notifica.' } };
    }

    const force = Boolean(body?.force);
    const sogliaGiorni = Number(body?.sogliaGiorni) || 30;
    const sogliaUrgenza = Number(body?.sogliaUrgenza) || 15;
    const cloudLog: Record<string, string> =
      body?.cloudLog && typeof body.cloudLog === 'object' ? { ...body.cloudLog } : {};

    const scadenzeFiltrate = rawAlerts.slice(0, 60).filter((a: any) => {
      if (!a || typeof a !== 'object') return false;
      const giorni = Number(a.giorniRimanenti);
      const isScaduta = a.scaduta === true || (!Number.isNaN(giorni) && giorni <= 0);
      const isInScadenza = !Number.isNaN(giorni) && giorni <= sogliaGiorni;
      if (!isScaduta && !isInScadenza && !force) return false;
      if (!force && a.id) {
        const cloudKey = `${a.id}_${String(a.dataScadenza || '')}_${nowInfo.todayStr}`;
        if (cloudLog[cloudKey]) return false;
      }
      return true;
    });

    if (scadenzeFiltrate.length === 0) {
      return {
        status: 200,
        payload: {
          ok: true,
          success: true,
          count: 0,
          inviate: 0,
          speditoViaSmtp: false,
          message: 'Nessuna nuova scadenza mezzo da notificare o già notificata oggi.',
          promemoriaScadenzeMezziInviate: cloudLog,
        },
      };
    }

    const nowIso = new Date().toISOString();
    for (const a of scadenzeFiltrate) {
      if (a.id) {
        cloudLog[`${a.id}_${String(a.dataScadenza || '')}_${nowInfo.todayStr}`] = nowIso;
      }
    }

    const causale = String(body?.causale || 'Rilevazione scadenze flotta mezzi (Assicurazione / Tagliando / Bollo / Revisione)').slice(0, 300);
    const operatore = String(body?.operatore || 'Centrale Operativa / Ufficio Mezzi').slice(0, 120);
    const dataOra = String(body?.dataOra || nowInfo.dateTimeFormatted).slice(0, 60);

    const destinatari = Array.from(
      new Set([
        'mezzi@croceoro.org',
        'presidenza@croceoro.org',
        ...normalizeEmailList(body?.destinatariExtra, 20),
      ])
    );

    const contieneScadute = scadenzeFiltrate.some((s: any) => s.scaduta === true || Number(s.giorniRimanenti) <= 0);
    const primo = scadenzeFiltrate[0];
    const primoSigla = String(primo.mezzoSigla || primo.mezzo || 'Mezzo').trim();
    const primoTarga = String(primo.targa || '').trim();
    const primoTipo = String(primo.tipo || 'Scadenza Mezzo').trim();
    const primoData = formatIsoToItalianDate(primo.dataScadenza);
    const primoScaduto = primo.scaduta === true || Number(primo.giorniRimanenti) <= 0;

    const sigleUniche = Array.from(
      new Set(scadenzeFiltrate.map((s: any) => String(s.mezzoSigla || s.mezzo || 'Mezzo').trim()))
    ).slice(0, 5).join(', ');

    const subject = scadenzeFiltrate.length === 1
      ? `[SCADENZA MEZZO ${primoSigla}${primoTarga ? ` - ${primoTarga}` : ''}] ${primoTipo} (${primoScaduto ? 'SCADUTO' : `scade il ${primoData}`})`
      : `[SCADENZE FLOTTA MEZZI] ${contieneScadute ? 'URGENTE: ' : ''}${scadenzeFiltrate.length} scadenze (${sigleUniche})`;

    const righeHtml = scadenzeFiltrate.map((s: any) => {
      const gg = Number(s.giorniRimanenti);
      const isScad = s.scaduta === true || (!Number.isNaN(gg) && gg <= 0);
      const isUrg = !isScad && !Number.isNaN(gg) && gg <= sogliaUrgenza;
      const badgeStato = isScad
        ? `<span style="background:#ef4444;color:#ffffff;padding:3px 8px;border-radius:9999px;font-weight:bold;font-size:11px;white-space:nowrap;">SCADUTA (${Number.isNaN(gg) ? '0' : Math.abs(gg)} gg fa)</span>`
        : isUrg
          ? `<span style="background:#f59e0b;color:#111827;padding:3px 8px;border-radius:9999px;font-weight:bold;font-size:11px;white-space:nowrap;">URGENTE: ${gg} gg</span>`
          : `<span style="background:#e2e8f0;color:#334155;padding:3px 8px;border-radius:9999px;font-weight:bold;font-size:11px;white-space:nowrap;">${Number.isNaN(gg) ? '-' : `${gg} gg rimasti`}</span>`;

      return `
        <tr style="border-bottom:1px solid #e2e8f0;">
          <td style="padding:10px;font-family:monospace;font-weight:900;color:#1d1a60;font-size:13px;vertical-align:top;">
            🚑 ${escapeHtml(s.mezzoSigla || s.mezzo || 'Mezzo')}
            ${s.targa ? `<br/><span style="font-size:11px;color:#64748b;">(${escapeHtml(s.targa)})</span>` : ''}
            ${s.modello ? `<br/><span style="font-size:11px;color:#475569;font-family:Arial,sans-serif;font-weight:normal;">${escapeHtml(s.modello)}</span>` : ''}
          </td>
          <td style="padding:10px;font-weight:bold;color:#0f172a;vertical-align:top;">
            ${escapeHtml(s.tipo || 'Scadenza')}
            ${s.dettagli ? `<div style="font-size:11px;color:#64748b;font-weight:normal;margin-top:3px;">${escapeHtml(s.dettagli)}</div>` : ''}
          </td>
          <td style="padding:10px;text-align:center;font-family:monospace;font-weight:bold;color:#0f172a;vertical-align:top;">
            ${escapeHtml(formatIsoToItalianDate(s.dataScadenza))}
          </td>
          <td style="padding:10px;text-align:center;vertical-align:top;">
            ${badgeStato}
          </td>
          <td style="padding:10px;color:#475569;font-size:11px;vertical-align:top;">
            ${s.sedeStazionamento ? `<strong>Sede:</strong> ${escapeHtml(s.sedeStazionamento)}<br/>` : ''}
            ${s.officina ? `<strong>Officina:</strong> ${escapeHtml(s.officina)}` : 'Da prenotare/rinnovare'}
          </td>
        </tr>`;
    }).join('');

    const bodyHtml = `
      <div style="background:${contieneScadute ? '#fef2f2' : '#fffbeb'};border-left:4px solid ${contieneScadute ? '#ef4444' : '#f59e0b'};border-radius:8px;padding:14px 16px;margin-bottom:16px;">
        <div style="font-size:15px;font-weight:800;color:${contieneScadute ? '#991b1b' : '#92400e'};margin-bottom:4px;">
          ${contieneScadute ? '🚨 AVVISO URGENTE: SCADENZE FLOTTA MEZZI RILEVATE' : '⚠️ AVVISO PROGRAMMATO: SCADENZE FLOTTA MEZZI'}
        </div>
        <div style="font-size:13px;color:${contieneScadute ? '#7f1d1d' : '#78350f'};">
          Rilevate <strong>${scadenzeFiltrate.length}</strong> scadenze sui veicoli della flotta (Assicurazione RCA, Tagliando, Bollo, Revisione Ministeriale o Collaudo dotazioni).
        </div>
      </div>
      <div style="font-size:12px;color:#475569;margin-bottom:14px;background:#f8fafc;padding:10px 14px;border-radius:6px;border:1px solid #e2e8f0;">
        <strong>Causale:</strong> ${escapeHtml(causale)} &bull; <strong>Operatore:</strong> ${escapeHtml(operatore)} &bull; <strong>Data/Ora:</strong> ${escapeHtml(dataOra)}
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:12px;">
        <thead>
          <tr style="background:#f1f5f9;text-align:left;color:#475569;border-bottom:2px solid #cbd5e1;">
            <th style="padding:8px 10px;">Mezzo</th>
            <th style="padding:8px 10px;">Tipo Scadenza</th>
            <th style="padding:8px 10px;text-align:center;">Scadenza</th>
            <th style="padding:8px 10px;text-align:center;">Stato</th>
            <th style="padding:8px 10px;">Sede / Note</th>
          </tr>
        </thead>
        <tbody>${righeHtml}</tbody>
      </table>
      <div style="margin-top:18px;padding:12px 14px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;font-size:12px;color:#1e40af;">
        <strong>Azioni richieste:</strong> verificare polizza/prenotazione officina o revisione e aggiornare la nuova scadenza nella sezione <em>Mezzi &amp; Flotta</em> del gestionale.
      </div>
    `;

    const text =
      `SCADENZE FLOTTA MEZZI — Croce Oro Massa Carrara OdV\n\n` +
      scadenzeFiltrate
        .map((s: any) => {
          const gg = Number(s.giorniRimanenti);
          const stato = s.scaduta === true || gg <= 0
            ? `SCADUTA DA ${Math.abs(gg || 0)} GIORNI`
            : `IN SCADENZA TRA ${gg} GIORNI`;
          return (
            `• Mezzo: ${s.mezzoSigla || s.mezzo || 'Mezzo'} (${s.targa || 'N.D.'}) ${s.modello || ''}\n` +
            `  Tipo Scadenza: ${s.tipo || 'Scadenza'}\n` +
            `  Data Scadenza: ${formatIsoToItalianDate(s.dataScadenza)} — ${stato}\n` +
            (s.dettagli ? `  Dettagli: ${s.dettagli}\n` : '') +
            (s.sedeStazionamento ? `  Sede: ${s.sedeStazionamento}\n` : '') +
            (s.officina ? `  Officina: ${s.officina}\n` : '')
          );
        })
        .join('\n') +
      `\nCausale: ${causale}\nOperatore: ${operatore}\nData/Ora: ${dataOra}\n`;

    const html = wrapBrandedEmail(
      subject,
      'PARCO MEZZI & MANUTENZIONI',
      bodyHtml,
      '#1d1a60',
      `Destinatari: ${escapeHtml(destinatari.join(', '))}`
    );

    const resSend = await sendMailWithFallback({ to: destinatari, subject, text, html });
    return {
      status: resSend.ok ? 200 : 502,
      payload: {
        ok: resSend.ok,
        success: resSend.ok,
        count: scadenzeFiltrate.length,
        inviate: resSend.ok ? destinatari.length : 0,
        destinatari,
        speditoViaSmtp: resSend.ok,
        erroreSmtp: resSend.ok ? null : resSend.error,
        promemoriaScadenzeMezziInviate: cloudLog,
      },
    };
  }

  // =========================================================================
  // 3. SCADENZA ATTESTATI / BREVETTI / CORSI FORMATIVI
  // =========================================================================
  if (p.endsWith('/notifica-scadenza-attestati')) {
    const rawList: any[] = Array.isArray(body?.attestati) && body.attestati.length > 0
      ? body.attestati
      : Array.isArray(body?.brevetti) && body.brevetti.length > 0
        ? body.brevetti
        : Array.isArray(body?.alerts) && body.alerts.length > 0
          ? body.alerts
          : body?.attestato
            ? [body.attestato]
            : body?.brevetto
              ? [body.brevetto]
              : body?.alert
                ? [body.alert]
                : [];

    if (rawList.length === 0) {
      return { status: 400, payload: { ok: false, success: false, error: 'Nessun attestato o brevetto fornito per la notifica.' } };
    }

    const force = Boolean(body?.force);
    const ora = Date.now();
    const msGiorno = 86_400_000;

    const filtrati = rawList
      .slice(0, 80)
      .map((item: any) => {
        if (!item || typeof item !== 'object') return null;
        const scadData = item.scadenzaBrevetto || item.dataScadenza;
        if (!scadData) return null;
        const scadMs = new Date(String(scadData).trim()).getTime();
        const giorniRimanenti = Number.isFinite(Number(item.giorniRimanenti))
          ? Number(item.giorniRimanenti)
          : Number.isFinite(scadMs)
            ? Math.ceil((scadMs - ora) / msGiorno)
            : 0;
        let scaglione: 'scaduto' | '15_giorni' | '30_giorni';
        if (giorniRimanenti <= 0) scaglione = 'scaduto';
        else if (giorniRimanenti <= 15) scaglione = '15_giorni';
        else if (giorniRimanenti <= 30 || force) scaglione = '30_giorni';
        else return null;
        return { ...item, scadenzaBrevetto: String(scadData).trim(), giorniRimanenti, scaglione };
      })
      .filter(Boolean) as any[];

    if (filtrati.length === 0) {
      return {
        status: 200,
        payload: {
          ok: true,
          success: true,
          count: 0,
          inviate: 0,
          message: 'Nessun attestato/brevetto in scadenza entro la soglia.',
        },
      };
    }

    const causale = String(body?.causale || 'Scadenza attestato / brevetto formativo (preavviso 30 gg e 15 gg)').slice(0, 300);
    const operatore = String(body?.operatore || 'Ufficio Formazione & Didattica').slice(0, 120);
    const dataOra = String(body?.dataOra || nowInfo.dateTimeFormatted).slice(0, 60);

    const destinatari = Array.from(
      new Set([
        'formazione@croceoro.org',
        'presidenza@croceoro.org',
        ...normalizeEmailList(body?.destinatariExtra, 20),
      ])
    );

    const contieneScaduti = filtrati.some((f) => f.scaglione === 'scaduto');
    const contieneUrgente15 = filtrati.some((f) => f.scaglione === '15_giorni');
    const primo = filtrati[0];
    const badgeOggetto = contieneScaduti
      ? 'BREVETTO SCADUTO'
      : contieneUrgente15
        ? 'URGENTE 15 GG'
        : 'PREAVVISO 30 GG';

    const subject = filtrati.length === 1
      ? `[SCADENZA ATTESTATO - ${badgeOggetto}] ${primo.volontarioNome || 'Volontario'} — ${primo.corsoTitolo || primo.titolo || primo.tipologia || 'Brevetto'} (${formatIsoToItalianDate(primo.scadenzaBrevetto)})`
      : `[SCADENZE ATTESTATI & BREVETTI - ${badgeOggetto}] ${filtrati.length} brevetti/attestati in scadenza`;

    const righeHtml = filtrati.map((f) => {
      const badgeStato = f.scaglione === 'scaduto'
        ? `<span style="background:#ef4444;color:#ffffff;padding:3px 8px;border-radius:9999px;font-weight:bold;font-size:11px;white-space:nowrap;">SCADUTO (${Math.abs(f.giorniRimanenti)} gg fa)</span>`
        : f.scaglione === '15_giorni'
          ? `<span style="background:#f59e0b;color:#111827;padding:3px 8px;border-radius:9999px;font-weight:bold;font-size:11px;white-space:nowrap;">URGENTE: ${f.giorniRimanenti} gg</span>`
          : `<span style="background:#3b82f6;color:#ffffff;padding:3px 8px;border-radius:9999px;font-weight:bold;font-size:11px;white-space:nowrap;">${f.giorniRimanenti} gg rimasti</span>`;

      return `
        <tr style="border-bottom:1px solid #e2e8f0;">
          <td style="padding:10px;font-weight:800;color:#0f172a;font-size:13px;vertical-align:top;">
            👤 ${escapeHtml(f.volontarioNome || 'Volontario')}
            ${f.qualifica ? `<br/><span style="font-size:11px;color:#64748b;font-weight:normal;">${escapeHtml(f.qualifica)}</span>` : ''}
          </td>
          <td style="padding:10px;color:#1e293b;vertical-align:top;">
            <strong>${escapeHtml(f.corsoTitolo || f.titolo || f.tipologia || 'Corso Formativo')}</strong>
            ${f.tipologia ? `<div style="font-size:11px;color:#4f46e5;">Tipologia: ${escapeHtml(f.tipologia)}</div>` : ''}
            ${f.codiceCorso ? `<div style="font-size:10px;color:#64748b;font-family:monospace;">Codice: ${escapeHtml(f.codiceCorso)}</div>` : ''}
          </td>
          <td style="padding:10px;font-family:monospace;font-weight:bold;color:#b45309;text-align:center;vertical-align:top;">
            ${escapeHtml(f.numeroAttestato || '-')}
          </td>
          <td style="padding:10px;text-align:center;font-family:monospace;font-weight:900;color:#0f172a;vertical-align:top;">
            ${escapeHtml(formatIsoToItalianDate(f.scadenzaBrevetto))}
          </td>
          <td style="padding:10px;text-align:center;vertical-align:top;">
            ${badgeStato}
          </td>
        </tr>`;
    }).join('');

    const bodyHtml = `
      <div style="background:${contieneScaduti ? '#fef2f2' : contieneUrgente15 ? '#fffbeb' : '#eff6ff'};border-left:4px solid ${contieneScaduti ? '#ef4444' : contieneUrgente15 ? '#f59e0b' : '#3b82f6'};border-radius:8px;padding:14px 16px;margin-bottom:16px;">
        <div style="font-size:15px;font-weight:800;color:${contieneScaduti ? '#991b1b' : contieneUrgente15 ? '#92400e' : '#1e40af'};margin-bottom:4px;">
          🎓 ${contieneScaduti ? 'ALLERTA: ATTESTATI / BREVETTI FORMATIVI SCADUTI' : contieneUrgente15 ? '⚠️ AVVISO URGENTE (15 GG): ATTESTATI / BREVETTI IN SCADENZA' : 'ℹ️ PREAVVISO 30 GIORNI: ATTESTATI / BREVETTI IN SCADENZA'}
        </div>
        <div style="font-size:13px;color:#334155;">
          Rilevati <strong>${filtrati.length}</strong> attestati/brevetti dei volontari da rinnovare o programmare per il retraining.
        </div>
      </div>
      <div style="font-size:12px;color:#475569;margin-bottom:14px;background:#f8fafc;padding:10px 14px;border-radius:6px;border:1px solid #e2e8f0;">
        <strong>Causale:</strong> ${escapeHtml(causale)} &bull; <strong>Operatore:</strong> ${escapeHtml(operatore)} &bull; <strong>Data/Ora:</strong> ${escapeHtml(dataOra)}
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:12px;">
        <thead>
          <tr style="background:#f1f5f9;text-align:left;color:#475569;border-bottom:2px solid #cbd5e1;">
            <th style="padding:8px 10px;">Volontario</th>
            <th style="padding:8px 10px;">Corso / Abilitazione</th>
            <th style="padding:8px 10px;text-align:center;">N. Attestato</th>
            <th style="padding:8px 10px;text-align:center;">Scadenza</th>
            <th style="padding:8px 10px;text-align:center;">Stato</th>
          </tr>
        </thead>
        <tbody>${righeHtml}</tbody>
      </table>
      <div style="margin-top:18px;padding:12px 14px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;font-size:12px;color:#92400e;">
        <strong>Azioni richieste:</strong> pianificare il retraining con il formatore/ente accreditato, avvisare il volontario e aggiornare la nuova scadenza nel gestionale.
      </div>
    `;

    const text =
      `SCADENZE ATTESTATI & BREVETTI — Croce Oro Massa Carrara OdV\n\n` +
      filtrati
        .map(
          (f) =>
            `• Volontario: ${f.volontarioNome || 'Volontario'}\n` +
            `  Corso/Abilitazione: ${f.corsoTitolo || f.titolo || f.tipologia || 'Corso'}\n` +
            `  N. Attestato: ${f.numeroAttestato || 'N/D'} | Scadenza: ${formatIsoToItalianDate(f.scadenzaBrevetto)} (${f.giorniRimanenti <= 0 ? `SCADUTO da ${Math.abs(f.giorniRimanenti)} gg` : `mancano ${f.giorniRimanenti} gg`})\n`
        )
        .join('\n') +
      `\nCausale: ${causale}\nOperatore: ${operatore}\nData/Ora: ${dataOra}\n`;

    const html = wrapBrandedEmail(
      subject,
      'UFFICIO FORMAZIONE, CORSI & BREVETTI',
      bodyHtml,
      '#1d1a60',
      `Destinatari: ${escapeHtml(destinatari.join(', '))}`
    );

    const resSend = await sendMailWithFallback({ to: destinatari, subject, text, html });
    return {
      status: resSend.ok ? 200 : 502,
      payload: {
        ok: resSend.ok,
        success: resSend.ok,
        count: filtrati.length,
        inviate: resSend.ok ? destinatari.length : 0,
        destinatari,
        speditoViaSmtp: resSend.ok,
        erroreSmtp: resSend.ok ? null : resSend.error,
      },
    };
  }

  // =========================================================================
  // 4. SCADENZA FISCALE / ECONOMICA ODV
  // =========================================================================
  if (p.endsWith('/notifica-scadenza-fiscale-odv')) {
    const scadObj = body?.scadenza && typeof body.scadenza === 'object' ? body.scadenza : {};
    const scadenzaId = String(scadObj.id || body?.scadenzaId || '').trim();
    const scadenzaTitolo = String(scadObj.titolo || body?.scadenzaTitolo || 'Scadenza Fiscale ODV').slice(0, 200);
    const scadenzaDataRaw = String(scadObj.dataScadenza || body?.scadenzaData || '').trim();
    const scadenzaData = formatIsoToItalianDate(scadenzaDataRaw);
    const giorniMancanti = Number(body?.giorniMancanti ?? 0);
    const sogliaGiorni = Number(body?.sogliaGiorni ?? 0);
    const categoria = String(scadObj.categoria || body?.categoria || 'Fiscale & Tributi').slice(0, 120);
    const descrizione = String(scadObj.descrizione || body?.descrizione || '').slice(0, 1000);
    const riferimentoNormativo = String(scadObj.riferimentoNormativo || body?.riferimentoNormativo || '').slice(0, 300);
    const note = String(scadObj.note || body?.note || '').slice(0, 600);
    const stato = String(scadObj.stato || body?.stato || 'Aperta').slice(0, 60);
    const force = Boolean(body?.force);

    const cloudLog: Record<string, string> =
      body?.cloudLog && typeof body.cloudLog === 'object' ? { ...body.cloudLog } : {};
    const dedupKey = scadenzaId
      ? `${scadenzaId}_${scadenzaDataRaw}_${sogliaGiorni}`
      : `fiscale_${scadenzaTitolo.toLowerCase().slice(0, 40)}_${scadenzaDataRaw}_${sogliaGiorni}`;

    if (!force && cloudLog[dedupKey]) {
      return {
        status: 200,
        payload: {
          ok: true,
          success: true,
          alreadySent: true,
          speditoViaSmtp: false,
          countInviate: 0,
          promemoriaScadenzeFiscaliInviate: cloudLog,
        },
      };
    }

    cloudLog[dedupKey] = new Date().toISOString();

    const destinatari = normalizeEmailList(body?.destinatariEmails, 30);
    if (destinatari.length === 0) {
      destinatari.push(defaultTreasuryEmail, 'presidenza@croceoro.org');
    }
    const destinatariUnique = Array.from(new Set(destinatari));
    const destinatariNomi = Array.isArray(body?.destinatariNomi)
      ? body.destinatariNomi
      : Array.isArray(body?.destinatari)
        ? body.destinatari
        : [];

    const isScaduta = giorniMancanti < 0;
    const statoGiorniLabel = isScaduta
      ? `SCADUTA DA ${Math.abs(giorniMancanti)} GIORNI`
      : giorniMancanti === 0
        ? 'SCADE OGGI'
        : `MANCANO ${giorniMancanti} GIORNI (avviso ${sogliaGiorni} gg)`;

    const subject = `[SCADENZA FISCALE ODV${isScaduta ? ' - SCADUTA' : ` - ${sogliaGiorni || giorniMancanti}gg`}] ${scadenzaTitolo} (${scadenzaData})`;

    const bodyHtml = `
      <div style="display:inline-block;background:${isScaduta ? '#fef2f2' : '#fef3c7'};border:1px solid ${isScaduta ? '#ef4444' : '#f59e0b'};border-radius:6px;padding:4px 10px;font-size:12px;font-weight:bold;color:${isScaduta ? '#991b1b' : '#92400e'};margin-bottom:12px;">
        🏛️ ${escapeHtml(statoGiorniLabel)}
      </div>
      <h2 style="margin:0 0 12px;font-size:18px;color:#0f172a;">${escapeHtml(scadenzaTitolo)}</h2>
      <div style="background:#f8fafc;border-left:4px solid ${isScaduta ? '#ef4444' : '#f59e0b'};border-radius:8px;padding:14px 16px;font-size:13px;line-height:1.6;">
        <p style="margin:4px 0;"><strong>📆 Data Scadenza:</strong> <span style="color:#b91c1c;font-weight:800;">${escapeHtml(scadenzaData)}</span></p>
        <p style="margin:4px 0;"><strong>📂 Categoria:</strong> ${escapeHtml(categoria)}</p>
        <p style="margin:4px 0;"><strong>🔖 Stato Attuale:</strong> ${escapeHtml(stato)}</p>
        ${riferimentoNormativo ? `<p style="margin:4px 0;"><strong>⚖️ Riferimento Normativo:</strong> ${escapeHtml(riferimentoNormativo)}</p>` : ''}
        ${descrizione ? `<p style="margin:8px 0 0;color:#334155;"><strong>Dettagli:</strong> ${escapeHtml(descrizione)}</p>` : ''}
        ${note ? `<p style="margin:6px 0 0;color:#475569;"><strong>Note:</strong> ${escapeHtml(note)}</p>` : ''}
        ${destinatariNomi.length > 0 ? `<p style="margin:6px 0 0;color:#64748b;font-size:12px;"><strong>Destinatari configurati:</strong> ${escapeHtml(destinatariNomi.join(', '))}</p>` : ''}
      </div>
      <p style="margin:16px 0 0;font-size:12px;color:#64748b;">
        Accedi al Gestionale &rarr; <strong>Database Contabilit&agrave; &rarr; Scadenze Fiscali ODV</strong> per aggiornare lo stato dell'adempimento.
      </p>
    `;

    const text =
      `SCADENZIARIO FISCALE & ECONOMICO ODV — Croce Oro Massa Carrara OdV\n\n` +
      `• Adempimento: ${scadenzaTitolo}\n` +
      `• Categoria: ${categoria}\n` +
      `• Data Scadenza: ${scadenzaData} (${statoGiorniLabel})\n` +
      `• Stato attuale: ${stato}\n` +
      (riferimentoNormativo ? `• Riferimento normativo: ${riferimentoNormativo}\n` : '') +
      (descrizione ? `• Dettagli: ${descrizione}\n` : '') +
      (note ? `• Note: ${note}\n` : '');

    const html = wrapBrandedEmail(
      scadenzaTitolo,
      'SCADENZIARIO FISCALE & ECONOMICO ODV',
      bodyHtml,
      '#1d1a60',
      `Destinatari: ${escapeHtml(destinatariUnique.join(', '))}`
    );

    const resSend = await sendMailWithFallback({ to: destinatariUnique, subject, text, html });
    return {
      status: resSend.ok ? 200 : 502,
      payload: {
        ok: resSend.ok,
        success: resSend.ok,
        alreadySent: false,
        speditoViaSmtp: resSend.ok,
        countInviate: resSend.ok ? destinatariUnique.length : 0,
        destinatari: destinatariUnique,
        promemoriaScadenzeFiscaliInviate: cloudLog,
        erroreSmtp: resSend.ok ? null : resSend.error,
      },
    };
  }

  // =========================================================================
  // 5. SOTTOSCORTA MAGAZZINO RICAMBI MEZZI
  // =========================================================================
  if (p.endsWith('/notifica-sottoscorta-mezzi')) {
    const listaArticoli: any[] = Array.isArray(body?.articoli) && body.articoli.length > 0
      ? body.articoli
      : body?.articolo
        ? [body.articolo]
        : [];

    if (listaArticoli.length === 0) {
      return { status: 400, payload: { ok: false, success: false, error: 'Nessun articolo fornito per la notifica.' } };
    }

    const force = Boolean(body?.force);
    const articoliSottoScorta = listaArticoli.slice(0, 60).filter((a: any) => {
      if (!a || typeof a !== 'object') return false;
      const giac = Number(a.giacenza);
      const min = Number(a.scortaMinima);
      if (force) return true;
      return !Number.isNaN(giac) && !Number.isNaN(min) && min > 0 && giac <= min;
    });

    if (articoliSottoScorta.length === 0) {
      return { status: 200, payload: { ok: true, success: true, count: 0, inviate: 0, speditoViaSmtp: false } };
    }

    const causale = String(body?.causale || 'Aggiornamento giacenza magazzino ricambi mezzi').slice(0, 300);
    const operatore = String(body?.operatore || 'Centrale Operativa / Personale Mezzi').slice(0, 120);
    const dataOra = String(body?.dataOra || nowInfo.dateTimeFormatted).slice(0, 60);
    const destinatari = ['mezzi@croceoro.org', 'presidenza@croceoro.org'];

    const primo = articoliSottoScorta[0];
    const subject = articoliSottoScorta.length === 1
      ? `[SCORTA MINIMA MEZZI] ${primo.nome || 'Articolo'} (${primo.codice || '-'}) — Giacenza: ${primo.giacenza} ${primo.unitaMisura || 'Pz'} (Min: ${primo.scortaMinima})`
      : `[SCORTA MINIMA MEZZI] Rilevati ${articoliSottoScorta.length} articoli ricambi sotto scorta minima`;

    const righeHtml = articoliSottoScorta.map((a: any) => `
      <tr style="border-bottom:1px solid #e2e8f0;">
        <td style="padding:9px;font-family:monospace;font-weight:bold;color:#b45309;">${escapeHtml(a.codice || '-')}</td>
        <td style="padding:9px;font-weight:bold;color:#0f172a;">
          ${escapeHtml(a.nome || '-')}
          <div style="font-size:11px;color:#64748b;font-weight:normal;">${escapeHtml(a.categoria || '')}${a.compatibilitaMezzi ? ` &bull; ${escapeHtml(a.compatibilitaMezzi)}` : ''}</div>
        </td>
        <td style="padding:9px;text-align:center;color:#dc2626;font-weight:900;background:#fef2f2;">${escapeHtml(a.giacenza)} ${escapeHtml(a.unitaMisura || 'Pz')}</td>
        <td style="padding:9px;text-align:center;color:#475569;font-weight:bold;">${escapeHtml(a.scortaMinima)} ${escapeHtml(a.unitaMisura || 'Pz')}</td>
        <td style="padding:9px;font-size:11px;color:#475569;">
          ${escapeHtml(a.ubicazioneScaffale || 'Magazzino Mezzi')}
          ${a.fornitore ? `<br/><strong>Forn.:</strong> ${escapeHtml(a.fornitore)}` : ''}
        </td>
      </tr>`).join('');

    const bodyHtml = `
      <div style="background:#fef2f2;border-left:4px solid #ef4444;border-radius:8px;padding:12px 16px;margin-bottom:16px;">
        <strong style="color:#991b1b;">⚠️ ALLERTA SOTTOSCORTA MAGAZZINO RICAMBI MEZZI</strong><br/>
        <span style="font-size:13px;color:#7f1d1d;">Rilevati <strong>${articoliSottoScorta.length}</strong> articoli uguali o inferiori alla scorta minima.</span>
      </div>
      <div style="font-size:12px;color:#475569;margin-bottom:14px;background:#f8fafc;padding:10px 14px;border-radius:6px;border:1px solid #e2e8f0;">
        <strong>Causale:</strong> ${escapeHtml(causale)} &bull; <strong>Operatore:</strong> ${escapeHtml(operatore)} &bull; <strong>Data/Ora:</strong> ${escapeHtml(dataOra)}
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:12px;">
        <thead>
          <tr style="background:#f1f5f9;text-align:left;color:#475569;border-bottom:2px solid #cbd5e1;">
            <th style="padding:8px;">Codice</th>
            <th style="padding:8px;">Articolo</th>
            <th style="padding:8px;text-align:center;">Giacenza</th>
            <th style="padding:8px;text-align:center;">Scorta Min.</th>
            <th style="padding:8px;">Ubicazione / Fornitore</th>
          </tr>
        </thead>
        <tbody>${righeHtml}</tbody>
      </table>
    `;

    const text =
      `ALLERTA SOTTOSCORTA MAGAZZINO MEZZI — Croce Oro Massa Carrara OdV\n\n` +
      articoliSottoScorta
        .map((a: any) => `• [${a.codice || '-'}] ${a.nome || '-'} — Giacenza: ${a.giacenza}/${a.scortaMinima} ${a.unitaMisura || 'Pz'} (${a.fornitore || 'Fornitore N/D'})`)
        .join('\n') +
      `\n\nCausale: ${causale}\nOperatore: ${operatore}\nData/Ora: ${dataOra}\n`;

    const html = wrapBrandedEmail(subject, 'MAGAZZINO RICAMBI & PARCO MEZZI', bodyHtml);
    const resSend = await sendMailWithFallback({ to: destinatari, subject, text, html });
    return {
      status: resSend.ok ? 200 : 502,
      payload: {
        ok: resSend.ok,
        success: resSend.ok,
        count: articoliSottoScorta.length,
        inviate: resSend.ok ? destinatari.length : 0,
        destinatari,
        speditoViaSmtp: resSend.ok,
        erroreSmtp: resSend.ok ? null : resSend.error,
      },
    };
  }

  // =========================================================================
  // 6. CAMBIO REGOLA NOTIFICA SCADENZE MEZZI
  // =========================================================================
  if (p.endsWith('/notifica-cambio-regola-scadenze-mezzi')) {
    const operatoreNome = String(body?.operatoreNome || 'Amministratore / Consiglio Direttivo').slice(0, 120);
    const operatoreCarica = String(body?.operatoreCarica || '').slice(0, 120);
    const dataOra = String(body?.dataOra || nowInfo.dateTimeFormatted).slice(0, 60);
    const v = body?.vecchiaRegola;
    const n = body?.nuovaRegola;

    const descVecchia = v
      ? `Soglia notifica: ${v.giorniSogliaNotificaEmail ?? '-'} gg | Scadenzario: ${v.giorniPreavvisoScadenzario ?? '-'} gg | Auto: ${v.invioAutomaticoAttivo ? 'ATTIVA' : 'DISATTIVA'} | Regola: "${v.regolaTestuale || '-'}"`
      : 'Regola precedente predefinita';
    const descNuova = n
      ? `Soglia notifica: ${n.giorniSogliaNotificaEmail ?? '-'} gg | Scadenzario: ${n.giorniPreavvisoScadenzario ?? '-'} gg | Auto: ${n.invioAutomaticoAttivo ? 'ATTIVA' : 'DISATTIVA'} | Regola: "${n.regolaTestuale || '-'}"`
      : 'Nuova regola aggiornata';

    const destinatari = Array.from(
      new Set([
        'mezzi@croceoro.org',
        'presidenza@croceoro.org',
        ...normalizeEmailList(body?.destinatariExtra, 20),
      ])
    );

    const subject = `[PARCO MEZZI] Modifica Regola Notifica Scadenze Mezzi da ${operatoreNome}`;
    const bodyHtml = `
      <p style="margin-top:0;">In data <strong>${escapeHtml(dataOra)}</strong> l'utente <strong>${escapeHtml(operatoreNome)}</strong>${operatoreCarica ? ` (<em>${escapeHtml(operatoreCarica)}</em>)` : ''} ha modificato la regola di notifica delle scadenze flotta mezzi.</p>
      <div style="background:#fef2f2;border-left:4px solid #ef4444;padding:10px 14px;border-radius:6px;margin:12px 0;font-size:13px;">
        <strong style="color:#991b1b;">Regola Precedente:</strong><br/>
        <span style="color:#7f1d1d;">${escapeHtml(descVecchia)}</span>
      </div>
      <div style="background:#ecfdf5;border-left:4px solid #10b981;padding:10px 14px;border-radius:6px;margin:12px 0;font-size:13px;">
        <strong style="color:#065f46;">Nuova Regola Attiva:</strong><br/>
        <span style="color:#064e3b;">${escapeHtml(descNuova)}</span>
      </div>
    `;
    const text = `Modifica Regola Scadenze Mezzi (${dataOra})\nAutore: ${operatoreNome}\nPrecedente: ${descVecchia}\nNuova: ${descNuova}`;
    const html = wrapBrandedEmail(subject, 'PARCO MEZZI & MANUTENZIONI', bodyHtml);
    const resSend = await sendMailWithFallback({ to: destinatari, subject, text, html });
    return {
      status: resSend.ok ? 200 : 502,
      payload: { ok: resSend.ok, success: resSend.ok, speditoViaSmtp: resSend.ok, destinatari },
    };
  }

  // =========================================================================
  // 7. NOTIFICA MODIFICA ADMIN (Audit Operazioni Delegate)
  // =========================================================================
  if (p.endsWith('/notifica-modifica-admin')) {
    const operatoreNome = String(body?.operatoreNome || 'Operatore / Volontario').slice(0, 120);
    const operatoreRuolo = String(body?.operatoreRuolo || 'Profilo Delegato').slice(0, 120);
    const macroCategoria = String(body?.macroCategoria || 'Gestionale').slice(0, 140);
    const azione = String(body?.azione || 'Modifica Dati').slice(0, 140);
    const dettaglio = String(body?.dettaglio || 'Nessun dettaglio specificato').slice(0, 2000);
    const elementoNome = String(body?.elementoNome || '').slice(0, 200);
    const dataOra = String(body?.dataOra || nowInfo.dateTimeFormatted).slice(0, 60);
    const extraDestinatari = normalizeEmailList(body?.destinatariEmails, 10);
    const destinatari = Array.from(new Set(['presidenza@croceoro.org', ...extraDestinatari]));

    const subject = `[NOTIFICA GESTIONALE] ${azione} in "${macroCategoria}" — ${operatoreNome}`;
    const bodyHtml = `
      <div style="display:inline-block;background:#f0fdf4;border:1px solid #86efac;border-radius:6px;padding:4px 10px;font-size:12px;font-weight:bold;color:#166534;margin-bottom:12px;">
        🛡️ REGISTRO MODIFICHE GESTIONALE
      </div>
      <div style="background:#f8fafc;border-left:4px solid #b45309;border-radius:8px;padding:14px 16px;font-size:13px;">
        <p style="margin:4px 0;"><strong>👤 Eseguito da:</strong> ${escapeHtml(operatoreNome)} <span style="color:#64748b;">(${escapeHtml(operatoreRuolo)})</span></p>
        <p style="margin:4px 0;"><strong>📂 Macro Categoria:</strong> <span style="color:#1d1a60;font-weight:bold;">${escapeHtml(macroCategoria)}</span></p>
        <p style="margin:4px 0;"><strong>⚡ Azione:</strong> <span style="background:#fef3c7;color:#92400e;padding:2px 6px;border-radius:4px;font-weight:bold;">${escapeHtml(azione)}</span></p>
        ${elementoNome ? `<p style="margin:4px 0;"><strong>🏷️ Elemento:</strong> <strong>${escapeHtml(elementoNome)}</strong></p>` : ''}
        <p style="margin:4px 0;"><strong>🕒 Data e Ora:</strong> ${escapeHtml(dataOra)}</p>
        <div style="margin-top:10px;padding-top:10px;border-top:1px solid #e2e8f0;">
          <strong style="display:block;margin-bottom:4px;color:#475569;">📝 Riepilogo Modifiche:</strong>
          <div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:6px;padding:10px;font-family:monospace;font-size:12px;white-space:pre-wrap;">${escapeHtml(dettaglio)}</div>
        </div>
      </div>
    `;
    const text =
      `NOTIFICA GESTIONALE — Croce Oro Massa Carrara OdV\n\n` +
      `• Autore: ${operatoreNome} (${operatoreRuolo})\n` +
      `• Macro Categoria: ${macroCategoria}\n` +
      `• Azione: ${azione}\n` +
      (elementoNome ? `• Elemento: ${elementoNome}\n` : '') +
      `• Data/Ora: ${dataOra}\n• Dettagli:\n${dettaglio}\n`;

    const html = wrapBrandedEmail(`${azione}: ${macroCategoria}`, 'AUDIT GESTIONALE & SICUREZZA', bodyHtml);
    const resSend = await sendMailWithFallback({ to: destinatari, subject, text, html });
    return {
      status: resSend.ok ? 200 : 502,
      payload: { ok: resSend.ok, success: resSend.ok, speditoViaSmtp: resSend.ok, destinatari },
    };
  }

  // =========================================================================
  // 8. STRUMENTI CALENDARIO TURNI (Richieste, Scambi, Cambio Orario, Foglio Servizio)
  // =========================================================================
  if (p.endsWith('/notifica-strumenti-turni')) {
    const titolo = String(body?.titolo || 'Aggiornamento Calendario Turni').slice(0, 180);
    const messaggio = String(body?.messaggio || '').slice(0, 2000);
    const tipoTurnoNome = String(body?.tipoTurnoNome || '').slice(0, 120);
    const turnoRiepilogo = String(body?.turnoRiepilogo || '').slice(0, 400);
    const dettagliObj = body?.dettagli && typeof body.dettagli === 'object' ? body.dettagli : null;
    const destinatari = normalizeEmailList(body?.destinatariEmails, 50);

    if (destinatari.length === 0) {
      return { status: 200, payload: { ok: true, success: true, speditoViaSmtp: false, destinatariCount: 0 } };
    }

    const dettagliRows = dettagliObj
      ? Object.entries(dettagliObj)
          .slice(0, 20)
          .filter(([, val]) => val !== null && val !== undefined && String(val).trim() !== '')
          .map(
            ([k, val]) =>
              `<p style="margin:4px 0;"><strong>${escapeHtml(k)}:</strong> ${escapeHtml(val)}</p>`
          )
          .join('')
      : '';

    const subject = `[TURNI${tipoTurnoNome ? ` - ${tipoTurnoNome}` : ''}] ${titolo}`;
    const bodyHtml = `
      <p style="margin-top:0;font-size:14px;">${escapeHtml(messaggio || titolo).replace(/\n/g, '<br/>')}</p>
      ${turnoRiepilogo ? `<div style="background:#f8fafc;border-left:4px solid #1d1a60;padding:10px 14px;border-radius:6px;margin:12px 0;font-size:13px;"><strong>Turno:</strong> ${escapeHtml(turnoRiepilogo)}</div>` : ''}
      ${dettagliRows ? `<div style="background:#f8fafc;border:1px solid #e2e8f0;padding:12px 14px;border-radius:8px;margin:12px 0;font-size:13px;">${dettagliRows}</div>` : ''}
    `;
    const text = `${titolo}\n\n${messaggio}${turnoRiepilogo ? `\n\nTurno: ${turnoRiepilogo}` : ''}\n\nCroce Oro Massa Carrara OdV`;
    const html = wrapBrandedEmail(titolo, `CALENDARIO TURNI${tipoTurnoNome ? ` • ${tipoTurnoNome}` : ''}`, bodyHtml);
    const resSend = await sendMailWithFallback({ to: destinatari, subject, text, html });
    return {
      status: resSend.ok ? 200 : 502,
      payload: { ok: resSend.ok, success: resSend.ok, speditoViaSmtp: resSend.ok, destinatariCount: destinatari.length },
    };
  }

  // =========================================================================
  // 9. REINTEGRO MAGAZZINO DA CHECKLIST MEZZO
  // =========================================================================
  if (p.endsWith('/notifica-reintegro-magazzino')) {
    const reqObj = body?.richiesta && typeof body.richiesta === 'object' ? body.richiesta : {};
    const mezzoSigla = String(reqObj.mezzoSigla || body?.mezzoSigla || 'Mezzo').slice(0, 80);
    const volontarioNome = String(reqObj.volontarioNome || body?.volontarioNome || 'Equipaggio').slice(0, 120);
    const priorita = String(reqObj.priorita || 'Normale').slice(0, 40);
    const dataOra = String(reqObj.dataOra || nowInfo.dateTimeFormatted).slice(0, 60);
    const noteGenerali = String(reqObj.note || '').slice(0, 600);
    const voci: any[] = Array.isArray(reqObj.vociSegnalate) ? reqObj.vociSegnalate.slice(0, 60) : [];

    const destinatari = normalizeEmailList(body?.destinatariEmails, 40);
    if (destinatari.length === 0) {
      destinatari.push('presidenza@croceoro.org', 'mezzi@croceoro.org');
    }

    const isUrgente = priorita.toLowerCase().includes('urgent');
    const subject = `${isUrgente ? '🚨 [REINTEGRO URGENTE]' : '📦 [REINTEGRO MAGAZZINO]'} Mezzo ${mezzoSigla} (${voci.length} voci non conformi)`;

    const vociHtml = voci.length > 0
      ? `<ul style="margin:8px 0 0 18px;padding:0;">${voci
          .map(
            (v) =>
              `<li style="margin:5px 0;"><strong>${escapeHtml(v.titolo || v.nome || 'Voce')}</strong>${v.categoria ? ` <span style="color:#64748b;">(${escapeHtml(v.categoria)})</span>` : ''}${v.noteKo ? ` — <span style="color:#b91c1c;">${escapeHtml(v.noteKo)}</span>` : ''}</li>`
          )
          .join('')}</ul>`
      : '<p style="margin:6px 0 0;">Nessuna voce specifica indicata.</p>';

    const bodyHtml = `
      <div style="background:${isUrgente ? '#fef2f2' : '#fffbeb'};border-left:4px solid ${isUrgente ? '#dc2626' : '#f59e0b'};padding:12px 16px;border-radius:8px;margin-bottom:14px;">
        <p style="margin:3px 0;"><strong>🚑 Mezzo:</strong> ${escapeHtml(mezzoSigla)}</p>
        <p style="margin:3px 0;"><strong>👤 Segnalato da:</strong> ${escapeHtml(volontarioNome)}</p>
        <p style="margin:3px 0;"><strong>⚡ Priorit&agrave;:</strong> ${escapeHtml(priorita)} &bull; <strong>🕒 Data/Ora:</strong> ${escapeHtml(dataOra)}</p>
      </div>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;padding:12px 16px;border-radius:8px;font-size:13px;">
        <strong>Materiali / Voci da Reintegrare (${voci.length}):</strong>
        ${vociHtml}
        ${noteGenerali ? `<p style="margin:10px 0 0;color:#475569;"><strong>Note:</strong> ${escapeHtml(noteGenerali)}</p>` : ''}
      </div>
    `;
    const text =
      `RICHIESTA REINTEGRO MAGAZZINO — Mezzo ${mezzoSigla}\n` +
      `Priorità: ${priorita} | Compilata da: ${volontarioNome} (${dataOra})\n\n` +
      `Voci segnalate:\n` +
      voci.map((v) => `• ${v.titolo || v.nome || 'Voce'}${v.noteKo ? ` (${v.noteKo})` : ''}`).join('\n');

    const html = wrapBrandedEmail(subject, 'CHECKLIST MEZZO & REINTEGRO MAGAZZINO', bodyHtml);
    const resSend = await sendMailWithFallback({ to: Array.from(new Set(destinatari)), subject, text, html });
    return {
      status: resSend.ok ? 200 : 502,
      payload: { ok: resSend.ok, success: resSend.ok, speditoViaSmtp: resSend.ok, destinatari },
    };
  }

  // =========================================================================
  // 10. TURNI SCOPERTI (24-48h)
  // =========================================================================
  if (p.endsWith('/notifica-turni-scoperti')) {
    const lista: any[] = Array.isArray(body?.alerts) ? body.alerts.slice(0, 25) : [];
    const forzaInvio = Boolean(body?.forzaInvio);
    const cloudLog: Record<string, string> =
      body?.cloudLog && typeof body.cloudLog === 'object' ? { ...body.cloudLog } : {};

    let countInviati = 0;
    let emailsSent = 0;
    const inviati: any[] = [];

    for (const alert of lista) {
      if (!alert || typeof alert !== 'object') continue;
      const dedupKey = String(alert.dedupKey || '').trim();
      if (!dedupKey) continue;
      if (!forzaInvio && cloudLog[dedupKey]) continue;

      cloudLog[dedupKey] = new Date().toISOString();
      const ruoliScoperti = Array.isArray(alert.ruoliScoperti) ? alert.ruoliScoperti : [];
      const ruoliLabelStr = ruoliScoperti.map((r: any) => String(r.ruoloLabel || r.ruoloKey || '')).filter(Boolean).join(', ');
      const emailSet = new Set<string>();
      for (const r of ruoliScoperti) {
        for (const v of Array.isArray(r?.volontariIdonei) ? r.volontariIdonei : []) {
          const em = String(v?.email || '').trim().toLowerCase();
          if (isValidEmail(em)) emailSet.add(em);
        }
      }
      const emailList = Array.from(emailSet).slice(0, 80);
      if (emailList.length > 0) {
        const is24h = alert.finestra === '24h';
        const dataFmt = String(alert.dataFormatted || formatIsoToItalianDate(alert.data));
        const fascia = String(alert.fasciaOraria || '');
        const sede = String(alert.sedeNome || 'Sede Operativa');
        const oreMancanti = Number(alert.oreMancanti ?? 24);
        const subject = `[TURNO SCOPERTO ${dataFmt}] ${sede} (${fascia}) - Cercasi ${ruoliLabelStr || 'Volontari'}`;

        const bodyHtml = `
          <p style="margin-top:0;">Ciao Volontario, serve una mano per coprire il seguente turno in partenza tra circa <strong>${escapeHtml(oreMancanti)} ore</strong>:</p>
          <div style="background:#f8fafc;border-left:4px solid ${is24h ? '#dc2626' : '#f59e0b'};padding:12px 16px;border-radius:6px;margin:14px 0;font-size:13px;">
            <p style="margin:4px 0;"><strong>📆 Data:</strong> ${escapeHtml(dataFmt)}</p>
            <p style="margin:4px 0;"><strong>⏰ Orario:</strong> ${escapeHtml(fascia)}</p>
            <p style="margin:4px 0;"><strong>📍 Sede:</strong> ${escapeHtml(sede)}</p>
            <p style="margin:4px 0;"><strong>🦺 Ruoli scoperti:</strong> <span style="color:#b91c1c;font-weight:bold;">${escapeHtml(ruoliLabelStr || 'Equipaggio')}</span></p>
          </div>
          <p style="font-size:13px;color:#475569;">Apri l'app Croce Oro &rarr; <strong>Calendario Turni</strong> per dare la tua disponibilit&agrave;.</p>
        `;
        const text =
          `RICHIESTA COPERTURA TURNO (${is24h ? 'URGENTE < 24h' : 'ENTRO 48h'})\n\n` +
          `• Data: ${dataFmt}\n• Orario: ${fascia}\n• Sede: ${sede}\n• Ruoli scoperti: ${ruoliLabelStr}\n\n` +
          `Apri l'App Croce Oro -> Calendario Turni per dare la tua disponibilità.`;
        const html = wrapBrandedEmail(
          `Richiesta Copertura Turno (${is24h ? 'URGENTE < 24h' : 'ENTRO 48h'})`,
          'UFFICIO TURNI & OPERATIVITÀ',
          bodyHtml,
          is24h ? '#991b1b' : '#b45309'
        );
        const resSend = await sendMailWithFallback({
          to: DEFAULT_FROM_ADDR,
          bcc: emailList,
          subject,
          text,
          html,
        });
        if (resSend.ok) {
          emailsSent += emailList.length;
        }
      }
      countInviati++;
      inviati.push({ turnoId: alert.turnoId, dedupKey, sedeNome: alert.sedeNome, dataFormatted: alert.dataFormatted, ruoliLabelStr });
    }

    return {
      status: 200,
      payload: {
        ok: true,
        success: true,
        countInviati,
        emailsSent,
        pushSent: 0,
        inviati,
        promemoriaTurniScopertiInviati: cloudLog,
      },
    };
  }

  // =========================================================================
  // 11. NOTIFICA COMPLEANNI VOLONTARI (Solo festeggiati di OGGI, mai spam!)
  // =========================================================================
  if (p.endsWith('/notifica-compleanni')) {
    const forzaInvio = Boolean(body?.forzaInvio);
    const cloudSyncVerified = Boolean(body?.cloudSyncVerified);
    const compleanniLog: Record<string, any> =
      body?.compleanniGiaInviati && typeof body.compleanniGiaInviati === 'object'
        ? { ...body.compleanniGiaInviati }
        : {};

    if (!forzaInvio && (nowInfo.hour < 8 || !cloudSyncVerified)) {
      return {
        status: 200,
        payload: {
          ok: true,
          success: true,
          countInviati: 0,
          festeggiati: [],
          destinatari: [],
          speditoViaSmtp: false,
          compleanniInviati: compleanniLog,
        },
      };
    }

    const listaVolontari: any[] = Array.isArray(body?.volontari) ? body.volontari : [];
    const festeggiatiOggi: Array<{
      id: string;
      nomeCompleto: string;
      nomeKey: string;
      qualifica?: string;
      sezione?: string;
      eta?: number;
    }> = [];
    const seenNome = new Set<string>();

    for (const v of listaVolontari) {
      if (!v || v.eliminato || v.approvato === false) continue;
      const nascita = estraiDataNascitaCompleta(v, nowInfo.year);
      if (!nascita) continue;
      if (nascita.day === nowInfo.day && nascita.month === nowInfo.month) {
        const nomeCompleto = `${v.nome || ''} ${v.cognome || ''}`.trim() || v.matricola || 'Volontario';
        const nomeKey = normalizzaChiaveNome(nomeCompleto);
        if (nomeKey && seenNome.has(nomeKey)) continue;
        if (nomeKey) seenNome.add(nomeKey);
        const eta = nascita.year && nascita.year > 1900 && nascita.year <= nowInfo.year ? nowInfo.year - nascita.year : undefined;
        festeggiatiOggi.push({
          id: String(v.id || nomeKey || 'volontario'),
          nomeCompleto,
          nomeKey,
          qualifica: v.qualifica,
          sezione: v.sezioneAppartenenzaNome,
          eta,
        });
      }
    }

    // Destinatari: Presidenza + account con accesso a macroCategoria 'volontari'
    const destSet = new Set<string>(['presidenza@croceoro.org']);
    for (const v of listaVolontari) {
      if (!v || v.eliminato || v.approvato === false) continue;
      const em = String(v.emailNotifiche || v.email || '').trim().toLowerCase();
      if (!isValidEmail(em)) continue;
      const hasVolDb = Array.isArray(v.macroCategorieAbilitate) && v.macroCategorieAbilitate.includes('volontari');
      const isPres =
        String(v.caricaConsiglioDirettivo || '').toLowerCase().includes('presidente') ||
        String(v.qualifica || '').toLowerCase().includes('presidente');
      if (hasVolDb || isPres) destSet.add(em);
    }
    const destinatari = Array.from(destSet).slice(0, 40);

    const nuoviFesteggiati = festeggiatiOggi.filter((f) => {
      if (forzaInvio) return true;
      const keyById = `compleanno_${nowInfo.todayStr}_${f.id}`;
      const keyByName = f.nomeKey ? `compleanno_nome_${nowInfo.todayStr}_${f.nomeKey}` : '';
      return !compleanniLog[keyById] && !(keyByName && compleanniLog[keyByName]);
    });

    if (nuoviFesteggiati.length === 0 || destinatari.length === 0) {
      return {
        status: 200,
        payload: {
          ok: true,
          success: true,
          countInviati: 0,
          festeggiati: festeggiatiOggi.map(({ nomeKey: _k, ...rest }) => rest),
          destinatari,
          speditoViaSmtp: false,
          compleanniInviati: compleanniLog,
        },
      };
    }

    const nowIso = new Date().toISOString();
    for (const f of nuoviFesteggiati) {
      const record = { sentAt: nowIso, recipients: destinatari };
      compleanniLog[`compleanno_${nowInfo.todayStr}_${f.id}`] = record;
      if (f.nomeKey) compleanniLog[`compleanno_nome_${nowInfo.todayStr}_${f.nomeKey}`] = record;
    }

    const nomiOggetto = nuoviFesteggiati.map((f) => f.nomeCompleto).join(', ');
    const subject = nuoviFesteggiati.length === 1
      ? `🎂 BUON COMPLEANNO: ${nomiOggetto} (${nowInfo.todayFormatted}) - Croce Oro Massa Carrara OdV`
      : `🎂 COMPLEANNI DEL GIORNO (${nowInfo.todayFormatted}): ${nomiOggetto} - Croce Oro Massa Carrara OdV`;

    const rowsHtml = nuoviFesteggiati
      .map(
        (f) => `
          <div style="background:#fffbeb;border-left:5px solid #f59e0b;border-radius:8px;padding:12px 16px;margin:10px 0;">
            <p style="margin:0;font-size:16px;font-weight:800;color:#0f172a;">🎂 ${escapeHtml(f.nomeCompleto)}</p>
            <p style="margin:5px 0 0;font-size:13px;color:#475569;">
              ${f.eta !== undefined ? `<strong style="color:#b45309;">Compie ${escapeHtml(f.eta)} anni</strong>` : 'Compleanno oggi'}
              ${f.qualifica ? ` &bull; ${escapeHtml(f.qualifica)}` : ''}
              ${f.sezione ? ` &bull; Sezione: ${escapeHtml(f.sezione)}` : ''}
            </p>
          </div>`
      )
      .join('');

    const bodyHtml = `
      <p style="margin-top:0;">Buongiorno,<br/>nella giornata di oggi, <strong>${escapeHtml(nowInfo.todayFormatted)}</strong>, ricorre il compleanno del seguente personale associativo:</p>
      ${rowsHtml}
      <p style="font-size:12px;color:#64748b;margin-top:16px;">Email automatica inviata alla Presidenza e agli account abilitati al database Anagrafiche Volontari.</p>
    `;
    const text =
      `COMPLEANNI DEL GIORNO (${nowInfo.todayFormatted}) — Croce Oro Massa Carrara OdV\n\n` +
      nuoviFesteggiati
        .map((f) => `• ${f.nomeCompleto}${f.eta !== undefined ? ` (${f.eta} anni)` : ''}${f.sezione ? ` - ${f.sezione}` : ''}`)
        .join('\n');

    const html = wrapBrandedEmail(`Compleanni del ${nowInfo.todayFormatted}`, 'ANAGRAFICHE VOLONTARI • COMPLEANNI', bodyHtml);
    const resSend = await sendMailWithFallback({ to: destinatari, subject, text, html });

    return {
      status: 200,
      payload: {
        ok: true,
        success: true,
        countInviati: resSend.ok ? nuoviFesteggiati.length : 0,
        festeggiati: nuoviFesteggiati.map(({ nomeKey: _k, ...rest }) => rest),
        destinatari,
        speditoViaSmtp: resSend.ok,
        erroreSmtp: resSend.ok ? undefined : resSend.error,
        compleanniInviati: compleanniLog,
      },
    };
  }

  // =========================================================================
  // 12. PROMEMORIA TURNI DOMANI (/promemoria-turni/verifica & /invia-ora)
  // =========================================================================
  if (p.includes('/promemoria-turni/')) {
    const isManual = p.endsWith('/invia-ora');
    const forzaInvio = isManual || Boolean(body?.forzaInvio);
    const cloudSyncVerified = isManual || Boolean(body?.cloudSyncVerified);
    const promemoriaLog: Record<string, string> =
      body?.promemoriaGiaInviati && typeof body.promemoriaGiaInviati === 'object'
        ? { ...body.promemoriaGiaInviati }
        : {};

    if (!forzaInvio && (nowInfo.hour < 9 || !cloudSyncVerified)) {
      return {
        status: 200,
        payload: { ok: true, success: true, countInviati: 0, dettagli: [], promemoriaTurniInviati: promemoriaLog },
      };
    }

    const turni: any[] = Array.isArray(body?.turni) ? body.turni : [];
    const volontari: any[] = Array.isArray(body?.volontari) ? body.volontari : [];
    const turniDomani = turni.filter((t) => t && String(t.data || '').trim() === nowInfo.tomorrowStr);

    if (turniDomani.length === 0) {
      return {
        status: 200,
        payload: {
          ok: true,
          success: true,
          countInviati: 0,
          dettagli: [],
          messaggio: `Nessun turno programmato per domani (${formatIsoToItalianDate(nowInfo.tomorrowStr)}).`,
          promemoriaTurniInviati: promemoriaLog,
        },
      };
    }

    const volById = new Map<string, any>();
    const volByName = new Map<string, any>();
    for (const v of volontari) {
      if (!v) continue;
      if (v.id) volById.set(String(v.id), v);
      const full = `${v.nome || ''} ${v.cognome || ''}`.trim().toLowerCase();
      if (full) volByName.set(full, v);
    }

    const perAccount = new Map<
      string,
      { volKey: string; nome: string; email?: string; turni: Array<{ fascia: string; sede: string; ruolo: string; mezzo?: string; dataFmt: string }> }
    >();

    const extractAssigned = (t: any): Array<{ id?: string; nome: string; email?: string; ruolo: string }> => {
      const out: Array<{ id?: string; nome: string; email?: string; ruolo: string }> = [];
      const addSlot = (slot: any, ruoloLabel: string) => {
        if (!slot) return;
        if (typeof slot === 'string' && slot.trim()) {
          out.push({ nome: slot.trim(), ruolo: ruoloLabel });
        } else if (typeof slot === 'object') {
          const nome = String(slot.volontarioNome || slot.nomeCompleto || slot.nome || `${slot.nome || ''} ${slot.cognome || ''}`).trim();
          if (nome) out.push({ id: slot.volontarioId || slot.id, nome, email: slot.email, ruolo: String(slot.ruolo || ruoloLabel) });
        }
      };
      if (Array.isArray(t.equipaggio)) t.equipaggio.forEach((s: any) => addSlot(s, 'Equipaggio'));
      if (Array.isArray(t.assegnazioni)) t.assegnazioni.forEach((s: any) => addSlot(s, 'Volontario'));
      addSlot(t.autista, 'Autista');
      addSlot(t.caposervizio, 'Caposervizio');
      addSlot(t.caposquadra, 'Caposquadra');
      addSlot(t.soccorritore1, 'Soccorritore 1');
      addSlot(t.soccorritore2, 'Secondo Soccorritore');
      addSlot(t.terzoSoccorritore, 'Terzo Soccorritore');
      addSlot(t.operatoreCentrale, 'Operatore Centrale');
      addSlot(t.centralinista, 'Centralinista');
      addSlot(t.osservatore, 'Osservatore');
      if (Array.isArray(t.richiesteIscrizione)) {
        for (const reqItem of t.richiesteIscrizione) {
          if (reqItem && reqItem.stato === 'Approvato' && reqItem.volontarioNome) {
            out.push({
              id: reqItem.volontarioId ? String(reqItem.volontarioId) : undefined,
              nome: String(reqItem.volontarioNome).trim(),
              ruolo: reqItem.ruoloRichiesto ? String(reqItem.ruoloRichiesto) : 'Soccorritore',
            });
          }
        }
      }
      return out;
    };

    for (const t of turniDomani) {
      const dataFmt = formatIsoToItalianDate(t.data);
      const fascia = String(t.fasciaOraria || `${t.orarioInizio || '08:00'} - ${t.orarioFine || '14:00'}`);
      const sede = String(t.sedeNome || 'Sede Operativa');
      const mezzo = t.mezzoAssegnato ? String(t.mezzoAssegnato) : undefined;
      for (const a of extractAssigned(t)) {
        const volKey = String(a.id || a.nome.toLowerCase().replace(/\s+/g, '_'));
        const volRec = (a.id && volById.get(String(a.id))) || volByName.get(a.nome.toLowerCase());
        const email = a.email || volRec?.emailNotifiche || volRec?.email;
        let entry = perAccount.get(volKey);
        if (!entry) {
          entry = { volKey, nome: a.nome, email, turni: [] };
          perAccount.set(volKey, entry);
        }
        entry.turni.push({ fascia, sede, ruolo: a.ruolo, mezzo, dataFmt });
      }
    }

    let countInviati = 0;
    let validEmailTargets = 0;
    let lastSmtpError = '';
    const dettagli: any[] = [];
    for (const entry of perAccount.values()) {
      const key = `promemoria_giorno_${nowInfo.todayStr}_${entry.volKey}`;
      if (!forzaInvio && promemoriaLog[key]) continue;
      if (!isValidEmail(entry.email)) continue;
      validEmailTargets++;

      const primo = entry.turni[0];
      const subject = `📅 Promemoria Turno di Domani (${primo.dataFmt}) — ${primo.sede}`;
      const righe = entry.turni
        .map(
          (x) =>
            `<li style="margin:6px 0;"><strong>${escapeHtml(x.fascia)}</strong> &bull; ${escapeHtml(x.sede)} (Ruolo: <strong>${escapeHtml(x.ruolo)}</strong>${x.mezzo ? ` &bull; Mezzo: ${escapeHtml(x.mezzo)}` : ''})</li>`
        )
        .join('');
      const bodyHtml = `
        <p style="margin-top:0;">Ciao <strong>${escapeHtml(entry.nome)}</strong>,</p>
        <p>ti ricordiamo che domani <strong>${escapeHtml(primo.dataFmt)}</strong> sei assegnato/a al seguente turno di servizio:</p>
        <div style="background:#f8fafc;border-left:4px solid #1d1a60;padding:12px 16px;border-radius:6px;margin:12px 0;">
          <ul style="margin:0;padding-left:18px;">${righe}</ul>
        </div>
        <p style="font-size:13px;color:#475569;">Grazie per la tua disponibilit&agrave; e buon servizio!</p>
      `;
      const html = wrapBrandedEmail(`Promemoria Turno — ${primo.dataFmt}`, 'CALENDARIO TURNI OPERATIVI', bodyHtml);
      const resSend = await sendMailWithFallback({ to: entry.email, subject, html });
      if (resSend.ok) {
        promemoriaLog[key] = new Date().toISOString();
        countInviati++;
        dettagli.push({ volontario: entry.nome, data: primo.dataFmt, turni: entry.turni.length });
      } else if (resSend.error) {
        lastSmtpError = resSend.error;
      }
    }

    if (validEmailTargets > 0 && countInviati === 0 && lastSmtpError) {
      return {
        status: 502,
        payload: {
          ok: false,
          success: false,
          countInviati: 0,
          dettagli,
          error: lastSmtpError,
          promemoriaTurniInviati: promemoriaLog,
        },
      };
    }

    const messaggio =
      countInviati > 0
        ? `Inviati ${countInviati} promemoria per i turni in programma per domani.`
        : perAccount.size === 0
          ? `Trovati ${turniDomani.length} turni per domani, ma nessun volontario risulta ancora assegnato.`
          : validEmailTargets === 0
            ? `Nessun volontario di turno domani ha un indirizzo email valido in anagrafica.`
            : `Nessun nuovo promemoria da inviare per i turni di domani.`;

    return {
      status: 200,
      payload: {
        ok: true,
        success: true,
        countInviati,
        dettagli,
        messaggio,
        promemoriaTurniInviati: promemoriaLog,
      },
    };
  }

  // =========================================================================
  // 13. CONVOCAZIONE ASSEMBLEA / SONDAGGIO DIRETTIVO
  // =========================================================================
  if (p.endsWith('/notifica-convocazione-sondaggio')) {
    const kind = body?.kind === 'convocazione' ? 'convocazione' : 'sondaggio';
    const titolo = String(body?.titolo || '').trim().slice(0, 180);
    const dettagli = String(body?.dettagli || '').trim().slice(0, 1500);
    const sezioneTargetNome = String(body?.sezioneTargetNome || 'Tutte le Sezioni Territoriali').trim().slice(0, 140);
    if (!titolo) {
      return { status: 400, payload: { ok: false, success: false, error: 'Titolo mancante.' } };
    }
    const destinatari = normalizeEmailList(body?.destinatariEmails || body?.destinatari, 350);
    if (destinatari.length === 0) {
      return { status: 200, payload: { ok: true, success: true, speditoViaSmtp: false, destinatariCount: 0 } };
    }

    const isConv = kind === 'convocazione';
    const subject = isConv ? `[CONVOCAZIONE ASSEMBLEA] ${titolo}` : `[NUOVO SONDAGGIO] ${titolo}`;
    const bodyHtml = `
      <p style="margin-top:0;">Gentile Volontario/Dipendente/Socio,</p>
      <p>${isConv ? 'il Consiglio Direttivo ha pubblicato una nuova <strong>Convocazione Ufficiale</strong>:' : 'il Consiglio Direttivo ha aperto un nuovo <strong>Sondaggio Rapido</strong>:'}</p>
      <div style="background:#f8fafc;border-left:4px solid #e7b80b;padding:12px 16px;border-radius:6px;margin:14px 0;">
        <p style="margin:4px 0;font-size:15px;font-weight:bold;color:#1d1a60;">${escapeHtml(titolo)}</p>
        <p style="margin:4px 0;font-size:12px;color:#475569;"><strong>📍 Destinatari:</strong> ${escapeHtml(sezioneTargetNome)}</p>
        ${dettagli ? `<p style="margin:6px 0 0;font-size:13px;color:#334155;">${escapeHtml(dettagli).replace(/\n/g, '<br/>')}</p>` : ''}
      </div>
      <p style="font-size:13px;color:#475569;">Accedi all'App Croce Oro nella sezione <strong>Assemblee &amp; Sondaggi</strong> per confermare la presenza, delegare un socio o esprimere la tua preferenza.</p>
    `;
    const text =
      `${subject}\nDestinatari: ${sezioneTargetNome}\n\n${dettagli ? `${dettagli}\n\n` : ''}Accedi all'App Croce Oro -> Assemblee & Sondaggi.\nCroce Oro Massa Carrara OdV`;
    const html = wrapBrandedEmail(titolo, isConv ? 'CONSIGLIO DIRETTIVO • CONVOCAZIONE' : 'CONSIGLIO DIRETTIVO • SONDAGGIO', bodyHtml);

    let anySent = false;
    let lastError = '';
    for (let i = 0; i < destinatari.length; i += 70) {
      const batch = destinatari.slice(i, i + 70);
      const resBatch = await sendMailWithFallback({ to: DEFAULT_FROM_ADDR, bcc: batch, subject, text, html });
      if (resBatch.ok) anySent = true;
      else if (resBatch.error) lastError = resBatch.error;
    }
    return {
      status: anySent ? 200 : 502,
      payload: {
        ok: anySent,
        success: anySent,
        speditoViaSmtp: anySent,
        destinatariCount: destinatari.length,
        ...(lastError && !anySent ? { error: lastError } : {}),
      },
    };
  }

  // =========================================================================
  // 14. FORZATURA / MODIFICA CAUZIONE VESTIARIO (Solo destinatari regola + Allegato PDF)
  // =========================================================================
  if (p.endsWith('/notifica-forzatura-cauzione')) {
    const operatoreNome = String(body?.operatoreNome || body?.operatore || 'Operatore').slice(0, 120);
    const operatoreRuolo = String(body?.operatoreRuolo || '').slice(0, 120);
    const volontarioNome = String(body?.volontarioNome || 'Volontario').slice(0, 120);
    const volontarioMatricola = String(body?.volontarioMatricola || '').slice(0, 60);
    const volontarioQualifica = String(body?.volontarioQualifica || '').slice(0, 100);
    const isDipendente = Boolean(body?.isDipendente);
    const tipoOperazione = String(body?.tipoOperazione || 'Modifica / Esenzione Cauzione Vestiario').slice(0, 160);
    const capoNome = String(body?.capoNome || 'Voce Vestiario / DPI').slice(0, 160);
    const taglia = String(body?.taglia || '').slice(0, 40);
    const importoPrecedente = Number(body?.importoPrecedente) || 0;
    const esente = Boolean(body?.esente);
    const nuovoImporto = esente ? 0 : Math.max(0, Number(body?.nuovoImporto) || 0);
    const cauzioneTotaleAggiornata = Number(body?.cauzioneTotaleAggiornata) || 0;
    const dettagli = String(body?.dettagli || body?.dettaglio || '').slice(0, 1500);
    const dataOra = String(body?.dataOra || nowInfo.dateTimeFormatted).slice(0, 60);

    const hasExplicitDestinatari = Array.isArray(body?.destinatari);
    const explicitDest = normalizeEmailList(body?.destinatari, 30);
    const destinatari = hasExplicitDestinatari
      ? explicitDest
      : ['presidenza@croceoro.org', 'tesoreria@croceoro.org'];

    if (destinatari.length === 0) {
      return {
        status: 200,
        payload: { ok: true, success: true, speditoViaSmtp: false, destinatari: [] },
      };
    }

    const attachments: Array<{ filename: string; content: Buffer; contentType?: string; contentDisposition?: 'attachment' | 'inline' }> = [];
    const pdfB64 = typeof body?.pdfBase64 === 'string' ? body.pdfBase64 : '';
    if (pdfB64 && pdfB64.length < 8_000_000) {
      const cleanB64 = pdfB64.includes(',') ? pdfB64.split(',')[1] : pdfB64;
      const filename = String(
        body?.nomeFile || `Forzatura_Vestiario_${normalizzaChiaveNome(volontarioNome) || 'volontario'}.pdf`
      ).replace(/[^a-zA-Z0-9._-]/g, '_');
      attachments.push({
        filename,
        content: Buffer.from(cleanB64, 'base64'),
        contentType: 'application/pdf',
        contentDisposition: 'attachment',
      });
    }

    const subject = `[ALERT CAUZIONE VESTIARIO] ${tipoOperazione} — ${volontarioNome}`;
    const impAttesoTxt = `€ ${importoPrecedente.toFixed(2).replace('.', ',')}`;
    const impNuovoTxt = esente ? 'ESENTE CAUZIONE (€ 0,00)' : `€ ${nuovoImporto.toFixed(2).replace('.', ',')}`;
    const bodyHtml = `
      <div style="display:inline-block;background:#fef3c7;border:1px solid #f59e0b;border-radius:6px;padding:4px 10px;font-size:12px;font-weight:bold;color:#92400e;margin-bottom:12px;">
        ⚠️ FORZATURA / MODIFICA IMPORTO CAUZIONE VESTIARIO
      </div>
      <p style="margin:6px 0;"><strong>Operatore che ha eseguito la forzatura:</strong> ${escapeHtml(operatoreNome)}${operatoreRuolo ? ` <span style="color:#64748b;">(${escapeHtml(operatoreRuolo)})</span>` : ''}</p>
      <p style="margin:6px 0;"><strong>Soggetto interessato:</strong> ${escapeHtml(volontarioNome)} (${isDipendente ? 'Personale Dipendente' : 'Volontario'}${volontarioQualifica ? ` • ${escapeHtml(volontarioQualifica)}` : ''}${volontarioMatricola ? ` • Matr. ${escapeHtml(volontarioMatricola)}` : ''})</p>
      <p style="margin:6px 0;"><strong>Operazione:</strong> ${escapeHtml(tipoOperazione)}</p>
      <p style="margin:6px 0;"><strong>Capo / Voce interessata:</strong> ${escapeHtml(capoNome)}${taglia ? ` (Tg. ${escapeHtml(taglia)})` : ''}</p>
      <p style="margin:6px 0;"><strong>Variazione importo:</strong> ${escapeHtml(impAttesoTxt)} &rarr; <strong style="color:#b91c1c;">${escapeHtml(impNuovoTxt)}</strong></p>
      <p style="margin:6px 0;"><strong>Cauzione totale risultante in scheda:</strong> &euro; ${cauzioneTotaleAggiornata.toFixed(2).replace('.', ',')}</p>
      <p style="margin:6px 0;"><strong>Data e Ora:</strong> ${escapeHtml(dataOra)}</p>
      <div style="margin-top:12px;padding:10px 14px;background:#f8fafc;border-left:4px solid #f59e0b;border-radius:6px;font-family:monospace;font-size:12px;white-space:pre-wrap;">${escapeHtml(dettagli || 'Variazione importo registrata.')}</div>
      ${
        attachments.length > 0
          ? '<p style="margin:12px 0 0;font-size:12px;color:#0f172a;font-weight:bold;">📎 In allegato: Verbale PDF con il dettaglio completo di cosa è stato forzato, su quale volontario e chi ha effettuato la forzatura.</p>'
          : ''
      }
    `;
    const text =
      `ALERT CAUZIONE VESTIARIO — Croce Oro Massa Carrara OdV\n\n` +
      `• Operatore autore: ${operatoreNome}${operatoreRuolo ? ` (${operatoreRuolo})` : ''}\n` +
      `• Soggetto interessato: ${volontarioNome}${volontarioMatricola ? ` (${volontarioMatricola})` : ''}\n` +
      `• Operazione: ${tipoOperazione}\n` +
      `• Capo / Voce forzata: ${capoNome}${taglia ? ` (Tg. ${taglia})` : ''}\n` +
      `• Importo atteso -> Nuovo importo: ${impAttesoTxt} -> ${impNuovoTxt}\n` +
      `• Cauzione totale scheda: € ${cauzioneTotaleAggiornata.toFixed(2).replace('.', ',')}\n` +
      `• Data/Ora: ${dataOra}\n` +
      `• Dettagli: ${dettagli || '-'}` +
      (attachments.length > 0 ? '\n\nIn allegato: Verbale PDF della forzatura effettuata.' : '');
    const html = wrapBrandedEmail(subject, 'GESTIONE VOLONTARI • CAUZIONI VESTIARIO & DPI', bodyHtml);
    const resSend = await sendMailWithFallback({
      to: destinatari,
      subject,
      text,
      html,
      attachments: attachments.length > 0 ? attachments : undefined,
    });
    return {
      status: resSend.ok ? 200 : 502,
      payload: { ok: resSend.ok, success: resSend.ok, speditoViaSmtp: resSend.ok, destinatari },
    };
  }

  // =========================================================================
  // 14B. CONSEGNA ULTERIORI CAPI VESTIARIO & DPI (Email + Allegato PDF a destinatari regola)
  // =========================================================================
  if (p.endsWith('/notifica-consegna-vestiario-aggiuntivo')) {
    const operatoreNome = String(body?.operatoreNome || 'Operatore Vestiario & DPI').slice(0, 120);
    const operatoreRuolo = String(body?.operatoreRuolo || 'Accesso Vestiario & DPI').slice(0, 120);
    const volontarioNome = String(body?.volontarioNome || 'Volontario / Dipendente').slice(0, 120);
    const volontarioMatricola = String(body?.volontarioMatricola || '').slice(0, 60);
    const volontarioQualifica = String(body?.volontarioQualifica || '').slice(0, 100);
    const isDipendente = Boolean(body?.isDipendente);
    const dataOra = String(body?.dataOra || nowInfo.dateTimeFormatted).slice(0, 60);
    const cauzioneTot = Number(body?.cauzioneTotaleAggiornata) || 0;
    const capiArr: any[] = Array.isArray(body?.capiInseriti) ? body.capiInseriti.slice(0, 100) : [];

    const hasExplicitDest = Array.isArray(body?.destinatari);
    const extraDest = normalizeEmailList(body?.destinatari, 30);
    const destinatari = hasExplicitDest ? extraDest : ['presidenza@croceoro.org'];
    if (destinatari.length === 0) {
      return {
        status: 200,
        payload: { ok: true, success: true, speditoViaSmtp: false, destinatari: [] },
      };
    }

    const attachments: Array<{ filename: string; content: Buffer; contentType?: string; contentDisposition?: 'attachment' | 'inline' }> = [];
    const pdfB64 = typeof body?.pdfBase64 === 'string' ? body.pdfBase64 : '';
    if (pdfB64 && pdfB64.length < 8_000_000) {
      const cleanB64 = pdfB64.includes(',') ? pdfB64.split(',')[1] : pdfB64;
      const filename = String(body?.nomeFile || `Scheda_Vestiario_${normalizzaChiaveNome(volontarioNome) || 'volontario'}.pdf`)
        .replace(/[^a-zA-Z0-9._-]/g, '_');
      attachments.push({
        filename,
        content: Buffer.from(cleanB64, 'base64'),
        contentType: 'application/pdf',
        contentDisposition: 'attachment',
      });
    }

    const righeHtml = capiArr
      .map((c: any) => {
        const qta = Math.max(1, Number(c?.quantita) || 1);
        const cauz = c?.esenteCauzione
          ? 'Esente'
          : Number(c?.cauzioneApplicata) > 0
          ? `&euro; ${Number(c.cauzioneApplicata).toFixed(2).replace('.', ',')}`
          : '&euro; 0,00';
        return `<tr style="border-bottom:1px solid #e2e8f0;">
          <td style="padding:8px;font-weight:bold;color:#0f172a;">${escapeHtml(c?.nome || 'Capo Vestiario / DPI')}${c?.categoria ? `<br/><span style="font-size:11px;color:#64748b;font-weight:normal;">${escapeHtml(c.categoria)}</span>` : ''}</td>
          <td style="padding:8px;font-family:monospace;font-weight:bold;">${escapeHtml(c?.taglia || 'N/D')}</td>
          <td style="padding:8px;text-align:center;font-weight:bold;">${qta}</td>
          <td style="padding:8px;">${escapeHtml(c?.dataConsegna || '-')}</td>
          <td style="padding:8px;font-family:monospace;">${cauz}</td>
          <td style="padding:8px;color:#475569;font-size:12px;">${escapeHtml(c?.note || '-')}</td>
        </tr>`;
      })
      .join('');

    const subject = `[VESTIARIO & DPI] Consegna ulteriori capi a ${volontarioNome} — Croce Oro Massa Carrara`;
    const bodyHtml = `
      <div style="background:#fffbeb;border-left:4px solid #f59e0b;padding:12px 16px;border-radius:8px;margin-bottom:16px;font-size:13px;">
        <p style="margin:4px 0;"><strong>🧥 Azione eseguita:</strong> Inserimento ulteriori capi di vestiario e D.P.I. dalle voci di sistema</p>
        <p style="margin:4px 0;"><strong>👤 Operatore esecutore:</strong> ${escapeHtml(operatoreNome)} <span style="color:#64748b;">(${escapeHtml(operatoreRuolo)})</span></p>
        <p style="margin:4px 0;"><strong>🦺 Assegnatario:</strong> ${escapeHtml(volontarioNome)} (${isDipendente ? 'Personale Dipendente' : 'Volontario'}${volontarioQualifica ? ` • ${escapeHtml(volontarioQualifica)}` : ''}${volontarioMatricola ? ` • Matr. ${escapeHtml(volontarioMatricola)}` : ''})</p>
        <p style="margin:4px 0;"><strong>🕒 Data e Ora operazione:</strong> ${escapeHtml(dataOra)}</p>
        <p style="margin:4px 0;"><strong>💶 Cauzione complessiva aggiornata in scheda:</strong> &euro; ${cauzioneTot.toFixed(2).replace('.', ',')}</p>
      </div>
      ${
        capiArr.length > 0
          ? `<table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:14px;">
              <thead>
                <tr style="background:#f8fafc;border-bottom:2px solid #cbd5e1;text-align:left;color:#475569;">
                  <th style="padding:8px;">Capo / D.P.I.</th>
                  <th style="padding:8px;">Taglia</th>
                  <th style="padding:8px;text-align:center;">Q.tà</th>
                  <th style="padding:8px;">Data Consegna</th>
                  <th style="padding:8px;">Cauzione</th>
                  <th style="padding:8px;">Note</th>
                </tr>
              </thead>
              <tbody>${righeHtml}</tbody>
            </table>`
          : ''
      }
      <p style="font-size:12px;color:#334155;background:#f1f5f9;padding:10px 12px;border-radius:8px;">
        📎 <strong>Allegato PDF:</strong> In allegato alla presente email è trasmessa la <strong>Scheda Personale Vestiario &amp; D.P.I.</strong> aggiornata per <strong>${escapeHtml(volontarioNome)}</strong>.
      </p>
    `;

    const text =
      `CONSEGNA ULTERIORI CAPI VESTIARIO & DPI — Croce Oro Massa Carrara OdV\n\n` +
      `Azione eseguita: Inserimento ulteriori capi di vestiario e DPI dalle voci di sistema\n` +
      `Operatore: ${operatoreNome} (${operatoreRuolo})\n` +
      `Assegnatario: ${volontarioNome} (${isDipendente ? 'Dipendente' : 'Volontario'}${volontarioMatricola ? ` - ${volontarioMatricola}` : ''})\n` +
      `Data/Ora: ${dataOra}\n` +
      `Cauzione totale aggiornata: EUR ${cauzioneTot.toFixed(2)}\n\n` +
      capiArr
        .map(
          (c: any) =>
            `• ${Math.max(1, Number(c?.quantita) || 1)}x ${c?.nome || 'Capo'} (Tg. ${c?.taglia || 'N/D'}) — Data: ${c?.dataConsegna || '-'}${c?.note ? ` — ${c.note}` : ''}`
        )
        .join('\n') +
      `\n\nIn allegato: Scheda Vestiario & DPI aggiornata in formato PDF.`;

    const html = wrapBrandedEmail(subject, 'GESTIONE VOLONTARI • VESTIARIO & D.P.I.', bodyHtml, '#1d1a60');
    const resSend = await sendMailWithFallback({
      to: destinatari,
      subject,
      text,
      html,
      attachments: attachments.length > 0 ? attachments : undefined,
    });

    return {
      status: resSend.ok ? 200 : 502,
      payload: {
        ok: resSend.ok,
        success: resSend.ok,
        speditoViaSmtp: resSend.ok,
        inviata: resSend.ok,
        destinatari,
        allegatoIncluso: attachments.length > 0,
        ...(resSend.error && !resSend.ok ? { error: resSend.error } : {}),
      },
    };
  }

  // =========================================================================
  // 15. CANCELLAZIONE NOTE DI DEBITO (Audit Contabilità)
  // =========================================================================
  if (p.endsWith('/elimina-note-debito-notifica')) {
    const noteArr: any[] = Array.isArray(body?.noteEliminate) ? body.noteEliminate.slice(0, 60) : [];
    const operatoreNome = String(body?.operatore || 'Amministratore Contabilità').slice(0, 120);
    const motivo = String(body?.motivazione || 'Rettifica amministrativa / Cancellazione da archivio').slice(0, 500);
    const dataOra = nowInfo.dateTimeFormatted;
    const count = noteArr.length;
    const destinatari = ['presidenza@croceoro.org', 'tesoreria@croceoro.org'];

    const subject = `[NOTIFICA CONTABILITÀ] Cancellazione ${count} Nota/e di Debito dall'Archivio — Croce Oro Massa Carrara`;
    const righeHtml = noteArr.map((n: any) => `
      <tr style="border-bottom:1px solid #e2e8f0;">
        <td style="padding:8px;font-weight:bold;color:#7f1d1d;font-family:monospace;">${escapeHtml(n.numeroProgressivo || n.id || '-')}</td>
        <td style="padding:8px;">${escapeHtml(n.dataEmissione || 'N/D')}</td>
        <td style="padding:8px;">
          <strong>${escapeHtml(n.debitoreIntestatario || 'N/D')}</strong>
          ${n.partitaIvaCodiceFiscale ? `<br/><span style="color:#64748b;font-size:11px;font-family:monospace;">CF/P.IVA: ${escapeHtml(n.partitaIvaCodiceFiscale)}</span>` : ''}
        </td>
        <td style="padding:8px;color:#334155;">${escapeHtml(n.causale || 'N/D')}</td>
        <td style="padding:8px;font-weight:bold;color:#15803d;text-align:right;font-family:monospace;">&euro; ${(Number(n.importoTotale) || 0).toFixed(2)}</td>
      </tr>`).join('');

    const bodyHtml = `
      <div style="background:#fef2f2;border-left:4px solid #ef4444;padding:12px 16px;border-radius:6px;margin-bottom:16px;font-size:13px;">
        <p style="margin:4px 0;"><strong>⚠️ Evento:</strong> Rimozione definitiva di <strong>${count} nota/e di debito</strong> dall'archivio.</p>
        <p style="margin:4px 0;"><strong>👤 Operatore:</strong> ${escapeHtml(operatoreNome)}</p>
        <p style="margin:4px 0;"><strong>🕒 Data/Ora:</strong> ${escapeHtml(dataOra)}</p>
        <p style="margin:4px 0;"><strong>📝 Motivazione:</strong> ${escapeHtml(motivo)}</p>
      </div>
      ${count > 0 ? `
      <table style="width:100%;border-collapse:collapse;font-size:12px;">
        <thead>
          <tr style="background:#f8fafc;border-bottom:2px solid #cbd5e1;text-align:left;color:#475569;">
            <th style="padding:8px;">Numero</th>
            <th style="padding:8px;">Data</th>
            <th style="padding:8px;">Debitore</th>
            <th style="padding:8px;">Causale</th>
            <th style="padding:8px;text-align:right;">Importo</th>
          </tr>
        </thead>
        <tbody>${righeHtml}</tbody>
      </table>` : ''}
    `;

    const text =
      `CANCELLAZIONE NOTE DI DEBITO (${dataOra})\nOperatore: ${operatoreNome}\nMotivazione: ${motivo}\n\n` +
      noteArr.map((n: any) => `• ${n.numeroProgressivo || n.id} | ${n.debitoreIntestatario || 'N/D'} | € ${(Number(n.importoTotale) || 0).toFixed(2)} | ${n.causale || ''}`).join('\n');

    const html = wrapBrandedEmail(subject, 'AUDIT CONTABILE • RIMOZIONE NOTE DI DEBITO', bodyHtml, '#7f1d1d');
    const resSend = await sendMailWithFallback({ to: destinatari, subject, text, html });
    return {
      status: resSend.ok ? 200 : 502,
      payload: { ok: resSend.ok, success: resSend.ok, speditoViaSmtp: resSend.ok, destinatari, count },
    };
  }

  // =========================================================================
  // 16. SEGNALAZIONE GUASTO / DANNO / SINISTRO MEZZO (supporta body.guasto.*)
  // =========================================================================
  if (p.endsWith('/notifica-guasto-mezzo')) {
    const g = body?.guasto && typeof body.guasto === 'object' ? body.guasto : body || {};
    const mezzoSigla = String(g.mezzoSigla || g.mezzo || g.targa || 'Mezzo di flotta').slice(0, 80);
    const mezzoTarga = String(g.mezzoTarga || g.targa || '').slice(0, 40);
    const tipo = String(g.tipo || 'Guasto / Segnalazione').slice(0, 80);
    const gravita = String(g.gravita || g.urgenza || 'Segnalazione').slice(0, 80);
    const segnalatore = String(g.segnalatoDaNome || g.volontarioNome || g.operatore || 'Equipaggio').slice(0, 120);
    const dataOra = String(g.dataOra || nowInfo.dateTimeFormatted).slice(0, 60);
    const kmMezzo = g.kmMezzo ? String(g.kmMezzo).slice(0, 30) : 'N/D';
    const luogo = String(g.luogo || 'N/D').slice(0, 160);
    const desc = String(g.descrizione || g.note || 'Segnalazione guasto/sinistro inviata da terminale di bordo.').slice(0, 2000);
    const controparte = String(g.datiControparte || '').slice(0, 500);
    const fotoCount = Array.isArray(g.fotoBase64) ? g.fotoBase64.length : 0;
    const isCritico = gravita.toLowerCase().includes('critico') || gravita.toLowerCase().includes('fuori servizio') || Boolean(g.richiestoFermoImmediato);

    const destinatari = Array.from(
      new Set([
        'presidenza@croceoro.org',
        'mezzi@croceoro.org',
        ...normalizeEmailList(body?.destinatariEmails, 30),
        ...normalizeEmailList(body?.destinatari, 30),
      ])
    );

    const subject = `[${isCritico ? '🚨 CRITICO / FUORI SERVIZIO - ' : '🔧 '}${tipo}] Mezzo ${mezzoSigla}${mezzoTarga ? ` (${mezzoTarga})` : ''}`;
    const bodyHtml = `
      <div style="background:${isCritico ? '#fef2f2' : '#fffbeb'};border-left:4px solid ${isCritico ? '#dc2626' : '#f59e0b'};padding:12px 16px;border-radius:8px;margin-bottom:14px;font-size:13px;">
        <p style="margin:4px 0;"><strong>🚑 Mezzo:</strong> ${escapeHtml(mezzoSigla)}${mezzoTarga ? ` (${escapeHtml(mezzoTarga)})` : ''}</p>
        <p style="margin:4px 0;"><strong>🏷️ Tipo:</strong> ${escapeHtml(tipo)} &bull; <strong>⚡ Gravit&agrave;:</strong> <strong style="color:${isCritico ? '#b91c1c' : '#92400e'};">${escapeHtml(gravita)}</strong></p>
        <p style="margin:4px 0;"><strong>👤 Segnalato da:</strong> ${escapeHtml(segnalatore)} &bull; <strong>🕒 Data/Ora:</strong> ${escapeHtml(dataOra)}</p>
        <p style="margin:4px 0;"><strong>🛣️ Km:</strong> ${escapeHtml(kmMezzo)} &bull; <strong>📍 Luogo:</strong> ${escapeHtml(luogo)}</p>
        ${fotoCount > 0 ? `<p style="margin:4px 0;"><strong>📷 Foto allegate in App:</strong> ${fotoCount}</p>` : ''}
      </div>
      <div style="background:#ffffff;border:1px solid #cbd5e1;padding:12px 14px;border-radius:8px;font-size:13px;">
        <strong>Descrizione del guasto / danno:</strong>
        <p style="margin:6px 0 0;white-space:pre-wrap;">${escapeHtml(desc)}</p>
        ${controparte ? `<p style="margin:10px 0 0;color:#475569;"><strong>Controparte / Terzi:</strong> ${escapeHtml(controparte)}</p>` : ''}
      </div>
    `;
    const text =
      `SEGNALAZIONE ${tipo.toUpperCase()} — Mezzo ${mezzoSigla}${mezzoTarga ? ` (${mezzoTarga})` : ''}\n` +
      `Gravità: ${gravita}\nSegnalato da: ${segnalatore} (${dataOra})\nKm: ${kmMezzo} | Luogo: ${luogo}\nDescrizione: ${desc}\n` +
      (controparte ? `Controparte: ${controparte}\n` : '');

    const html = wrapBrandedEmail(subject, 'GESTIONE FLOTTA & MANUTENZIONE', bodyHtml, isCritico ? '#991b1b' : '#1d1a60');
    const resSend = await sendMailWithFallback({ to: destinatari, subject, text, html });
    return {
      status: resSend.ok ? 200 : 502,
      payload: { ok: resSend.ok, success: resSend.ok, speditoViaSmtp: resSend.ok, destinatari },
    };
  }

  // =========================================================================
  // 17. PRESA VISIONE BACHECA (BCC ai volontari mancanti)
  // =========================================================================
  if (p.endsWith('/notifica-presa-visione')) {
    const titolo = String(body?.titolo || body?.postTitolo || 'Comunicazione in Bacheca').slice(0, 180);
    const sezione = String(body?.sezioneTargetNome || 'Tutte le Sezioni').slice(0, 120);
    const autore = String(body?.autore || 'Direzione').slice(0, 120);
    const riepilogo = String(body?.riepilogo || body?.messaggio || '').slice(0, 1000);
    const destinatari = normalizeEmailList(body?.destinatari, 150);

    if (destinatari.length === 0) {
      return { status: 200, payload: { ok: true, success: true, speditoViaSmtp: false, count: 0 } };
    }

    const subject = `[PRESA VISIONE RICHIESTA] ${titolo}`;
    const bodyHtml = `
      <p style="margin-top:0;">Gentile Volontario,</p>
      <p>ti invitiamo ad accedere alla <strong>Bacheca</strong> dell'App Croce Oro Massa Carrara OdV per leggere e cliccare su <strong>&ldquo;Conferma Presa Visione&rdquo;</strong> sulla seguente comunicazione importante:</p>
      <div style="background:#f8fafc;border-left:4px solid #e7b80b;padding:12px 16px;border-radius:6px;margin:14px 0;">
        <p style="margin:4px 0;"><strong>📋 Comunicazione:</strong> ${escapeHtml(titolo)}</p>
        <p style="margin:4px 0;"><strong>📍 Destinatari:</strong> ${escapeHtml(sezione)}</p>
        <p style="margin:4px 0;"><strong>👤 Pubblicata da:</strong> ${escapeHtml(autore)}</p>
        ${riepilogo ? `<p style="margin:8px 0 0;color:#475569;">${escapeHtml(riepilogo)}</p>` : ''}
      </div>
    `;
    const html = wrapBrandedEmail(titolo, 'BACHECA DI SEZIONE • PRESA VISIONE', bodyHtml);
    const resSend = await sendMailWithFallback({ to: DEFAULT_FROM_ADDR, bcc: destinatari, subject, html });
    return {
      status: resSend.ok ? 200 : 502,
      payload: { ok: resSend.ok, success: resSend.ok, speditoViaSmtp: resSend.ok, count: destinatari.length },
    };
  }

  // =========================================================================
  // 17B. NUOVA COMUNICAZIONE IN BACHECA (BCC ai destinatari della sezione o a tutti)
  // =========================================================================
  if (p.endsWith('/notifica-bacheca')) {
    const titolo = String(body?.titolo || body?.postTitolo || 'Nuova Comunicazione in Bacheca').trim().slice(0, 180);
    const contenuto = String(body?.contenuto || body?.messaggio || '').trim().slice(0, 2500);
    const categoria = String(body?.categoria || 'Comunicazione Generale').trim().slice(0, 80);
    const priorita = String(body?.priorita || 'Ordinaria').trim().slice(0, 40);
    const sezioneTargetNome = String(body?.sezioneTargetNome || 'Tutte le Sezioni Territoriali').trim().slice(0, 140);
    const autore = String(body?.autore || 'Direzione').trim().slice(0, 120);
    const richiedePresaVisione = Boolean(body?.richiedePresaVisione);
    const destinatari = normalizeEmailList(body?.destinatariEmails || body?.destinatari, 350);

    if (destinatari.length === 0) {
      return { status: 200, payload: { ok: true, success: true, speditoViaSmtp: false, destinatariCount: 0 } };
    }

    const isUrgente = priorita.toLowerCase() === 'urgente';
    const subject = `${isUrgente ? '[BACHECA URGENTE] ' : '[BACHECA CROCE ORO] '}${titolo}`;
    const bodyHtml = `
      <p style="margin-top:0;">Gentile Volontario/Dipendente,</p>
      <p>&Egrave; stata pubblicata una nuova comunicazione nella <strong>Bacheca</strong> di Croce Oro Massa Carrara OdV:</p>
      <div style="background:${isUrgente ? '#fef2f2' : '#f8fafc'};border-left:4px solid ${isUrgente ? '#dc2626' : '#e7b80b'};padding:14px 16px;border-radius:6px;margin:14px 0;">
        <p style="margin:0 0 6px;font-size:15px;font-weight:bold;color:#1d1a60;">${escapeHtml(titolo)}</p>
        <p style="margin:4px 0;font-size:12px;color:#475569;">
          <strong>📂 Categoria:</strong> ${escapeHtml(categoria)} &bull;
          <strong>⚡ Priorit&agrave;:</strong> <strong style="color:${isUrgente ? '#b91c1c' : '#1e293b'};">${escapeHtml(priorita)}</strong>
        </p>
        <p style="margin:4px 0;font-size:12px;color:#475569;">
          <strong>📍 Destinatari:</strong> ${escapeHtml(sezioneTargetNome)} &bull;
          <strong>👤 Pubblicata da:</strong> ${escapeHtml(autore)}
        </p>
        ${contenuto ? `<div style="margin-top:10px;padding-top:10px;border-top:1px solid #e2e8f0;font-size:13px;color:#1e293b;white-space:pre-wrap;">${escapeHtml(contenuto)}</div>` : ''}
      </div>
      ${
        richiedePresaVisione
          ? `<p style="background:#fffbeb;border:1px solid #fcd34d;border-radius:6px;padding:10px 12px;font-size:12.5px;color:#92400e;"><strong>✍️ Presa Visione Richiesta:</strong> accedi alla Bacheca in App per leggere la comunicazione e cliccare su <strong>&ldquo;Conferma Presa Visione&rdquo;</strong>.</p>`
          : `<p style="font-size:13px;color:#475569;">Accedi all'App Croce Oro nella sezione <strong>Bacheca</strong> per leggere la comunicazione completa e gli eventuali allegati.</p>`
      }
    `;
    const text =
      `${subject}\n\n` +
      `Categoria: ${categoria} | Priorità: ${priorita}\n` +
      `Destinatari: ${sezioneTargetNome} | Pubblicata da: ${autore}\n\n` +
      `${contenuto}\n\n` +
      (richiedePresaVisione ? `PRESA VISIONE RICHIESTA: accedi all'App Croce Oro -> Bacheca per confermare la lettura.\n` : `Accedi all'App Croce Oro -> Bacheca per leggere la comunicazione completa.\n`) +
      `Croce Oro Massa Carrara OdV`;
    const html = wrapBrandedEmail(
      titolo,
      isUrgente ? 'BACHECA DI SEZIONE • AVVISO URGENTE' : 'BACHECA DI SEZIONE • NUOVA COMUNICAZIONE',
      bodyHtml,
      isUrgente ? '#991b1b' : '#1d1a60'
    );

    let anySent = false;
    let lastError = '';
    for (let i = 0; i < destinatari.length; i += 70) {
      const batch = destinatari.slice(i, i + 70);
      const resBatch = await sendMailWithFallback({ to: DEFAULT_FROM_ADDR, bcc: batch, subject, text, html });
      if (resBatch.ok) anySent = true;
      else if (resBatch.error) lastError = resBatch.error;
    }
    return {
      status: anySent ? 200 : 502,
      payload: {
        ok: anySent,
        success: anySent,
        speditoViaSmtp: anySent,
        destinatariCount: destinatari.length,
        ...(lastError && !anySent ? { error: lastError } : {}),
      },
    };
  }

  // =========================================================================
  // 18. ALTRI INVII DIRETTI (Sollecito PIN, Reset PIN, Tesoreria, Guida App) + Fallback Strutturato
  // =========================================================================
  let subject = 'Notifica Croce Oro Massa Carrara OdV';
  let badge = 'SISTEMA AUTOMATIZZATO CROCE ORO';
  let bodyHtml = '';
  let recipients: string[] = [];
  const attachments: Array<{ filename: string; content: Buffer; contentType?: string }> = [];

  if (p.endsWith('/invia-sollecito-firma-pin')) {
    if (Array.isArray(body?.volontari)) {
      const operatoreNome = String(body?.operatoreNome || 'Amministratore Centrale').trim();
      const listaSorgente: any[] = body.volontari;

      const isRootAdmin = (v: any): boolean => {
        if (!v) return true;
        const id = String(v.id || '').trim();
        const nome = String(v.nome || '').toLowerCase();
        const cognome = String(v.cognome || '').toLowerCase();
        return (
          Boolean(v.isAdmin) ||
          id === 'vol-admin' ||
          id === 'admin-centrale-root' ||
          nome.includes('amministratore') ||
          cognome.includes('amministratore')
        );
      };

      const isFirmaMancanteServer = (v: any): boolean => {
        if (!v || isRootAdmin(v)) return false;
        return typeof v.firmaBase64 !== 'string' || v.firmaBase64.trim().length < 20;
      };

      const isEmailReale = (rawEmail: any): boolean => {
        const email = String(rawEmail || '').trim().toLowerCase();
        if (!isValidEmail(email)) return false;
        const placeholderPatterns = [
          'nomail@',
          '@nomail.',
          'nessuna@',
          '@nessuna.',
          'nessuno@',
          'nonpresente',
          'nondisponibile',
          'example.',
          'test@test',
          'prova@prova',
          'fake@',
          'nd@nd.',
        ];
        return !placeholderPatterns.some((pat) => email.includes(pat));
      };

      const targetsSenzaFirma = listaSorgente.filter((v: any) => isFirmaMancanteServer(v));
      const accountConFirmaMaPin0000 = listaSorgente
        .filter((v: any) => !isRootAdmin(v) && !isFirmaMancanteServer(v) && String(v.pin || '').trim() === '0000')
        .map((v: any) => ({
          id: String(v.id || ''),
          nome: `${v.nome || ''} ${v.cognome || ''}`.trim(),
          email: String(v.email || '').trim(),
        }));

      const emailsInviate: Array<{ id: string; nome: string; email: string; pinEmergenza: boolean }> = [];
      const emailsSaltate: Array<{ id: string; nome: string; email: string; motivo: string; pinEmergenza: boolean }> = [];
      const erroriSmtp: Array<{ id: string; nome: string; email: string; errore: string }> = [];

      const smtpSession = await createVerifiedBulkSmtpTransporter();

      try {
        for (const vol of targetsSenzaFirma) {
          const nomeCompleto = `${vol.nome || ''} ${vol.cognome || ''}`.trim() || 'Volontario';
          const emailDest = String(vol.emailNotifiche || vol.email || '').trim();
          const hasPin0000 = String(vol.pin || '').trim() === '0000';

          if (!isEmailReale(emailDest)) {
            emailsSaltate.push({
              id: String(vol.id || ''),
              nome: nomeCompleto,
              email: emailDest || '(nessuna email)',
              motivo: !emailDest ? 'Indirizzo email assente' : 'Indirizzo email segnaposto/non valido',
              pinEmergenza: hasPin0000,
            });
            continue;
          }

          if (!smtpSession.transporter) {
            erroriSmtp.push({
              id: String(vol.id || ''),
              nome: nomeCompleto,
              email: emailDest,
              errore: smtpSession.error || 'Servizio SMTP non connesso',
            });
            continue;
          }

          const oggetto = hasPin0000
            ? `[Croce Oro Massa Carrara] AZIONE OBBLIGATORIA: Caricamento Firma sull'App e Cambio PIN 0000`
            : `[Croce Oro Massa Carrara] AZIONE OBBLIGATORIA: Caricamento Firma Digitale sull'App`;

          const testoEmail =
            `Gentile ${nomeCompleto},\n\n` +
            `ti informiamo che sul tuo profilo operativo dell'App Croce Oro Massa Carrara OdV non risulta ancora caricata la tua FIRMA DIGITALE.\n\n` +
            `COSA DEVI FARE SUBITO:\n` +
            `1) Se NON hai ancora effettuato l'accesso all'App: apri l'App ed effettua il LOGIN con il tuo account.\n` +
            `2) Se HAI GIÀ effettuato l'accesso sull'App: esci e rientra effettuando subito LOGOUT e poi nuovamente LOGIN.\n\n` +
            `Appena effettuerai il login, il sistema ti guiderà obbligatoriamente a:\n` +
            `- Caricare o disegnare la tua firma digitale autografa sull'App (obbligatoria per accedere e per tutti i fogli di viaggio / verbali).\n` +
            (hasPin0000
              ? `- Sostituire obbligatoriamente il tuo attuale PIN di emergenza (0000) con un nuovo PIN personale a 4 cifre.\n\n`
              : `- Inoltre, per chi utilizza ancora il PIN di emergenza 0000, al login sarà richiesto obbligatoriamente di cambiarlo con un nuovo PIN personale a 4 cifre.\n\n`) +
            `Grazie per la collaborazione.\n` +
            `Croce Oro Massa Carrara OdV - Centrale Operativa & Sistemi Automatizzati`;

          const boxPinHtml = hasPin0000
            ? `
              <div style="background-color: #fef2f2; border: 2px solid #dc2626; border-radius: 10px; padding: 16px; margin: 18px 0;">
                <p style="margin: 0 0 6px 0; font-size: 13px; font-weight: 900; color: #991b1b; text-transform: uppercase;">
                  🔐 Obbligo Cambio PIN di Emergenza (0000)
                </p>
                <p style="margin: 0; font-size: 13px; color: #7f1d1d; line-height: 1.55;">
                  Sul tuo profilo risulta ancora attivo il <strong>PIN di emergenza 0000</strong>. Al momento del login ti verrà richiesto obbligatoriamente di impostare un <strong>nuovo PIN personale a 4 cifre</strong> diverso da 0000.
                </p>
              </div>`
            : `
              <div style="background-color: #f8fafc; border-left: 4px solid #64748b; border-radius: 6px; padding: 12px 14px; margin: 18px 0; font-size: 12px; color: #475569;">
                🔐 <strong>Nota sicurezza PIN:</strong> per chi ha ancora il PIN di emergenza <strong>0000</strong>, al login sarà obbligatorio sostituirlo subito con un nuovo PIN personale a 4 cifre.
              </div>`;

          const sollecitoBodyHtml = `
            <h2 style="margin-top: 0; font-size: 17px; color: #1d1a60; font-weight: 800;">
              ✍️ Caricamento Firma Digitale Obbligatorio sull&apos;App
            </h2>
            <p style="font-size: 14px; color: #334155;">Gentile <strong>${escapeHtml(nomeCompleto)}</strong>,</p>
            <p style="font-size: 14px; color: #334155;">
              ad oggi sul tuo profilo nell&apos;App della <strong>Croce Oro Massa Carrara OdV</strong> non risulta ancora caricata la tua <strong>firma digitale</strong>.
            </p>
            <div style="background-color: #fffbeb; border: 2px solid #f59e0b; border-radius: 10px; padding: 16px; margin: 18px 0;">
              <p style="margin: 0 0 8px 0; font-size: 13px; font-weight: 900; color: #92400e; text-transform: uppercase;">
                📲 Procedura richiesta subito
              </p>
              <ul style="margin: 0; padding-left: 18px; font-size: 13px; color: #78350f; line-height: 1.6;">
                <li style="margin-bottom: 6px;"><strong>Se non hai ancora fatto accesso all&apos;App:</strong> apri l&apos;App ed effettua il <strong>Login</strong>.</li>
                <li style="margin-bottom: 6px;"><strong>Se hai già fatto accesso sull&apos;App:</strong> esci e rientra facendo subito <strong>Logout</strong> e poi nuovamente <strong>Login</strong>.</li>
                <li><strong>Al login</strong> il sistema ti chiederà <strong>obbligatoriamente</strong> di caricare una foto/scansione della tua firma oppure di disegnarla direttamente sullo schermo.</li>
              </ul>
            </div>
            ${boxPinHtml}
            <p style="font-size: 13px; color: #475569; margin-bottom: 0;">
              Grazie per la collaborazione.<br/>
              <strong>Centrale Operativa - Croce Oro Massa Carrara OdV</strong>
            </p>`;

          const htmlEmail = wrapBrandedEmail(
            oggetto,
            'CENTRALE OPERATIVA • COMUNICAZIONE OBBLIGATORIA ACCOUNT APP',
            sollecitoBodyHtml
          );

          try {
            await smtpSession.transporter.sendMail({
              from: {
                name: MITTENTE_UFFICIALE,
                address: DEFAULT_FROM_ADDR,
              },
              sender: DEFAULT_FROM_ADDR,
              replyTo: DEFAULT_FROM_ADDR,
              envelope: {
                from: DEFAULT_FROM_ADDR,
                to: [emailDest],
              },
              to: emailDest,
              subject: sanitizeHeaderValue(oggetto, 200),
              text: testoEmail,
              html: htmlEmail,
            });
            emailsInviate.push({
              id: String(vol.id || ''),
              nome: nomeCompleto,
              email: emailDest,
              pinEmergenza: hasPin0000,
            });
          } catch (errSend: any) {
            erroriSmtp.push({
              id: String(vol.id || ''),
              nome: nomeCompleto,
              email: emailDest,
              errore: errSend?.message || 'Errore invio SMTP',
            });
          }
        }
      } finally {
        try {
          smtpSession.transporter?.close();
        } catch {}
      }

      const nowInfo = getItalianDateInfo(new Date());
      const campaign = {
        id: `sollecito-firma-pin-${Date.now()}`,
        createdAt: Date.now(),
        dataOra: nowInfo.dateTimeFormatted,
        inviatoDa: operatoreNome,
        titolo: '✍️ Firma Digitale Obbligatoria & Controllo PIN',
        messaggio:
          "Sul tuo profilo non risulta ancora caricata la firma digitale. Se hai già effettuato l'accesso in App, esci subito facendo LOGOUT e rientra facendo LOGIN (oppure fai accesso se non l'hai ancora fatto): al login dovrai obbligatoriamente caricare la tua firma e cambiare il PIN se hai ancora 0000.",
        targetIds: targetsSenzaFirma.map((v: any) => String(v.id)),
        includiTuttiSenzaFirma: true,
        totaleDestinatari: targetsSenzaFirma.length,
        emailsInviateCount: emailsInviate.length,
      };

      return {
        status: 200,
        payload: {
          ok: true,
          success: true,
          campaign,
          totaleSenzaFirma: targetsSenzaFirma.length,
          destinatariSenzaFirma: targetsSenzaFirma.map((v: any) => ({
            id: String(v.id || ''),
            nome: `${v.nome || ''} ${v.cognome || ''}`.trim(),
            email: String(v.email || '').trim(),
            pinEmergenza: String(v.pin || '').trim() === '0000',
          })),
          accountConFirmaMaPin0000,
          emailsInviate,
          emailsSaltate,
          erroriSmtp,
        },
      };
    }

    const nome = escapeHtml(body?.volontarioNome || body?.nome || 'Volontario');
    const motivo = escapeHtml(body?.motivo || body?.messaggio || 'Completamento firma digitale e aggiornamento PIN personale');
    const urlApp = safeHttpsUrl(body?.appUrl, 'https://www.croceoro.org');
    subject = '⚠️ Sollecito adeguamento profilo — Croce Oro Massa Carrara';
    badge = 'ADEGUAMENTO PROFILO VOLONTARIO';
    bodyHtml = `<p>Gentile <strong>${nome}</strong>,</p>
      <p>&egrave; richiesto il completamento del tuo profilo operativo: <strong>${motivo}</strong>.</p>
      <p>Accedi all'app Croce Oro all'indirizzo <a href="${escapeHtml(urlApp)}" style="color:#1d1a60;font-weight:bold;">${escapeHtml(urlApp)}</a> per completare subito l'operazione.</p>`;
    recipients = collectRecipients(body);
  } else if (p.endsWith('/invia-email-invito-reset-pin')) {
    const nome = escapeHtml(body?.nomeCompleto || body?.volontarioNome || 'Volontario');
    const pinProv = escapeHtml(body?.pinProvvisorio || '');
    const link = safeHttpsUrl(body?.resetUrl, 'https://www.croceoro.org');
    subject = '🔐 Attivazione / Reset PIN Personale — Croce Oro Massa Carrara';
    badge = 'SICUREZZA ACCESSO';
    bodyHtml = `<p>Gentile <strong>${nome}</strong>,</p>
      <p>&egrave; stato predisposto il ripristino del tuo PIN di accesso personale all'app Croce Oro Massa Carrara.</p>
      ${pinProv ? `<p>PIN provvisorio di verifica: <strong style="font-size:18px;letter-spacing:2px;">${pinProv}</strong></p>` : ''}
      <p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;background:#1d1a60;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;">Imposta nuovo PIN personale</a></p>`;
    recipients = collectRecipients(body);
  } else if (
    p.endsWith('/invia-email-tesoreria') ||
    p.endsWith('/invia-email-ricevuta-tesoriere')
  ) {
    const oggetto = String(body?.oggetto || body?.subject || 'Documento Contabile / Tesoreria — Croce Oro Massa Carrara');
    const testo = escapeHtml(body?.testo || body?.messaggio || body?.descrizione || 'In allegato il documento generato dal gestionale Croce Oro.');
    subject = sanitizeHeaderValue(oggetto);
    badge = 'TESORERIA & CONTABILITÀ';
    bodyHtml = `<p>${testo.replace(/\n/g, '<br/>')}</p>`;
    recipients = collectRecipients(body, [defaultTreasuryEmail]);
    const pdfB64 = typeof body?.pdfBase64 === 'string' ? body.pdfBase64 : typeof body?.allegatoBase64 === 'string' ? body.allegatoBase64 : '';
    if (pdfB64 && pdfB64.length < 8_000_000) {
      const cleanB64 = pdfB64.includes(',') ? pdfB64.split(',')[1] : pdfB64;
      const filename = String(body?.nomeFile || body?.fileName || 'documento_croce_oro.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
      attachments.push({
        filename,
        content: Buffer.from(cleanB64, 'base64'),
        contentType: 'application/pdf',
      });
    }
  } else if (p.endsWith('/invia-email-guida-installazione')) {
    const oggetto = String(
      body?.oggetto ||
        '📱 Guida Installazione App Croce Oro (Apple & Android • Chrome & Safari) — PDF Ufficiale'
    );
    const urlApp = safeHttpsUrl(body?.appUrl, 'https://croce-oro-massa-carrarra.vercel.app/');
    const mittenteNome = escapeHtml(body?.operatore || 'Presidenza / Sistemi Informativi');
    subject = sanitizeHeaderValue(oggetto);
    badge = 'GUIDA INSTALLAZIONE APP (SOP-00)';
    bodyHtml = `<p>In allegato trovi il documento <strong>PDF ufficiale</strong> della guida passo-passo per scaricare e installare l'applicazione <strong>Croce Oro Massa Carrara OdV</strong>.</p>
      <p style="background:#f8fafc;border-left:4px solid #e7b80b;padding:10px 14px;border-radius:6px;">
        <strong>Indirizzo ufficiale app:</strong> <a href="${escapeHtml(urlApp)}" style="color:#1d1a60;font-weight:bold;">${escapeHtml(urlApp)}</a><br/>
        <strong>Dispositivi coperti:</strong> Apple (iPhone / iPad) con Safari e Google Chrome &bull; Android con Google Chrome e altri browser.<br/>
        <strong>Archivio in App:</strong> Consultabile anche in <em>Archivio Documenti &amp; Procedure Operative (SOP)</em>.
      </p>
      <p style="font-size:12px;color:#64748b;">Invio richiesto da: ${mittenteNome}</p>`;
    recipients = collectRecipients(body, ['presidenza@croceoro.org']);
    const pdfB64 =
      typeof body?.pdfBase64 === 'string'
        ? body.pdfBase64
        : typeof body?.allegatoBase64 === 'string'
          ? body.allegatoBase64
          : '';
    if (pdfB64 && pdfB64.length < 8_000_000) {
      const cleanB64 = pdfB64.includes(',') ? pdfB64.split(',')[1] : pdfB64;
      const filename = String(
        body?.nomeFile || body?.fileName || 'Guida_Installazione_App_Croce_Oro.pdf'
      ).replace(/[^a-zA-Z0-9._-]/g, '_');
      attachments.push({
        filename,
        content: Buffer.from(cleanB64, 'base64'),
        contentType: 'application/pdf',
      });
    }
  } else {
    // Structured fallback so no future route ever sends an empty generic email
    const slug = p.split('/').filter(Boolean).pop() || 'sistema';
    const rawTitle = String(
      body?.oggetto || body?.subject || body?.titolo || `Notifica Operativa (${slug})`
    );
    const rawMsg = String(
      body?.messaggio || body?.testo || body?.descrizione || body?.riepilogo || ''
    ).trim();

    const SENSITIVE_KEY_RE = /pin|pass|secret|token|auth|base64|foto|allegato|pdf|cloudlog/i;
    const summaryRows =
      body && typeof body === 'object'
        ? Object.entries(body)
            .filter(([k, v]) => {
              if (SENSITIVE_KEY_RE.test(k)) return false;
              return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
            })
            .slice(0, 15)
            .map(
              ([k, v]) =>
                `<tr><td style="padding:6px 10px;font-weight:bold;color:#475569;border-bottom:1px solid #e2e8f0;">${escapeHtml(k)}</td><td style="padding:6px 10px;color:#0f172a;border-bottom:1px solid #e2e8f0;">${escapeHtml(String(v).slice(0, 400))}</td></tr>`
            )
            .join('')
        : '';

    subject = sanitizeHeaderValue(rawTitle);
    badge = 'CENTRALE OPERATIVA & GESTIONALE';
    bodyHtml = `
      ${rawMsg ? `<p style="margin-top:0;">${escapeHtml(rawMsg).replace(/\n/g, '<br/>')}</p>` : ''}
      ${summaryRows ? `<table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:10px;"><tbody>${summaryRows}</tbody></table>` : '<p>Aggiornamento operativo dal gestionale Croce Oro Massa Carrara OdV.</p>'}
    `;
    recipients = collectRecipients(body, [defaultAdminEmail]);
  }

  if (recipients.length === 0) {
    return {
      status: 400,
      payload: {
        ok: false,
        success: false,
        inviata: false,
        error: 'Nessun indirizzo email destinatario valido specificato.',
      },
    };
  }

  const html = wrapBrandedEmail(subject, badge, bodyHtml);
  let sentCount = 0;
  const failed: string[] = [];

  for (const recipient of recipients) {
    const resSend = await sendMailWithFallback({
      to: recipient,
      subject,
      html,
      attachments: attachments.length > 0 ? attachments : undefined,
    });
    if (resSend.ok) sentCount++;
    else failed.push(recipient);
  }

  if (sentCount === 0) {
    return {
      status: 502,
      payload: {
        ok: false,
        success: false,
        inviata: false,
        inviate: 0,
        error: 'Invio SMTP fallito verso tutti i destinatari. Verifica credenziali e server SMTP.',
      },
    };
  }

  return {
    status: 200,
    payload: {
      ok: true,
      success: true,
      inviata: true,
      inviate: sentCount,
      fallite: failed.length,
    },
  };
}

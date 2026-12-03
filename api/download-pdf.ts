// Vercel Serverless Function: POST /api/download-pdf
// Restituisce un PDF con Content-Disposition: attachment per fallback download su browser restrittivi.
// Valida rigorosamente l'origine, la firma binaria %PDF- e sanitizza il nome file.
import type { IncomingMessage, ServerResponse } from 'http';
import { applyStrictCors } from '../server-lib/apiAuth.js';

const MAX_BODY_BYTES = 4_200_000; // Compatibile con il limite payload Vercel Serverless

async function readRawBody(req: IncomingMessage & { body?: any }): Promise<{ pdfBase64?: string; filename?: string }> {
  if (req.body && typeof req.body === 'object') {
    return {
      pdfBase64: typeof req.body.pdfBase64 === 'string' ? req.body.pdfBase64 : undefined,
      filename: typeof req.body.filename === 'string' ? req.body.filename : undefined,
    };
  }
  if (typeof req.body === 'string') {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (contentType.includes('application/json')) {
      try {
        const parsed = JSON.parse(req.body);
        return {
          pdfBase64: typeof parsed?.pdfBase64 === 'string' ? parsed.pdfBase64 : undefined,
          filename: typeof parsed?.filename === 'string' ? parsed.filename : undefined,
        };
      } catch {
        return {};
      }
    }
    const params = new URLSearchParams(req.body);
    return {
      pdfBase64: params.get('pdfBase64') || undefined,
      filename: params.get('filename') || undefined,
    };
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let aborted = false;

    req.on('data', (chunk: Buffer | string) => {
      if (aborted) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > MAX_BODY_BYTES) {
        aborted = true;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(buf);
    });
    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
    req.on('end', () => {
      if (aborted) return;
      const raw = Buffer.concat(chunks).toString('utf8');
      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      if (contentType.includes('application/json')) {
        try {
          const parsed = JSON.parse(raw);
          resolve({
            pdfBase64: typeof parsed?.pdfBase64 === 'string' ? parsed.pdfBase64 : undefined,
            filename: typeof parsed?.filename === 'string' ? parsed.filename : undefined,
          });
        } catch {
          resolve({});
        }
        return;
      }
      const params = new URLSearchParams(raw);
      resolve({
        pdfBase64: params.get('pdfBase64') || undefined,
        filename: params.get('filename') || undefined,
      });
    });
  });
}

function sanitizePdfFilename(raw?: string): string {
  const cleaned = String(raw || 'Documento.pdf')
    .replace(/[^a-zA-Z0-9_.-]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 120);
  if (!cleaned) return 'Documento.pdf';
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
}

export default async function handler(
  req: IncomingMessage & { method?: string; body?: any },
  res: ServerResponse & { status?: (code: number) => any; send?: (data: any) => any; json?: (data: any) => any }
) {
  if (!applyStrictCors(req, res, 'POST, OPTIONS')) {
    res.statusCode = 403;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ ok: false, error: 'Origine non autorizzata.' }));
  }

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Allow', 'POST, OPTIONS');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ ok: false, error: 'Metodo non consentito.' }));
  }

  try {
    const { pdfBase64, filename } = await readRawBody(req);
    if (!pdfBase64) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.end('Dati PDF mancanti.');
    }

    const cleanB64 = String(pdfBase64).replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
    if (!/^[A-Za-z0-9+/=]+$/.test(cleanB64)) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.end('Formato base64 non valido.');
    }

    const buffer = Buffer.from(cleanB64, 'base64');
    if (buffer.length < 8 || buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.end('Il contenuto fornito non è un documento PDF valido.');
    }

    const safeName = sanitizePdfFilename(filename);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    return res.end(buffer);
  } catch (err: any) {
    if (err?.message === 'PAYLOAD_TOO_LARGE') {
      res.statusCode = 413;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.end('Documento PDF troppo grande per il download server.');
    }
    console.error('Errore endpoint Vercel /api/download-pdf:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.end('Errore elaborazione download PDF.');
  }
}

// Vercel Serverless Function: /api/promemoria-turni/[action] (invia-ora, verifica, sync-log)
// Necessaria su Vercel perché [...slug].ts cattura un solo segmento (/api/<nome>), non /api/promemoria-turni/<azione>.
import type { IncomingMessage, ServerResponse } from 'http';
import { applyStrictCors, readJsonBody, verifyApiCaller } from '../../server-lib/apiAuth.js';
import { handleServerlessEmailRoute } from '../../server-lib/smtpMailer.js';

export default async function handler(
  req: IncomingMessage & { method?: string; url?: string; query?: Record<string, any>; body?: any },
  res: ServerResponse & { status?: (code: number) => any; json?: (data: any) => any }
) {
  const send = (status: number, data: any) => {
    if (typeof res.status === 'function' && typeof res.json === 'function') {
      return res.status(status).json(data);
    }
    res.statusCode = status;
    return res.end(JSON.stringify(data));
  };

  if (!applyStrictCors(req, res, 'GET, POST, OPTIONS')) {
    return send(403, { ok: false, success: false, error: 'Origine non autorizzata.' });
  }
  res.setHeader('X-Sync-Mode', 'cloud-firestore');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  const rawAction = String(
    req.query?.action || (req.url || '').split('?')[0].split('/').filter(Boolean).pop() || ''
  )
    .trim()
    .toLowerCase();
  const pathname = `/api/promemoria-turni/${rawAction}`;

  if (req.method !== 'POST') {
    return send(405, { ok: false, success: false, error: 'Metodo non consentito. Usa POST.' });
  }

  const caller = await verifyApiCaller(req);
  if (!caller.authorized) {
    return send(401, {
      ok: false,
      success: false,
      inviata: false,
      error: caller.reason || 'Non autorizzato',
    });
  }

  const body = await readJsonBody(req, 10_000_000);
  const result = await handleServerlessEmailRoute(pathname, body);
  return send(result.status, result.payload);
}

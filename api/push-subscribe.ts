// Vercel Serverless Function: POST /api/push-subscribe
// Registra e conferma la sottoscrizione Push (persistenza duale su Firestore + database server Postgres)
import type { IncomingMessage, ServerResponse } from 'http';
import { applyStrictCors, readJsonBody } from '../server-lib/apiAuth.js';
import { saveServerPushSubscription } from '../server-lib/pinSyncStore.js';

export default async function handler(
  req: IncomingMessage & { method?: string; body?: any },
  res: ServerResponse & { status?: (code: number) => any; json?: (data: any) => any }
) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  const originAllowed = applyStrictCors(req, res, 'POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.statusCode = originAllowed ? 204 : 403;
    return res.end();
  }

  let savedServer = false;
  try {
    const body = await readJsonBody(req, 64_000);
    const sub = body?.subscription && typeof body.subscription === 'object' ? body.subscription : body;
    const endpoint = typeof sub?.endpoint === 'string' ? sub.endpoint.trim() : '';
    const p256dh = typeof sub?.keys?.p256dh === 'string' ? sub.keys.p256dh.trim() : typeof sub?.p256dh === 'string' ? sub.p256dh.trim() : '';
    const auth = typeof sub?.keys?.auth === 'string' ? sub.keys.auth.trim() : typeof sub?.auth === 'string' ? sub.auth.trim() : '';
    if (endpoint.startsWith('https://') && p256dh && auth) {
      savedServer = await saveServerPushSubscription({
        endpoint,
        p256dh,
        auth,
        role: typeof body?.role === 'string' ? body.role : 'volontario',
        volontarioId: typeof body?.volontarioId === 'string' ? body.volontarioId : '',
        volontarioNome: typeof body?.volontarioNome === 'string' ? body.volontarioNome : '',
      });
    }
  } catch {}

  const payload = { success: true, mode: savedServer ? 'cloud-firestore+server' : 'cloud-firestore' };
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(200).json(payload);
  }
  res.statusCode = 200;
  return res.end(JSON.stringify(payload));
}

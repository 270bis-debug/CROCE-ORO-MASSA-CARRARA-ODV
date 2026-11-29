// Vercel Serverless Function: GET /api/sync
import type { IncomingMessage, ServerResponse } from 'http';
import { applyStrictCors } from '../server-lib/apiAuth.js';

export default function handler(
  req: IncomingMessage & { method?: string },
  res: ServerResponse & { status?: (code: number) => any; json?: (data: any) => any }
) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  const originAllowed = applyStrictCors(req, res, 'GET, POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.statusCode = originAllowed ? 204 : 403;
    return res.end();
  }

  const payload = {
    ok: true,
    mode: 'cloud-firestore',
    requiresFirebaseAuth: true,
    state: null,
    timestamp: new Date().toISOString(),
  };

  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(200).json(payload);
  }
  res.statusCode = 200;
  return res.end(JSON.stringify(payload));
}

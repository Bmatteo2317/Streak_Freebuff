// GET /api/streak: legge la streak reale da Freebuff.
// Il token arriva dal browser (Authorization) oppure, se il sito e solo tuo,
// dalla variabile d'ambiente FREEBUFF_TOKEN su Vercel.
import { API_BASE, sendJson, timeout } from './_freebuff.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'method' });
    return;
  }

  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const auth = token || process.env.FREEBUFF_TOKEN || '';

  if (!auth) {
    sendJson(res, 401, { error: 'no_token' });
    return;
  }

  let upstream;
  try {
    upstream = await fetch(`${API_BASE}/api/v1/freebuff/streak`, {
      headers: { authorization: `Bearer ${auth}`, accept: 'application/json' },
      signal: timeout(),
    });
  } catch {
    sendJson(res, 502, { error: 'network' });
    return;
  }

  if (upstream.status === 401 || upstream.status === 403) {
    sendJson(res, 401, { error: 'unauthorized' });
    return;
  }

  if (!upstream.ok) {
    sendJson(res, 502, { error: 'upstream', status: upstream.status });
    return;
  }

  let data;
  try {
    data = await upstream.json();
  } catch {
    sendJson(res, 502, { error: 'bad_json' });
    return;
  }

  const raw = Number(data && data.streak);
  const streak = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  const todayUsed = data?.todayUsed === true || (typeof data?.todayUsed === 'number' && data.todayUsed > 0);

  sendJson(res, 200, {
    streak,
    todayUsed,
    lastUsageDate: typeof data?.lastUsageDate === 'string' ? data.lastUsageDate : null,
    timeZone: typeof data?.timeZone === 'string' ? data.timeZone : null,
    nextResetAt: typeof data?.nextResetAt === 'string' ? data.nextResetAt : null,
    fetchedAt: new Date().toISOString(),
  });
}

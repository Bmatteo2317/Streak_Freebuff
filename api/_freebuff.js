// Funzioni in comune per le due rotte server.
// Il browser non puo chiamare Freebuff direttamente (niente CORS), quindi
// passiamo da qui: il server parla con Freebuff e restituisce solo i numeri.

// Chi fornisce i dati della streak.
export const API_BASE = (process.env.FREEBUFF_BASE_URL || 'https://www.codebuff.com').replace(/\/+$/, '');

// Chi gestisce l'accesso (link e token). Per Freebuff e freebuff.com.
export const LOGIN_BASE = (process.env.FREEBUFF_LOGIN_BASE_URL || 'https://freebuff.com').replace(/\/+$/, '');

export function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(body);
}

export async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8').trim();
  return text ? JSON.parse(text) : {};
}

export function timeout(ms = 12000) {
  return AbortSignal.timeout(ms);
}

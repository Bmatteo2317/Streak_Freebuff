// Accesso al tuo account Freebuff, senza copiare token a mano.
// POST /api/login { fingerprintId }  -> { loginUrl, fingerprintHash, expiresAt }
// GET  /api/login?...                -> { pending: true } oppure { token }
import { LOGIN_BASE, readJson, sendJson, timeout } from './_freebuff.js';

export default async function handler(req, res) {
  if (req.method === 'POST') {
    let body;
    try {
      body = await readJson(req);
    } catch {
      sendJson(res, 400, { error: 'bad_json' });
      return;
    }

    const fingerprintId = String(body?.fingerprintId || '').trim().slice(0, 120);
    if (!fingerprintId) {
      sendJson(res, 400, { error: 'fingerprint' });
      return;
    }

    let upstream;
    try {
      upstream = await fetch(`${LOGIN_BASE}/api/auth/cli/code`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ fingerprintId }),
        signal: timeout(),
      });
    } catch {
      sendJson(res, 502, { error: 'network' });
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

    if (!data?.loginUrl || !data?.fingerprintHash || !data?.expiresAt) {
      sendJson(res, 502, { error: 'bad_response' });
      return;
    }

    sendJson(res, 200, {
      fingerprintId: String(data.fingerprintId || fingerprintId),
      fingerprintHash: String(data.fingerprintHash),
      loginUrl: String(data.loginUrl),
      expiresAt: data.expiresAt,
      expiresInMs: Number(data.expiresInMs) || 0,
    });
    return;
  }

  if (req.method === 'GET') {
    const url = new URL(req.url, 'http://localhost');
    const fingerprintId = url.searchParams.get('fingerprintId');
    const fingerprintHash = url.searchParams.get('fingerprintHash');
    const expiresAt = url.searchParams.get('expiresAt');

    if (!fingerprintId || !fingerprintHash || !expiresAt) {
      sendJson(res, 400, { error: 'params' });
      return;
    }

    const query = new URLSearchParams({ fingerprintId, fingerprintHash, expiresAt });

    let upstream;
    try {
      upstream = await fetch(`${LOGIN_BASE}/api/auth/cli/status?${query.toString()}`, {
        headers: { accept: 'application/json' },
        signal: timeout(),
      });
    } catch {
      sendJson(res, 502, { error: 'network' });
      return;
    }

    // 401 = non hai ancora confermato l'accesso nella pagina di Freebuff.
    if (upstream.status === 401) {
      sendJson(res, 200, { pending: true });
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

    const token = data?.user?.authToken || data?.user?.auth_token || data?.authToken || '';
    if (!token) {
      sendJson(res, 200, { pending: true });
      return;
    }

    sendJson(res, 200, { token, email: data?.user?.email || null });
    return;
  }

  sendJson(res, 405, { error: 'method' });
}

import { dayKey, nextGoal, normalizeStreak, weekDays } from './streak.js';

const TOKEN_KEY = 'freebuff-token-v1';
const SNAPSHOT_KEY = 'freebuff-snapshot-v1';
const BEST_KEY = 'freebuff-best-v1';
const LOGIN_KEY = 'freebuff-login-v1';

const els = {
  streak: document.getElementById('streak'),
  status: document.getElementById('status'),
  week: document.getElementById('week'),
  best: document.getElementById('best'),
  goal: document.getElementById('goal'),
  button: document.getElementById('action'),
  loginLink: document.getElementById('login-link'),
};

const state = {
  token: '',
  snapshot: null,
  best: 0,
  pendingLogin: null,
  busy: false,
  offline: false,
  error: '',
};

let pollTimer = null;

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Spazio pieno o storage bloccato: l'app continua a funzionare per questa sessione.
  }
}

function drop(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Niente da fare.
  }
}

function readJson(key) {
  try {
    const raw = read(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function pluralGiorni(n) {
  return n === 1 ? '1 giorno' : `${n} giorni`;
}

function timeOf(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--';
  return date.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
}

function buildView() {
  if (!state.snapshot) return null;
  const base = normalizeStreak(state.snapshot.payload);
  const today = dayKey();
  const best = Math.max(state.best, base.streak);
  return {
    ...base,
    best,
    days: weekDays(base, today),
    goal: nextGoal(base.streak),
  };
}

function statusText(view) {
  if (state.error === 'no_token') return 'Collega Freebuff. Serve una volta sola.';
  if (state.error === 'unauthorized') return 'Accesso scaduto. Ricollega Freebuff.';
  if (state.error === 'login') return 'Apri la pagina di accesso qui sotto.';
  if (state.error === 'login_slow') return 'Accesso non confermato. Riprova.';
  if (state.error) return 'Non riesco a leggere la streak. Riprova.';
  if (state.offline) {
    return state.snapshot ? `Offline. Dati di ${timeOf(state.snapshot.at)}.` : 'Offline.';
  }
  if (!view) return '';
  return view.todayUsed ? 'Oggi gia usato. A domani.' : 'Oggi non ancora usato.';
}

function render(animate = false) {
  const view = buildView();

  els.streak.textContent = view ? String(view.streak) : '–';
  els.streak.classList.toggle('is-empty', !view);
  els.best.textContent = pluralGiorni(view ? view.best : state.best);

  if (view && view.goal.target) {
    els.goal.textContent = pluralGiorni(view.goal.remaining);
    els.goal.title = `Obiettivo: ${view.goal.target} giorni`;
  } else if (view) {
    els.goal.textContent = 'Obiettivo fatto';
    els.goal.title = `Hai superato ${view.streak} giorni`;
  } else {
    els.goal.textContent = '—';
    els.goal.title = '';
  }

  const text = statusText(view);
  els.status.textContent = text;
  els.status.hidden = text === '';

  // Senza token i dati salvati sono solo una copia vecchia: invito a collegare.
  els.button.disabled = state.busy;
  els.button.textContent = state.busy ? 'Attendi...' : state.token ? 'Aggiorna' : 'Collega Freebuff';

  const login = state.pendingLogin;
  if (login && login.loginUrl) {
    els.loginLink.href = login.loginUrl;
    els.loginLink.hidden = false;
  } else {
    els.loginLink.hidden = true;
    els.loginLink.removeAttribute('href');
  }

  const days = view ? view.days : weekDays({ streak: 0 });
  els.week.replaceChildren(
    ...days.map((day) => {
      const item = document.createElement('div');
      item.className = `day${day.on ? ' is-on' : ''}${day.today ? ' is-today' : ''}`;
      const dot = document.createElement('span');
      dot.className = 'dot';
      const label = document.createElement('span');
      label.className = 'day-label';
      label.textContent = day.label;
      item.append(dot, label);
      item.title = day.key;
      return item;
    }),
  );

  if (animate) {
    els.streak.classList.remove('pop');
    void els.streak.offsetWidth;
    els.streak.classList.add('pop');
  }
}

/** Legge la streak da Freebuff tramite la funzione del nostro server. */
async function refresh() {
  const headers = { accept: 'application/json' };
  if (state.token) headers.authorization = `Bearer ${state.token}`;

  let response;
  try {
    response = await fetch('./api/streak', { headers, cache: 'no-store' });
  } catch {
    state.offline = true;
    return 'offline';
  }

  state.offline = false;

  if (response.status === 401) {
    state.error = state.token ? 'unauthorized' : state.pendingLogin ? 'login' : 'no_token';
    if (state.token) {
      state.token = '';
      drop(TOKEN_KEY);
    }
    return 'no_token';
  }

  if (!response.ok) {
    state.error = 'error';
    return 'error';
  }

  let data;
  try {
    data = await response.json();
  } catch {
    state.error = 'error';
    return 'error';
  }

  state.snapshot = { payload: data, at: new Date().toISOString() };
  write(SNAPSHOT_KEY, JSON.stringify(state.snapshot));
  state.pendingLogin = null;
  drop(LOGIN_KEY);

  const streak = normalizeStreak(data).streak;
  if (streak > state.best) {
    state.best = streak;
    write(BEST_KEY, String(state.best));
  }

  state.error = '';
  return 'ok';
}

function randomHex(bytes = 16) {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (b) => b.toString(16).padStart(2, '0')).join('');
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

/** Avvia l'accesso: chiede un codice e mostra il link da aprire. */
async function startLogin() {
  const fingerprintId = `web-${randomHex(16)}`;

  let response;
  try {
    response = await fetch('./api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fingerprintId }),
    });
  } catch {
    state.error = 'error';
    return;
  }

  if (!response.ok) {
    state.error = 'login';
    return;
  }

  let data;
  try {
    data = await response.json();
  } catch {
    state.error = 'login';
    return;
  }

  if (!data || !data.loginUrl) {
    state.error = 'login';
    return;
  }

  state.pendingLogin = data;
  state.error = 'login';
  write(LOGIN_KEY, JSON.stringify(data));
  pollLogin(data);
}

function pollLogin(login) {
  stopPolling();
  const ttl = Number(login.expiresInMs) || 0;
  const deadline = Date.now() + (ttl > 0 ? Math.min(ttl, 5 * 60 * 1000) : 5 * 60 * 1000);

  pollTimer = setInterval(async () => {
    if (Date.now() > deadline) {
      stopPolling();
      state.pendingLogin = null;
      state.error = 'login_slow';
      drop(LOGIN_KEY);
      render();
      return;
    }

    const query = new URLSearchParams({
      fingerprintId: String(login.fingerprintId),
      fingerprintHash: String(login.fingerprintHash),
      expiresAt: String(login.expiresAt),
    });

    try {
      const response = await fetch(`./api/login?${query.toString()}`, { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      if (!data || !data.token) return;

      stopPolling();
      state.token = data.token;
      state.pendingLogin = null;
      state.error = '';
      write(TOKEN_KEY, data.token);
      drop(LOGIN_KEY);
      await refresh();
      render(true);
    } catch {
      // Riprovo al giro dopo.
    }
  }, 4000);
}

async function onClick() {
  if (state.busy) return;
  state.busy = true;
  render();

  try {
    if (!state.token && state.pendingLogin) {
      // Accesso gia avviato: riprendo ad aspettare la conferma.
      state.error = 'login';
      pollLogin(state.pendingLogin);
      return;
    }

    const result = await refresh();
    if (result === 'no_token') {
      await startLogin();
    }
  } finally {
    state.busy = false;
    render(true);
  }
}

state.token = read(TOKEN_KEY) || '';
state.best = Number(read(BEST_KEY)) || 0;
state.snapshot = readJson(SNAPSHOT_KEY);
const storedLogin = readJson(LOGIN_KEY);
if (storedLogin && Number(storedLogin.expiresAt) > Date.now()) {
  state.pendingLogin = storedLogin;
  state.error = 'login';
}

els.button.addEventListener('click', onClick);

document.addEventListener('visibilitychange', async () => {
  if (document.hidden) return;
  await refresh();
  render();
});

render();

// Primo aggiornamento dal server e controllo periodico ogni 5 minuti.
refresh().then(() => render(true)).catch(() => render());

setInterval(async () => {
  if (document.hidden) return;
  await refresh();
  render();
}, 5 * 60 * 1000);

if (state.pendingLogin) pollLogin(state.pendingLogin);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Senza service worker l'app funziona lo stesso, ma non e offline.
    });
  });
}

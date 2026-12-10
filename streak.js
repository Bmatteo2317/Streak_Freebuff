// Logica pura della streak: nessun accesso al DOM, cosi e facile da verificare.

export const STORAGE_KEY = 'freebuff-streak-v1';
export const GOALS = [7, 30, 100];
const HISTORY_MAX = 60;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Data locale nel formato YYYY-MM-DD. */
export function dayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Sposta una chiave YYYY-MM-DD di n giorni. */
export function shiftKey(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + days, 12, 0, 0));
}

/** Giorni interi tra due chiavi (to - from). */
export function daysBetween(from, to) {
  const a = keyToUtc(from);
  const b = keyToUtc(to);
  return Math.round((b - a) / DAY_MS);
}

function keyToUtc(key) {
  if (typeof key !== 'string') return NaN;
  const [y, m, d] = key.split('-').map(Number);
  if (!y || !m || !d) return NaN;
  return Date.UTC(y, m - 1, d);
}

function toInt(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** Stato iniziale, usato anche quando il salvataggio e vuoto o rotto. */
export function emptyState() {
  return { streak: 0, best: 0, last: null, history: [] };
}

/** Normalizza quello che arriva da localStorage. */
export function normalizeState(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
  }
  if (!data || typeof data !== 'object') return emptyState();

  const last = typeof data.last === 'string' && !Number.isNaN(keyToUtc(data.last)) ? data.last : null;
  const history = Array.isArray(data.history)
    ? [...new Set(data.history.filter((k) => typeof k === 'string' && !Number.isNaN(keyToUtc(k))))].sort()
    : [];

  return {
    streak: toInt(data.streak),
    best: toInt(data.best),
    last,
    history,
  };
}

/**
 * Cosa mostrare oggi.
 * done: check-in gia fatto oggi
 * lost: ultimo check-in piu vecchio di ieri, quindi la streak vale 0
 */
export function getView(state, today = dayKey()) {
  const s = normalizeState(state);
  let streak = s.streak;
  let done = false;
  let lost = false;

  if (!s.last) {
    streak = 0;
  } else {
    const diff = daysBetween(s.last, today);
    if (diff === 0) {
      done = true;
    } else if (diff >= 2) {
      streak = 0;
      lost = true;
    }
  }

  const target = GOALS.find((goal) => goal > streak) ?? null;

  return {
    streak,
    best: Math.max(s.best, streak),
    done,
    lost,
    last: s.last,
    target,
    remaining: target ? target - streak : 0,
    days: lastSevenDays(s.history, today),
  };
}

/** Ultimi 7 giorni, dal piu vecchio a oggi. */
export function lastSevenDays(history, today = dayKey()) {
  const set = new Set(history);
  const labels = ['D', 'L', 'M', 'M', 'G', 'V', 'S'];
  const days = [];
  for (let i = 6; i >= 0; i -= 1) {
    const key = shiftKey(today, -i);
    const [y, m, d] = key.split('-').map(Number);
    days.push({
      key,
      label: labels[new Date(y, m - 1, d, 12).getDay()],
      active: set.has(key),
      today: i === 0,
    });
  }
  return days;
}

/**
 * Registra il check-in di oggi e torna il nuovo stato.
 * Se oggi e gia stato registrato lo stato non cambia.
 */
export function checkIn(state, today = dayKey()) {
  const s = normalizeState(state);
  const diff = s.last ? daysBetween(s.last, today) : null;

  if (diff === 0) return s;

  const streak = diff === 1 ? s.streak + 1 : 1;
  const history = [...new Set([...s.history, today])].sort().slice(-HISTORY_MAX);

  return {
    streak,
    best: Math.max(s.best, streak),
    last: today,
    history,
  };
}

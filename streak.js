// Logica pura: trasforma la risposta di Freebuff nella vista dell'app.
// Nessun accesso al DOM, cosi si puo provare con node.

export const GOALS = [7, 30, 100];
export const DAY_LABELS = ['D', 'L', 'M', 'M', 'G', 'V', 'S'];

/** Data locale in formato YYYY-MM-DD. */
export function dayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Sposta una chiave giorno avanti o indietro. */
export function shiftKey(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  return dayKey(date);
}

/** Legge la risposta di Freebuff. todayUsed puo essere booleano o numero. */
export function normalizeStreak(payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const raw = Number(p.streak ?? p.current ?? 0);
  const streak = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  const todayUsed = p.todayUsed === true || (typeof p.todayUsed === 'number' && p.todayUsed > 0);
  const lastUsageDate = typeof p.lastUsageDate === 'string' && p.lastUsageDate.length === 10 ? p.lastUsageDate : null;
  return { streak, todayUsed, lastUsageDate };
}

/**
 * Giorni con attivita, ricavati da streak e ultimo giorno usato.
 * La streak e una fila di giorni consecutivi, quindi basta l'ultimo giorno.
 */
export function usageDays(state, today = dayKey()) {
  const days = new Set();
  const { streak, todayUsed, lastUsageDate } = normalizeStreak(state);
  if (streak <= 0) return days;

  const end = lastUsageDate || (todayUsed ? today : shiftKey(today, -1));
  const limit = Math.min(streak, 60);
  for (let i = 0; i < limit; i += 1) {
    days.add(shiftKey(end, -i));
  }
  return days;
}

/** Gli ultimi 7 giorni, dal piu vecchio a oggi. */
export function weekDays(state, today = dayKey(), labels = DAY_LABELS) {
  const on = usageDays(state, today);
  return Array.from({ length: 7 }, (_, i) => {
    const key = shiftKey(today, i - 6);
    const [y, m, d] = key.split('-').map(Number);
    return {
      key,
      label: labels[new Date(y, m - 1, d).getDay()],
      on: on.has(key),
      today: i === 6,
    };
  });
}

/** Prossimo obiettivo e giorni che mancano. */
export function nextGoal(streak) {
  const target = GOALS.find((goal) => streak < goal);
  if (!target) return { target: null, remaining: 0 };
  return { target, remaining: target - streak };
}

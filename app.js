import { STORAGE_KEY, checkIn, dayKey, getView, normalizeState } from './streak.js';

const els = {
  streak: document.getElementById('streak'),
  status: document.getElementById('status'),
  week: document.getElementById('week'),
  best: document.getElementById('best'),
  goal: document.getElementById('goal'),
  button: document.getElementById('checkin'),
};

let state = readState();

function readState() {
  try {
    return normalizeState(localStorage.getItem(STORAGE_KEY));
  } catch {
    return normalizeState(null);
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Spazio pieno o storage bloccato: l'app continua a funzionare per questa sessione.
  }
}

function pluralGiorni(n) {
  return n === 1 ? '1 giorno' : `${n} giorni`;
}

function render(animate = false) {
  const view = getView(state, dayKey());

  els.streak.textContent = String(view.streak);
  els.best.textContent = pluralGiorni(view.best);

  if (view.target) {
    els.goal.textContent = pluralGiorni(view.remaining);
    els.goal.title = `Obiettivo: ${view.target} giorni`;
  } else {
    els.goal.textContent = 'Obiettivo fatto';
    els.goal.title = `Hai superato ${view.streak} giorni`;
  }

  if (view.lost) {
    showStatus('Streak persa, riparti oggi.');
  } else if (view.done) {
    showStatus('Ci sei. A domani.');
  } else {
    showStatus('');
  }

  els.button.disabled = view.done;
  els.button.textContent = view.done ? 'Già fatto oggi' : 'Fatto oggi';

  els.week.replaceChildren(
    ...view.days.map((day) => {
      const item = document.createElement('div');
      item.className = `day${day.active ? ' is-on' : ''}${day.today ? ' is-today' : ''}`;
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

function showStatus(text) {
  els.status.textContent = text;
  els.status.hidden = text === '';
}

els.button.addEventListener('click', () => {
  state = checkIn(state, dayKey());
  saveState();
  render(true);
});

// Se l'app resta aperta oltre la mezzanotte, aggiorna la vista.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) render();
});

render();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Senza service worker l'app funziona lo stesso, ma non e offline.
    });
  });
}

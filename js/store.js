// Progress lives only in this browser. Every access is wrapped in try/catch so
// private mode, full storage or disabled storage never breaks the app.

const KEY = 'predict-first:v1';

function read() {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

let state = read();

function write() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable: keep going in memory */
  }
}

export const store = {
  get(name, fallback) {
    return name in state ? state[name] : fallback;
  },
  set(name, value) {
    state[name] = value;
    write();
  },
  // Records the first attempt only: later attempts never change the stat.
  recordFirstTry(id, correct) {
    const results = state.results || {};
    if (!(id in results)) {
      results[id] = correct;
      state.results = results;
      write();
    }
  },
  results() {
    return state.results || {};
  },
  clear() {
    state = {};
    try { window.localStorage.removeItem(KEY); } catch { /* ignore */ }
  },
};

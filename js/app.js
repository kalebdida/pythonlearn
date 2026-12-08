import { highlightLine, esc } from './highlight.js';
import { store } from './store.js';
import { loadPython } from './python.js';
import { toLines, buildModel, describe, friendlyError, varsText, nodeLabel } from './model.js';
import { renderLite } from './lite.js';

const $ = (sel) => document.querySelector(sel);

const el = {
  select: $('#exercise-select'),
  prev: $('#prev'),
  next: $('#next'),
  dots: $('#dots'),
  title: $('#ex-title'),
  topic: $('#ex-topic'),
  change: $('#ex-change'),
  code: $('#code'),
  prediction: $('#prediction'),
  gutter: $('#gutter'),
  lock: $('#lock'),
  edit: $('#edit'),
  run: $('#run'),
  runHint: $('#run-hint'),
  pyStatus: $('#py-status'),
  results: $('#results'),
  compare: $('#compare'),
  verdict: $('#verdict'),
  explain: $('#explain'),
  challenge: $('#challenge'),
  challengeBtn: $('#challenge-btn'),
  backBtn: $('#back-btn'),
  nextBtn: $('#next-btn'),
  scene: $('#scene'),
  sceneStage: $('#scene-stage'),
  sceneStatus: $('#scene-status'),
  sceneText: $('#scene-text'),
  jump: $('#jump'),
  stepper: $('#stepper'),
  stepFirst: $('#step-first'),
  stepPrev: $('#step-prev'),
  stepNext: $('#step-next'),
  stepLast: $('#step-last'),
  stepPos: $('#step-pos'),
  stepNow: $('#step-now'),
  stepOut: $('#step-out'),
  iterTable: $('#iter-table'),
  liteToggle: $('#lite-toggle'),
  themeToggle: $('#theme-toggle'),
  statsBtn: $('#stats-btn'),
  stats: $('#stats'),
  statsBody: $('#stats-body'),
  statsReset: $('#stats-reset'),
  live: $('#live'),
};

let exercises = [];
const state = {
  index: 0,
  variant: 'main',
  locked: false,
  trace: null,
  model: null,
  step: 0,
};

// ---------------------------------------------------------------- settings

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function lowEndDevice() {
  const mem = navigator.deviceMemory;
  const cores = navigator.hardwareConcurrency;
  const saveData = navigator.connection && navigator.connection.saveData;
  return reducedMotion || saveData || (mem && mem <= 2) || (cores && cores <= 2);
}
let lite = store.get('lite', null);
if (lite === null) lite = !!lowEndDevice();

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  el.themeToggle.setAttribute('aria-pressed', String(theme === 'light'));
  el.themeToggle.textContent = theme === 'light' ? 'Dark mode' : 'Light mode';
}
applyTheme(store.get('theme', window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
el.themeToggle.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  store.set('theme', next);
  applyTheme(next);
});

// ---------------------------------------------------------------- 3D / Lite

let spiral = null;
let spiralLoading = null;

function setLite(value, { save = true, load = true } = {}) {
  lite = value;
  if (save) store.set('lite', value);
  el.liteToggle.setAttribute('aria-pressed', String(lite));
  el.liteToggle.textContent = lite ? 'Lite mode: on' : 'Lite mode: off';
  el.scene.classList.toggle('is-lite', lite);
  if (lite) {
    if (spiral) { spiral.dispose(); spiral = null; }
    el.sceneStatus.textContent = 'Lite mode: a flat timeline instead of the 3D spiral.';
    drawScene();
  } else if (load) {
    ensureSpiral();
  }
}

let forceWebGL = false;

function onSpiralLost(backend) {
  if (spiral) { spiral.dispose(); spiral = null; }
  if (backend === 'WebGPU' && !forceWebGL) {
    forceWebGL = true;
    ensureSpiral();
  } else {
    el.sceneStatus.textContent = 'The 3D view stopped working on this device, so Lite mode is on. Everything else works the same.';
    setLite(true, { save: false });
  }
}

function ensureSpiral() {
  if (spiral || spiralLoading || lite) return spiralLoading;
  el.sceneStatus.textContent = 'Loading the 3D spiral…';
  spiralLoading = import('./spiral.js')
    .then(({ createSpiral }) => createSpiral(el.sceneStage, { onPick: jumpToNode, onLost: onSpiralLost, reducedMotion, forceWebGL }))
    .then((s) => {
      if (lite) { s.dispose(); return null; }
      spiral = s;
      el.sceneStatus.textContent = `3D spiral (${s.backend}). Drag to orbit, scroll to zoom, click a node to jump there.`;
      drawScene();
      return s;
    })
    .catch(() => {
      el.sceneStatus.textContent = 'The 3D view is not available on this device, so Lite mode is on. Everything else works the same.';
      setLite(true, { save: false });
    })
    .finally(() => { spiralLoading = null; });
  return spiralLoading;
}

function drawScene() {
  const { model } = state;
  const liteHost = $('#lite-host');
  el.scene.classList.toggle('has-model', !!model);
  if (!model) {
    liteHost.innerHTML = '';
    return;
  }
  if (lite) {
    renderLite(liteHost, model, { current: currentNode(), onPick: jumpToNode });
  } else if (spiral) {
    liteHost.innerHTML = '';
    spiral.render(model);
    spiral.setStep(currentNode());
  }
}

// ---------------------------------------------------------------- exercise

function exercise() {
  return exercises[state.index];
}

function codeFor() {
  const ex = exercise();
  return state.variant === 'challenge' ? ex.challenge.code : ex.code;
}

function renderCode(activeLine = null) {
  const lines = codeFor().split('\n');
  const base = exercise().code.split('\n');
  el.code.innerHTML = lines
    .map((line, i) => {
      const changed = state.variant === 'challenge' && base[i] !== line;
      const cls = ['code-line', changed ? 'changed' : '', activeLine === i + 1 ? 'active' : ''].join(' ');
      return `<span class="${cls}" data-line="${i + 1}"><span class="ln" aria-hidden="true">${i + 1}</span><span class="src">${highlightLine(line) || ' '}</span></span>`;
    })
    .join('');
}

function loadExercise(index, variant = 'main') {
  state.index = (index + exercises.length) % exercises.length;
  state.variant = variant;
  state.locked = false;
  state.trace = null;
  state.model = null;
  state.step = 0;
  const ex = exercise();
  store.set('last', ex.id);
  el.select.value = String(state.index);
  el.title.textContent = variant === 'challenge' ? `Change one thing: ${ex.title}` : ex.title;
  el.topic.textContent = `${ex.topic} · level ${ex.level}`;
  el.change.hidden = variant !== 'challenge';
  el.change.textContent = variant === 'challenge' ? `Changed: ${ex.challenge.change}. Predict again.` : '';
  renderCode();
  el.prediction.value = '';
  el.prediction.readOnly = false;
  updateGutter();
  el.results.hidden = true;
  el.stepper.hidden = true;
  el.challenge.hidden = true;
  el.jump.hidden = true;
  el.sceneText.textContent = 'Your spiral appears after you run the code. Predict first.';
  renderDots();
  syncButtons();
  drawScene();
}

function renderDots() {
  const results = store.results();
  el.dots.innerHTML = exercises
    .map((ex, i) => {
      const r = results[ex.id];
      const cls = r === true ? 'ok' : r === false ? 'miss' : '';
      const status = r === true ? 'first try correct' : r === false ? 'attempted' : 'not tried';
      return `<button type="button" class="dot ${cls} ${i === state.index ? 'here' : ''}" data-i="${i}" aria-label="Exercise ${i + 1}: ${esc(ex.title)}, ${status}" ${i === state.index ? 'aria-current="step"' : ''}></button>`;
    })
    .join('');
}

function syncButtons() {
  const hasText = toLines(el.prediction.value).length > 0;
  el.lock.disabled = state.locked || !hasText;
  el.edit.hidden = !state.locked || !!state.trace;
  el.run.disabled = !state.locked || !!state.trace;
  el.runHint.textContent = state.trace
    ? 'Done. Look at where your prediction and the program split.'
    : state.locked
      ? 'Prediction locked in. Now run the code.'
      : 'Run stays locked until you commit to a prediction.';
}

function updateGutter() {
  const count = Math.max(1, el.prediction.value.split('\n').length);
  el.gutter.textContent = Array.from({ length: count }, (_, i) => i + 1).join('\n');
}

// ---------------------------------------------------------------- run

async function run() {
  if (!state.locked || state.trace) return;
  el.run.disabled = true;
  el.pyStatus.hidden = false;
  let runner;
  try {
    runner = await loadPython((msg) => { el.pyStatus.textContent = msg; });
  } catch {
    el.pyStatus.textContent = 'Python could not be downloaded. Check your connection and press Run again.';
    el.run.disabled = false;
    return;
  }
  el.pyStatus.hidden = true;
  const trace = runner(codeFor());
  state.trace = trace;
  const predicted = toLines(el.prediction.value);
  state.model = buildModel(trace, predicted);
  state.step = 0;
  if (state.variant === 'main') {
    store.recordFirstTry(exercise().id, state.model.kind === 'match');
    renderDots();
  }
  showResults();
  syncButtons();
  drawScene();
  showStep();
  el.stepper.hidden = false;
  el.challenge.hidden = false;
  el.challengeBtn.hidden = state.variant === 'challenge';
  el.backBtn.hidden = state.variant !== 'challenge';
  el.verdict.focus();
}

function showResults() {
  const { model, trace } = state;
  const ex = exercise();
  const rows = [];
  const n = Math.max(model.actual.length, model.predicted.length, 1);
  for (let i = 0; i < n; i++) {
    const p = model.predicted[i];
    const a = model.actual[i];
    const first = i === model.diff;
    const same = p === a;
    rows.push(`<tr class="${first ? 'first-diff' : same ? 'same' : 'differs'}">
      <th scope="row">${i + 1}</th>
      <td>${p === undefined ? '<span class="missing">(nothing)</span>' : esc(p) || '&nbsp;'}</td>
      <td>${a === undefined ? '<span class="missing">(nothing)</span>' : esc(a) || '&nbsp;'}</td>
      <td class="mark">${first ? '<span class="tag">first split</span>' : same ? '<span aria-label="match">✓</span>' : '<span aria-label="different">≠</span>'}</td>
    </tr>`);
  }
  el.compare.innerHTML = `<caption class="sr-only">Your prediction compared with the real output, line by line</caption>
    <thead><tr><th scope="col">#</th><th scope="col">You predicted</th><th scope="col">Python printed</th><th scope="col"><span class="sr-only">Result</span></th></tr></thead>
    <tbody>${rows.join('')}</tbody>`;

  const verdict = describe(model);
  const err = friendlyError(trace.error);
  el.verdict.textContent = (err ? `${err} ` : '') + verdict;
  el.verdict.className = `verdict ${model.kind === 'match' ? 'good' : 'split'}`;
  const variantExplain = state.variant === 'challenge' ? ex.challenge.explain : ex.explain;
  el.explain.textContent = variantExplain;
  el.results.hidden = false;
  el.live.textContent = verdict;

  el.jump.hidden = model.divergeNode === null;
  el.sceneText.textContent = sceneDescription(model);
}

function sceneDescription(model) {
  const outer = model.nodes.filter((n) => n.depth === 0).length;
  const inner = model.nodes.length - outer;
  let text = `The real spiral has ${outer} node${outer === 1 ? '' : 's'}${inner ? ` with ${inner} smaller inner-loop node${inner === 1 ? '' : 's'} orbiting them` : ''}. `;
  const matched = model.ghost.filter((g) => g.match).length;
  if (model.kind === 'match') return text + 'Your ghost spiral stays braided to it the whole way up.';
  text += `Your ghost spiral stays braided for ${matched} node${matched === 1 ? '' : 's'}`;
  if (model.kind === 'tooMany') return `${text}, then grows ${model.predicted.length - model.actual.length} extra node${model.predicted.length - model.actual.length === 1 ? '' : 's'} past the top of the real spiral.`;
  if (model.kind === 'tooFew') return `${text}, then stops short of the top.`;
  const n = model.nodes[model.divergeNode];
  return `${text}, then peels away at the node for ${n ? nodeLabel(n) || 'that trip' : 'that trip'}, which pulses.`;
}

// ---------------------------------------------------------------- step-through

function currentNode() {
  if (!state.trace) return null;
  const s = state.trace.steps[state.step];
  return s ? s.node : null;
}

function showStep() {
  const { trace } = state;
  if (!trace) return;
  const steps = trace.steps;
  state.step = Math.max(0, Math.min(state.step, steps.length - 1));
  const s = steps[state.step];
  renderCode(s.line);
  el.stepPos.textContent = s.done
    ? `Finished (step ${state.step + 1} of ${steps.length})`
    : `Step ${state.step + 1} of ${steps.length}: about to run line ${s.line}`;
  el.stepNow.textContent = Object.keys(s.vars).length ? varsText(s.vars) : '(no variables yet)';
  el.stepOut.textContent = trace.output.slice(0, s.out).join('\n') || '(nothing printed yet)';
  el.stepFirst.disabled = el.stepPrev.disabled = state.step === 0;
  el.stepNext.disabled = el.stepLast.disabled = state.step === steps.length - 1;

  // Iteration table
  const iters = state.model.nodes;
  const names = [...new Set(iters.flatMap((n) => Object.keys(n.vars)))];
  const cur = s.node;
  el.iterTable.innerHTML = `<caption>Variables at the end of each loop trip</caption>
    <thead><tr><th scope="col">Trip</th>${names.map((k) => `<th scope="col">${esc(k)}</th>`).join('')}<th scope="col">Printed</th></tr></thead>
    <tbody>${iters
      .slice(0, 80)
      .map((n, i) => {
        const label = n.kind === 'outside' ? 'after loop' : `${'· '.repeat(n.depth)}${n.iter + 1}`;
        const printed = n.lines.map((li) => trace.output[li]).join(' / ');
        const cls = [i === cur ? 'current' : '', i === state.model.divergeNode ? 'diverge' : ''].join(' ');
        return `<tr class="${cls}" ${i === cur ? 'aria-current="true"' : ''}><th scope="row">${label}</th>${names
          .map((k) => `<td>${k in n.vars ? esc(n.vars[k]) : ''}</td>`)
          .join('')}<td>${esc(printed)}</td></tr>`;
      })
      .join('')}</tbody>`;

  if (lite) drawScene();
  else if (spiral) spiral.setStep(cur);
}

function go(step) {
  state.step = step;
  showStep();
}

function jumpToNode(nodeIndex) {
  const { trace, model } = state;
  if (!trace || nodeIndex === null || nodeIndex === undefined) return;
  const node = model.nodes[nodeIndex];
  let target = -1;
  if (node.kind === 'iter') {
    target = trace.steps.findIndex((s) => s.node === nodeIndex);
  } else if (node.count) {
    const after = trace.steps.findIndex((s) => s.out > node.lines[0]);
    target = Math.max(0, after - 1);
  }
  if (target < 0) return;
  go(target);
  el.live.textContent = `Jumped to step ${target + 1}: ${nodeLabel(node) || 'after the loop'}.`;
  el.stepper.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' });
}

// ---------------------------------------------------------------- stats

function renderStats() {
  const results = store.results();
  const tried = exercises.filter((ex) => ex.id in results);
  const right = tried.filter((ex) => results[ex.id]).length;
  el.statsBody.innerHTML = tried.length
    ? `<p class="big">You predicted <strong>${right}/${exercises.length}</strong> correctly on the first try.</p>
       <p>${tried.length} of ${exercises.length} exercises tried.</p>
       <ul class="stats-list">${exercises
         .map((ex) => `<li><span>${esc(ex.title)}</span><span>${ex.id in results ? (results[ex.id] ? '✓ first try' : 'tried') : '-'}</span></li>`)
         .join('')}</ul>`
    : '<p>No predictions yet. Your results will show up here.</p>';
}

// ---------------------------------------------------------------- wiring

el.prediction.addEventListener('input', () => { updateGutter(); syncButtons(); });
el.prediction.addEventListener('scroll', () => { el.gutter.scrollTop = el.prediction.scrollTop; });
el.prediction.addEventListener('focus', () => loadPython(() => {}).catch(() => {}), { once: true });
el.prediction.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    if (!el.lock.disabled) lock();
    else if (!el.run.disabled) run();
  }
});

function lock() {
  if (!toLines(el.prediction.value).length) return;
  state.locked = true;
  el.prediction.readOnly = true;
  syncButtons();
  el.run.focus();
  loadPython(() => {}).catch(() => {});
}

el.lock.addEventListener('click', lock);
el.edit.addEventListener('click', () => {
  state.locked = false;
  el.prediction.readOnly = false;
  syncButtons();
  el.prediction.focus();
});
el.run.addEventListener('click', run);

el.select.addEventListener('change', () => loadExercise(Number(el.select.value)));
el.prev.addEventListener('click', () => loadExercise(state.index - 1));
el.next.addEventListener('click', () => loadExercise(state.index + 1));
el.nextBtn.addEventListener('click', () => { loadExercise(state.index + 1); el.prediction.focus(); });
el.dots.addEventListener('click', (e) => {
  const b = e.target.closest('.dot');
  if (b) loadExercise(Number(b.dataset.i));
});
el.challengeBtn.addEventListener('click', () => { loadExercise(state.index, 'challenge'); el.prediction.focus(); });
el.backBtn.addEventListener('click', () => { loadExercise(state.index, 'main'); el.prediction.focus(); });

el.stepFirst.addEventListener('click', () => go(0));
el.stepPrev.addEventListener('click', () => go(state.step - 1));
el.stepNext.addEventListener('click', () => go(state.step + 1));
el.stepLast.addEventListener('click', () => go(state.trace.steps.length - 1));
el.stepper.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea, select')) return;
  if (e.key === 'ArrowRight') { e.preventDefault(); go(state.step + 1); }
  if (e.key === 'ArrowLeft') { e.preventDefault(); go(state.step - 1); }
  if (e.key === 'Home') { e.preventDefault(); go(0); }
  if (e.key === 'End') { e.preventDefault(); go(state.trace.steps.length - 1); }
});
el.jump.addEventListener('click', () => jumpToNode(state.model && state.model.divergeNode));

el.liteToggle.addEventListener('click', () => setLite(!lite));
el.statsBtn.addEventListener('click', () => { renderStats(); el.stats.showModal(); });
el.statsReset.addEventListener('click', () => {
  if (window.confirm('Clear your saved progress on this device?')) {
    store.clear();
    renderStats();
    renderDots();
  }
});

// ---------------------------------------------------------------- start

async function start() {
  try {
    const res = await fetch('data/exercises.json');
    exercises = (await res.json()).exercises;
  } catch {
    el.title.textContent = 'Could not load the exercises. Please reload the page.';
    return;
  }
  el.select.innerHTML = exercises.map((ex, i) => `<option value="${i}">${i + 1}. ${esc(ex.title)}</option>`).join('');
  const last = exercises.findIndex((ex) => ex.id === store.get('last'));
  loadExercise(last >= 0 ? last : 0);
  setLite(lite, { save: false, load: false });
  if (!lite) {
    // 3D is a bonus: load it after the page is usable.
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 400));
    idle(() => ensureSpiral());
  }
}

start();

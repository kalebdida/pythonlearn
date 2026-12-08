// Lite mode: a flat SVG timeline with the same match / diverge logic as the
// 3D spiral. Top row: what Python did. Bottom row: your prediction.

import { esc } from './highlight.js';
import { nodeLabel } from './model.js';

const REAL_Y = 70;
const GHOST_Y = 112;

function layout(model) {
  const xs = [];
  let x = 34;
  model.nodes.forEach((n, i) => {
    if (i > 0) x += n.depth > 0 ? 40 : 66;
    xs.push(x);
  });
  const extraStart = x + 62;
  const ghostPos = [];
  let peel = 0;
  model.ghost.forEach((g, gi) => {
    if (!g.match) peel += 1;
    const gx = g.real === null ? extraStart + g.extra * 62 : xs[g.real];
    const gy = g.match ? GHOST_Y : GHOST_Y + Math.min(64, 16 * peel);
    ghostPos[gi] = [gx, gy];
  });
  const width = Math.max(x, ...ghostPos.map((p) => p[0])) + 60;
  return { xs, ghostPos, width };
}

export function renderLite(container, model, { current = null, onPick } = {}) {
  const nested = model.nodes.some((n) => n.depth > 0);
  const { xs, ghostPos, width } = layout(model);
  const height = 210;
  const parts = [];
  parts.push(`<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="lite-title">`);
  parts.push('<title id="lite-title">Timeline of loop trips: real run on top, your prediction below</title>');
  parts.push(`<text x="8" y="22" class="lt-legend real">Python</text><text x="8" y="${height - 10}" class="lt-legend ghost">Your prediction</text>`);

  // Real spine
  if (xs.length > 1) parts.push(`<path class="lt-spine real" d="M${xs.map((x) => `${x},${REAL_Y}`).join(' L')}"/>`);
  // Ghost spine
  if (ghostPos.length > 1) parts.push(`<path class="lt-spine ghost" d="M${ghostPos.map((p) => p.join(',')).join(' L')}"/>`);
  // Braids for matching pairs
  model.ghost.forEach((g, gi) => {
    if (g.match && g.real !== null) parts.push(`<line class="lt-braid" x1="${xs[g.real]}" y1="${REAL_Y}" x2="${ghostPos[gi][0]}" y2="${ghostPos[gi][1]}"/>`);
  });

  model.nodes.forEach((n, i) => {
    const r = n.depth > 0 ? 6 : 9;
    const isDiv = i === model.divergeNode;
    const dim = current !== null && i > current;
    const cls = ['lt-node', 'real', isDiv ? 'diverge' : '', i === current ? 'current' : '', dim ? 'dim' : ''].join(' ');
    const label = esc(nodeLabel(n));
    const printed = n.lines.map((li) => model.actual[li]).join(' / ');
    parts.push(`<g class="${cls}" data-node="${i}" tabindex="-1">`);
    if (isDiv) parts.push(`<circle class="lt-pulse" cx="${xs[i]}" cy="${REAL_Y}" r="${r + 7}"/>`);
    parts.push(`<circle cx="${xs[i]}" cy="${REAL_Y}" r="${r}"><title>${label}${printed ? ` printed ${esc(printed)}` : ''}</title></circle>`);
    if (!nested || n.depth === 0 || i === current) parts.push(`<text class="lt-var" x="${xs[i]}" y="${REAL_Y - 30}" text-anchor="middle">${label}</text>`);
    if (printed) parts.push(`<text class="lt-out" x="${xs[i]}" y="${REAL_Y - 16}" text-anchor="middle">${esc(printed)}</text>`);
    parts.push('</g>');
  });

  model.ghost.forEach((g, gi) => {
    const [x, y] = ghostPos[gi];
    const isDiv = gi === model.divergeGhost;
    parts.push(`<g class="lt-node ghost ${g.match ? '' : 'off'} ${isDiv ? 'diverge' : ''}">`);
    parts.push(`<circle cx="${x}" cy="${y}" r="7"/>`);
    if (g.lines.length) parts.push(`<text class="lt-out ghost" x="${x}" y="${y + 22}" text-anchor="middle">${esc(g.lines.join(' / '))}</text>`);
    parts.push('</g>');
  });

  parts.push('</svg>');
  container.innerHTML = parts.join('');

  const div = container.querySelector('.lt-node.real.diverge');
  if (div && onPick) {
    div.setAttribute('tabindex', '0');
    div.setAttribute('role', 'button');
    div.setAttribute('aria-label', 'Jump step-through to where your prediction split from the program');
    const go = () => onPick(model.divergeNode);
    div.addEventListener('click', go);
    div.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  }
  container.querySelectorAll('.lt-node.real:not(.diverge)').forEach((g) => {
    g.addEventListener('click', () => onPick && onPick(Number(g.dataset.node)));
  });
  if (current !== null) {
    const x = xs[current];
    if (x !== undefined) container.scrollLeft = Math.max(0, x - container.clientWidth / 2);
  }
}

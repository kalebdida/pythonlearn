// Compares a prediction with a real run and builds the shared "spiral model"
// used by the 3D scene, the 2D timeline and the text descriptions.

export function toLines(text) {
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.replace(/\s+$/, ''));
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

export function varsText(vars, keys) {
  const names = keys || Object.keys(vars);
  return names.filter((k) => k in vars).map((k) => `${k} = ${vars[k]}`).join(', ');
}

// For a node, the variable it is "about": the loop variable if we can guess it.
export function nodeLabel(node) {
  const entries = Object.entries(node.vars || {});
  if (!entries.length) return node.kind === 'outside' ? 'after loop' : '';
  return entries.slice(0, 2).map(([k, v]) => `${k}=${v}`).join(' ');
}

export function buildModel(trace, predicted) {
  const actual = trace.output;
  let diff = -1;
  const longest = Math.max(actual.length, predicted.length);
  for (let i = 0; i < longest; i++) {
    if (actual[i] !== predicted[i]) { diff = i; break; }
  }

  // Each real node owns a contiguous range of printed lines.
  let cursor = 0;
  const nodes = trace.nodes.map((n, index) => {
    const start = n.lines.length ? n.lines[0] : cursor;
    cursor = start + n.lines.length;
    return { ...n, index, start, count: n.lines.length };
  });

  const ghost = [];
  for (const n of nodes) {
    const covered = n.count === 0 ? predicted.length >= n.start && (diff === -1 || n.start <= diff)
                                  : predicted.length > n.start;
    if (!covered) continue;
    ghost.push({
      real: n.index,
      match: diff === -1 || n.start + n.count <= diff,
      lines: predicted.slice(n.start, n.start + n.count),
    });
  }
  for (let j = actual.length; j < predicted.length; j++) {
    ghost.push({ real: null, extra: j - actual.length, match: false, lines: [predicted[j]] });
  }

  let kind = 'match';
  let divergeNode = null; // index into nodes (real) or null
  let divergeGhost = null; // index into ghost
  if (diff !== -1) {
    if (diff >= actual.length) {
      kind = 'tooMany';
      divergeGhost = ghost.findIndex((g) => g.real === null);
      // the real spiral's last node is where they should have stopped
      divergeNode = nodes.length ? lastPrintingNode(nodes) : null;
    } else {
      kind = predicted.length <= diff ? 'tooFew' : 'mismatch';
      divergeNode = nodes.find((n) => n.count && diff >= n.start && diff < n.start + n.count)?.index ?? null;
      divergeGhost = ghost.findIndex((g) => g.real === divergeNode);
      if (divergeGhost === -1) divergeGhost = null;
    }
  }

  return { actual, predicted, diff, kind, nodes, ghost, divergeNode, divergeGhost };
}

function lastPrintingNode(nodes) {
  for (let i = nodes.length - 1; i >= 0; i--) if (nodes[i].count) return i;
  return nodes.length - 1;
}

const show = (s) => (s === '' ? '(an empty line)' : `“${s}”`);

function iterationWords(node) {
  if (!node) return '';
  if (node.kind === 'outside') return 'after the loop finished';
  const v = varsText(node.vars);
  return `on trip ${node.iter + 1} of the loop${v ? ` (when ${v})` : ''}`;
}

// A short, plain description of what happened. Never a raw error message.
export function describe(model) {
  const { actual, predicted, diff, kind, nodes } = model;
  const n = nodes[model.divergeNode];
  const lines = (k) => `${k} line${k === 1 ? '' : 's'}`;
  switch (kind) {
    case 'match':
      return `Every line matched. Python printed ${lines(actual.length)}, and you predicted all of them. Your mental model of this loop holds.`;
    case 'mismatch':
      return `Your prediction and the program split at output line ${diff + 1}. You wrote ${show(predicted[diff])}, but Python printed ${show(actual[diff])}. That line was printed ${iterationWords(n)}.`;
    case 'tooFew':
      return `You predicted ${lines(predicted.length)}, but Python printed ${lines(actual.length)}. The first line you are missing is ${show(actual[diff])}, printed ${iterationWords(n)}. The loop goes around ${actual.length > predicted.length + 1 ? 'more times' : 'one more time'} than you expected.`;
    case 'tooMany':
      return `You predicted ${lines(predicted.length)}, but Python printed only ${lines(actual.length)}. Your extra line ${show(predicted[diff])} would need ${predicted.length - actual.length === 1 ? 'one more trip' : 'more trips'} around the loop, but the loop already stopped.`;
    default:
      return '';
  }
}

export function friendlyError(error) {
  if (!error) return '';
  if (error.kind === 'too_long') return 'This code ran for a very long time, so it was stopped early. A loop that never reaches its stop value keeps going forever.';
  return `This code stopped early${error.line ? ` on line ${error.line}` : ''}, before it finished. Everything up to that point is shown below.`;
}

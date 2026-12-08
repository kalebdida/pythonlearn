// A tiny Python syntax highlighter: enough for short beginner snippets.

const KEYWORDS = new Set(['for', 'in', 'if', 'elif', 'else', 'while', 'def', 'return', 'and', 'or', 'not', 'is', 'break', 'continue', 'pass', 'True', 'False', 'None']);
const BUILTINS = new Set(['print', 'range', 'len', 'str', 'int', 'list', 'sum', 'max', 'min', 'abs']);

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const TOKEN = /(#.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)|(\s+)|(.)/g;

export function highlightLine(line) {
  let html = '';
  for (const m of line.matchAll(TOKEN)) {
    const [text, comment, string, number, word] = m;
    if (comment) html += `<span class="t-com">${esc(text)}</span>`;
    else if (string) html += `<span class="t-str">${esc(text)}</span>`;
    else if (number) html += `<span class="t-num">${esc(text)}</span>`;
    else if (word && KEYWORDS.has(word)) html += `<span class="t-kw">${esc(text)}</span>`;
    else if (word && BUILTINS.has(word)) html += `<span class="t-fn">${esc(text)}</span>`;
    else html += esc(text);
  }
  return html;
}

export { esc };

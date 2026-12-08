// Loads Pyodide lazily, only when it is first needed.

export const PYODIDE_VERSION = '314.0.8';
const PYODIDE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

let loading = null;

export function loadPython(onStatus = () => {}) {
  if (loading) return loading;
  loading = (async () => {
    onStatus('Downloading Python (about 6 MB, only once)…');
    const [{ loadPyodide }, tracerSource] = await Promise.all([
      import(`${PYODIDE_URL}pyodide.mjs`),
      fetch(new URL('./tracer.py', import.meta.url)).then((r) => {
        if (!r.ok) throw new Error('tracer');
        return r.text();
      }),
    ]);
    onStatus('Starting Python…');
    const pyodide = await loadPyodide({ indexURL: PYODIDE_URL });
    pyodide.runPython(tracerSource);
    const runTraced = pyodide.globals.get('run_traced');
    onStatus('Python is ready.');
    return (code) => JSON.parse(runTraced(code));
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

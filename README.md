# Predict First

**Guess what the code prints. Then watch where your guess and Python split.**

Predict First is a small Python learning tool for beginners. You can't run the code until you've written down what you think it will print. Then it runs the code in your browser, puts the real output next to your prediction, and shows you the exact line where the two first differ.

**Try it:** https://kalebdida.github.io/pythonlearn/

## Why I built it

I teach Python at my school's coding club. One afternoon I watched a student who could follow a `for` loop perfectly when I traced it on the board. Then, on their own, they kept copying the same line five times instead of writing a loop. They could *follow* an example, but they couldn't *predict* one.

That gap kept showing up. Students nodded along with every example, but when I asked "what will this print?" before running it, a lot of them weren't sure. In learning science, committing to a prediction before you see the answer, and then noticing where it fails, is one way people build a mental model. Reading a correct answer doesn't do that. Being wrong about something you actually committed to does.

So this tool makes that step required. You predict first. Then it doesn't just say "wrong". It shows *where* your mental model and the program split, and why.

## How it works

1. **Read** a short Python snippet (3–8 lines, syntax highlighted, read-only).
2. **Predict** the output, one line per printed line. The Run button stays locked until you lock in a prediction.
3. **Run** it. Your prediction and the real output appear side by side, with the **first** line where they differ highlighted.
4. **Step through** the run one line at a time. The current line is highlighted, and a table shows every variable at the end of each loop trip.
5. **Read the why.** Explanations are by example ("`range(3)` gives 0, 1, 2. It stops before 3."), never a raw error message.
6. **Change one thing.** Each exercise has a one-value tweak (like `range(3)` → `range(5)`). Predict again.

There are 12 `for`-loop exercises, from easy to hard: range basics, off-by-one, `range(start, stop, step)`, counting down, a running total, building a string, loop + `if`, looping over a list, nested loops, and the classic trap of printing inside vs. outside the loop.

## The Loop Spiral

Each run is drawn as a 3D helix. Every loop trip is a glowing node climbing the spiral, labeled with that trip's variable values. Every printed line is a ribbon of light leaving the node that printed it.

Your prediction is drawn as a second, translucent **ghost spiral**. While your lines match, the two spirals stay braided together. At the **first mismatch**, the ghost peels away and that node pulses orange. That's the moment to look at. Click it (or press **Jump to where it split**) and step-through mode jumps straight to that trip.

- **Nested loops** become a spiral wound around a spiral: inner-loop trips orbit each outer node.
- **Off-by-one mistakes** show up as the ghost having one node too many or too few at the top.
- **Stepping** through the code lights up each node in turn and moves the camera to it.

## Lite mode

Lite mode swaps the 3D scene for a flat timeline with the same match / split logic: Python's trips on top, your prediction underneath. It turns on automatically for `prefers-reduced-motion`, data-saver and low-memory devices, and whenever the 3D view can't start. You can switch it on or off at any time. The whole learning flow works the same in Lite mode.

## Privacy

- A static site. No backend, no accounts, no analytics, no cookies, no tracking.
- Nothing you type leaves your browser. Your code runs locally in WebAssembly.
- Your progress ("You predicted 7/12 correctly on the first try") is stored only in your own browser's `localStorage`, and you can clear it from the **My progress** panel.
- The only network requests are downloads of two pinned open-source libraries (Three.js and Pyodide) from the jsDelivr CDN.

## Accessibility

- Everything works from the keyboard. Focus is always visible. Arrow keys step through the code, and <kbd>Ctrl</kbd>+<kbd>Enter</kbd> locks in a prediction and runs it.
- Everything the 3D scene shows is also available as text: the comparison table, the variable table, and a plain-language description of where the spirals split.
- Dark and light themes (the 3D scene always stays a dark night sky).

## Tech

- **Python in the browser:** [Pyodide](https://pyodide.org) `314.0.8`, loaded only when you start typing a prediction, so the code card is usable right away.
- **Tracing:** `js/tracer.py` uses `ast` to mark where each loop trip starts and `sys.settrace` to record every line, every variable and which trip printed which line. The same trace feeds the comparison, the step-through table, the timeline and the spiral.
- **3D:** [Three.js](https://threejs.org) `0.187.0` with `WebGPURenderer` and TSL node materials (fresnel glow halos, translucent ghost nodes, fading light ribbons). Where WebGPU isn't available, or the GPU device is lost, it falls back to the WebGL 2 backend, and from there to Lite mode. It never crashes the page.
- **Performance:** instanced meshes for nodes, halos, ghosts and ribbons. Pixel ratio capped at 2. Rendering pauses when the tab is hidden, the scene is scrolled off screen, or nothing has moved for 15 seconds. Three.js loads only after the page is usable, and never in Lite mode.
- **No build step.** Plain HTML, CSS and ES modules.

## Run it locally

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

Check that every exercise runs and traces correctly:

```sh
python3 tests/test_exercises.py
```

## Adding an exercise

Add an entry to `data/exercises.json`:

```json
{
  "id": "my-exercise",
  "title": "Short title",
  "topic": "what it practices",
  "level": 2,
  "code": "for i in range(3):\n    print(i)",
  "explain": "An explanation by example.",
  "challenge": {
    "change": "range(3) → range(5)",
    "code": "for i in range(5):\n    print(i)",
    "explain": "What changed, by example."
  }
}
```

The GitHub Action runs `tests/test_exercises.py` on every push and deploys to GitHub Pages only if it passes.

## License

MIT © Kaleb Dida Abera

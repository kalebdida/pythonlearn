# Predict First: runs a snippet and records what happened, step by step.
#
# The snippet is rewritten (with ast) so every for loop reports when it
# starts, when each iteration begins and when it ends. sys.settrace records
# every line that runs, with a snapshot of the variables at that moment.
# Printed text is captured line by line and tied to the loop iteration that
# printed it. The result is plain JSON that the page uses for the step-through
# table, the 2D timeline and the 3D spiral.

import ast
import io
import json
import sys

FILENAME = "<exercise>"
MAX_STEPS = 4000


class StepLimit(Exception):
    pass


def _short(value, limit=28):
    text = repr(value)
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _snapshot(namespace):
    out = {}
    for name, value in namespace.items():
        if name.startswith("_"):
            continue
        if callable(value) or type(value).__name__ == "module":
            continue
        out[name] = _short(value)
    return out


class _Instrument(ast.NodeTransformer):
    def __init__(self):
        self.loops = []

    def visit_For(self, node):
        self.generic_visit(node)
        loop_id = len(self.loops)
        self.loops.append({"id": loop_id, "line": node.lineno})

        def call(name):
            stmt = ast.Expr(
                ast.Call(ast.Name(name, ast.Load()), [ast.Constant(loop_id)], [])
            )
            return ast.copy_location(stmt, node)

        node.body.insert(0, call("__pf_iter"))
        return [call("__pf_enter"), node, call("__pf_exit")]


def run_traced(source):
    tree = ast.parse(source, FILENAME, "exec")
    inst = _Instrument()
    tree = ast.fix_missing_locations(inst.visit(tree))
    code = compile(tree, FILENAME, "exec")

    nodes = []
    steps = []
    output = []
    stack = []  # [loop_id, iteration_count, node_index]
    state = {"partial": "", "outside_open": False}
    namespace = {"__name__": "__main__"}

    def current_node():
        for entry in reversed(stack):
            if entry[2] is not None:
                return entry[2]
        return None

    def node_for_print():
        node = current_node()
        if node is not None:
            return node
        if not state["outside_open"]:
            nodes.append({
                "kind": "outside", "loop": None, "iter": None, "depth": 0,
                "parent": None, "line": None, "vars": _snapshot(namespace),
                "lines": [],
            })
            state["outside_open"] = True
        return len(nodes) - 1

    def pf_enter(loop_id):
        stack.append([loop_id, 0, None])

    def pf_iter(loop_id):
        entry = stack[-1]
        parent = None
        for outer in reversed(stack[:-1]):
            if outer[2] is not None:
                parent = outer[2]
                break
        nodes.append({
            "kind": "iter", "loop": loop_id, "iter": entry[1],
            "depth": len(stack) - 1, "parent": parent,
            "line": inst.loops[loop_id]["line"],
            "vars": _snapshot(namespace), "lines": [],
        })
        entry[1] += 1
        entry[2] = len(nodes) - 1
        state["outside_open"] = False

    def pf_exit(loop_id):
        stack.pop()

    class Capture(io.TextIOBase):
        def write(self, text):
            for ch in text:
                if ch == "\n":
                    node = node_for_print()
                    nodes[node]["lines"].append(len(output))
                    output.append(state["partial"].rstrip())
                    state["partial"] = ""
                else:
                    state["partial"] += ch
            return len(text)

    def tracer(frame, event, arg):
        if frame.f_code.co_filename != FILENAME:
            return None
        if event == "line":
            line = frame.f_lineno
            if steps and steps[-1]["line"] == line:
                return tracer
            if len(steps) >= MAX_STEPS:
                raise StepLimit()
            snap = _snapshot(frame.f_locals)
            node = current_node()
            if node is not None:
                nodes[node]["vars"] = snap
            steps.append({"line": line, "vars": snap, "node": node, "out": len(output)})
        return tracer

    namespace.update({"__pf_enter": pf_enter, "__pf_iter": pf_iter, "__pf_exit": pf_exit})
    error = None
    old_stdout = sys.stdout
    sys.stdout = Capture()
    sys.settrace(tracer)
    try:
        exec(code, namespace)
    except StepLimit:
        error = {"kind": "too_long", "line": steps[-1]["line"] if steps else None}
    except Exception as exc:  # shown to the student as a plain-language hint
        tb = exc.__traceback__
        line = None
        while tb is not None:
            if tb.tb_frame.f_code.co_filename == FILENAME:
                line = tb.tb_lineno
            tb = tb.tb_next
        error = {"kind": type(exc).__name__, "line": line}
    finally:
        sys.settrace(None)
        sys.stdout = old_stdout

    if state["partial"]:
        node = node_for_print()
        nodes[node]["lines"].append(len(output))
        output.append(state["partial"].rstrip())

    final = _snapshot(namespace)
    steps.append({"line": None, "vars": final, "node": None, "out": len(output), "done": True})
    return json.dumps({"steps": steps, "nodes": nodes, "output": output, "error": error})

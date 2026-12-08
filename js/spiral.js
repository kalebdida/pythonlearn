// The Loop Spiral: every loop trip is a glowing node climbing a helix.
// The prediction is a translucent "ghost" helix braided around the real one;
// at the first mismatch it peels away and that node pulses.
//
// Three.js WebGPURenderer with TSL node materials. On browsers without
// WebGPU the same renderer runs on its WebGL 2 backend. If neither works,
// createSpiral throws and the page stays in Lite mode.

import * as THREE from 'three';
import { abs, float, normalView, pow, uv, vec3, uniform } from 'three/tsl';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { nodeLabel } from './model.js';

const COLORS = {
  real: new THREE.Color('#7cc8ff'),
  realDim: new THREE.Color('#1d3550'),
  current: new THREE.Color('#e9f6ff'),
  ghost: new THREE.Color('#c4a6ff'),
  ghostOff: new THREE.Color('#9a86c9'),
  warm: new THREE.Color('#ffb36b'),
};

const RADIUS = 2.1;
const TURN = 0.82;

function hasWebGL2() {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

async function makeRenderer(canvas, forceWebGL) {
  const make = async (forceWebGL) => {
    const r = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true, forceWebGL });
    await r.init();
    return r;
  };
  if (navigator.gpu && !forceWebGL) {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) return { renderer: await make(false), backend: 'WebGPU' };
    } catch { /* fall through to WebGL 2 */ }
  }
  if (!hasWebGL2()) throw new Error('No WebGPU or WebGL 2');
  return { renderer: await make(true), backend: 'WebGL 2' };
}

// ---- Layout ---------------------------------------------------------------

function helixPoint(slot, step, r = RADIUS) {
  const a = slot * TURN;
  return new THREE.Vector3(Math.cos(a) * r, slot * step, Math.sin(a) * r);
}

function layout(model) {
  const nested = model.nodes.some((n) => n.depth > 0);
  const step = nested ? 1.15 : 0.55;
  const realPos = [];
  const slotOf = [];
  const children = new Map();
  let slot = -1;
  model.nodes.forEach((n) => {
    if (n.depth > 0 && n.parent !== null) {
      const list = children.get(n.parent) || [];
      list.push(n.index);
      children.set(n.parent, list);
    }
  });
  model.nodes.forEach((n, i) => {
    if (n.depth === 0 || n.parent === null) {
      slot += 1;
      slotOf[i] = slot;
      realPos[i] = helixPoint(slot, step);
    } else {
      const sibs = children.get(n.parent);
      const k = sibs.indexOf(i);
      const r = 0.72 / n.depth;
      const a = (k / Math.max(sibs.length, 3)) * Math.PI * 2;
      const p = realPos[n.parent];
      realPos[i] = new THREE.Vector3(p.x + Math.cos(a) * r, p.y + 0.12 + k * 0.07, p.z + Math.sin(a) * r);
      slotOf[i] = slotOf[n.parent];
    }
  });

  const ghostPos = [];
  let peel = 0;
  let extraSlot = slot;
  model.ghost.forEach((g, gi) => {
    if (!g.match) peel += 1;
    let base;
    let s;
    if (g.real === null) {
      extraSlot += 1;
      s = extraSlot;
      base = helixPoint(s, step);
    } else {
      base = realPos[g.real].clone();
      s = slotOf[g.real];
    }
    if (g.match) {
      // braided: a small offset that twists around the real node
      const t = gi * 2.4;
      base.add(new THREE.Vector3(Math.cos(t) * 0.17, 0.06, Math.sin(t) * 0.17));
    } else {
      const out = new THREE.Vector3(base.x, 0, base.z).normalize();
      if (!isFinite(out.x)) out.set(1, 0, 0);
      base.addScaledVector(out, Math.min(2.4, 0.38 * Math.pow(peel, 0.9)));
      base.y += 0.12 * peel;
    }
    ghostPos[gi] = base;
  });

  const all = [...realPos, ...ghostPos];
  const box = new THREE.Box3().setFromPoints(all.length ? all : [new THREE.Vector3()]);
  return { realPos, ghostPos, box, step };
}

// ---- Scene ----------------------------------------------------------------

export async function createSpiral(host, { onPick = () => {}, onLost = () => {}, reducedMotion = false, forceWebGL = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'spiral-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  const labels = document.createElement('div');
  labels.className = 'spiral-labels';
  labels.setAttribute('aria-hidden', 'true');
  host.append(canvas, labels);

  let renderer;
  let backend;
  try {
    ({ renderer, backend } = await makeRenderer(canvas, forceWebGL));
  } catch (err) {
    canvas.remove();
    labels.remove();
    throw err;
  }
  let lost = false;
  const loseOnce = () => {
    if (lost) return;
    lost = true;
    renderer.setAnimationLoop(null);
    onLost(backend);
  };
  // A GPU can disappear (driver reset, sleeping phone). Hand control back to
  // the page, which rebuilds on WebGL 2 or switches to Lite mode.
  renderer.onDeviceLost = loseOnce;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
  camera.position.set(7, 4, 7);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 0.45;
  controls.minDistance = 2;
  controls.maxDistance = 40;

  // ---- TSL materials ----
  const facing = abs(normalView.z); // 1 facing the camera, 0 at the rim

  const coreMat = new THREE.MeshBasicNodeMaterial();
  coreMat.colorNode = vec3(facing.mul(0.45).add(0.65));

  const haloMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  haloMat.colorNode = vec3(1);
  haloMat.opacityNode = pow(facing, float(2.6)).mul(0.5);

  const ghostMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  ghostMat.colorNode = vec3(1);
  ghostMat.opacityNode = float(0.16).add(pow(float(1).sub(facing), float(2)).mul(0.7));

  const pulseAmount = uniform(0);
  const pulseMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  pulseMat.colorNode = vec3(COLORS.warm.r, COLORS.warm.g, COLORS.warm.b);
  pulseMat.opacityNode = pow(facing, float(1.8)).mul(pulseAmount.mul(0.5).add(0.35));

  const ribbonMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  ribbonMat.colorNode = vec3(COLORS.real.r, COLORS.real.g, COLORS.real.b);
  ribbonMat.opacityNode = float(1).sub(uv().x).pow(1.5).mul(0.85);

  const spineMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  spineMat.colorNode = vec3(COLORS.real.r, COLORS.real.g, COLORS.real.b);
  spineMat.opacity = 0.32;
  const ghostSpineMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  ghostSpineMat.colorNode = vec3(COLORS.ghost.r, COLORS.ghost.g, COLORS.ghost.b);
  ghostSpineMat.opacity = 0.22;
  const orbitMat = new THREE.LineBasicNodeMaterial({ color: COLORS.real, transparent: true, opacity: 0.25 });

  const sphere = new THREE.SphereGeometry(0.13, 20, 14);
  const ribbonGeom = new THREE.PlaneGeometry(1, 0.045);
  ribbonGeom.translate(0.5, 0, 0);

  // Dust
  const dustCount = 360;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const r = 6 + Math.random() * 14;
    const t = Math.random() * Math.PI * 2;
    const p = Math.acos(2 * Math.random() - 1);
    dustPos.set([r * Math.sin(p) * Math.cos(t), r * Math.cos(p) * 0.6 + 3, r * Math.sin(p) * Math.sin(t)], i * 3);
  }
  const dustGeom = new THREE.BufferGeometry();
  dustGeom.setAttribute('position', new THREE.Float32BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeom, new THREE.PointsNodeMaterial({ color: 0x9fb4d8, transparent: true, opacity: 0.45 }));
  scene.add(dust);

  // ---- State ----
  let group = null;
  let model = null;
  let lay = null;
  let realCore = null;
  let realHalo = null;
  let pulse = null;
  let labelEls = [];
  let current = null;
  const goal = new THREE.Vector3();
  let easing = false;
  let lastActive = performance.now();
  let running = false;
  let visible = !document.hidden;
  let onscreen = true;

  function disposeGroup() {
    if (!group) return;
    group.traverse((o) => {
      if (o.geometry && o.geometry !== sphere && o.geometry !== ribbonGeom) o.geometry.dispose();
    });
    scene.remove(group);
    group = null;
  }

  function colorReal() {
    if (!realCore) return;
    model.nodes.forEach((n, i) => {
      let c = COLORS.real;
      if (current !== null && i > current) c = COLORS.realDim;
      if (i === model.divergeNode) c = COLORS.warm;
      if (i === current) c = COLORS.current;
      realCore.setColorAt(i, c);
      realHalo.setColorAt(i, i === model.divergeNode ? COLORS.warm : c);
      const m = new THREE.Matrix4();
      const s = i === current ? 1.55 : model.nodes[i].depth > 0 ? 0.75 : 1;
      m.compose(lay.realPos[i], new THREE.Quaternion(), new THREE.Vector3(s, s, s));
      realCore.setMatrixAt(i, m);
      m.compose(lay.realPos[i], new THREE.Quaternion(), new THREE.Vector3(s * 2.8, s * 2.8, s * 2.8));
      realHalo.setMatrixAt(i, m);
    });
    realCore.instanceColor.needsUpdate = true;
    realHalo.instanceColor.needsUpdate = true;
    realCore.instanceMatrix.needsUpdate = true;
    realHalo.instanceMatrix.needsUpdate = true;
  }

  function build(newModel) {
    disposeGroup();
    model = newModel;
    lay = layout(model);
    current = null;
    group = new THREE.Group();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();

    const n = Math.max(1, model.nodes.length);
    realCore = new THREE.InstancedMesh(sphere, coreMat, n);
    realHalo = new THREE.InstancedMesh(sphere, haloMat, n);
    realCore.count = realHalo.count = model.nodes.length;
    for (let i = 0; i < n; i++) { realCore.setColorAt(i, COLORS.real); realHalo.setColorAt(i, COLORS.real); }
    group.add(realHalo, realCore);
    colorReal();

    if (model.ghost.length) {
      const ghost = new THREE.InstancedMesh(sphere, ghostMat, model.ghost.length);
      model.ghost.forEach((g, gi) => {
        m.compose(lay.ghostPos[gi], q, new THREE.Vector3(1.15, 1.15, 1.15));
        ghost.setMatrixAt(gi, m);
        ghost.setColorAt(gi, g.match ? COLORS.ghost : gi === model.divergeGhost ? COLORS.warm : COLORS.ghostOff);
      });
      group.add(ghost);
    }

    // Light ribbons: one per printed line, leaving the node that printed it.
    const printed = model.nodes.reduce((a, nd) => a + nd.count, 0);
    if (printed) {
      const ribbons = new THREE.InstancedMesh(ribbonGeom, ribbonMat, printed);
      let k = 0;
      model.nodes.forEach((nd, i) => {
        const p = lay.realPos[i];
        const from = nd.parent !== null ? lay.realPos[nd.parent] : new THREE.Vector3(0, p.y, 0);
        const out = p.clone().sub(from).setY(0).normalize();
        if (!isFinite(out.x) || out.lengthSq() === 0) out.set(1, 0, 0);
        for (let j = 0; j < nd.count; j++) {
          const dir = out.clone().add(new THREE.Vector3(0, 0.35 + j * 0.2, 0)).normalize();
          const rot = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
          m.compose(p, rot, new THREE.Vector3(0.9, 1, 1));
          ribbons.setMatrixAt(k++, m);
        }
      });
      group.add(ribbons);
    }

    // Spines
    const outer = model.nodes.map((nd, i) => (nd.depth === 0 || nd.parent === null ? lay.realPos[i] : null)).filter(Boolean);
    if (outer.length > 1) {
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(outer), outer.length * 12, 0.018, 6), spineMat));
    }
    const ghostOuter = model.ghost
      .map((g, gi) => (g.real === null || model.nodes[g.real].depth === 0 ? lay.ghostPos[gi] : null))
      .filter(Boolean);
    if (ghostOuter.length > 1) {
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ghostOuter), ghostOuter.length * 12, 0.014, 6), ghostSpineMat));
    }
    const orbitPts = [];
    model.nodes.forEach((nd, i) => {
      if (nd.parent !== null) orbitPts.push(lay.realPos[nd.parent], lay.realPos[i]);
    });
    if (orbitPts.length) group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(orbitPts), orbitMat));

    // Divergence pulse
    pulse = null;
    const pulseAt = model.divergeGhost !== null && model.kind === 'tooMany'
      ? lay.ghostPos[model.divergeGhost]
      : model.divergeNode !== null ? lay.realPos[model.divergeNode] : null;
    if (pulseAt) {
      pulse = new THREE.Mesh(sphere, pulseMat);
      pulse.position.copy(pulseAt);
      group.add(pulse);
    }

    scene.add(group);
    buildLabels();

    // Frame the whole spiral
    const center = lay.box.getCenter(new THREE.Vector3());
    const size = lay.box.getSize(new THREE.Vector3());
    const dist = Math.max(6, size.y * 1.25 + 5);
    controls.target.copy(center);
    goal.copy(center);
    camera.position.set(center.x + dist * 0.8, center.y + dist * 0.35, center.z + dist * 0.8);
    controls.update();
    wake();
  }

  function buildLabels() {
    labels.innerHTML = '';
    labelEls = [];
    const many = model.nodes.length > 16 || model.nodes.some((nd) => nd.depth > 0);
    model.nodes.forEach((nd, i) => {
      const el = document.createElement('div');
      el.className = 'sl real' + (i === model.divergeNode ? ' diverge' : '');
      const printed = nd.lines.map((li) => model.actual[li]).join(' · ');
      el.innerHTML = `<b></b>${printed ? '<i></i>' : ''}`;
      el.querySelector('b').textContent = nodeLabel(nd);
      if (printed) el.querySelector('i').textContent = `→ ${printed}`;
      el.dataset.always = String(!many || nd.depth === 0 || i === model.divergeNode);
      labels.append(el);
      labelEls.push({ el, pos: () => lay.realPos[i], index: i });
    });
    model.ghost.forEach((g, gi) => {
      if (g.match || !g.lines.length) return;
      const el = document.createElement('div');
      el.className = 'sl ghost';
      el.textContent = `you: ${g.lines.join(' · ')}`;
      el.dataset.always = 'true';
      labels.append(el);
      labelEls.push({ el, pos: () => lay.ghostPos[gi], index: null });
    });
  }

  const tmp = new THREE.Vector3();
  function placeLabels() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    for (const { el, pos, index } of labelEls) {
      tmp.copy(pos()).project(camera);
      const show = tmp.z < 1 && (el.dataset.always === 'true' || index === current);
      el.style.display = show ? '' : 'none';
      if (!show) continue;
      el.style.transform = `translate(${((tmp.x + 1) / 2) * w}px, ${((1 - tmp.y) / 2) * h}px)`;
      el.classList.toggle('current', index !== null && index === current);
    }
  }

  // ---- Loop: runs only while something moves ----
  function frame() {
    const now = performance.now();
    if (easing) {
      const delta = goal.clone().sub(controls.target).multiplyScalar(0.08);
      controls.target.add(delta);
      camera.position.add(delta);
      if (delta.lengthSq() < 1e-6) easing = false;
    }
    if (pulse && !reducedMotion) {
      const t = now / 1000;
      const s = 3 + Math.sin(t * 3) * 0.7;
      pulse.scale.setScalar(s);
      pulseAmount.value = (Math.sin(t * 3) + 1) / 2;
    } else if (pulse) {
      pulse.scale.setScalar(3.2);
    }
    dust.rotation.y += reducedMotion ? 0 : 0.0004;
    const busy = easing || now - lastActive < 15000;
    controls.autoRotate = !reducedMotion && busy;
    controls.update();
    try {
      renderer.render(scene, camera);
    } catch {
      loseOnce();
      return;
    }
    placeLabels();
    if (!busy) stop();
  }

  function stop() {
    if (!running) return;
    running = false;
    renderer.setAnimationLoop(null);
  }

  function wake() {
    lastActive = performance.now();
    if (running || lost || !visible || !onscreen) return;
    running = true;
    renderer.setAnimationLoop(frame);
  }

  function resize() {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    wake();
  }

  // ---- Events ----
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  const io = new IntersectionObserver(([entry]) => {
    onscreen = entry.isIntersecting;
    if (onscreen) wake(); else stop();
  });
  io.observe(host);
  const onVisibility = () => {
    visible = !document.hidden;
    if (visible) wake(); else stop();
  };
  document.addEventListener('visibilitychange', onVisibility);
  controls.addEventListener('start', wake);
  controls.addEventListener('change', () => { lastActive = performance.now(); if (!running) wake(); });

  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; wake(); });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || !model) return;
    const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]);
    down = null;
    if (moved > 6) return;
    const rect = canvas.getBoundingClientRect();
    let best = null;
    let bestD = 26;
    lay.realPos.forEach((p, i) => {
      tmp.copy(p).project(camera);
      const x = ((tmp.x + 1) / 2) * rect.width;
      const y = ((1 - tmp.y) / 2) * rect.height;
      const d = Math.hypot(x - (e.clientX - rect.left), y - (e.clientY - rect.top));
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best !== null) onPick(best);
  });

  resize();

  return {
    backend,
    render(newModel) {
      build(newModel);
    },
    setStep(nodeIndex) {
      if (!model) return;
      current = nodeIndex;
      colorReal();
      if (nodeIndex !== null && lay.realPos[nodeIndex]) {
        goal.copy(lay.realPos[nodeIndex]);
        easing = true;
      }
      wake();
    },
    dispose() {
      stop();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      controls.dispose();
      disposeGroup();
      try { renderer.dispose(); } catch { /* a lost GPU device can refuse cleanup */ }
      canvas.remove();
      labels.remove();
    },
  };
}

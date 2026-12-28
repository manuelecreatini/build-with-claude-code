/**
 * The workbench: one three.js scene that shows a product being built, phase by phase.
 * The product is made of vertical slices, and each slice cuts through every layer (interface,
 * logic, data, tests), which is how the playbook defines a build phase.
 *
 * Framework-free on purpose. It is used twice:
 * - live on the homepage (src/scene/journey.ts), loaded on demand;
 * - headless by scripts/render-stills.mjs, which writes public/scene/*.webp. Re-run
 *   `npm run render:stills` after changing anything here.
 *
 * It draws only when something moves: there is no permanent animation loop.
 */
import {
  AmbientLight,
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  type Material,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { LAYERS, type Layer } from './layers';

/** -1 is the finished product (hero); 0–8 are the phases. */
export type Stage = -1 | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/** Scene colours. They sit on the teal field (--bcc-field), which is the same hue in both themes. */
const C = {
  bench: '#1f8b80',
  benchEdge: '#14695f',
  ivory: '#f6f3e9',
  mint: '#8fe3d0',
  ink: '#0d3b38',
  mid: '#3fb3a3',
  gate: '#ff8a3d',
  you: '#8faeff',
};

const SLICES = 5;
const W = 0.56; // slice width
const D = 2.1; // slice depth
const CLOSED = 0.58; // distance between slices once integrated
const OPEN = 0.92; // distance between slices while they are separate
const PLINTH = 0.62;

/** y position and height of each layer, bottom to top. */
const LAYER_BOX: Record<Layer, { y: number; h: number }> = {
  tests: { y: 0.09, h: 0.18 },
  data: { y: 0.49, h: 0.54 },
  logic: { y: 1.08, h: 0.54 },
  interface: { y: 1.67, h: 0.54 },
};
const TOP = 1.94;

interface Pose {
  p: [number, number, number];
  r?: [number, number, number];
  s?: number;
}
interface Item {
  obj: Group;
  delay: number;
  at: (stage: Stage) => Pose | null;
  from: Required<Pose>;
  to: Required<Pose>;
  last: Pose;
}
interface View {
  az: number;
  el: number;
  dist: number;
  y: number;
}

const VIEW: Record<Stage, View> = {
  [-1]: { az: 36, el: 24, dist: 20.4, y: 1.1 },
  0: { az: 30, el: 32, dist: 19.6, y: 0.25 },
  1: { az: 26, el: 36, dist: 19.6, y: 0.1 },
  2: { az: 22, el: 20, dist: 19.6, y: 1.0 },
  3: { az: 34, el: 24, dist: 19.6, y: 0.65 },
  4: { az: 28, el: 27, dist: 19.6, y: 0.6 },
  5: { az: 32, el: 24, dist: 20.4, y: 1.2 },
  6: { az: 40, el: 24, dist: 19.6, y: 0.6 },
  7: { az: 38, el: 20, dist: 20.4, y: 1.3 },
  8: { az: 30, el: 23, dist: 20.6, y: 1.45 },
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeBack = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const MOVE = 0.85; // seconds one item takes

export interface BenchOptions {
  /** Jump between stages instead of animating (prefers-reduced-motion). */
  still?: boolean;
  /** Screen position of the four layer labels, in CSS pixels; null while they should be hidden. */
  onLabels?: (at: Record<Layer, { x: number; y: number }> | null) => void;
  pixelRatio?: number;
  /** Throw instead of drawing on the CPU, where the movement would stutter. */
  requireGpu?: boolean;
}

export function createBench(canvas: HTMLCanvasElement, opts: BenchOptions = {}) {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: !!opts.still,
    failIfMajorPerformanceCaveat: !!opts.requireGpu,
  });
  renderer.setPixelRatio(opts.pixelRatio ?? Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera(24, 1, 1, 60);
  const disposables: { dispose(): void }[] = [renderer];

  /* ---------- Lights: one key light from the upper left, soft fill from everywhere else ---------- */
  scene.add(new AmbientLight('#ffffff', 0.55));
  scene.add(new HemisphereLight('#ffffff', '#1f8b80', 1.15));
  const key = new DirectionalLight('#fff4e2', 2.5);
  key.position.set(-4.5, 9, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 5;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 24 });
  scene.add(key);

  /* ---------- Building blocks ---------- */
  const mats = new Map<string, MeshStandardMaterial>();
  const mat = (color: string, glow = 0) => {
    const id = color + glow;
    let m = mats.get(id);
    if (!m) {
      m = new MeshStandardMaterial({ color, roughness: 0.72, metalness: 0, emissive: color, emissiveIntensity: glow });
      mats.set(id, m);
      disposables.push(m);
    }
    return m;
  };
  const geos = new Map<string, BufferGeometry>();
  const geo = (id: string, make: () => BufferGeometry) => {
    let g = geos.get(id);
    if (!g) {
      g = make();
      geos.set(id, g);
      disposables.push(g);
    }
    return g;
  };
  const mesh = (g: BufferGeometry, m: Material, x = 0, y = 0, z = 0) => {
    const o = new Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    return o;
  };
  const block = (w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0, r = 0.05, glow = 0) =>
    mesh(geo(`b${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 3, r)), mat(color, glow), x, y, z);
  const ball = (r: number, color: string, x: number, y: number, z: number) =>
    mesh(geo(`s${r}`, () => new SphereGeometry(r, 28, 20)), mat(color), x, y, z);
  /** A straight bar between two points. */
  const bar = (a: Vector3, b: Vector3, r: number, color: string) => {
    const len = a.distanceTo(b);
    const o = mesh(geo(`c${r},${len.toFixed(3)}`, () => new CylinderGeometry(r, r, len, 14)), mat(color));
    o.position.copy(a).lerp(b, 0.5);
    o.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize());
    return o;
  };
  /** The twelve edges of a box, as thin bars: a part that is planned but not built yet. */
  const outline = (w: number, h: number, d: number, y: number, color: string, t = 0.028) => {
    const g = new Group();
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const parts: [number, number, number, number, number, number][] = [
          [w + t, t, t, 0, (a * h) / 2, (b * d) / 2],
          [t, h, t, (a * w) / 2, 0, (b * d) / 2],
          [t, t, d, (a * w) / 2, (b * h) / 2, 0],
        ];
        for (const [bw, bh, bd, x, by, z] of parts) {
          const m = mesh(geo(`e${bw},${bh},${bd}`, () => new BoxGeometry(bw, bh, bd)), mat(color, 0.15), x, y + by, z);
          m.receiveShadow = false;
          g.add(m);
        }
      }
    return g;
  };

  const items: Item[] = [];
  const add = (delay: number, at: Item['at'], ...parts: (Mesh | Group)[]) => {
    const obj = new Group();
    obj.add(...parts);
    scene.add(obj);
    const zero: Required<Pose> = { p: [0, 0, 0], r: [0, 0, 0], s: 0 };
    items.push({ obj, delay, at, from: zero, to: zero, last: { p: [0, 0, 0] } });
    return obj;
  };

  /* ---------- Bench ---------- */
  scene.add(block(7.1, 0.34, 4.9, C.bench, 0, -0.17, 0, 0.14));
  scene.add(block(6.8, 0.3, 4.6, C.benchEdge, 0, -0.46, 0, 0.14));
  const floorMat = new ShadowMaterial({ color: '#032a27', opacity: 0.34 });
  const floorGeo = new PlaneGeometry(30, 30);
  disposables.push(floorMat, floorGeo);
  const floor = mesh(floorGeo, floorMat, 0, -0.9, 0);
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  scene.add(floor);

  /* ---------- The laptop: Claude Code itself. Centre stage in phase 0, then off to the side ---------- */
  const screen = new Group();
  screen.add(
    block(1.7, 1.12, 0.07, C.ink, 0, 0.56, 0, 0.05),
    // A ">_" prompt and a few lines of output.
    bar(new Vector3(-0.62, 0.92, 0.05), new Vector3(-0.5, 0.82, 0.05), 0.024, C.gate),
    bar(new Vector3(-0.5, 0.82, 0.05), new Vector3(-0.62, 0.72, 0.05), 0.024, C.gate),
    block(0.24, 0.045, 0.03, C.ivory, -0.28, 0.72, 0.05, 0.01, 0.4),
    block(0.9, 0.045, 0.03, C.mint, -0.17, 0.52, 0.05, 0.01, 0.3),
    block(0.62, 0.045, 0.03, C.mint, -0.31, 0.38, 0.05, 0.01, 0.3),
    block(0.78, 0.045, 0.03, C.mint, -0.23, 0.24, 0.05, 0.01, 0.3),
  );
  screen.position.set(0, 0.08, -0.52);
  screen.rotation.x = -0.24;
  add(
    0,
    (s) => (s === 0 ? { p: [-0.9, 0, 0.2], r: [0, 0.25, 0], s: 1.5 } : { p: [-2.6, 0, 1.45], r: [0, 0.5, 0], s: 0.82 }),
    block(1.7, 0.1, 1.15, C.ivory, 0, 0.05, 0.05, 0.04),
    block(1.4, 0.03, 0.5, C.mid, 0, 0.11, -0.1, 0.01),
    block(0.5, 0.03, 0.28, C.mid, 0, 0.11, 0.42, 0.01),
    screen,
  );
  // Phase 0 also connects three things to it: the repository, the skills, the accounts.
  [C.mint, C.ivory, C.mid].forEach((color, i) =>
    add(
      0.12 + i * 0.08,
      (s) => (s === 0 ? { p: [1.75, 0, -1.25 + i * 1.2] } : null),
      block(0.95, 0.42, 0.78, color, 0, 0.21, 0, 0.1),
      block(0.34, 0.06, 0.34, C.ink, 0, 0.44, 0, 0.03),
      bar(new Vector3(-0.48, 0.12, 0), new Vector3(-1.15, 0.06, 0.05), 0.035, C.ink),
    ),
  );

  /* ---------- Papers: the brain dump, then the spec ---------- */
  for (let k = 0; k < 3; k++) {
    const sheet = [block(1.9, 0.05, 2.5, C.ivory, 0, 0.025, 0, 0.02), block(0.95, 0.03, 0.13, C.gate, -0.3, 0.06, -0.92, 0.01)];
    [1.4, 1.2, 1.4, 0.9, 1.3, 0.7].forEach((w, i) =>
      sheet.push(block(w, 0.03, 0.07, C.mid, (w - 1.5) / 2, 0.06, -0.58 + i * 0.27, 0.01)),
    );
    add(
      k * 0.09,
      (s) => {
        if (s === 1)
          return { p: [[-0.55, 0.75, 0.35][k], k * 0.06, [-0.35, -0.55, 0.1][k]], r: [0, [0.32, -0.3, 0.04][k], 0], s: 1.12 };
        if (s === 2 && k < 2) return { p: [-2.45, k * 0.06, -0.85], r: [0, 0.2 - k * 0.14, 0], s: 0.72 };
        if (s === 3 || s === 4) return { p: [-2.55, k * 0.06, -0.85], r: [0, 0.18 - k * 0.09, 0], s: 0.72 };
        return null;
      },
      ...sheet,
    );
  }

  /* ---------- Phase 2: decisions. The chosen route is light, the discarded ones are dark ---------- */
  const N = (x: number, y: number) => new Vector3(x, y, 0);
  const root = N(0, 0.24);
  const level1 = [N(-1.15, 1.15), N(0, 1.15), N(1.15, 1.15)];
  const level2 = [N(-1.55, 2.1), N(-0.7, 2.1), N(0.35, 2.1), N(1.0, 2.1), N(1.75, 2.1)];
  const level3 = [N(0.55, 3), N(1.45, 3)];
  const edges: [Vector3, Vector3, boolean][] = [
    [root, level1[0], false],
    [root, level1[1], false],
    [root, level1[2], true],
    [level1[0], level2[0], false],
    [level1[0], level2[1], false],
    [level1[1], level2[2], false],
    [level1[2], level2[3], true],
    [level1[2], level2[4], false],
    [level2[3], level3[0], false],
    [level2[3], level3[1], true],
  ];
  const chosen = new Set([root, level1[2], level2[3], level3[1]]);
  [
    [root, ...level1],
    level2,
    level3,
  ].forEach((nodes, tier) =>
    add(
      0.1 + tier * 0.14,
      (s) => (s === 2 ? { p: [0.55, 0, 0.1], r: [0, 0.12, 0], s: 1.02 } : null),
      ...edges
        .filter(([, b]) => nodes.includes(b))
        .map(([a, b, yes]) => bar(a, b, yes ? 0.06 : 0.032, yes ? C.ivory : C.ink)),
      ...nodes.map((n) => ball(chosen.has(n) ? 0.24 : 0.16, chosen.has(n) ? (n === level3[1] ? C.gate : C.ivory) : C.ink, n.x, n.y, 0)),
    ),
  );

  /* ---------- Phase 3: the whole product as a blueprint; phase 4: the same thing cut into slices ---------- */
  const fullW = CLOSED * (SLICES - 1) + W;
  add(
    0.15,
    (s) => (s === 3 ? { p: [0.5, 0, 0] } : null),
    ...LAYERS.map((l) => outline(fullW, LAYER_BOX[l].h, D, LAYER_BOX[l].y, C.ivory, 0.036)),
  );
  const openX = (i: number) => 0.55 + (i - (SLICES - 1) / 2) * OPEN;
  const closedX = (i: number, cx: number) => cx + (i - (SLICES - 1) / 2) * CLOSED;

  for (let i = 0; i < SLICES; i++) {
    add(
      i * 0.07,
      (s) => {
        if (s === 4) return { p: [openX(i), 0, 0] };
        if (s === 5 && i > 2) return { p: [openX(i), 0, 0] };
        return null;
      },
      ...LAYERS.map((l) => outline(W, LAYER_BOX[l].h, D, LAYER_BOX[l].y, C.ivory)),
    );
  }

  /* ---------- The slices themselves ---------- */
  const slice = () => {
    const f = D / 2 + 0.005;
    const y = LAYER_BOX;
    return [
      block(W, y.tests.h, D, C.mid, 0, y.tests.y, 0, 0.04),
      block(W, y.data.h, D, C.ink, 0, y.data.y, 0, 0.05),
      block(W, y.logic.h, D, C.mint, 0, y.logic.y, 0, 0.05),
      block(W, y.interface.h, D, C.ivory, 0, y.interface.y, 0, 0.05),
      // Interface: a title bar and two tiles. Logic: a small flow. Data: rows.
      block(0.38, 0.07, 0.03, C.gate, 0, y.interface.y + 0.14, f, 0.01),
      block(0.17, 0.18, 0.03, C.mid, -0.105, y.interface.y - 0.06, f, 0.01),
      block(0.17, 0.18, 0.03, C.mid, 0.105, y.interface.y - 0.06, f, 0.01),
      block(0.3, 0.03, 0.03, C.ink, 0, y.logic.y, f, 0.01),
      block(0.11, 0.11, 0.04, C.ink, -0.15, y.logic.y, f, 0.02),
      block(0.11, 0.11, 0.04, C.ink, 0.15, y.logic.y, f, 0.02),
      ...[-0.12, 0, 0.12].map((o) => block(0.36, 0.045, 0.03, C.mid, 0, y.data.y + o, f, 0.01)),
    ];
  };
  for (let i = 0; i <= SLICES; i++) {
    add(
      i * 0.08,
      (s) => {
        if (i === SLICES) return s === 8 ? { p: [closedX(4, -0.35) + 1.05, PLINTH + 1.35, 0] } : null;
        if (s === 5) {
          if (i < 3) return { p: [openX(i), 0, 0] };
          return i === 3 ? { p: [openX(3), 1.55, 0] } : null;
        }
        if (s === 6) return { p: [closedX(i, 0.5), 0, 0] };
        if (s === 7) return { p: [closedX(i, 0.4), PLINTH, 0] };
        if (s === 8) return { p: [closedX(i, -0.35), PLINTH, 0] };
        if (s === -1) return { p: [closedX(i, 0.4), PLINTH, 0] };
        return null;
      },
      ...slice(),
    );
  }

  /* ---------- The build loop: eight steps, two of them gates ---------- */
  const ring = new Group();
  const torus = mesh(geo('ring', () => new TorusGeometry(1.6, 0.045, 14, 96)), mat(C.ivory));
  torus.rotation.x = Math.PI / 2;
  ring.add(torus);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.35;
    const gate = i === 0 || i === 5; // steps 1 and 6: gates G5 and G6
    ring.add(ball(gate ? 0.17 : 0.125, gate ? C.gate : C.ivory, Math.cos(a) * 1.6, 0, Math.sin(a) * 1.6));
  }
  add(
    0.25,
    (s) => {
      if (s === 5) return { p: [openX(3), 2.75, 0], r: [0, 1.6, 0], s: 0.92 };
      if (s === 8) return { p: [closedX(4, -0.35) + 1.05, PLINTH + 2.3, 0], r: [0, 3, 0], s: 0.8 };
      if (s === -1) return { p: [0.4, PLINTH + 1.08, 0], r: [0.1, 0.4, -0.08], s: 1.5 };
      return null;
    },
    ring,
  );

  /* ---------- Phase 6: one test that goes from end to end ---------- */
  add(
    0.45,
    (s) => (s === 6 ? { p: [0.5, LAYER_BOX.logic.y, 0.35] } : null),
    bar(new Vector3(-2.1, 0, 0), new Vector3(2.1, 0, 0), 0.075, C.gate),
    ball(0.2, C.gate, -2.1, 0, 0),
    ball(0.2, C.gate, 2.1, 0, 0),
  );

  /* ---------- Phase 7: production. A plinth and a mast ---------- */
  add(
    0,
    (s) => (s === 7 || s === -1 ? { p: [0.4, 0, 0] } : s === 8 ? { p: [0.05, 0, 0] } : null),
    block(4.5, PLINTH * 0.5, 3, C.mid, 0, PLINTH * 0.25, 0, 0.08),
    block(4.1, PLINTH * 0.5, 2.6, C.mint, 0, PLINTH * 0.75, 0, 0.08),
  );
  const arcs = [0.3, 0.52, 0.74].map((r, i) => {
    const arc = mesh(geo(`arc${r}`, () => new TorusGeometry(r, 0.035, 10, 40, Math.PI / 2)), mat(i ? C.ivory : C.gate), 0, 0.85, 0);
    arc.rotation.z = Math.PI / 4;
    return arc;
  });
  add(
    0.4,
    (s) => (s === 7 ? { p: [0.4, PLINTH + TOP, 0], r: [0, 0.6, 0] } : s === 8 ? { p: [-0.93, PLINTH + TOP, 0], r: [0, 0.6, 0], s: 0.8 } : null),
    bar(new Vector3(0, 0, 0), new Vector3(0, 0.85, 0), 0.045, C.ivory),
    ball(0.12, C.gate, 0, 0.85, 0),
    ...arcs,
  );

  /* ---------- Phase 8: weekly review, as a small bar chart on the bench ---------- */
  [0.35, 0.55, 0.5, 0.8, 1.05].forEach((h, i) =>
    add(
      0.2 + i * 0.07,
      (s) => (s === 8 ? { p: [-1.2 + i * 0.42, 0, 2.0] } : null),
      block(0.3, h, 0.3, i === 4 ? C.gate : C.ivory, 0, h / 2, 0, 0.04),
    ),
  );

  /* ---------- The gate: a barrier that lifts when you move on. Phase 0 has none ---------- */
  const arm = new Group();
  arm.add(block(1.5, 0.13, 0.1, C.gate, -0.72, 0, 0, 0.04));
  for (const x of [-0.45, -0.85, -1.25]) arm.add(block(0.15, 0.135, 0.105, C.ivory, x, 0, 0, 0.01));
  arm.position.set(0, 0.62, 0);
  add(
    0.3,
    (s) => (s === 0 || s === -1 ? null : { p: [3.05, 0, 1.9] }),
    block(0.26, 0.8, 0.26, C.ink, 0, 0.4, 0, 0.05),
    block(0.2, 0.5, 0.2, C.ink, -1.5, 0.25, 0, 0.05),
    arm,
  );

  /* ---------- Movement ---------- */
  let stage: Stage = -1;
  let clock = 0; // seconds since the last stage change
  let moving = true;
  let frame = 0;
  let before = 0;
  let width = 1;
  let height = 1;
  const pointer = { x: 0, y: 0 };
  const view = { ...VIEW[-1], px: 0, py: 0 };
  const lastDelay = Math.max(...items.map((i) => i.delay));

  const pose = (item: Item, k: number) => {
    const t = clamp01((k - item.delay) / MOVE);
    const { from, to, obj } = item;
    const e = easeOut(t);
    // Something that appears drops in a little; something that grows overshoots a little.
    const s = Math.max(0, lerp(from.s, to.s, to.s > from.s ? easeBack(t) : e));
    const drop = from.s === 0 && to.s > 0 ? (1 - e) * 0.7 : 0;
    obj.visible = s > 0.002;
    obj.scale.setScalar(Math.max(s, 0.0001));
    obj.position.set(lerp(from.p[0], to.p[0], e), lerp(from.p[1], to.p[1], e) + drop, lerp(from.p[2], to.p[2], e));
    obj.rotation.set(lerp(from.r[0], to.r[0], e), lerp(from.r[1], to.r[1], e), lerp(from.r[2], to.r[2], e));
  };

  const setStage = (next: Stage, instant = false) => {
    stage = next;
    for (const item of items) {
      const { obj } = item;
      const target = item.at(next);
      const hidden = !obj.visible || obj.scale.x < 0.01;
      const goal = target ?? item.last;
      item.to = { p: goal.p, r: goal.r ?? [0, 0, 0], s: target ? (target.s ?? 1) : 0 };
      item.from = hidden
        ? { p: item.to.p, r: item.to.r, s: 0 }
        : {
            p: [obj.position.x, obj.position.y, obj.position.z],
            r: [obj.rotation.x, obj.rotation.y, obj.rotation.z],
            s: obj.scale.x,
          };
      if (target) item.last = target;
      else item.to.p = item.from.p; // shrink where it stands
    }
    clock = instant || opts.still ? 99 : 0;
    if (clock) Object.assign(view, VIEW[next]);
    moving = true;
    wake();
  };

  const look = () => {
    const az = ((view.az + view.px * 7) * Math.PI) / 180;
    const el = ((view.el - view.py * 4) * Math.PI) / 180;
    // On narrow canvases step back so the bench still fits.
    const dist = view.dist * Math.max(1, 1.22 / camera.aspect);
    camera.position.set(
      Math.sin(az) * Math.cos(el) * dist,
      view.y + Math.sin(el) * dist,
      Math.cos(az) * Math.cos(el) * dist,
    );
    camera.lookAt(0, view.y, 0);
  };

  const anchor = new Vector3();
  const labels = () => {
    if (!opts.onLabels) return;
    if (stage < 3 || stage > 5) return opts.onLabels(null);
    const x = stage === 3 ? 0.5 + fullW / 2 : openX(SLICES - 1) + W / 2;
    const out = {} as Record<Layer, { x: number; y: number }>;
    // The far edge of the last slice: nothing is drawn to its right.
    let above = -Infinity;
    for (const l of LAYERS) {
      anchor.set(x, LAYER_BOX[l].y, -D / 2).project(camera);
      // On small screens the thin tests layer is too close to the one above for two lines of text.
      above = Math.max(((1 - anchor.y) / 2) * height, above + 16);
      out[l] = { x: ((anchor.x + 1) / 2) * width, y: above };
    }
    opts.onLabels(out);
  };

  const draw = () => {
    for (const item of items) pose(item, clock);
    // The barrier swings up and comes back down while the pieces move.
    const t = clamp01(clock / 1.5);
    arm.rotation.z = -Math.sin(t * Math.PI) * 1.15;
    look();
    renderer.render(scene, camera);
    labels();
  };

  const tick = (now: number) => {
    frame = 0;
    const dt = Math.min(0.1, before ? (now - before) / 1000 : 0.016);
    before = now;
    clock += dt;
    const k = 1 - Math.exp(-dt * 4.5);
    let rest = 0;
    for (const p of ['az', 'el', 'dist', 'y'] as const) {
      const d = VIEW[stage][p] - view[p];
      view[p] += d * k;
      rest = Math.max(rest, Math.abs(d));
    }
    for (const [p, to] of [['px', pointer.x], ['py', pointer.y]] as const) {
      const d = to - view[p];
      view[p] += d * k;
      rest = Math.max(rest, Math.abs(d) * 4);
    }
    moving = clock < lastDelay + Math.max(MOVE, 1.5) || rest > 0.01;
    draw();
    if (moving) wake();
    else before = 0;
  };
  function wake() {
    if (opts.still) draw();
    else if (!frame) frame = requestAnimationFrame(tick);
  }

  return {
    setStage,
    get stage() {
      return stage;
    },
    get moving() {
      return moving && !opts.still;
    },
    resize(w: number, h: number) {
      width = w;
      height = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      wake();
    },
    /** Pointer position from -1 to 1 on both axes: turns the bench by a few degrees. */
    point(x: number, y: number) {
      if (opts.still) return;
      pointer.x = x;
      pointer.y = y;
      wake();
    },
    dispose() {
      cancelAnimationFrame(frame);
      for (const d of disposables) d.dispose();
    },
  };
}

export type Bench = ReturnType<typeof createBench>;

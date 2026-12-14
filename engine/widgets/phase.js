// @ts-check
// Траектории системы и линеаризация около равновесия.
import { createView, drawGrid, theme, label, dot } from '../core/plot.js';
import { evalExpr } from '../core/mathx.js';
import { sliderSpec, evalParam } from './kit.js';

export const meta = {
  name: 'phase',
  params: {
    A: ['E[][]', [[0, 1], [-1, 0]], 'матрица 2×2, элементы — выражения'],
    F: ['E[]', null, 'нелинейные правые части [x′, y′]'],
    at: ['E[]', [0, 0], 'точка равновесия для линеаризации F'],
    sl: ['sliders', null, 'слайдеры параметров матрицы, например {a: [-2, 2, 0.5, 0.1]}'],
    win: ['range', [-4, 4], 'окно по обеим осям'],
  },
  out: ['tr', 'det', 'type'],
};

export function controls(params) {
  return Object.entries(params.sl ?? {}).map(([n, a]) => sliderSpec(n, a));
}
export function initial(params) {
  return Object.fromEntries(controls(params).map((c) => [c.name, c.start]));
}

const matrix = (params, scope, vars) => (params.A ?? [[0, 1], [-1, 0]]).map((r) => r.map((e) => Number(evalExpr(String(e), { ...scope, ...vars }))));

const field = (params, scope, vars) => {
  const values = { ...scope, ...vars };
  return (x, y) => params.F.map((expr) => Number(evalExpr(expr, { ...values, x, y })));
};
const equilibrium = (params, scope, vars) => evalParam(params.at ?? [0, 0], { ...scope, ...vars });

export function linearization(f, [x, y]) {
  const h = 1e-4;
  const xp = f(x + h, y), xm = f(x - h, y);
  const yp = f(x, y + h), ym = f(x, y - h);
  return xp.map((value, i) => [(value - xm[i]) / (2 * h), (yp[i] - ym[i]) / (2 * h)]);
}

/** Тип особой точки: 1 — узел, 2 — седло, 3 — фокус, 4 — центр, 0 — вырожденный случай. */
export function classify(A) {
  const tr = A[0][0] + A[1][1];
  const det = A[0][0] * A[1][1] - A[0][1] * A[1][0];
  if (Math.abs(det) < 1e-9) return { tr, det, type: 0 };
  if (det < 0) return { tr, det, type: 2 };
  const D = tr * tr - 4 * det;
  if (D >= 0) return { tr, det, type: 1 };
  return { tr, det, type: Math.abs(tr) < 1e-9 ? 4 : 3 };
}

export function compute(params, scope, vars) {
  const A = params.F
    ? linearization(field(params, scope, vars), equilibrium(params, scope, vars))
    : matrix(params, scope, vars);
  const r = classify(A);
  return { tr: Number(r.tr.toFixed(6)), det: Number(r.det.toFixed(6)), type: r.type };
}

const NAMES = ['вырожденный', 'узел', 'седло', 'фокус', 'центр'];

export function mount(el, { params, scope }, ctx = {}) {
  const th = theme();
  const [lo, hi] = params.win ?? [-4, 4];
  let vars = initial(params);
  const span = hi - lo;
  const center = (hi + lo) / 2;
  const starts = [[2, 2], [-2, 2], [2, -2], [-2, -2], [3, 0], [0, 3], [-3, 0], [0, -3]]
    .map((point) => point.map((coordinate) => center + coordinate * span / 8));
  const v = createView(el, { xr: [lo, hi], yr: [lo, hi], aspect: 1, onResize: () => draw() });
  const traj = (f, x0, y0, sign) => {
    const pts = [[x0, y0]];
    let x = x0, y = y0;
    const h = 0.02 * sign;
    const steps = params.F ? 220 : 400;
    for (let i = 0; i < steps; i++) {
      const k1 = f(x, y);
      const k2 = f(x + (h * k1[0]) / 2, y + (h * k1[1]) / 2);
      const k3 = f(x + (h * k2[0]) / 2, y + (h * k2[1]) / 2);
      const k4 = f(x + h * k3[0], y + h * k3[1]);
      x += (h * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0])) / 6;
      y += (h * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])) / 6;
      if (![x, y].every((coordinate) => Number.isFinite(coordinate) && Math.abs(coordinate - center) <= span)) break;
      pts.push([x, y]);
    }
    return pts;
  };
  const extra = [];
  const draw = () => {
    drawGrid(v, th);
    const eq = params.F ? equilibrium(params, scope, vars) : [0, 0];
    const A = params.F ? null : matrix(params, scope, vars);
    const f = params.F ? field(params, scope, vars) : (x, y) => [A[0][0] * x + A[0][1] * y, A[1][0] * x + A[1][1] * y];
    const { ctx: c } = v;
    c.lineWidth = 2;
    for (const [x0, y0] of [...starts, ...extra]) {
      for (const sign of [1, -1]) {
        c.strokeStyle = sign > 0 ? th.accent : th.muted;
        c.beginPath();
        traj(f, x0, y0, sign).forEach(([x, y], i) => (i ? c.lineTo(v.X(x), v.Y(y)) : c.moveTo(v.X(x), v.Y(y))));
        c.stroke();
      }
    }
    const isEquilibrium = Math.hypot(...f(...eq)) < 1e-6;
    if (isEquilibrium) dot(v, eq[0], eq[1], th.fg, 5);
    const r = classify(A ?? linearization(f, eq));
    const metrics = `след ${Number(r.tr.toFixed(2))}, определитель ${Number(r.det.toFixed(2))}`;
    const type = NAMES[r.type];
    const title = params.F ? `Линеаризация в (${eq.join('; ')}): ${type}` : `${metrics}: ${type}`;
    label(v, isEquilibrium ? title : 'Выбранная точка не является равновесием.', 8, 18, th.fg);
    if (params.F && isEquilibrium) label(v, metrics, 8, 35, th.fg);
  };
  v.canvas.addEventListener('pointerdown', (e) => {
    const [px, py] = v.pos(e);
    extra.push([v.ix(px), v.iy(py)]);
    if (extra.length > 6) extra.shift();
    draw();
  });
  draw();
  return {
    update(next) {
      vars = { ...vars, ...next };
      draw();
    },
    destroy() {
      v.destroy();
    },
  };
}

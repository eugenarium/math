// @ts-check
import { createView, drawGrid, theme, label, dot } from '../core/plot.js';
import { evalExpr } from '../core/mathx.js';
import { fmtNum } from '../core/gen.js';
import { sliderSpec, scopeVars } from './kit.js';

const X = [-3, 3];
const Y = [-3, 3];
const GRID = 32;

export function controls(params) {
  const specs = Object.entries(params.sl ?? {}).map(([name, range]) => sliderSpec(name, range));
  if (params.path && Array.isArray(params.path.lr)) specs.push(sliderSpec('lr', params.path.lr));
  if (params.curve) {
    specs.push(sliderSpec('progress', [0, 1, 1, 0.05]));
    specs.push({ name: 'direction', type: 'choice', options: ['forward', 'reverse'], labels: ['Вперёд', 'Обратно'] });
  }
  return specs;
}

export function initial(params) {
  const base = Object.fromEntries(controls(params).map((spec) => [spec.name, spec.start ?? spec.options[0]]));
  const [x, y] = params.drag?.P ?? params.path?.x0 ?? [0, 0];
  return { ...base, 'P.x': x, 'P.y': y };
}

function gradient(f, x, y) {
  const h = 1e-4;
  return [(f(x + h, y) - f(x - h, y)) / (2 * h), (f(x, y + h) - f(x, y - h)) / (2 * h)];
}

export function descent(f, x0, lr, count, inside) {
  let [x, y] = x0;
  const points = [x0];
  for (let i = 0; i < count; i++) {
    const [dx, dy] = gradient(f, x, y);
    const next = [x - lr * dx, y - lr * dy];
    if (!next.every(Number.isFinite)) break;
    points.push(next);
    [x, y] = next;
    if (!inside(x, y)) break;
  }
  return { points, conv: Number(inside(x, y) && Math.hypot(...gradient(f, x, y)) < 0.01) };
}

function curveData(params, values, vars) {
  const [a, b] = params.t ?? [0, 1];
  const [from, to] = vars.direction === 'reverse' ? [b, a] : [a, b];
  const count = 80;
  const points = Array.from({ length: count + 1 }, (_, i) => {
    const t = from + (to - from) * i * (vars.progress ?? 1) / count;
    return params.curve.map((expr) => Number(evalExpr(expr, { ...values, t })));
  });
  let work = 0;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1], [x, y] = points[i];
    const midpoint = { ...values, x: (x0 + x) / 2, y: (y0 + y) / 2 };
    const [u, v] = params.field.map((expr) => Number(evalExpr(expr, midpoint)));
    work += u * (x - x0) + v * (y - y0);
  }
  return { points, work };
}

const interval = (x, [lo, hi]) => x >= lo && x <= hi;

function model(params, scope, vars) {
  const values = { ...scope, ...scopeVars(vars) };
  const evaluate = (expr) => (x, y) => Number(evalExpr(expr, { ...values, x, y }));
  const f = params.f === undefined ? () => 0 : evaluate(params.f);
  const x = vars['P.x'], y = vars['P.y'];
  const xr = params.x ?? X, yr = params.y ?? Y;
  const lr = vars.lr ?? params.path?.lr ?? 0;
  const path = params.path ? descent(f, [x, y], lr, Math.min(120, params.path.n ?? 35), (x, y) => interval(x, xr) && interval(y, yr)) : null;
  const curve = params.curve && params.field ? curveData(params, values, vars) : null;
  return { evaluate, f, x, y, xr, yr, lr, path, curve };
}

export function compute(params, scope, vars) {
  const { f, x, y, lr, path, curve } = model(params, scope, { ...initial(params), ...vars });
  return { 'P.x': x, 'P.y': y, f: f(x, y), lr, steps: path ? path.points.length - 1 : 0, conv: path?.conv ?? 0, work: curve?.work ?? 0 };
}

function grid(f, xr, yr) {
  return Array.from({ length: GRID + 1 }, (_, row) => Array.from({ length: GRID + 1 }, (_, col) => {
    const x = xr[0] + (xr[1] - xr[0]) * col / GRID;
    const y = yr[0] + (yr[1] - yr[0]) * row / GRID;
    return { x, y, z: f(x, y) };
  }));
}

export function levelSegments(points, level) {
  const fragments = [];
  for (let row = 1; row < points.length; row++) {
    for (let col = 1; col < points[row].length; col++) {
      const corners = [points[row-1][col-1], points[row-1][col], points[row][col], points[row][col-1]];
      if (corners.some(({ z }) => !Number.isFinite(z))) continue;
      const crossings = [];
      for (let k = 0; k < corners.length; k++) {
        const a = corners[k], b = corners[(k + 1) % corners.length];
        if ((a.z >= level) === (b.z >= level)) continue;
        const t = (level - a.z) / (b.z - a.z);
        crossings.push([a.x + t * (b.x - a.x), a.y + t * (b.y - a.y)]);
      }
      if (crossings.length === 2) fragments.push(crossings);
      if (crossings.length === 4) {
        const center = corners.reduce((sum, { z }) => sum + z, 0) / 4;
        if ((center >= level) === (corners[0].z >= level)) {
          fragments.push([crossings[0], crossings[1]], [crossings[2], crossings[3]]);
        } else {
          fragments.push([crossings[0], crossings[3]], [crossings[1], crossings[2]]);
        }
      }
    }
  }
  return fragments;
}

const format = (n) => fmtNum(Number(n.toPrecision(4)));

export function mount(el, params, scope, ctx) {
  const th = theme();
  let vars = initial(params);
  const v = createView(el, { xr: params.x ?? X, yr: params.y ?? Y, aspect: 0.8, onResize: () => draw() });
  function polyline(points, color, width) {
    const c = v.ctx;
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(v.X(x), v.Y(y)) : c.moveTo(v.X(x), v.Y(y))));
    c.stroke();
  }
  function isoline(points, level, color, width) {
    const c = v.ctx;
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    for (const [[x0, y0], [x1, y1]] of levelSegments(points, level)) {
      c.moveTo(v.X(x0), v.Y(y0));
      c.lineTo(v.X(x1), v.Y(y1));
    }
    c.stroke();
  }
  function arrow(x, y, dx, dy, color) {
    const x0 = v.X(x), y0 = v.Y(y);
    const x1 = v.X(x + dx), y1 = v.Y(y + dy);
    const angle = Math.atan2(y1 - y0, x1 - x0);
    const c = v.ctx;
    c.strokeStyle = color;
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    for (const sign of [-1, 1]) {
      c.moveTo(x1, y1);
      const dir = angle + sign * 0.5;
      c.lineTo(x1 - 5 * Math.cos(dir), y1 - 5 * Math.sin(dir));
    }
    c.stroke();
  }
  function draw() {
    drawGrid(v, th);
    const { evaluate, f, x, y, xr, yr, path, curve } = model(params, scope, vars);
    if (params.f !== undefined) {
      const gridF = grid(f, xr, yr);
      const z = gridF.flat().map(({ z }) => z).filter(Number.isFinite).sort((a, b) => a - b);
      const levelCount = Math.min(20, Math.max(1, params.lv ?? 7));
      const levels = Array.isArray(params.lv) ? params.lv
        : Array.from({ length: levelCount }, (_, i) => z[Math.round((i + 1) / (levelCount + 1) * (z.length - 1))]);
      for (const level of new Set(levels)) isoline(gridF, level, th.muted, 1.3);
    }
    if (params.g !== undefined) isoline(grid(evaluate(params.g), xr, yr), 0, th.ok, 2.7);
    if (params.field) {
      const [u, w] = params.field.map(evaluate);
      const span = Math.min(xr[1] - xr[0], yr[1] - yr[0]);
      for (let row = 1; row < 9; row++) for (let col = 1; col < 9; col++) {
        const x = xr[0] + col * (xr[1] - xr[0]) / 9;
        const y = yr[0] + row * (yr[1] - yr[0]) / 9;
        const dx = u(x, y), dy = w(x, y), magnitude = Math.hypot(dx, dy);
        if (magnitude > 0 && Number.isFinite(magnitude)) arrow(x, y, span * dx / (14 * magnitude), span * dy / (14 * magnitude), th.muted);
      }
    }
    if (curve) {
      polyline(curve.points, th.accent, 3);
      dot(v, ...curve.points.at(-1), th.accent, 5);
      label(v, `Работа вдоль пути: ${format(curve.work)}`, 8, 18, th.fg);
    } else {
      if (path) {
        polyline(path.points, th.accent, 2.4);
        for (const point of path.points.slice(1, 9)) dot(v, ...point, th.accent, 3);
      }
      if (params.show?.includes('grad')) {
        const [dx, dy] = gradient(f, x, y);
        const length = Math.hypot(dx, dy);
        if (length > 1e-9) arrow(x, y, 0.6 * dx / length, 0.6 * dy / length, th.bad);
      }
      if (params.drag || path) dot(v, x, y, th.accent, 5);
      const value = path ? f(...path.points.at(-1)) : f(x, y);
      label(v, `f ${path ? 'в конце спуска' : 'в точке'}: ${format(value)}`, 8, 18, th.fg);
    }
  }

  const moveStart = (event) => {
    if (!params.drag && !params.path) return;
    const [x, y] = v.pos(event);
    const patch = { 'P.x': v.ix(x), 'P.y': v.iy(y) };
    vars = { ...vars, ...patch };
    draw();
    ctx.onChange?.(patch);
  };
  v.canvas.addEventListener('pointerdown', moveStart);
  draw();
  return {
    update(next) {
      vars = { ...vars, ...next };
      draw();
    },
    destroy() {
      v.canvas.removeEventListener('pointerdown', moveStart);
      v.destroy();
    },
  };
}

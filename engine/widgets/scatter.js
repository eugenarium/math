// @ts-check
// Диаграмма рассеяния: облако точек, регрессионная прямая, корреляция, подбор прямой слайдерами.
import { createView, drawGrid, theme, plotLine, plotFn, dot, label } from '../core/plot.js';
import { fmtNum } from '../core/gen.js';
import { sliderSpec, evalParam } from './kit.js';
import { lsq } from './interp.js';

export const meta = {
  name: 'scatter',
  params: {
    gen: ['obj', null, 'облако {n, r, seed}: n точек с корреляцией r'],
    pts: ['E[][]', null, 'точки [[x, y], …]'],
    fit: ['enum', null, 'line | hand | poly:K | logit (метки классов 0/1)'],
    drag: ['flag', 0, 'добавлять и двигать точки касанием'],
    show: ['str[]', null, 'r, r2, sse, mean, resid'],
    vals: ['E[]', null, 'одномерные данные для one: hist'],
    one: ['enum', null, 'hist | box — гистограмма или диаграмма размаха для vals'],
    x: ['range', null, 'окно по x'],
    y: ['range', null, 'окно по y'],
  },
  out: ['r', 'k', 'b', 'sse', 'mean', 'med', 'ky', 'by', 'threshold', 'accuracy', 'loss', 'q1', 'q3', 'n'],
};

/** Генератор псевдослучайных чисел mulberry32. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

export function points(params, scope = {}) {
  if (params.vals) return evalParam(params.vals, scope).map((x) => [Number(x), 0]);
  if (params.pts) return evalParam(params.pts, scope).map((p) => [Number(p[0]), Number(p[1])]);
  const g = params.gen ?? { n: 30, r: 0.7, seed: 1 };
  const r = rng(g.seed ?? 1);
  const n = g.n ?? 30;
  const rho = g.r ?? 0.7;
  return Array.from({ length: n }, () => {
    const z1 = gauss(r);
    const z2 = gauss(r);
    return [Number((5 + 2 * z1).toFixed(2)), Number((5 + 2 * (rho * z1 + Math.sqrt(1 - rho * rho) * z2)).toFixed(2))];
  });
}

export function stats(pts) {
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n;
  const my = pts.reduce((s, p) => s + p[1], 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const [x, y] of pts) {
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
    sxy += (x - mx) * (y - my);
  }
  const k = sxy / sxx;
  const sorted = pts.map((p) => p[0]).sort((a, b) => a - b);
  const med = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  return { n, mx, my, k, b: my - k * mx, r: sxy / Math.sqrt(sxx * syy), med };
}

const degreeOf = (params) => typeof params.fit === 'string' && params.fit.startsWith('poly:')
  ? Number(params.fit.slice(5)) : 0;

export function quartiles(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p) => {
    const i = p * (sorted.length - 1);
    const lo = Math.floor(i), hi = Math.ceil(i);
    return sorted[lo] + (i - lo) * (sorted[hi] - sorted[lo]);
  };
  const q1 = at(0.25), med = at(0.5), q3 = at(0.75);
  const iqr = q3 - q1;
  const inliers = sorted.filter((x) => x >= q1 - 1.5 * iqr && x <= q3 + 1.5 * iqr);
  return { q1, med, q3, lo: inliers[0], hi: inliers.at(-1), outliers: sorted.filter((x) => x < inliers[0] || x > inliers.at(-1)) };
}

function polynomialFit(pts, degree) {
  if (!Number.isInteger(degree) || degree < 1 || degree > 6) throw new Error('Для полиномиальной регрессии допустима степень от 1 до 6.');
  const xs = pts.map(([x]) => x);
  if (new Set(xs).size <= degree) return null;
  const lo = Math.min(...xs), hi = Math.max(...xs);
  const normalize = (x) => (2 * x - lo - hi) / (hi - lo);
  const fit = lsq(xs.map(normalize), pts.map(([, y]) => y), degree);
  return (x) => fit(normalize(x));
}

const sigmoid = (x) => 1 / (1 + Math.exp(-x));

/** Логистическая регрессия для одной координаты с малым штрафом на наклон. */
export function logisticFit(pts) {
  const count = pts.length;
  if (!count || pts.some(([x, y]) => !Number.isFinite(x) || (y !== 0 && y !== 1))) {
    throw new Error('Для логистической регрессии нужны конечные x и метки классов 0 или 1.');
  }
  const mean = pts.reduce((sum, [x]) => sum + x, 0) / count;
  const scale = Math.sqrt(pts.reduce((sum, [x]) => sum + (x - mean) ** 2, 0) / count) || 1;
  const normalized = pts.map(([x, y]) => [(x - mean) / scale, y]);
  let slope = 0, intercept = 0;
  for (let i = 0; i < 160; i++) {
    let slopeError = 0, interceptError = 0;
    for (const [x, y] of normalized) {
      const error = sigmoid(intercept + slope * x) - y;
      slopeError += error * x;
      interceptError += error;
    }
    slope -= slopeError / count + 0.01 * slope;
    intercept -= interceptError / count;
  }
  const k = slope / scale;
  return { k, b: intercept - k * mean };
}

function logisticStats(pts, { k, b }, threshold) {
  let matches = 0, sum = 0;
  for (const [x, y] of pts) {
    const score = b + k * x;
    const probability = sigmoid(score);
    if (Number(probability >= threshold) === y) matches++;
    sum += Math.max(score, 0) - y * score + Math.log1p(Math.exp(-Math.abs(score)));
  }
  return { k, b, threshold, accuracy: matches / pts.length, loss: sum / pts.length };
}

export function controls(params) {
  if (params.fit === 'logit') return [sliderSpec('threshold', [0.05, 0.95, 0.5, 0.05])];
  if (params.fit !== 'hand') return [];
  return [sliderSpec('k', [-3, 3, 0, 0.1]), sliderSpec('b', [-5, 10, 0, 0.5])];
}

export function initial(params, scope) {
  const base = params.drag && !params.one && params.fit !== 'logit' ? { points: points(params, scope) } : {};
  if (params.fit === 'logit') return { threshold: 0.5 };
  if (params.fit === 'hand') return { ...base, k: 0, b: 0 };
  return base;
}

export function compute(params, scope, vars) {
  const pts = vars.points ?? points(params, scope);
  if (params.fit === 'logit') return logisticStats(pts, logisticFit(pts), vars.threshold ?? 0.5);
  const s = stats(pts);
  const k = vars.k ?? s.k;
  const b = vars.b ?? s.b;
  const degree = degreeOf(params);
  const fit = degree ? polynomialFit(pts, degree) : (x) => b + k * x;
  const sse = fit ? pts.reduce((a, [x, y]) => a + (y - fit(x)) ** 2, 0) : NaN;
  const r6 = (x) => Number(x.toFixed(6));
  const result = { r: r6(s.r), k: r6(k), b: r6(b), sse: r6(sse), mean: r6(s.mx), med: r6(s.med), ky: r6(s.k), by: r6(s.b), n: pts.length };
  if (params.one !== 'box') return result;
  const { q1, q3, med } = quartiles(pts.map(([x]) => x));
  return { ...result, q1, q3, med };
}

function mountHist(el, params, scope, th) {
  const vals = points(params, scope).map((p) => p[0]);
  const n = vals.length;
  const lo = Math.floor(Math.min(...vals)) - 1;
  const hi = Math.ceil(Math.max(...vals)) + 1;
  const mean = vals.reduce((a, b) => a + b, 0) / n;
  const sorted = [...vals].sort((a, b) => a - b);
  const med = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  const v = createView(el, { xr: [lo, hi], yr: [0, 1], aspect: 0.6, onResize: () => draw() });
  const draw = () => {
    const { ctx: c, w, h } = v;
    c.clearRect(0, 0, w, h);
    const bins = Math.max(4, Math.min(12, hi - lo));
    const counts = new Array(bins).fill(0);
    for (const x of vals) counts[Math.min(bins - 1, Math.floor(((x - lo) / (hi - lo)) * bins))]++;
    const mx = Math.max(...counts);
    const bottom = h - 24;
    c.fillStyle = th.accent + 'aa';
    counts.forEach((cn, k) => c.fillRect((k / bins) * w + 1, bottom - (cn / mx) * (bottom - 40), w / bins - 2, (cn / mx) * (bottom - 40)));
    c.strokeStyle = th.fg;
    c.beginPath();
    c.moveTo(0, bottom);
    c.lineTo(w, bottom);
    c.stroke();
    for (const [x, col, name] of [[mean, th.bad, 'среднее'], [med, th.ok, 'медиана']]) {
      c.strokeStyle = col;
      c.lineWidth = 2.5;
      c.beginPath();
      c.moveTo(v.X(x), 30);
      c.lineTo(v.X(x), bottom);
      c.stroke();
      void name;
    }
    c.fillStyle = th.fg;
    c.font = '12px system-ui, sans-serif';
    c.textAlign = 'center';
    for (let t = Math.ceil(lo); t <= hi; t += Math.max(1, Math.round((hi - lo) / 6))) c.fillText(fmtNum(t), v.X(t), h - 8);
    label(v, `среднее ${fmtNum(Number(mean.toFixed(2)))} (красная), медиана ${fmtNum(med)} (зелёная)`, 8, 18, th.fg);
  };
  draw();
  return { update: draw, destroy: () => v.destroy() };
}

function mountBox(el, params, scope, th) {
  const vals = points(params).map(([x]) => x);
  const summary = quartiles(vals);
  const xr = [Math.min(...vals) - 1, Math.max(...vals) + 1];
  const v = createView(el, { xr, yr: [0, 1], aspect: 0.45, onResize: () => draw() });
  function draw() {
    drawGrid(v, th);
    const { ctx: c, h } = v;
    const y = h * 0.55;
    const { q1, q3, lo, hi, med, outliers } = summary;
    c.lineWidth = 2;
    c.strokeStyle = th.fg;
    c.beginPath();
    c.moveTo(v.X(lo), y);
    c.lineTo(v.X(hi), y);
    for (const end of [lo, hi]) {
      c.moveTo(v.X(end), y - 10);
      c.lineTo(v.X(end), y + 10);
    }
    c.stroke();
    c.fillStyle = th.accent + '88';
    c.fillRect(v.X(q1), y - 18, v.X(q3) - v.X(q1), 36);
    c.strokeRect(v.X(q1), y - 18, v.X(q3) - v.X(q1), 36);
    c.fillStyle = th.fg;
    c.fillRect(v.X(med) - 1, y - 18, 2, 36);
    outliers.forEach((value) => dot(v, value, v.iy(y), th.bad, 4));
    label(v, `Q₁: ${fmtNum(q1)} · медиана: ${fmtNum(med)} · Q₃: ${fmtNum(q3)}`, 8, 18, th.fg);
  }
  draw();
  return { update() {}, destroy() { v.destroy(); } };
}

function mountLogistic(el, params, scope, th) {
  const pts = points(params, scope);
  const fitted = logisticFit(pts);
  const x = params.x ?? [Math.min(...pts.map((p) => p[0])) - 1, Math.max(...pts.map((p) => p[0])) + 1];
  let vars = initial(params, scope);
  const v = createView(el, { xr: x, yr: [-0.12, 1.24], aspect: 0.68, onResize: () => draw() });
  function draw() {
    drawGrid(v, th);
    plotFn(v, (x0) => sigmoid(fitted.b + fitted.k * x0), th.accent, 3);
    plotLine(v, 0, vars.threshold, 0, th.muted, 1.5, [4, 4]);
    pts.forEach(([x0, cls]) => dot(v, x0, cls, cls ? th.ok : th.bad, 4));
    const { accuracy } = logisticStats(pts, fitted, vars.threshold);
    label(v, `Верно при выбранном пороге: ${fmtNum(Number((accuracy * 100).toFixed(1)))} %`, 8, 18, th.fg);
  }
  draw();
  return {
    update(next) {
      vars = { ...vars, ...next };
      draw();
    },
    destroy() { v.destroy(); },
  };
}

export function mount(el, { params, scope }, ctx = {}) {
  const th = theme();
  if (params.fit === 'logit') return mountLogistic(el, params, scope, th);
  if (params.one === 'hist') return mountHist(el, params, scope, th);
  if (params.one === 'box') return mountBox(el, params, scope, th);
  const initialPoints = points(params, scope);
  const xs = initialPoints.map((p) => p[0]);
  const ys = initialPoints.map((p) => p[1]);
  const pad = (a, b) => [Math.floor(Math.min(...a) - 1), Math.ceil(Math.max(...b) + 1)];
  const xr = (params.x ?? pad(xs, xs)).slice();
  const yr = (params.y ?? pad(ys, ys)).slice();
  const show = new Set(params.show ?? []);
  let vars = initial(params, scope);
  const v = createView(el, { xr, yr, aspect: 0.8, onResize: () => draw() });
  const draw = () => {
    drawGrid(v, th);
    const pts = vars.points ?? initialPoints;
    const s = stats(pts);
    const o = compute(params, scope, vars);
    const degree = degreeOf(params);
    const poly = degree ? polynomialFit(pts, degree) : null;
    if (show.has('mean')) {
      plotLine(v, s.mx, s.my, 0, th.muted, 1, [4, 4]);
      v.ctx.setLineDash([4, 4]);
      v.ctx.strokeStyle = th.muted;
      v.ctx.beginPath();
      v.ctx.moveTo(v.X(s.mx), v.Y(yr[0]));
      v.ctx.lineTo(v.X(s.mx), v.Y(yr[1]));
      v.ctx.stroke();
      v.ctx.setLineDash([]);
    }
    const line = params.fit === 'hand' ? { k: o.k, b: o.b } : params.fit === 'line' ? { k: s.k, b: s.b } : null;
    if (line && show.has('resid')) {
      v.ctx.strokeStyle = th.bad + '99';
      v.ctx.lineWidth = 1.5;
      for (const [x, y] of pts) {
        v.ctx.beginPath();
        v.ctx.moveTo(v.X(x), v.Y(y));
        v.ctx.lineTo(v.X(x), v.Y(line.b + line.k * x));
        v.ctx.stroke();
      }
    }
    if (line) plotLine(v, 0, line.b, line.k, th.accent, 3);
    if (poly) plotFn(v, poly, th.accent, 3);
    for (const [x, y] of pts) dot(v, x, y, th.fg, 4);
    const info = [];
    if (show.has('r')) info.push(`r = ${fmtNum(Number(o.r.toFixed(3)))}`);
    if (show.has('r2')) info.push(`R² = ${fmtNum(Number((o.r * o.r).toFixed(3)))}`);
    if (show.has('sse') || params.fit === 'hand') info.push(`SSE = ${fmtNum(Number(o.sse.toFixed(2)))}`);
    if (degree && !poly) info.push('Для подгонки нужны разные x.');
    if (line) info.push(`y = ${fmtNum(Number(line.b.toFixed(2)))} ${line.k < 0 ? '−' : '+'} ${fmtNum(Math.abs(Number(line.k.toFixed(2))))}x`);
    info.forEach((t, i) => label(v, t, 8, 18 + 20 * i, th.fg));
  };
  let selected = -1;
  function place(event) {
    const [px, py] = v.pos(event);
    const fit = (value, [lo, hi]) => Math.min(hi, Math.max(lo, value));
    const point = [fit(v.ix(px), xr), fit(v.iy(py), yr)];
    const pts = [...vars.points];
    pts[selected] = point;
    vars = { ...vars, points: pts };
    draw();
    ctx.onChange?.({ points: pts });
  }
  function select(event) {
    const [px, py] = v.pos(event);
    let distance = 25;
    selected = -1;
    vars.points.forEach(([x, y], i) => {
      const next = Math.hypot(v.X(x) - px, v.Y(y) - py);
      if (next < distance) {
        distance = next;
        selected = i;
      }
    });
    if (selected < 0) {
      selected = vars.points.length;
      place(event);
    }
    v.canvas.setPointerCapture(event.pointerId);
  }
  const move = (event) => {
    if (selected >= 0) place(event);
  };
  const finish = () => { selected = -1; };
  if (params.drag) {
    v.canvas.style.touchAction = 'none';
    v.canvas.addEventListener('pointerdown', select);
    v.canvas.addEventListener('pointermove', move);
    v.canvas.addEventListener('pointerup', finish);
    v.canvas.addEventListener('pointercancel', finish);
  }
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

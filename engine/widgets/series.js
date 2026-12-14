// @ts-check
// Ряды: члены последовательности и частичные суммы, слайдер числа членов.
import { createView, drawGrid, theme, label, dot, plotFn } from '../core/plot.js';
import { fmtNum } from '../core/gen.js';
import { evalExpr } from '../core/mathx.js';
import { sliderSpec } from './kit.js';

export const meta = {
  name: 'series',
  params: {
    an: ['E', null, 'член ряда, переменная n'],
    n0: ['N', 1, 'начальный номер'],
    N: ['range', [1, 100, 10], 'число членов: [min, max, начало]'],
    mode: ['enum', 'both', 'terms | sums | both | pow | fourier'],
    center: ['E', 0, 'pow: центр разложения'],
    radius: ['E', null, 'pow: интервал, на котором показывается эталонная сумма'],
    a0: ['E', 0, 'fourier: удвоенная постоянная составляющая'],
    bn: ['E', 0, 'fourier: коэффициент sin(nx), переменная n'],
    x: ['range', [-2, 2], 'окно для степенного ряда или ряда Фурье'],
    point: ['range', null, 'выбранная точка x: [min, max, начало, шаг]'],
    cmp: ['E', null, 'ряд сравнения: член от n, в pow/fourier — функция от x'],
    y: ['range', null, 'окно по y'],
  },
  out: ['N', 'S', 'x'],
};

export function controls(params) {
  const [mn, mx, st = mn] = params.N ?? [1, 100, 10];
  const sliders = [sliderSpec('N', [mn, mx, st, 1])];
  if (params.point) sliders.push(sliderSpec('x', params.point));
  return sliders;
}

export function initial(params) {
  return Object.fromEntries(controls(params).map(({ name, start }) => [name, start]));
}

/** Частичная сумма первых N членов, начиная с n0. */
export function partial(an, n0, N, scope = {}) {
  let s = 0;
  for (let n = n0; n < n0 + N; n++) s += Number(evalExpr(an, { ...scope, n }));
  return s;
}

const functional = (params) => ['pow', 'fourier'].includes(params.mode);

export function functionalSum(params, scope, count) {
  const N = Math.max(0, Math.round(count));
  if (params.mode === 'pow') {
    const n0 = params.n0 ?? 0;
    const center = Number(evalExpr(params.center ?? 0, scope));
    const a = Array.from({ length: N }, (_, i) => Number(evalExpr(params.an, { ...scope, n: n0 + i })));
    return (x) => {
      const t = x - center;
      let sum = 0;
      for (let i = a.length - 1; i >= 0; i--) sum = sum * t + a[i];
      return sum * t ** n0;
    };
  }
  const a0 = Number(evalExpr(params.a0 ?? 0, scope)) / 2;
  const coefficients = Array.from({ length: N }, (_, i) => {
    const n = i + 1;
    return [
      Number(evalExpr(params.an ?? 0, { ...scope, n })),
      Number(evalExpr(params.bn ?? 0, { ...scope, n })),
    ];
  });
  return (x) => coefficients.reduce(
    (sum, [a, b], i) => sum + a * Math.cos((i + 1) * x) + b * Math.sin((i + 1) * x),
    a0,
  );
}

function mountFunctions(el, params, scope) {
  const th = theme();
  const xr = params.x ?? [-2, 2];
  const yr = params.y ?? [-2, 2];
  const center = Number(evalExpr(params.center ?? 0, scope));
  const radius = params.radius === undefined ? Infinity : Number(evalExpr(params.radius, scope));
  let vars = initial(params);
  const v = createView(el, { xr, yr, onResize: () => draw() });
  function draw() {
    drawGrid(v, th);
    const sum = functionalSum(params, scope, vars.N);
    if (params.cmp !== undefined) {
      plotFn(v, (x) => Math.abs(x - center) < radius ? Number(evalExpr(params.cmp, { ...scope, x })) : NaN, th.muted, 2);
    }
    plotFn(v, sum, th.accent, 3);
    const x = vars.x ?? 0;
    const value = sum(x);
    if (Number.isFinite(value)) dot(v, x, value, th.bad, 4);
    label(v, `N = ${vars.N}, S = ${fmtNum(Number(value.toPrecision(5)))}`, 8, 18, th.fg);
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

export function compute(params, scope, vars) {
  if (functional(params)) {
    const x = vars.x ?? 0;
    return { N: vars.N, x, S: Number(functionalSum(params, scope, vars.N)(x).toFixed(8)) };
  }
  return { N: vars.N, S: Number(partial(params.an, params.n0 ?? 1, vars.N, scope).toFixed(8)) };
}

export function mount(el, { params, scope }, ctx = {}) {
  if (functional(params)) return mountFunctions(el, params, scope);
  const th = theme();
  const n0 = params.n0 ?? 1;
  const [, nmax] = params.N ?? [1, 100, 10];
  const mode = params.mode ?? 'both';
  const xr = [n0 - 0.5, n0 + Math.min(nmax, 60) + 0.5];
  const terms = Array.from({ length: Math.min(nmax, 60) }, (_, i) => Number(evalExpr(params.an, { ...scope, n: n0 + i })));
  const sums = [];
  let acc = 0;
  for (const t of terms) sums.push((acc += t));
  const vals = [...(mode === 'terms' ? terms : mode === 'sums' ? sums : [...terms, ...sums]), 0].filter(Number.isFinite);
  const yr = params.y ?? [Math.min(...vals) - 0.3, Math.max(...vals) + 0.3];
  const v = createView(el, { xr, yr, onResize: () => draw() });
  let vars = initial(params);
  const draw = () => {
    drawGrid(v, th);
    const o = compute(params, scope, vars);
    const N = Math.min(vars.N, terms.length);
    if (params.cmp) {
      for (let i = 0; i < N; i++) dot(v, n0 + i, Number(evalExpr(params.cmp, { ...scope, n: n0 + i })), th.muted, 3);
    }
    if (mode !== 'sums') for (let i = 0; i < N; i++) dot(v, n0 + i, terms[i], th.accent, 4);
    if (mode !== 'terms') for (let i = 0; i < N; i++) dot(v, n0 + i, sums[i], th.bad, 4);
    label(v, `N = ${vars.N}, S = ${fmtNum(Number(o.S.toPrecision(6)))}`, 8, 18, th.fg);
  };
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

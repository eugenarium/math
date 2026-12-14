// @ts-check
// Двумерное нормальное распределение: эллипсы равной плотности, слайдеры корреляции и разбросов; равномерная область.
import { createView, drawGrid, theme, label, dot, plotLine } from '../core/plot.js';
import { fmtNum } from '../core/gen.js';
import { sliderSpec, evalParam } from './kit.js';
import { stats } from './scatter.js';
import * as map from './contourMap.js';

const useMap = (params) => params.f !== undefined || params.field !== undefined;

export const meta = {
  name: 'contour',
  params: {
    kind: ['enum', 'normal', 'normal — эллипсы плотности; unif — равномерная область; loss — ошибка линейной регрессии'],
    region: ['enum', 'rect', 'unif: rect | tri — прямоугольник 4×5 или треугольник x+y≤4 с подвижной точкой отсечения c'],
    f: ['E', null, 'скалярная функция от x и y'],
    g: ['E', null, 'кривая ограничения g(x,y)=0'],
    lv: ['N|E[]', 7, 'число линий уровня или их значения'],
    drag: ['obj', null, 'начальная точка {P: [x0,y0]}'],
    show: ['str[]', null, 'grad — градиент на карте; cond — условные средние нормального распределения'],
    path: ['obj', null, 'градиентный спуск {lr, x0, n}'],
    field: ['E[]', null, 'две компоненты векторного поля'],
    curve: ['E[]', null, 'две координаты кривой как функции t'],
    t: ['range', [0, 1], 'интервал параметра кривой'],
    pts: ['E[][]', null, 'loss: исходные точки линейной регрессии'],
    x: ['range', [-3, 5], 'loss: диапазон наклона'],
    y: ['range', [-3, 5], 'loss: диапазон свободного члена'],
    sl: ['sliders', null, 'слайдеры; по умолчанию rho, sx, sy (normal) или c (unif)'],
  },
  out: ['rho', 'sx', 'sy', 'cov', 'P', 'k', 'b', 'loss', 'P.x', 'P.y', 'f', 'lr', 'steps', 'conv', 'work', 'ySlope', 'xSlope'],
};

export function controls(params) {
  if (useMap(params)) return map.controls(params);
  if (params.sl) return Object.entries(params.sl).map(([n, a]) => sliderSpec(n, a));
  if (params.kind === 'loss') {
    const [xmin, xmax] = params.x ?? [-3, 5];
    const [ymin, ymax] = params.y ?? [-3, 5];
    return [
      sliderSpec('k', [xmin, xmax, Math.max(xmin, Math.min(0, xmax)), 0.1]),
      sliderSpec('b', [ymin, ymax, Math.max(ymin, Math.min(0, ymax)), 0.1]),
    ];
  }
  if (params.kind === 'unif') return [sliderSpec('c', [0.5, 3.5, 1.5, 0.5])];
  return [sliderSpec('rho', [-0.95, 0.95, 0.5, 0.05]), sliderSpec('sx', [0.5, 2.5, 1, 0.1]), sliderSpec('sy', [0.5, 2.5, 1, 0.1])];
}

export function initial(params) {
  if (useMap(params)) return map.initial(params);
  return Object.fromEntries(controls(params).map((c) => [c.name, c.start]));
}

/** Доля площади области x<c: прямоугольник 4×5 — c/4; треугольник x+y≤4 — 1−((4−c)/4)². */
export function probLeft(region, c) {
  return region === 'tri' ? 1 - ((4 - c) / 4) ** 2 : c / 4;
}

const lossAt = (pts, k, b) => pts.reduce((sum, [x, y]) => sum + (y - (k * x + b)) ** 2, 0) / pts.length;

function mountLoss(el, params, scope) {
  const th = theme();
  const pts = evalParam(params.pts, scope);
  const fit = stats(pts);
  const spread = pts.reduce((sum, [x]) => sum + (x - fit.mx) ** 2, 0) / pts.length;
  if (!Number.isFinite(fit.k) || !spread) throw new Error('Для эллипсов МНК нужны различные значения x.');
  const v = createView(el, { xr: params.x ?? [-3, 5], yr: params.y ?? [-3, 5], aspect: 0.75, onResize: () => draw() });
  let vars = initial(params);
  function draw() {
    drawGrid(v, th);
    const c = v.ctx;
    c.strokeStyle = th.muted;
    c.lineWidth = 1.5;
    for (const extra of [0.25, 1, 2.25, 4, 9, 16, 25]) {
      c.beginPath();
      for (let i = 0; i <= 100; i++) {
        const angle = 2 * Math.PI * i / 100;
        const dk = Math.sqrt(extra / spread) * Math.cos(angle);
        const db = Math.sqrt(extra) * Math.sin(angle) - fit.mx * dk;
        const x = v.X(fit.k + dk), y = v.Y(fit.b + db);
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.stroke();
    }
    dot(v, fit.k, fit.b, th.ok, 5);
    dot(v, vars.k, vars.b, th.accent, 5);
    label(v, `MSE: ${fmtNum(Number(lossAt(pts, vars.k, vars.b).toFixed(2)))}`, 8, 18, th.fg);
    label(v, 'наклон k', v.w - 8, v.h - 10, th.fg, 'right');
    label(v, 'свободный член b', 8, 36, th.fg);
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
  if (useMap(params)) return map.compute(params, scope, vars);
  if (params.kind === 'loss') {
    const pts = evalParam(params.pts, scope);
    return { k: vars.k, b: vars.b, loss: lossAt(pts, vars.k, vars.b) };
  }
  if (params.kind === 'unif') return { rho: 0, sx: 0, sy: 0, cov: 0, P: Number(probLeft(params.region ?? 'rect', vars.c).toFixed(6)) };
  const rho = vars.rho ?? 0, sx = vars.sx ?? 1, sy = vars.sy ?? 1;
  const out = { rho, sx, sy, cov: Number((rho * sx * sy).toFixed(6)), P: 0 };
  return params.show?.includes('cond') ? { ...out, ySlope: rho * sy / sx, xSlope: rho * sx / sy } : out;
}

export function mount(el, { params, scope }, ctx = {}) {
  if (useMap(params)) return map.mount(el, params, scope, ctx);
  if (params.kind === 'loss') return mountLoss(el, params, scope);
  const th = theme();
  const unif = params.kind === 'unif';
  const v = createView(el, { xr: unif ? [-0.5, 5] : [-4, 4], yr: unif ? [-0.5, 5.5] : [-4, 4], aspect: unif ? 0.9 : 1, onResize: () => draw() });
  let vars = initial(params);
  const draw = () => {
    drawGrid(v, th);
    const { ctx: c } = v;
    if (unif) {
      const tri = params.region === 'tri';
      const poly = tri ? [[0, 0], [4, 0], [0, 4]] : [[0, 0], [4, 0], [4, 5], [0, 5]];
      c.beginPath();
      poly.forEach(([x, y], i) => (i ? c.lineTo(v.X(x), v.Y(y)) : c.moveTo(v.X(x), v.Y(y))));
      c.closePath();
      c.fillStyle = th.accent + '33';
      c.fill();
      c.strokeStyle = th.accent;
      c.lineWidth = 2.5;
      c.stroke();
      // область x < c
      c.save();
      c.beginPath();
      c.rect(v.X(0), 0, v.X(vars.c) - v.X(0), v.h);
      c.clip();
      c.beginPath();
      poly.forEach(([x, y], i) => (i ? c.lineTo(v.X(x), v.Y(y)) : c.moveTo(v.X(x), v.Y(y))));
      c.closePath();
      c.fillStyle = th.bad + '66';
      c.fill();
      c.restore();
      c.strokeStyle = th.bad;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(v.X(vars.c), 0);
      c.lineTo(v.X(vars.c), v.h);
      c.stroke();
      const o = compute(params, {}, vars);
      label(v, `X < ${fmtNum(vars.c)}: вероятность ${fmtNum(Number(o.P.toFixed(3)))}`, 8, 18, th.fg);
      return;
    }
    const o = compute(params, {}, vars);
    for (const k of [1, 2]) {
      c.beginPath();
      for (let i = 0; i <= 120; i++) {
        const t = (i / 120) * 2 * Math.PI;
        // точка эллипса k σ: x = sx·k·cos t, y = sy·k·(ρ cos t + √(1−ρ²) sin t)
        const x = o.sx * k * Math.cos(t);
        const y = o.sy * k * (o.rho * Math.cos(t) + Math.sqrt(1 - o.rho * o.rho) * Math.sin(t));
        i ? c.lineTo(v.X(x), v.Y(y)) : c.moveTo(v.X(x), v.Y(y));
      }
      c.closePath();
      c.strokeStyle = k === 1 ? th.accent : th.muted;
      c.lineWidth = 2.5;
      c.stroke();
    }
    if (params.show?.includes('cond')) {
      plotLine(v, 0, 0, o.ySlope, th.ok, 2.5);
      c.strokeStyle = th.bad;
      c.lineWidth = 2;
      c.setLineDash([6, 4]);
      c.beginPath();
      c.moveTo(v.X(o.xSlope * v.yr[0]), v.Y(v.yr[0]));
      c.lineTo(v.X(o.xSlope * v.yr[1]), v.Y(v.yr[1]));
      c.stroke();
      c.setLineDash([]);
      label(v, 'E[Y | X=x]', 8, 36, th.ok);
      label(v, 'E[X | Y=y]', 100, 36, th.bad);
    }
    label(v, `ρ = ${fmtNum(Number(o.rho.toFixed(2)))}, σx = ${fmtNum(Number(o.sx.toFixed(1)))}, σy = ${fmtNum(Number(o.sy.toFixed(1)))}, cov = ${fmtNum(Number(o.cov.toFixed(2)))}`, 8, 18, th.fg);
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

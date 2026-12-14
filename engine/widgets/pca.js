// @ts-check
import { createView, drawGrid, theme, dot, label } from '../core/plot.js';
import { fmtNum } from '../core/gen.js';
import { sliderSpec } from './kit.js';
import { points } from './scatter.js';

export const meta = {
  name: 'pca',
  params: {
    gen: ['obj', null, 'облако {n, r, sx, sy, seed}'],
    pts: ['E[][]', null, 'точки [[x, y], …]'],
    show: ['str[]', ['proj', 'var', 'pc'], 'проекции, доля дисперсии, первая главная ось'],
  },
  out: ['ang', 'varexp'],
};

const radians = (ang) => ang * Math.PI / 180;
const flags = (params) => new Set(params.show ?? ['proj', 'var', 'pc']);

function data(params, scope) {
  if (params.pts) return points(params, scope);
  const gen = { n: 60, r: 0.8, sx: 2, sy: 1, ...params.gen };
  return points({ gen }).map(([x, y]) => [(x - 5) * gen.sx / 2, (y - 5) * gen.sy / 2]);
}

export function covarianceCloud(pts) {
  const n = pts.length;
  if (!n) throw new Error('Для PCA нужна хотя бы одна точка.');
  const mx = pts.reduce((sum, p) => sum + p[0], 0) / n;
  const my = pts.reduce((sum, p) => sum + p[1], 0) / n;
  const centered = pts.map(([x, y]) => [x - mx, y - my]);
  let xx = 0, yy = 0, xy = 0;
  for (const [x, y] of centered) {
    xx += x * x;
    yy += y * y;
    xy += x * y;
  }
  const major = Math.atan2(2 * xy, xx - yy) / 2;
  return { centered, xx, yy, xy, major };
}

export function varianceRatio({ xx, yy, xy }, angle) {
  const total = xx + yy;
  const c = Math.cos(angle), s = Math.sin(angle);
  const projected = xx * c * c + 2 * xy * c * s + yy * s * s;
  return total > 0 ? Math.max(0, Math.min(1, projected / total)) : 0;
}

export function controls() {
  return [sliderSpec('ang', [0, 180, 0, 1])];
}

export function initial() {
  return { ang: 0 };
}

export function compute(params, scope, vars) {
  const ang = vars.ang ?? 0;
  return { ang, varexp: varianceRatio(covarianceCloud(data(params, scope)), radians(ang)) };
}

export function mount(el, { params, scope }) {
  const th = theme();
  const cloud = covarianceCloud(data(params, scope));
  const show = flags(params);
  const span = Math.max(1, 1.15 * Math.max(...cloud.centered.map(([x, y]) => Math.hypot(x, y))));
  const v = createView(el, { xr: [-span, span], yr: [-span, span], aspect: 1, onResize: () => draw() });
  let vars = initial();
  function axis(angle, color, dashed = []) {
    const c = v.ctx;
    const dx = Math.cos(angle) * span * 1.42;
    const dy = Math.sin(angle) * span * 1.42;
    c.setLineDash(dashed);
    c.strokeStyle = color;
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(v.X(-dx), v.Y(-dy));
    c.lineTo(v.X(dx), v.Y(dy));
    c.stroke();
    c.setLineDash([]);
  }
  function draw() {
    drawGrid(v, th);
    const angle = radians(vars.ang);
    if (show.has('pc')) axis(cloud.major, th.ok, [5, 5]);
    axis(angle, th.accent);
    for (const [x, y] of cloud.centered) {
      if (show.has('proj')) {
        const c = Math.cos(angle), s = Math.sin(angle);
        const projection = x * c + y * s;
        const px = projection * c, py = projection * s;
        v.ctx.strokeStyle = th.muted;
        v.ctx.lineWidth = 0.6;
        v.ctx.beginPath();
        v.ctx.moveTo(v.X(x), v.Y(y));
        v.ctx.lineTo(v.X(px), v.Y(py));
        v.ctx.stroke();
        dot(v, px, py, th.accent, 2);
      }
      dot(v, x, y, th.fg, 3);
    }
    if (show.has('var')) {
      const current = varianceRatio(cloud, angle) * 100;
      const best = varianceRatio(cloud, cloud.major) * 100;
      label(v, `Доля дисперсии: ${fmtNum(Number(current.toFixed(1)))} %`, 8, 18, th.fg);
      if (show.has('pc')) label(v, `Максимум: ${fmtNum(Number(best.toFixed(1)))} %`, 8, 34, th.ok);
    }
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

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as truth from './truth.js';
import * as chance from './chance.js';
import * as taylor from './taylor.js';
import * as limit from './limit.js';
import * as scatter from './scatter.js';
import * as bayes from './bayes.js';
import * as vec2 from './vec2.js';
import * as sample from './sample.js';
import * as contour from './contour.js';
import * as graph from './graph.js';
import { parseGraph, graphSteps } from './graphAlgorithms.js';
import { lu } from './matrixAlgo.js';
import * as ctree from './ctree.js';
import * as pascal from './pascal.js';
import * as ztest from './test.js';
import * as series from './series.js';
import * as slope from './slope.js';
import * as phase from './phase.js';
import * as iter from './iter.js';
import * as interp from './interp.js';
import * as lp from './lp.js';
import * as pca from './pca.js';
import * as cgraph from './cgraph.js';

test('truth: де Морган — столбцы равны, импликация — три единицы', () => {
  assert.equal(truth.compute({ f: ['!(p & q)', '!p | !q'] }, {}, {}).eq, 1);
  assert.equal(truth.compute({ f: 'p -> q' }, {}, {}).ones, 3);
  assert.equal(truth.compute({ f: 'p | !p' }, {}, {}).taut, 1);
  assert.equal(truth.compute({ f: 'p -> q', fill: 1 }, {}, { bits: 13, set: 15 }).ok, 1);
  assert.equal(truth.compute({ f: 'p -> q', fill: 1 }, {}, { bits: 12, set: 15 }).ok, 0);
});

test('truth: приоритеты связок', () => {
  assert.equal(truth.compute({ f: ['p | q & r', 'p | (q & r)'] }, {}, {}).eq, 1);
  assert.equal(truth.compute({ f: ['p -> q -> r', 'p -> (q -> r)'] }, {}, {}).eq, 1);
});

test('chance: точные вероятности', () => {
  assert.ok(Math.abs(chance.exactP({ exp: 'dice', cfg: { n: 2 }, ev: 'sum == 7' }) - 1 / 6) < 1e-9);
  assert.ok(Math.abs(chance.exactP({ exp: 'coin', cfg: { n: 3 }, ev: 'heads >= 1' }) - 7 / 8) < 1e-9);
  assert.ok(Math.abs(chance.exactP({ exp: 'urn', cfg: { r: 3, b: 2, draw: 2 }, ev: 'red == 2' }) - 0.3) < 1e-9);
});

test('taylor: коэффициенты exp, sin, ln(1+x)', () => {
  assert.deepEqual(taylor.coeffs('exp(x)', 0, 3).map((x) => Number(x.toFixed(6))), [1, 1, 0.5, 0.166667]);
  assert.equal(Number(taylor.coeffs('sin(x)', 0, 3)[3].toFixed(6)), -0.166667);
  assert.equal(Number(taylor.coeffs('ln(1+x)', 0, 2)[2].toFixed(6)), -0.5);
});

test('limit: ε–N и ε–δ', () => {
  assert.equal(limit.compute({ mode: 'seq', an: '1/n', L: 0 }, {}, { eps: 0.1, N: 10 }).ok, 1);
  assert.equal(limit.compute({ mode: 'seq', an: '1/n', L: 0 }, {}, { eps: 0.1, N: 5 }).ok, 0);
  assert.equal(limit.compute({ mode: 'ed', f: '2*x+1', a: 1, L: 3 }, {}, { eps: 0.2, delta: 0.1 }).ok, 1);
  assert.equal(limit.compute({ mode: 'ed', f: '2*x+1', a: 1, L: 3 }, {}, { eps: 0.2, delta: 0.2 }).ok, 0);
});

test('scatter: корреляция облака близка к заданной, прямая — МНК', () => {
  const o = scatter.compute({ gen: { n: 400, r: 0.8, seed: 7 } }, {}, {});
  assert.ok(Math.abs(o.r - 0.8) < 0.08);
  assert.ok(o.sse > 0 && o.k === o.ky);
  const hand = scatter.compute({ pts: [[0, 0], [1, 1], [2, 2]], fit: 'hand' }, {}, { k: 1, b: 0 });
  assert.equal(hand.sse, 0);
});

test('bayes: 1 % болеют, точность 90 % — апостериорная около 8 %', () => {
  assert.ok(Math.abs(bayes.compute({}, {}, { prior: 0.01, sens: 0.9, spec: 0.9 }).post - 1 / 12) < 1e-4);
});

test('vec2: ортогональные векторы', () => {
  const o = vec2.compute({}, {}, { 'a.x': 3, 'a.y': 4, 'b.x': 4, 'b.y': -3 });
  assert.equal(o.dot, 0);
  assert.equal(o.angle, 90);
});

test('sample: статистики и моменты совокупности', () => {
  assert.equal(sample.statOf('median', [1, 5, 3]), 3);
  assert.equal(sample.population({ d: 'dice' }).mean, 3.5);
});

test('contour: вероятность в треугольнике и ковариация', () => {
  assert.ok(Math.abs(contour.compute({ kind: 'unif', region: 'tri' }, {}, { c: 1.5 }).P - (1 - (2.5 / 4) ** 2)) < 1e-6);
  assert.equal(contour.compute({}, {}, { rho: 0.5, sx: 2, sy: 3 }).cov, 3);
});

test('graph: шаг цепи по равномерной величине', () => {
  const P = [[0.9, 0.1], [0.3, 0.7]];
  assert.equal(graph.stepOf(P, 0, 0.5), 0);
  assert.equal(graph.stepOf(P, 0, 0.95), 1);
  assert.equal(graph.stepOf(P, 1, 0.2), 0);
});

test('graph: обходы строят разные порядки и сохраняют невзвешенный маршрут BFS', () => {
  const g = parseGraph('a-b a-c b-d d-e c-e', ['z']);
  const bfs = graphSteps(g, 'bfs', 'a').at(-1);
  const dfs = graphSteps(g, 'dfs', 'a').at(-1);
  assert.deepEqual(bfs.order, ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(dfs.order, ['a', 'b', 'd', 'e', 'c']);
  assert.ok(bfs.edges.includes(4));
  assert.ok(!bfs.edges.includes(3));
});

test('graph: минимальный остов с отрицательным весом и пропуском цикла', () => {
  const g = parseGraph('a-b:-1 b-c:2 a-c:3 c-d:4 b-d:6');
  const kruskal = graphSteps(g, 'kruskal');
  const prim = graphSteps(g, 'prim', 'd');
  assert.equal(kruskal.at(-1).cost, 5);
  assert.equal(prim.at(-1).cost, 5);
  assert.ok(kruskal.some((step) => step.focus === 2 && step.rejected));
  assert.equal(prim[1].focus, 3);
});

test('graph: Дейкстра улучшает оценки, соблюдает направление и исключает отрицательные веса', () => {
  const g = parseGraph('a>b:7 a>c:2 c>b:2 c>d:6 b>d:1 z>a:0');
  const end = graphSteps(g, 'dijkstra', 'a').at(-1);
  assert.deepEqual([...end.distances.values()], [0, 4, 2, 5, Infinity]);
  assert.deepEqual(end.edges, [1, 2, 4]);
  assert.throws(() => graphSteps(parseGraph('a>b:-1'), 'dijkstra', 'a'), /неотрицательные/);
});

test('graph: топологический порядок соблюдает дуги и обнаруживает цикл', () => {
  const g = parseGraph('a>c b>c b>d c>e d>e');
  const { order } = graphSteps(g, 'topo').at(-1);
  assert.equal(order.length, g.vertices.length);
  for (const { from, to } of g.edges) assert.ok(order.indexOf(from) < order.indexOf(to));
  const cyclic = graphSteps(parseGraph('a>b b>c c>b'), 'topo').at(-1);
  assert.deepEqual(cyclic.order, ['a']);
  assert.match(cyclic.message, /цикл/);
});

test('LU: перестановка после первого шага сохраняет уже записанные множители', () => {
  const A = [[8, 2, 4], [2, 1, 2], [4, 4, 6]];
  const { P, L, U } = lu(A, true, true).result;
  const product = (left, right) => left.map((row) =>
    right[0].map((_, column) => row.reduce((sum, value, i) => sum + value * right[i][column], 0)),
  );
  assert.deepEqual(P, [[1, 0, 0], [0, 0, 1], [0, 1, 0]]);
  const expected = product(P, A);
  const actual = product(L, U);
  for (const [i, row] of expected.entries()) {
    for (const [j, value] of row.entries()) assert.ok(Math.abs(value - actual[i][j]) < 1e-12);
  }
  assert.equal(lu([[0, 1], [1, 0]], true).result, null);
});

test('slope: последний шаг короче, точное решение учитывает выбранную точку', () => {
  assert.deepEqual(slope.integrate((x) => x, 0, 0, 1, 0.4, 'euler').map(([x]) => x), [0, 0.4, 0.8, 1]);
  const params = { F: '0', sol: 'y0', x: [0, 1], m: ['exact', 'euler'] };
  assert.equal(slope.compute(params, {}, { x0: 0.2, y0: 3, hs: 0.4 }).err, 0);
});

test('ctree: число листьев и вероятность пути', () => {
  assert.equal(ctree.leaves({ st: [3, 2, 4] }), 24);
  assert.deepEqual(ctree.counts({ st: [3, 3, 3], dep: 1 }), [3, 2, 1]);
  assert.ok(Math.abs(ctree.compute({ pr: [[0.3, 0.7], [0.9, 0.1, 0.2, 0.8]] }, {}, { sel: 0 }).P - 0.27) < 1e-9);
});

test('pascal: биномиальные коэффициенты', () => {
  assert.equal(pascal.binom(5, 2), 10);
  assert.equal(pascal.binom(7, 3), 35);
});

test('test: мощность z-критерия и p-значение', () => {
  assert.ok(Math.abs(ztest.compute({ tail: 'two' }, {}, { alpha: 0.05, d: 0.5, n: 25 }).power - 0.7054) < 1e-3);
  assert.ok(Math.abs(ztest.compute({ tail: 'two', obs: 2.1 }, {}, { alpha: 0.05, d: 0, n: 25 }).p - 0.0357) < 1e-3);
});

test('series: сумма 1/n^2 приближается к pi^2/6', () => {
  assert.ok(Math.abs(series.partial('1/n^2', 1, 20000) - Math.PI ** 2 / 6) < 1e-4);
});

test('slope: Эйлер и РК4 для y\'=y', () => {
  const f = (x, y) => y;
  assert.ok(Math.abs(slope.integrate(f, 0, 1, 1, 0.1, 'euler').pop()[1] - 2.5937) < 1e-3);
  assert.ok(Math.abs(slope.integrate(f, 0, 1, 1, 0.1, 'rk4').pop()[1] - Math.E) < 1e-5);
});

test('phase: тип особой точки', () => {
  assert.equal(phase.classify([[0, 1], [-1, 0]]).type, 4);
  assert.equal(phase.classify([[1, 0], [0, -1]]).type, 2);
  assert.equal(phase.classify([[1, 0], [0, 2]]).type, 1);
  assert.equal(phase.classify([[-1, 1], [-1, -1]]).type, 3);
});

test('iter: Ньютон для корня из 2 и бисекция', () => {
  assert.ok(iter.compute({ m: 'newton', f: 'x^2-2', x0: 1 }, {}, { n: 6 }).err < 1e-10);
  assert.ok(iter.compute({ m: 'bisect', f: 'x^2-2', ab: [0, 2] }, {}, { n: 10 }).err < 2e-3);
});

test('interp: феномен Рунге — чебышёвские узлы точнее равномерных', () => {
  const p = { f: '1/(1+25*x^2)', x: [-1, 1] };
  const e = interp.compute({ ...p, kind: 'equi' }, {}, { nodes: 11 }).maxerr;
  const c = interp.compute({ ...p, kind: 'cheb' }, {}, { nodes: 11 }).maxerr;
  assert.ok(c < e / 5);
});

test('interp: натуральный сплайн интерполирует узлы и сглаживает смену отрезков', () => {
  const spline = interp.naturalSpline([2, 1, 0], [0, 1, 0]);
  assert.deepEqual([0, 1, 2].map(spline), [0, 1, 0]);
  assert.equal(spline(0.5), 0.6875);
  assert.equal(spline(1.5), spline(0.5));
  const h = 1e-4;
  assert.ok(Math.abs((spline(0) - 2 * spline(h) + spline(2 * h)) / h ** 2) < 0.001);
  assert.ok(Math.abs((spline(1 + h) - spline(1)) - (spline(1) - spline(1 - h))) < 1e-6);
  assert.equal(interp.naturalSpline([0, 2], [4, 8])(1), 6);
});

test('lp: допустимая область и оптимум', () => {
  const poly = lp.polygon(['x+2*y<=8', 'x>=0', 'y>=0', '3*x+y<=9'].map(lp.parseCons), [0, 8]);
  assert.equal(poly.length, 4);
  const b = lp.best(poly, lp.objective('max 3*x+2*y'));
  assert.deepEqual(b.map((x) => Math.round(x * 1e6) / 1e6), [2, 3]);
});

test('pca: дисперсия вдоль главного направления инвариантна к переносу', () => {
  const pts = [[-1, -1], [0, 0], [1, 1]];
  const shifted = pts.map(([x, y]) => [x + 4, y - 2]);
  assert.equal(pca.compute({ pts }, {}, { ang: 45 }).varexp, 1);
  assert.equal(pca.compute({ pts: shifted }, {}, { ang: 45 }).varexp, 1);
  assert.ok(pca.compute({ pts }, {}, { ang: 135 }).varexp < 1e-12);
});

test('cgraph: градиенты по общим входам суммируются', () => {
  const result = cgraph.computationGraph('sin(x*y)+x^2', { x: 1, y: 2 });
  assert.equal(result.nodes.filter((node) => !node.inputs.length && node.name === 'x').length, 1);
  assert.ok(Math.abs(result.gradient.x - (2 * Math.cos(2) + 2)) < 1e-12);
  assert.equal(result.gradient.y, Math.cos(2));
  assert.equal(cgraph.computationGraph('x*x+x', { x: 3 }).gradient.x, 7);
  assert.throws(() => cgraph.computationGraph('sqrt(x)', { x: 1 }), /не поддерживается/);
});

test('scatter: логистическая модель оценивает вероятность и меняет порог отдельно от потерь', () => {
  const params = { fit: 'logit', pts: [[-2, 0], [-1, 0], [1, 1], [2, 1]] };
  const middle = scatter.compute(params, {}, { threshold: 0.5 });
  const strict = scatter.compute(params, {}, { threshold: 0.95 });
  assert.ok(middle.k > 0);
  assert.equal(middle.accuracy, 1);
  assert.ok(middle.loss < Math.log(2));
  assert.equal(strict.loss, middle.loss);
});

test('sample: нормированный квадрат расстояния в кубе имеет меньший разброс в высокой размерности', () => {
  const low = sample.population({ d: 'cube', dim: 2 });
  const high = sample.population({ d: 'cube', dim: 32 });
  assert.equal(high.mean, low.mean);
  assert.equal(4 * high.sd, low.sd);
  assert.equal(high.draw(() => 0.25), 0.0625);
});

test('contour: минимум MSE у МНК-прямой и положительная потеря при отклонении', () => {
  const params = { kind: 'loss', pts: [[0, 1], [1, 3], [2, 5]] };
  assert.equal(contour.compute(params, {}, { k: 2, b: 1 }).loss, 0);
  assert.equal(contour.compute(params, {}, { k: 2, b: 0 }).loss, 1);
});

test('phase: нелинейное поле классифицируется отдельно в каждом равновесии', () => {
  const params = { F: ['x-x^3', '-y'] };
  const saddle = phase.compute(params, {}, {});
  const node = phase.compute({ ...params, at: [1, 0] }, {}, {});
  assert.equal(saddle.type, 2);
  assert.deepEqual(node, { tr: -3, det: 2, type: 1 });
});

test('graph: эйлеров цикл покрывает каждое ребро один раз и сплетает два цикла', () => {
  const g = parseGraph('a-b b-c c-a a-d d-e e-a');
  const end = graphSteps(g, 'euler', 'a').at(-1);
  assert.equal(end.order[0], end.order.at(-1));
  assert.equal(end.order.length, g.edges.length + 1);
  const used = end.order.slice(1).map((vertex, i) => [vertex, end.order[i]].sort().join('-')).sort();
  assert.deepEqual(used, g.edges.map(({ from, to }) => [from, to].sort().join('-')).sort());
  assert.match(graphSteps(parseGraph('a-b b-c'), 'euler').at(-1).message, /нечётной/);
});

test('graph: увеличивающий путь заменяет старую пару, жадная раскраска даёт верхнюю границу', () => {
  const end = graphSteps(parseGraph('a-c a-d b-c'), 'match', null, ['a', 'b']).at(-1);
  assert.deepEqual(end.edges.sort(), [1, 2]);
  const g = parseGraph('a-c c-d d-b');
  const { colors, cost } = graphSteps(g, 'color').at(-1);
  assert.equal(cost, 3);
  assert.ok(g.edges.every(({ from, to }) => colors.get(from) !== colors.get(to)));
});

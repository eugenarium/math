import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as truth from './truth.js';
import * as chance from './chance.js';
import * as taylor from './taylor.js';
import * as ci from './ci.js';
import * as lin2 from './lin2.js';
import * as limit from './limit.js';
import * as scatter from './scatter.js';
import * as bayes from './bayes.js';
import * as vec2 from './vec2.js';
import * as sample from './sample.js';
import * as contour from './contour.js';
import * as graph from './graph.js';
import { parseGraph, graphSteps, flowSteps } from './graphAlgorithms.js';
import { editedEdges, nextChoice, selectEndpoint } from './graphLesson.js';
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

test('graph flow reroutes a unit on a reverse residual arc and exposes the minimum cut', () => {
  const graph = parseGraph('s>a:1 s>b:1 a>c:1 a>d:1 b>c:1 c>t:1 d>t:1');
  const [start, first, rerouted, cut] = flowSteps(graph, 's', 't');
  assert.equal(start.flows.get(2), 0);
  assert.equal(first.flows.get(2), 1);
  assert.deepEqual(rerouted.order, ['s', 'b', 'c', 'a', 'd', 't']);
  assert.deepEqual([...rerouted.reverse], [2]);
  assert.equal(rerouted.flows.get(2), 0);
  assert.equal(cut.cost, 2);
  assert.deepEqual(cut.order, ['s']);
  assert.deepEqual(cut.edges, [0, 1]);
});

test('graph flow respects capacities, antiparallel arcs and disconnected terminals', () => {
  const graph = parseGraph('s>a:4 a>s:8 a>t:3 s>t:2 s>b:0 b>t:9');
  const steps = flowSteps(graph, 's', 't');
  const final = steps.at(-1);
  assert.equal(final.cost, 5);
  assert.deepEqual([...final.flows.values()], [3, 0, 3, 2, 0, 0]);
  assert.deepEqual(final.order, ['s', 'a']);
  assert.equal(flowSteps(parseGraph('s>a:1', ['t']), 's', 't').at(-1).cost, 0);
  assert.throws(() => flowSteps(graph, 's', 's'), /источник и сток/);
  assert.throws(() => flowSteps(parseGraph('s-t:1'), 's', 't'), /ёмкостями/);
  assert.throws(() => flowSteps(parseGraph('s>t:1 s>t:2'), 's', 't'), /параллельных/);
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

test('chance: карты без возвращения и вероятности остальных опытов', () => {
  const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-12);
  close(chance.exactP({ exp: 'cards', cfg: { draw: 5 }, ev: 'aces == 4' }), 48 / 2598960);
  close(chance.exactP({ exp: 'cards', cfg: { draw: 2 }, ev: 'pairs == 1' }), 3 / 51);
  close(chance.exactP({ exp: 'spinner', cfg: { pr: [2, 3, 5] }, ev: 'k == 2' }), 0.3);
  close(chance.exactP({ exp: 'monty', cfg: { sw: 1 }, ev: 'win' }), 2 / 3);
  close(chance.exactP({ exp: 'monty', cfg: { sw: 0 }, ev: 'win' }), 1 / 3);
  close(chance.exactP({ exp: 'bday', cfg: { n: 2 }, ev: 'match' }), 1 / 365);
});

test('bayes: дерево и квадрат используют те же массовые доли', () => {
  const params = { view: 'tree', prior: [0.01, 0.5, 0.05, 0.01], sens: 0.9, spec: 0.9 };
  const initial = bayes.initial(params);
  const a = bayes.compute(params, {}, initial);
  const b = bayes.compute({ ...params, view: 'square' }, {}, initial);
  assert.deepEqual(a, b);
  assert.equal(a.tp, 0.045);
  assert.equal(a.fp, 0.095);
});

test('sample: бутстреп использует эмпирическое распределение и перцентили', () => {
  const params = { mode: 'boot', data: [1, 3, 8] };
  const data = sample.population(params);
  assert.equal(data.mean, 4);
  assert.equal(data.draw(() => 0.4), 3);
  assert.equal(data.draw(() => 0.4), 3);
  assert.equal(sample.initial(params).n, 3);
  assert.deepEqual(sample.bootstrapInterval([0, 100]), { lo: 2.5, hi: 97.5 });
  const custom = sample.population({ d: 'custom', vals: [0, 10], pr: [3, 1] });
  assert.equal(custom.mean, 2.5);
  assert.equal(custom.draw(() => 0.95), 10);
  assert.equal(sample.statOf('var0', [0, 2]), 1);
});

test('scatter: диаграмма размаха выделяет выброс, полином восстанавливает квадратичные данные', () => {
  const summary = scatter.quartiles([1, 2, 3, 4, 100]);
  assert.deepEqual(summary, { q1: 2, med: 3, q3: 4, lo: 1, hi: 4, outliers: [100] });
  const params = { fit: 'poly:2', pts: [[-2, 4], [-1, 1], [0, 0], [1, 1], [2, 4]] };
  assert.equal(scatter.compute(params, {}, {}).sse, 0);
});

test('contour: работа потенциального поля меняет знак при обратном обходе', () => {
  const params = { field: ['2*x', '2*y'], curve: ['t', 't^2'], t: [0, 1] };
  const vars = contour.initial(params);
  assert.ok(Math.abs(contour.compute(params, {}, vars).work - 2) < 1e-12);
  assert.ok(Math.abs(contour.compute(params, {}, { ...vars, direction: 'reverse' }).work + 2) < 1e-12);
  const slopes = contour.compute({ show: ['cond'] }, {}, { rho: 0.5, sx: 2, sy: 3 });
  assert.equal(slopes.ySlope, 0.75);
  assert.equal(slopes.xSlope, 1 / 3);
});

test('vec2: линейная комбинация учитывает отрицательные коэффициенты', () => {
  const params = { v: { a: [1, 3], b: [2, 1] }, show: ['comb'] };
  const o = vec2.compute(params, {}, { ...vec2.initial(params), s: 2, t: -1 });
  assert.equal(o['comb.x'], 0);
  assert.equal(o['comb.y'], 5);
});

test('graph: выбор неверной вершины не меняет очередь и учитывается как ошибка', () => {
  const params = { g: 'a-b a-c b-d', algo: 'bfs', from: 'a', mode: 'do' };
  const trace = graphSteps(parseGraph(params.g), params.algo, params.from);
  let state = graph.initial(params);
  const mistake = nextChoice(trace, state, 'b');
  assert.equal(mistake.step, 0);
  assert.equal(mistake.errs, 1);
  assert.equal(graph.compute(params, {}, mistake).done, 0);
  for (const vertex of ['a', 'b', 'c', 'd']) state = nextChoice(trace, state, vertex);
  assert.deepEqual(graph.compute(params, {}, state), { step: 4, done: 1, errs: 0, cost: 0 });
});


test('graph: пресеты и редактор сохраняют вершины изолированного графа', () => {
  const g = parseGraph('rand:5:0:23');
  assert.equal(g.vertices.length, 5);
  assert.deepEqual(g.edges, []);
  const first = parseGraph('rand:5:6:23');
  assert.deepEqual(first, parseGraph('rand:5:6:23'));
  assert.equal(new Set(first.edges.map(({ from, to }) => from + to)).size, 6);
  assert.equal(parseGraph('petersen').edges.length, 15);
  let state = { tool: 'edit', endpoint: null, flipped: [] };
  for (const vertex of ['a', 'b']) state = selectEndpoint(state, vertex);
  assert.equal(editedEdges(g, state.flipped).length, 1);
  for (const vertex of ['b', 'a']) state = selectEndpoint(state, vertex);
  assert.equal(editedEdges(g, state.flipped).length, 0);
});


test('series: степенная сумма и ряд Фурье вычисляются в выбранной точке', () => {
  assert.deepEqual(series.compute({ mode: 'pow', an: 1 }, {}, { N: 4, x: 0.5 }), { N: 4, x: 0.5, S: 1.875 });
  const sine = series.functionalSum({ mode: 'fourier', bn: '2*(1-(-1)^n)/(pi*n)' }, {}, 1);
  assert.equal(sine(0), 0);
  assert.ok(Math.abs(sine(Math.PI / 2) - 4 / Math.PI) < 1e-12);
});

test('ci: ложные отвержения считают без изменения нулевой гипотезы', () => {
  const values = [0.01, 0.04, 0.05, 0.15];
  assert.deepEqual(ci.falsePositiveBatch(0.05, values.length, () => values.shift()), [true, true, false, false]);
  assert.deepEqual(ci.compute({ mode: 'fp', alpha: 0.05 }, {}, { runs: 40, fp: 3 }), { alpha: 0.05, runs: 40, fp: 3, freq: 0.075 });
});

test('lin2: прогресс преобразования интерполирует матрицу от единичной до заданной', () => {
  const params = { anim: 1, M: [[2, 1], [0, 1]] };
  assert.deepEqual(lin2.matrixOf(params, {}, { progress: 0 }), [[1, 0], [0, 1]]);
  assert.deepEqual(lin2.matrixOf(params, {}, { progress: 0.5 }), [[1.5, 0.5], [0, 1]]);
  assert.deepEqual(lin2.matrixOf(params, {}, { progress: 1 }), params.M);
});

test('iter: бисекция завершает точное попадание и распознаёт неверный отрезок', () => {
  assert.deepEqual(iter.sequence({ m: 'bisect', f: 'x-1', ab: [0, 2] }, {}, 6), Array(7).fill(1));
  assert.deepEqual(iter.sequence({ m: 'bisect', f: 'x-2', ab: [0, 2] }, {}, 4), Array(5).fill(2));
  assert.ok(Number.isNaN(iter.sequence({ m: 'bisect', f: 'x^2+1', ab: [-2, 2] }, {}, 2)[0]));
  assert.equal(iter.compute({ m: 'newton', f: 'x^2-2', x0: 2, ref: 'sqrt(2)' }, {}, { n: 1 }).x, 1.5);
});

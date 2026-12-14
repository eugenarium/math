// @ts-check
import { makeRng } from '../core/rng.js';

const named = (n) => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i));
const complete = (vertices) => vertices.flatMap((vertex, i) => vertices.slice(i + 1).map((other) => `${vertex}-${other}`));
const chain = (vertices) => vertices.slice(1).map((vertex, i) => `${vertices[i]}-${vertex}`);
const closed = (vertices) => [...chain(vertices), `${vertices.at(-1)}-${vertices[0]}`];

export function graphPreset(name) {
  switch (name) {
    case 'k5': return { edges: complete(named(5)) };
    case 'c6': return { edges: closed(named(6)) };
    case 'p5': return { edges: chain(named(5)) };
    case 'k33': return { edges: ['a', 'b', 'c'].flatMap((a) => ['d', 'e', 'f'].map((b) => `${a}-${b}`)) };
    case 'tree7': return { edges: ['a-b', 'a-c', 'b-d', 'b-e', 'c-f', 'c-g'] };
    case 'petersen': return { edges: [...closed(named(5)), ...closed(['f', 'h', 'j', 'g', 'i']), 'a-f', 'b-g', 'c-h', 'd-i', 'e-j'] };
    case 'grid3x3': return { edges: ['a-b', 'b-c', 'd-e', 'e-f', 'g-h', 'h-i', 'a-d', 'b-e', 'c-f', 'd-g', 'e-h', 'f-i'] };
  }
  const match = /^rand:(\d+):(\d+):(-?\d+)$/.exec(name);
  if (!match) return null;
  const [n, m, seed] = match.slice(1).map(Number);
  if (n < 1 || n > 26 || m > n * (n - 1) / 2) throw new Error('В случайном простом графе от 1 до 26 вершин; проверь число рёбер.');
  const vertices = named(n);
  const candidates = complete(vertices);
  const rng = makeRng(seed);
  return { vertices, edges: rng.shuffle(candidates).slice(0, m) };
}

/** Разбирает список рёбер вида a-b:4 или a>b; отдельные вершины можно объявить заранее. */
export function parseGraph(source, vertices = []) {
  const preset = graphPreset(source.trim());
  const names = new Set([...(preset?.vertices ?? []), ...vertices]);
  const tokens = preset?.edges ?? source.trim().split(/\s+/).filter(Boolean);
  const edges = tokens.map((token, id) => {
    const match = /^([a-z0-9]+)([->])([a-z0-9]+)(?::(-?\d+(?:\.\d+)?))?$/i.exec(token);
    if (!match) throw new Error(`Неверная запись ребра: ${token}`);
    const [, from, separator, to, weight] = match;
    names.add(from);
    names.add(to);
    return { id, from, to, directed: separator === '>', weight: weight === undefined ? 1 : Number(weight), weighted: weight !== undefined };
  });
  return { vertices: [...names].sort(), edges };
}

function adjacency(graph) {
  const neighbors = new Map(graph.vertices.map((vertex) => [vertex, []]));
  for (const edge of graph.edges) {
    neighbors.get(edge.from).push({ vertex: edge.to, edge });
    if (!edge.directed) neighbors.get(edge.to).push({ vertex: edge.from, edge });
  }
  for (const next of neighbors.values()) next.sort((a, b) => a.vertex.localeCompare(b.vertex, 'en'));
  return neighbors;
}

const initialStep = () => ({ order: [], edges: [], cost: 0, message: 'Нажми «Шаг», чтобы начать.' });

function traversal(graph, start, depthFirst) {
  const neighbors = adjacency(graph);
  const steps = [initialStep()];
  const pending = [{ vertex: start, edge: null }];
  const seen = new Set();
  const used = [];
  while (pending.length) {
    const { vertex, edge } = depthFirst ? pending.pop() : pending.shift();
    if (seen.has(vertex)) continue;
    seen.add(vertex);
    if (edge) used.push(edge.id);
    const next = neighbors.get(vertex).filter((entry) => !seen.has(entry.vertex));
    if (depthFirst) next.reverse();
    for (const entry of next) {
      if (depthFirst || !pending.some((item) => item.vertex === entry.vertex)) pending.push(entry);
    }
    const frontier = (depthFirst ? [...pending].reverse() : pending)
      .map((item) => item.vertex)
      .filter((name) => !seen.has(name));
    const label = depthFirst ? 'Стек, вершина сверху первая' : 'Очередь';
    steps.push({ order: [...seen], edges: [...used], cost: 0, message: `Обошли ${vertex}. ${label}: ${frontier.join(', ') || 'пусто'}.` });
  }
  return steps;
}

function spanningTree(graph, start, prim) {
  if (graph.edges.some((edge) => edge.directed)) throw new Error('Для остова нужен неориентированный граф.');
  const ordered = [...graph.edges].sort((a, b) => a.weight - b.weight || a.id - b.id);
  const steps = [initialStep()];
  const parts = new Map(graph.vertices.map((vertex) => [vertex, vertex]));
  const included = new Set(prim ? [start] : []);
  const used = [];
  let cost = 0;
  let candidates = ordered;
  while (candidates.length && used.length < graph.vertices.length - 1) {
    const edge = prim
      ? candidates.find(({ from, to }) => included.has(from) !== included.has(to))
      : candidates[0];
    if (!edge) break;
    candidates = candidates.filter((candidate) => candidate !== edge);
    const { from, to, weight, id } = edge;
    const mark = parts.get(from);
    const replaced = parts.get(to);
    const accepted = mark !== replaced || prim;
    if (accepted) {
      included.add(from);
      included.add(to);
      used.push(id);
      cost += weight;
      if (!prim) {
        for (const [vertex, part] of parts) {
          if (part === replaced) parts.set(vertex, mark);
        }
      }
    }
    const prefix = `${accepted ? 'Берём' : 'Пропускаем'} ${from}–${to} (${weight})`;
    const reason = accepted ? `суммарный вес ${cost}` : 'ребро замкнуло бы цикл';
    steps.push({ order: [...included], edges: [...used], focus: id, rejected: !accepted, cost, message: `${prefix}: ${reason}.` });
  }
  if (used.length !== graph.vertices.length - 1) {
    steps.push({ order: [...included], edges: [...used], cost, message: 'Граф несвязен: общего остова нет.' });
  }
  return steps;
}

function shortestPaths(graph, start) {
  if (graph.edges.some((edge) => edge.weight < 0)) throw new Error('Дейкстре нужны неотрицательные веса.');
  const neighbors = adjacency(graph);
  const distances = new Map(graph.vertices.map((vertex) => [vertex, vertex === start ? 0 : Infinity]));
  const settled = new Set();
  const parents = new Map();
  const steps = [{ ...initialStep(), distances: new Map(distances) }];
  while (settled.size < graph.vertices.length) {
    const remaining = graph.vertices.filter((vertex) => !settled.has(vertex));
    const vertex = remaining.reduce((best, candidate) => distances.get(candidate) < distances.get(best) ? candidate : best);
    const distance = distances.get(vertex);
    if (!Number.isFinite(distance)) break;
    settled.add(vertex);
    for (const { vertex: other, edge } of neighbors.get(vertex)) {
      if (!settled.has(other) && distance + edge.weight < distances.get(other)) {
        distances.set(other, distance + edge.weight);
        parents.set(other, edge.id);
      }
    }
    const edges = [...settled].map((name) => parents.get(name)).filter((id) => id !== undefined);
    steps.push({ order: [...settled], edges, distances: new Map(distances), cost: distance, message: `Фиксируем расстояние до ${vertex}: ${distance}. Проверяем пути через неё.` });
  }
  return steps;
}

function topological(graph) {
  if (graph.edges.some((edge) => !edge.directed)) throw new Error('Для топологической сортировки нужны ориентированные рёбра.');
  const incoming = new Map(graph.vertices.map((vertex) => [vertex, 0]));
  const neighbors = adjacency(graph);
  for (const { to } of graph.edges) incoming.set(to, incoming.get(to) + 1);
  const seen = new Set();
  const steps = [initialStep()];
  for (;;) {
    const vertex = graph.vertices.find((name) => !seen.has(name) && incoming.get(name) === 0);
    if (vertex === undefined) break;
    seen.add(vertex);
    for (const next of neighbors.get(vertex)) incoming.set(next.vertex, incoming.get(next.vertex) - 1);
    steps.push({ order: [...seen], edges: [], cost: 0, message: `Выбираем ${vertex}: входящих рёбер от оставшихся вершин нет.` });
  }
  if (seen.size !== graph.vertices.length) {
    steps.push({ order: [...seen], edges: [], cost: 0, message: 'Остался цикл: топологического порядка нет.' });
  }
  return steps;
}

function eulerCycle(graph, from) {
  if (graph.edges.some((edge) => edge.directed)) throw new Error('В этом режиме нужен неориентированный граф.');
  const neighbors = adjacency(graph);
  if ([...neighbors.values()].some((entries) => entries.length % 2 !== 0)) {
    return [initialStep(), { order: [], edges: [], cost: 0, message: 'Есть вершина нечётной степени: эйлерова цикла нет.' }];
  }
  const start = from ?? graph.vertices.find((vertex) => neighbors.get(vertex).length) ?? graph.vertices[0];
  if (start && !neighbors.has(start)) throw new Error('Начальная вершина отсутствует в графе.');
  const pending = start ? [start] : [];
  const reversed = [];
  const used = new Set();
  const steps = [initialStep()];
  while (pending.length) {
    const vertex = pending.at(-1);
    const next = neighbors.get(vertex).find(({ edge }) => !used.has(edge.id));
    if (!next) {
      reversed.push(pending.pop());
      continue;
    }
    used.add(next.edge.id);
    pending.push(next.vertex);
    steps.push({ order: [...pending], edges: [...used], cost: used.size, message: `Обходим ребро ${vertex}–${next.vertex}. Использовано ${used.size} из ${graph.edges.length}.` });
  }
  const order = reversed.reverse();
  const complete = used.size === graph.edges.length;
  const message = complete ? 'Эйлеров цикл построен.' : 'Есть рёбра вне компоненты старта: общего цикла нет.';
  steps.push({ order: complete ? order : [], edges: [...used], cost: used.size, message });
  return steps;
}

function greedyColoring(graph) {
  if (graph.edges.some(({ from, to }) => from === to)) throw new Error('Петля делает правильную раскраску невозможной.');
  if (graph.edges.some((edge) => edge.directed)) throw new Error('Для этого показа нужен неориентированный граф.');
  const neighbors = adjacency(graph);
  const colors = new Map();
  const steps = [initialStep()];
  for (const vertex of graph.vertices) {
    const unavailable = new Set(neighbors.get(vertex).map((next) => colors.get(next.vertex)));
    let color = 1;
    while (unavailable.has(color)) color++;
    colors.set(vertex, color);
    const cost = Math.max(...colors.values());
    steps.push({ order: [...colors.keys()], edges: [], colors: new Map(colors), cost, message: `Вершина ${vertex} получает цвет ${color}. Использовано цветов: ${cost}.` });
  }
  return steps;
}

function matching(graph, leftVertices) {
  const left = new Set(leftVertices);
  if (!left.size || [...left].some((vertex) => !graph.vertices.includes(vertex))) throw new Error('Укажи существующие вершины левой доли.');
  if (graph.edges.some(({ from, to, directed }) => directed || left.has(from) === left.has(to))) {
    throw new Error('Каждое неориентированное ребро должно соединять разные доли.');
  }
  const neighbors = adjacency(graph);
  const matched = new Map();
  const steps = [initialStep()];
  const augment = (vertex, seen) => {
    for (const { vertex: other, edge } of neighbors.get(vertex)) {
      if (seen.has(other)) continue;
      seen.add(other);
      const old = matched.get(other);
      if (!old || augment(old.vertex, seen)) {
        matched.set(other, { vertex, edge });
        return true;
      }
    }
    return false;
  };
  for (const vertex of [...left].sort()) {
    const improved = augment(vertex, new Set());
    const edges = [...matched.values()].map(({ edge }) => edge.id);
    const order = [...matched.keys(), ...[...matched.values()].map(({ vertex }) => vertex)];
    const message = improved ? `Расширяем паросочетание из ${vertex}: пар ${matched.size}.` : `Для ${vertex} увеличивающего пути нет.`;
    steps.push({ order, edges, cost: matched.size, message });
  }
  return steps;
}

/** Эдмондс — Карп: BFS по остаточной сети и разрез по последнему обходу. */
export function flowSteps(graph, source, sink) {
  const { vertices, edges } = graph;
  if (source === sink || !vertices.includes(source) || !vertices.includes(sink)) {
    throw new Error('Укажи разные вершины сети: источник и сток.');
  }
  const adjacent = new Map(vertices.map((vertex) => [vertex, []]));
  const flows = new Map();
  for (const { id, from, to, directed, weight, weighted } of edges) {
    if (!directed || from === to || !weighted || !Number.isSafeInteger(weight) || weight < 0) {
      throw new Error('Для потока нужны дуги между разными вершинами с целыми неотрицательными ёмкостями.');
    }
    const forward = adjacent.get(from);
    if (forward.some((arc) => arc.vertex === to && arc.sign === 1)) {
      throw new Error('Объедини ёмкости параллельных дуг.');
    }
    forward.push({ id, vertex: to, previous: from, sign: 1, capacity: weight });
    adjacent.get(to).push({ id, vertex: from, previous: to, sign: -1, capacity: 0 });
    flows.set(id, 0);
  }
  if (!Number.isSafeInteger(edges.reduce((sum, { from, weight }) => sum + (from === source ? weight : 0), 0))) {
    throw new Error('Суммарная ёмкость на выходе из источника слишком велика.');
  }

  const residual = ({ id, capacity, sign }) => capacity - sign * flows.get(id);
  const steps = [{ ...initialStep(), order: [source, sink], flows: new Map(flows) }];
  let cost = 0;
  for (;;) {
    const parents = new Map([[source, null]]);
    const queue = [source];
    for (let i = 0; i < queue.length && !parents.has(sink); i++) {
      for (const arc of adjacent.get(queue[i])) {
        if (parents.has(arc.vertex) || residual(arc) <= 0) continue;
        parents.set(arc.vertex, arc);
        queue.push(arc.vertex);
      }
    }
    if (!parents.has(sink)) {
      const cut = edges.filter(({ from, to }) => parents.has(from) && !parents.has(to));
      const cutCapacity = cut.reduce((sum, edge) => sum + edge.weight, 0);
      const far = vertices.filter((vertex) => !parents.has(vertex));
      steps.push({
        order: [...parents.keys()],
        edges: cut.map(({ id }) => id),
        flows: new Map(flows),
        cost,
        message: `Увеличивающих путей нет. Максимальный поток — ${cost}. Минимальный разрез: {${queue.join(', ')}} и {${far.join(', ')}}, ёмкость ${cutCapacity}.`,
      });
      return steps;
    }

    const path = [];
    for (let vertex = sink; vertex !== source;) {
      const arc = parents.get(vertex);
      path.unshift(arc);
      vertex = arc.previous;
    }
    const amount = Math.min(...path.map(residual));
    for (const { id, sign } of path) flows.set(id, flows.get(id) + sign * amount);
    cost += amount;
    const order = [source, ...path.map(({ vertex }) => vertex)];
    const reversed = path.filter(({ sign }) => sign === -1);
    const cancellation = reversed.length
      ? ` Уменьшаем поток по дугам ${reversed.map(({ previous, vertex }) => `${vertex}→${previous}`).join(', ')}.` : '';
    steps.push({
      order,
      edges: path.map(({ id }) => id),
      reverse: new Set(reversed.map(({ id }) => id)),
      flows: new Map(flows),
      cost,
      message: `Путь ${order.join(' → ')}. Прибавляем ${amount}, общий поток — ${cost}.${cancellation}`,
    });
  }
}

export function graphSteps(graph, algorithm, from, left) {
  if (algorithm === 'topo') return topological(graph);
  if (algorithm === 'euler') return eulerCycle(graph, from);
  if (algorithm === 'color') return greedyColoring(graph);
  if (algorithm === 'match') return matching(graph, left);
  const start = from ?? graph.vertices[0];
  if (!graph.vertices.includes(start)) throw new Error('Начальная вершина отсутствует в графе.');
  switch (algorithm) {
    case 'bfs': return traversal(graph, start, false);
    case 'dfs': return traversal(graph, start, true);
    case 'prim': return spanningTree(graph, start, true);
    case 'kruskal': return spanningTree(graph, start, false);
    case 'dijkstra': return shortestPaths(graph, start);
    default: throw new Error(`Неизвестный алгоритм: ${algorithm}`);
  }
}

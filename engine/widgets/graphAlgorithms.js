// @ts-check

/** Разбирает список рёбер вида a-b:4 или a>b; отдельные вершины можно объявить заранее. */
export function parseGraph(source, vertices = []) {
  const names = new Set(vertices);
  const edges = source.trim().split(/\s+/).filter(Boolean).map((token, id) => {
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

export function graphSteps(graph, algorithm, from) {
  if (algorithm === 'topo') return topological(graph);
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

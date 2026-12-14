// @ts-check
import { createView, theme } from '../core/plot.js';
import { parseGraph, graphSteps, flowSteps } from './graphAlgorithms.js';

const graphOf = (params) => parseGraph(params.g, params.vertices);
const traceOf = (params, graph) => params.algo === 'flow'
  ? flowSteps(graph, params.from, params.to)
  : graphSteps(graph, params.algo, params.from, params.left);
const chooseOwn = (params) => params.mode === 'do' && ['bfs', 'dfs', 'dijkstra'].includes(params.algo);

export function controls(params) {
  if (!params.algo) {
    const { vertices } = graphOf(params);
    if (!params.edit) return [{ name: 'vertex', type: 'choice', options: vertices }];
    return [
      { name: 'tool', type: 'choice', options: ['view', 'edit'], labels: ['Степени', 'Рёбра'] },
      { name: 'select', type: 'actions', actions: vertices.map((vertex) => ({ label: vertex, vertex })) },
    ];
  }
  if (chooseOwn(params)) {
    const { vertices } = graphOf(params);
    return [
      { name: 'chooseVertex', type: 'actions', actions: vertices.map((vertex) => ({ label: vertex, vertex })) },
      { name: 'stepControl', type: 'actions', actions: [{ label: 'Сначала', k: 0 }] },
    ];
  }
  return [{ name: 'stepControl', type: 'actions', actions: [
    { label: 'Назад', k: -1 }, { label: 'Шаг', k: 1 }, { label: 'Сначала', k: 0 },
  ] }];
}

export function initial(params) {
  if (params.algo) return { step: 0, errs: 0, feedback: '' };
  const vertex = params.from ?? graphOf(params).vertices[0];
  return params.edit ? { vertex, tool: 'view', endpoint: null, flipped: [] } : { vertex };
}

export function compute(params, vars) {
  const graph = graphOf(params);
  const trace = params.algo ? traceOf(params, graph) : [];
  const step = Math.min(Math.max(0, vars.step ?? 0), Math.max(0, trace.length - 1));
  return { step, done: Number(step === trace.length - 1), errs: vars.errs ?? 0, cost: trace[step]?.cost ?? 0 };
}

export function dragAxes(params) {
  return chooseOwn(params) ? [[{ step: traceOf(params, graphOf(params)).length - 1, errs: 0 }]] : [];
}

export function nextChoice(trace, vars, vertex) {
  if (vars.step >= trace.length - 1) return vars;
  const next = trace[vars.step + 1].order.at(-1);
  if (next === vertex) return { ...vars, step: vars.step + 1, feedback: '' };
  return { ...vars, errs: vars.errs + 1, feedback: `Вершина ${vertex} сейчас не следующая. Проверь порядок.` };
}

const edgeKey = (from, to) => [from, to].sort().join('-');

export function editedEdges(graph, flipped) {
  const edges = graph.edges.filter(({ from, to }) => !flipped.includes(edgeKey(from, to)));
  for (const [i, key] of flipped.entries()) {
    if (graph.edges.some(({ from, to }) => edgeKey(from, to) === key)) continue;
    const [from, to] = key.split('-');
    edges.push({ id: graph.edges.length + i, from, to, weight: 1, weighted: false, directed: false });
  }
  return edges;
}

export function selectEndpoint(vars, vertex) {
  if (vars.tool !== 'edit') return { ...vars, vertex, endpoint: null };
  if (!vars.endpoint) return { ...vars, vertex, endpoint: vertex };
  if (vars.endpoint === vertex) return { ...vars, vertex, endpoint: null };
  const key = edgeKey(vars.endpoint, vertex);
  const flipped = vars.flipped.includes(key) ? vars.flipped.filter((item) => item !== key) : [...vars.flipped, key];
  return { ...vars, vertex, endpoint: null, flipped };
}

function flowLayers(graph, source, sink) {
  const available = new Set(graph.vertices.filter((vertex) => vertex !== source && vertex !== sink));
  const layers = [[source]];
  while (available.size) {
    const previous = new Set(layers.at(-1));
    const next = new Set(graph.edges.filter(({ from, to }) => previous.has(from) && available.has(to)).map(({ to }) => to));
    if (!next.size) {
      layers.push([...available]);
      break;
    }
    const layer = [...next].sort();
    layers.push(layer);
    for (const vertex of layer) available.delete(vertex);
  }
  return [...layers, [sink]];
}

export function mount(el, params, ctx) {
  const graph = graphOf(params);
  const editable = params.edit && !params.algo && graph.edges.every((edge) => !edge.directed);
  const th = theme();
  const background = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#fff';
  let trace;
  let error;
  try {
    trace = params.algo ? traceOf(params, graph) : [];
  } catch (e) {
    trace = [];
    error = e.message;
  }
  const layers = params.algo === 'flow' && !error ? flowLayers(graph, params.from, params.to) : null;
  let vars = initial(params);
  const description = document.createElement('p');
  description.className = 'muted';
  description.setAttribute('aria-live', 'polite');
  const view = createView(el, { xr: [0, 1], yr: [0, 1], aspect: 0.65, onResize: () => draw() });
  el.append(description);
  function positions() {
    if (layers) {
      return new Map(layers.flatMap((layer, i) => layer.map((vertex, j) => [
        vertex,
        [view.w * (0.12 + 0.76 * i / (layers.length - 1)), view.h * (j + 1) / (layer.length + 1)],
      ])));
    }
    if (params.algo === 'match' && params.left?.length) {
      const left = graph.vertices.filter((vertex) => params.left.includes(vertex));
      const right = graph.vertices.filter((vertex) => !params.left.includes(vertex));
      return new Map([left, right].flatMap((side, i) =>
        side.map((vertex, j) => [vertex, [view.w * (0.22 + 0.56 * i), view.h * (j + 1) / (side.length + 1)]]),
      ));
    }
    return new Map(graph.vertices.map((vertex, i) => {
      const angle = -Math.PI / 2 + i * 2 * Math.PI / graph.vertices.length;
      return [vertex, [view.w * (0.5 + 0.34 * Math.cos(angle)), view.h * (0.5 + 0.33 * Math.sin(angle))]];
    }));
  }
  function drawEdge(c, coords, edge, color, radius, text, dashed = false) {
    const [x0, y0] = coords.get(edge.from);
    const [x1, y1] = coords.get(edge.to);
    const angle = Math.atan2(y1 - y0, x1 - x0);
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    c.strokeStyle = color;
    c.lineWidth = color === th.accent ? 3 : 1.5;
    if (dashed) c.setLineDash([5, 3]);
    c.beginPath();
    if (edge.from === edge.to) {
      c.arc(x0, y0 - radius, radius * 0.65, 0, 2 * Math.PI);
    } else {
      const offset = edge.directed && !dashed ? 4 : 0;
      const ex = x1 - radius * dx - offset * dy;
      const ey = y1 - radius * dy + offset * dx;
      c.moveTo(x0 + radius * dx - offset * dy, y0 + radius * dy + offset * dx);
      c.lineTo(ex, ey);
      if (edge.directed) {
        for (const side of [-1, 1]) {
          c.moveTo(ex, ey);
          c.lineTo(ex - 9 * dx - side * 4 * dy, ey - 9 * dy + side * 4 * dx);
        }
      }
    }
    c.stroke();
    if (dashed) c.setLineDash([]);
    if (text !== undefined) {
      const along = layers ? 0.33 : 0.5;
      const x = x0 + along * (x1 - x0) - 11 * dy;
      const y = edge.from === edge.to ? y0 - radius * 2 : y0 + along * (y1 - y0) + 11 * dx;
      c.font = '600 13px system-ui, sans-serif';
      c.strokeStyle = background;
      c.lineWidth = 4;
      c.strokeText(text, x, y);
      c.fillStyle = th.fg;
      c.fillText(text, x, y);
    }
  }

  function draw() {
    const { ctx: c, w, h } = view;
    c.clearRect(0, 0, w, h);
    const coords = positions();
    const radius = Math.max(10, Math.min(20, w / 13));
    const step = trace[vars.step];
    const touching = ({ from, to }) => from === vars.vertex || to === vars.vertex;
    const edges = editable ? editedEdges(graph, vars.flipped) : graph.edges;
    const degree = edges.reduce((sum, { from, to }) => sum + Number(from === vars.vertex) + Number(to === vars.vertex), 0);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const edge of edges) {
      const active = step ? step.edges.includes(edge.id) : touching(edge);
      const rejected = step?.focus === edge.id && step.rejected;
      const removed = params.algo === 'topo' && step?.order.includes(edge.from);
      const text = step?.flows
        ? `${step.flows.get(edge.id)}/${edge.weight}`
        : edge.weighted ? String(edge.weight) : undefined;
      const reversed = step?.reverse?.has(edge.id);
      drawEdge(c, coords, edge, rejected ? th.bad : active && !reversed ? th.accent : removed ? th.line : th.muted, radius, text);
    }
    if (step?.reverse?.size) {
      for (const edge of edges) {
        if (!step.reverse.has(edge.id)) continue;
        drawEdge(c, coords, { ...edge, from: edge.to, to: edge.from }, th.accent, radius, undefined, true);
      }
    }
    for (const [vertex, [x, y]] of coords) {
      const active = vertex === vars.vertex || step?.order.includes(vertex);
      c.beginPath();
      c.arc(x, y, radius, 0, 2 * Math.PI);
      const color = step?.colors?.get(vertex);
      const palette = ['#942d36', '#1d5e8e', '#306236', '#6e4592', '#904b20'];
      c.fillStyle = color ? palette[(color - 1) % palette.length] : active ? th.accent : th.line;
      c.fill();
      c.font = '600 14px system-ui, sans-serif';
      c.fillStyle = active ? '#fff' : th.fg;
      c.fillText(color ? `${vertex}·${color}` : vertex, x, y);
    }
    const order = step?.order.length && ['bfs', 'dfs', 'topo', 'euler'].includes(params.algo)
      ? ` Порядок: ${step.order.join(', ')}.` : '';
    const distances = step?.distances
      ? ' Расстояния: ' + [...step.distances].map(([vertex, distance]) => `${vertex}: ${Number.isFinite(distance) ? distance : '∞'}`).join(', ') + '.' : '';
    const startText = chooseOwn(params) && vars.step === 0 ? 'Выбери начальную вершину.' : step?.message;
    const complete = chooseOwn(params) && vars.step === trace.length - 1 ? ' Обход завершён.' : '';
    const feedback = vars.feedback ? ` ${vars.feedback}` : '';
    const editHelp = vars.tool === 'edit' && editable
      ? vars.endpoint ? ` Выбери второй конец ребра из ${vars.endpoint}.` : ' Выбери два конца, чтобы добавить или убрать ребро.'
      : '';
    const staticText = `Степень вершины ${vars.vertex}: ${degree}.${editHelp}`;
    const text = error ?? (step ? `${startText}${order}${distances}${complete}${feedback}` : staticText);
    if (description.textContent !== text) description.textContent = text;
  }

  function select(vertex) {
    vars = editable ? selectEndpoint(vars, vertex) : { ...vars, vertex };
    draw();
    ctx.onChange?.(vars);
  }

  const selectVertex = (e) => {
    if (params.algo) return;
    const [x, y] = view.pos(e);
    const vertex = [...positions()].find(([, [cx, cy]]) => Math.hypot(x - cx, y - cy) <= 23)?.[0];
    if (vertex === undefined) return;
    select(vertex);
  };
  view.canvas.addEventListener('pointerdown', selectVertex);
  draw();
  return {
    update(next) {
      const toolChanged = next.tool && next.tool !== vars.tool;
      vars = { ...vars, ...next };
      if (toolChanged) vars.endpoint = null;
      draw();
    },
    act(control, action) {
      if (control === 'select' && !params.algo) return select(action.vertex);
      if (!trace.length) return;
      if (control === 'chooseVertex' && chooseOwn(params)) {
        vars = nextChoice(trace, vars, action.vertex);
      } else if (control === 'stepControl') {
        vars = action.k === 0 ? initial(params) : { ...vars, step: Math.min(Math.max(0, vars.step + action.k), trace.length - 1) };
      }
      draw();
      ctx.onChange?.(vars);
    },
    destroy() {
      view.canvas.removeEventListener('pointerdown', selectVertex);
      description.remove();
      view.destroy();
    },
  };
}

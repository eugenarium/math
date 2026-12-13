// @ts-check
import { math, evalExpr } from '../core/mathx.js';
import { fmtNum } from '../core/gen.js';
import { createView, theme } from '../core/plot.js';

export const meta = {
  name: 'cgraph',
  params: {
    f: ['E', null, 'скалярное выражение для вычислительного графа'],
    at: ['obj', null, 'значения входных переменных'],
    mode: ['enum', 'back', 'fwd — значения; back — обратный проход после прямого'],
  },
  out: ['step', 'ok'],
};

const operation = {
  add: ([a, b]) => [a + b, [1, 1]],
  subtract: ([a, b]) => [a - b, [1, -1]],
  multiply: ([a, b]) => [a * b, [b, a]],
  divide: ([a, b]) => [a / b, [1 / b, -a / b ** 2]],
  pow: ([a, b]) => {
    const value = a ** b;
    return [value, [b === 0 ? 0 : b * a ** (b - 1), a > 0 ? value * Math.log(a) : NaN]];
  },
  unaryMinus: ([a]) => [-a, [-1]],
  unaryPlus: ([a]) => [a, [1]],
  sin: ([a]) => [Math.sin(a), [Math.cos(a)]],
  cos: ([a]) => [Math.cos(a), [-Math.sin(a)]],
  exp: ([a]) => [Math.exp(a), [Math.exp(a)]],
  log: ([a]) => [Math.log(a), [1 / a]],
};
const binary = new Set(['add', 'subtract', 'multiply', 'divide', 'pow']);

export function computationGraph(expression, values) {
  const nodes = [];
  const variables = new Map();
  function build(ast) {
    if (ast.isParenthesisNode) return build(ast.content);
    if (ast.isSymbolNode && variables.has(ast.name)) return variables.get(ast.name);
    const inputs = [];
    let value, partials = [], name, formula;
    if (ast.isConstantNode) {
      value = Number(ast.value);
      formula = name = String(ast.value);
    } else if (ast.isSymbolNode) {
      value = Number(values[ast.name]);
      formula = name = ast.name;
    } else {
      const kind = ast.isOperatorNode ? ast.fn : ast.isFunctionNode ? ast.fn.name : null;
      if (!Object.hasOwn(operation, kind)) throw new Error(`Операция ${ast.toString()} не поддерживается.`);
      const arity = binary.has(kind) ? 2 : 1;
      if (ast.args.length !== arity) throw new Error('Неверное число аргументов операции.');
      inputs.push(...ast.args.map(build));
      [value, partials] = operation[kind](inputs.map((input) => nodes[input].value));
      name = ast.isOperatorNode ? ast.op : kind;
      formula = ast.toString();
    }
    if (!Number.isFinite(value)) throw new Error(`Значение ${formula} не определено для этих входов.`);
    const id = nodes.length;
    const level = inputs.length ? 1 + Math.max(...inputs.map((input) => nodes[input].level)) : 0;
    nodes.push({ id, name, formula, level, inputs, value, partials, constant: !!ast.isConstantNode, adjoint: 0 });
    if (ast.isSymbolNode) variables.set(ast.name, id);
    return id;
  }
  const output = build(math.parse(expression));
  nodes[output].adjoint = 1;
  for (let i = output; i >= 0; i--) {
    const { inputs, partials, adjoint } = nodes[i];
    for (const [j, input] of inputs.entries()) {
      if (!nodes[input].constant) nodes[input].adjoint += adjoint * partials[j];
    }
  }
  return { nodes, output, gradient: Object.fromEntries([...variables].map(([key, id]) => [key, nodes[id].adjoint])) };
}

function getGraph(params, scope) {
  const values = Object.fromEntries(Object.entries(params.at ?? {}).map(([key, value]) => [key, evalExpr(value, scope)]));
  return computationGraph(params.f, values);
}

export function controls() {
  return [{ name: 'pass', type: 'actions', actions: [
    { label: 'Назад', k: -1 }, { label: 'Шаг', k: 1 }, { label: 'Сначала', k: 0 },
  ] }];
}

export function initial() {
  return { step: 0 };
}

export function compute(params, scope, vars) {
  const { nodes } = getGraph(params, scope);
  const steps = params.mode === 'fwd' ? nodes.length : 2 * nodes.length;
  const step = Math.min(steps, Math.max(0, vars.step ?? 0));
  return { step, ok: Number(step === steps) };
}

const format = (number) => Number.isFinite(number) ? fmtNum(Number(number.toPrecision(4))) : 'не определено';

export function mount(el, { params, scope }, ctx = {}) {
  const graph = getGraph(params, scope);
  const { nodes } = graph;
  const steps = params.mode === 'fwd' ? nodes.length : 2 * nodes.length;
  const layout = Array.from({ length: 1 + nodes.at(-1).level }, (_, level) => nodes.filter((node) => node.level === level));
  const th = theme();
  const status = document.createElement('p');
  status.className = 'muted';
  status.setAttribute('aria-live', 'polite');
  const v = createView(el, { xr: [0, 1], yr: [0, 1], aspect: Math.max(0.65, 0.22 * layout.length), onResize: () => draw() });
  el.append(status);
  let vars = initial();
  const positions = () => new Map(layout.flatMap((layer, row) => layer.map((node, col) => [
    node.id, [(col + 1) * v.w / (layer.length + 1), 24 + row * (v.h - 48) / Math.max(1, layout.length - 1)],
  ])));
  function draw() {
    const c = v.ctx;
    c.clearRect(0, 0, v.w, v.h);
    const coords = positions();
    const backward = vars.step > nodes.length;
    const active = backward ? 2 * nodes.length - vars.step : vars.step - 1;
    const radius = 15;
    for (const node of nodes) {
      for (const input of new Set(node.inputs)) {
        const source = backward ? node.id : input;
        const dest = backward ? input : node.id;
        const [x0, y0] = coords.get(source);
        const [x1, y1] = coords.get(dest);
        const angle = Math.atan2(y1 - y0, x1 - x0);
        const dx = Math.cos(angle), dy = Math.sin(angle);
        const x = x1 - radius * dx, y = y1 - radius * dy;
        c.strokeStyle = source === active ? th.accent : th.muted;
        c.lineWidth = source === active ? 2.5 : 1.3;
        c.beginPath();
        c.moveTo(x0 + radius * dx, y0 + radius * dy);
        c.lineTo(x, y);
        c.lineTo(x - 7 * dx - 4 * dy, y - 7 * dy + 4 * dx);
        c.moveTo(x, y);
        c.lineTo(x - 7 * dx + 4 * dy, y - 7 * dy - 4 * dx);
        c.stroke();
      }
    }
    for (const node of nodes) {
      const [x, y] = coords.get(node.id);
      const isActive = node.id === active;
      c.beginPath();
      c.arc(x, y, radius, 0, 2 * Math.PI);
      c.fillStyle = isActive ? th.accent : th.line;
      c.fill();
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '600 13px system-ui, sans-serif';
      c.fillStyle = isActive ? '#fff' : th.fg;
      c.fillText(node.name, x, y, radius * 2 - 4);
      const number = backward ? (node.id >= active && !node.constant ? node.adjoint : null)
        : node.id <= active ? node.value : null;
      if (number !== null) {
        c.fillStyle = th.fg;
        c.font = '11px system-ui, sans-serif';
        c.fillText(format(number), x + radius * 1.65, y, radius * 1.5);
      }
    }
    const node = nodes[active];
    let text = 'Нажми «Шаг», чтобы пройти вычислительный граф.';
    if (node) text = backward
      ? `Обратный проход: ${node.formula}, производная выхода по узлу ${node.constant ? 'не вычисляется для константы' : format(node.adjoint)}.`
      : `Прямой проход: ${node.formula} = ${format(node.value)}.`;
    if (backward && vars.step === steps) {
      const gradient = Object.entries(graph.gradient).map(([name, value]) => `по ${name}: ${format(value)}`);
      text = gradient.length ? `Градиент: ${gradient.join(', ')}.` : 'Выход не зависит от входных переменных.';
    }
    if (status.textContent !== text) status.textContent = text;
  }
  draw();
  return {
    update(next) {
      vars = { ...vars, ...next };
      draw();
    },
    act(control, action) {
      if (control !== 'pass') return;
      const step = action.k === 0 ? 0 : Math.min(steps, Math.max(0, vars.step + action.k));
      vars = { step };
      draw();
      ctx.onChange?.(vars);
    },
    destroy() {
      status.remove();
      v.destroy();
    },
  };
}

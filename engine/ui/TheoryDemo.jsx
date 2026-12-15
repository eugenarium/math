import { useState } from 'preact/hooks';
import './theoryDemo.css';

const fmt = value => String(Math.round(value * 1000) / 1000).replace('-', '−').replace('.', ',');
const rad = degrees => degrees * Math.PI / 180;
const tick = [28, 52, 76, 100, 124, 148, 172];

const demos = {
  sets: ['Что делает пересечение', 'Меняй число общих элементов. Размеры самих множеств остаются прежними: 6 и 5.'],
  func: ['Что меняется при перестановке функций', 'Передвинь вход и поменяй порядок. Первой срабатывает функция, стоящая внутри скобок.'],
  graph: ['Куда сдвигается график', 'Меняй числа a и b в формуле y = (x − a)² + b. Пунктиром показан исходный график.'],
  explog: ['Степень и логарифм идут в разные стороны', 'Меняй показатель и основание. Степень даёт число, а логарифм того же числа возвращает показатель.'],
  trig: ['Как угол задаёт две координаты', 'Поворачивай точку. Косинус — её горизонтальная координата, синус — вертикальная.'],
  ineq: ['Почему знак неравенства переворачивается', 'Переключай множитель у обеих частей неравенства 2 < 5. Смотри, куда перемещаются числа.'],
  sum: ['Сколько слагаемых видит знак суммы', 'Меняй границы суммы чисел 2k + 1. Обе границы входят, в том числе нулевой индекс.'],
  cx: ['Как комплексное умножение поворачивает точку', 'Домножай число 1 + i на cos θ + i sin θ. Угол меняется, расстояние от начала координат — нет.'],
};

function Slider({ label, value, min, max, step = 1, unit = '', onChange }) {
  return (
    <label class="theory-slider">
      <span>{label}: <strong aria-hidden="true">{fmt(value)}{unit}</strong></span>
      <input type="range" min={min} max={max} step={step} value={value}
        aria-valuetext={fmt(value) + unit} onInput={e => onChange(Number(e.currentTarget.value))} />
    </label>
  );
}

function Choice({ label, values, value, onChange }) {
  return (
    <label class="theory-choice">
      <span>{label}</span>
      <select value={value} onChange={e => onChange(Number(e.currentTarget.value))}>
        {values.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
      </select>
    </label>
  );
}

function Result({ children }) {
  return <output class="theory-demo-result" aria-live="polite" aria-atomic="true">{children}</output>;
}

function Plane({ children }) {
  return <svg class="theory-demo-plane" viewBox="0 0 200 200" aria-hidden="true">
    <g class="theory-demo-grid">
      {tick.map(pos => <path key={pos} d={`M${pos} 16V184 M16 ${pos}H184`} />)}
    </g>
    <path class="theory-demo-axis" d="M16 100H184 M100 16V184" />
    {children}
  </svg>;
}

function Sets() {
  const [both, setBoth] = useState(2);
  return <>
    <Slider label="Общих элементов" value={both} min={0} max={5} onChange={setBoth} />
    <svg class="theory-demo-venn" viewBox="0 0 250 110" aria-hidden="true">
      <circle cx="92" cy="55" r="44" class="theory-demo-set-a" />
      <circle cx="158" cy="55" r="44" class="theory-demo-set-b" />
      <text x="74" y="61">{6 - both}</text><text x="125" y="61">{both}</text><text x="178" y="61">{5 - both}</text>
    </svg>
    <Result>Только A: {6 - both}. В обоих: {both}. Только B: {5 - both}. Всего разных: 6 + 5 − {both} = <strong>{11 - both}</strong>.</Result>
  </>;
}

function Func() {
  const [x, setX] = useState(2);
  const [order, setOrder] = useState(0);
  const first = order ? x + 4 : 3 * x;
  const result = order ? 3 * first : first + 4;
  return <>
    <Slider label="Вход x" value={x} min={-5} max={5} onChange={setX} />
    <Choice label="Порядок" values={[[0, 'f(g(x))'], [1, 'g(f(x))']]} value={order} onChange={setOrder} />
    <Result>f(x) = x + 4, g(x) = 3x. <strong>{fmt(x)} → {fmt(first)} → {fmt(result)}</strong>. Сначала {order ? 'f: прибавляем 4, затем g: умножаем на 3' : 'g: умножаем на 3, затем f: прибавляем 4'}.</Result>
  </>;
}

function Graph() {
  const [a, setA] = useState(1);
  const [b, setB] = useState(0);
  const curve = (x, y) => `M${100 + 24 * (x - 1.5)} ${46 - 24 * y} Q${100 + 24 * x} ${154 - 24 * y} ${100 + 24 * (x + 1.5)} ${46 - 24 * y}`;
  return <>
    <Slider label="Горизонтальный сдвиг a" value={a} min={-1.5} max={1.5} step={.5} onChange={setA} />
    <Slider label="Вертикальный сдвиг b" value={b} min={-1.5} max={1.5} step={.5} onChange={setB} />
    <Plane>
      <path d={curve(0, 0)} class="theory-demo-muted" />
      <path d={curve(a, b)} class="theory-demo-accent" />
      <circle cx={100 + 24 * a} cy={100 - 24 * b} r="5" class="theory-demo-dot" />
    </Plane>
    <Result>Вершина: <strong>({fmt(a)}; {fmt(b)})</strong>. Число a задаёт перемещение по горизонтали, b — по вертикали.</Result>
  </>;
}

function Explog() {
  const [x, setX] = useState(2);
  const [base, setBase] = useState(2);
  const y = base ** x;
  return <>
    <Choice label="Основание a" values={[[.5, '½'], [2, '2'], [3, '3']]} value={base} onChange={setBase} />
    <Slider label="Показатель x" value={x} min={-3} max={3} onChange={setX} />
    <Result>Степень: aˣ = {y < 1 ? `1/${Math.round(1 / y)}` : fmt(y)}. Логарифм того же числа по основанию {fmt(base)}: <strong>{fmt(x)}</strong>. {base < 1 ? 'Чем больше x, тем меньше степень.' : 'Чем больше x, тем больше степень.'}</Result>
  </>;
}

function Trig() {
  const [angle, setAngle] = useState(30);
  const x = Math.cos(rad(angle));
  const y = Math.sin(rad(angle));
  return <>
    <Slider label="Угол" value={angle} min={0} max={360} step={15} unit="°" onChange={setAngle} />
    <Plane>
      <circle cx="100" cy="100" r="72" class="theory-demo-muted" />
      <path class="theory-demo-muted" d={`M100 ${100 - 72 * y}H${100 + 72 * x}V100`} />
      <path class="theory-demo-accent" d={`M100 100L${100 + 72 * x} ${100 - 72 * y}`} />
      <circle cx={100 + 72 * x} cy={100 - 72 * y} r="5" class="theory-demo-dot" />
    </Plane>
    <Result>cos θ ≈ <strong>{fmt(x)}</strong>; sin θ ≈ <strong>{fmt(y)}</strong>. Точка: ({fmt(x)}; {fmt(y)}).</Result>
  </>;
}

function Ineq() {
  const [factor, setFactor] = useState(1);
  const options = [[-2, '−2'], [-1, '−1'], [0, '0'], [1, '1'], [2, '2']];
  const x = 2 * factor;
  const y = 5 * factor;
  const sign = factor < 0 ? '>' : factor === 0 ? '=' : '<';
  const position = value => 125 + 10 * value;
  return <>
    <Choice label="Умножаем обе части на" values={options} value={factor} onChange={setFactor} />
    <svg class="theory-demo-venn" viewBox="0 0 250 70" aria-hidden="true">
      <path class="theory-demo-axis" d="M15 35H235 M125 30V40" />
      <circle cx={position(x)} cy="35" r="5" class="theory-demo-dot" />
      <circle cx={position(y)} cy="35" r="5" class="theory-demo-dot-b" />
      <text x={position(x)} y="20">{fmt(x)}</text><text x={position(y)} y="60">{fmt(y)}</text>
    </svg>
    <Result><strong>{fmt(x)} {sign} {fmt(y)}</strong>. {factor < 0 ? 'Числа поменялись местами на прямой: знак перевернулся.' : factor === 0 ? 'Оба числа стали нулём: исходное сравнение восстановить нельзя.' : 'Порядок чисел сохранился.'}</Result>
  </>;
}

function Sum() {
  const [lo, setLo] = useState(0);
  const [hi, setHi] = useState(3);
  const terms = Array.from({ length: Math.max(0, hi - lo + 1) }, (_, i) => 2 * (lo + i) + 1);
  return <>
    <Slider label="Нижняя граница" value={lo} min={0} max={6} onChange={setLo} />
    <Slider label="Верхняя граница" value={hi} min={0} max={6} onChange={setHi} />
    <Result>{terms.length
      ? <>Слагаемых: <strong>{terms.length}</strong>. {terms.join(' + ')} = <strong>{terms.reduce((a, b) => a + b, 0)}</strong>.</>
      : <>Нет допустимых индексов: нижняя граница выше верхней. Пустая сумма равна <strong>0</strong>.</>}</Result>
  </>;
}

function Complex() {
  const [angle, setAngle] = useState(90);
  const x = Math.cos(rad(angle)) - Math.sin(rad(angle));
  const y = Math.sin(rad(angle)) + Math.cos(rad(angle));
  return <>
    <Slider label="Угол поворота" value={angle} min={-180} max={180} step={15} unit="°" onChange={setAngle} />
    <Plane>
      <circle cx="100" cy="100" r={48 * Math.SQRT2} class="theory-demo-muted" />
      <path class="theory-demo-muted" d="M100 100L148 52" />
      <path class="theory-demo-accent" d={`M100 100L${100 + 48 * x} ${100 - 48 * y}`} />
      <circle cx={100 + 48 * x} cy={100 - 48 * y} r="5" class="theory-demo-dot" />
    </Plane>
    <Result>Координаты после поворота: <strong>({fmt(x)}; {fmt(y)})</strong>. Модуль по-прежнему √2.</Result>
  </>;
}

const controls = new Map(Object.entries({
  sets: Sets, func: Func, graph: Graph, explog: Explog,
  trig: Trig, ineq: Ineq, sum: Sum, cx: Complex,
}));

export function TheoryDemo({ id }) {
  const Control = controls.get(id);
  if (!Control) return null;
  const [title, intro] = demos[id];
  return <div class="theory-demo" role="group" aria-label={title} data-theory-demo={id}>
    <h4>{title}</h4>
    <p>{intro}</p>
    <Control />
  </div>;
}

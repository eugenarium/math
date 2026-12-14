import { instantiate } from './gen.js';

function screenText(screen, { glossary }) {
  if (typeof screen === 'string') return screen;
  if (!screen.w && screen.g) {
    const { t, d, sym } = glossary[screen.g];
    return [t, d, sym].filter(Boolean).join('\n');
  }
  return [screen.cap, screen.ask, screen.ans].filter(Boolean).join('\n');
}

/** Самодостаточный промпт из опубликованного материала урока. */
export function lessonPrompt(card, lesson, refs) {
  const theory = [...lesson.int, ...lesson.def]
    .map((screen) => screenText(screen, refs))
    .filter(Boolean)
    .join('\n\n');
  const examples = lesson.ex.map((screen) => {
    if (!screen.x || screen.w) return screenText(screen, refs);
    const example = instantiate(lesson.pr[screen.x], screen.seed ?? 1, { lesson });
    return [example.q, ...example.sol.filter((step) => typeof step === 'string')].join('\n');
  }).filter(Boolean).join('\n\n');
  const errors = lesson.err.map((id) => {
    const { t, bad, why, fix } = refs.errors[id];
    return [t, bad, why, fix].join('\n');
  }).join('\n\n');

  return `Я изучаю математику по «Матбуку» и хочу глубже понять урок «${card.t}». Объясни его по-русски, шаг за шагом. Используй материал урока ниже, чтобы сохранить обозначения и уровень сложности.

1. Начни с интуиции. Какую задачу решает эта идея и зачем она нужна?
2. Объясни ключевые понятия и формулы. Расшифруй обозначения, покажи, откуда берутся формулы и при каких условиях они работают.
3. Разбери пример из урока. Поясняй, почему можно сделать каждый переход. Затем покажи похожий пример с другими числами или в другой ситуации.
4. Разбери типичную ошибку. Покажи, как её заметить и исправить.
5. В конце задай один вопрос на понимание. Дай мне сначала ответить самостоятельно.

Если для объяснения нужно вспомнить материал из предыдущей темы, кратко напомни его на месте.

Материал урока

Цель
${card.goal}

Интуиция и определения
${theory}

Пример
${examples}

Типичные ошибки
${errors}`;
}

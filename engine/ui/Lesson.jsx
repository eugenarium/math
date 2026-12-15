import { useState, useMemo, useEffect } from 'preact/hooks';
import { LessonTheory } from './LessonTheory.jsx';
import { Rich } from './Rich.jsx';
import { CopyLessonPrompt } from './CopyLessonPrompt.jsx';
import { lessonUrl, ShareBlock } from './Share.jsx';
import { Notes } from './Notes.jsx';
import { discardNote } from '../core/notes.js';
import { Problem } from './Problem.jsx';
import { Widget, SolStep } from './Widget.jsx';
import { loaders } from '../widgets/index.js';
import { instantiate } from '../core/gen.js';
import { isMastered, isStuck, pickNext, playableIds, MAX_TASKS } from '../core/mastery.js';
import { pickExam, onMastered, dayNumber } from '../core/srs.js';
import { recordProblem, recordMisconception, setLessonStatus, LESSON_STARTED, LESSON_DONE, LESSON_RETURN } from '../core/store.js';

function Glossary({ g, refs }) {
  const e = refs.glossary[g];
  if (!e) return null;
  return (
    <div class="card gloss">
      <h3>{e.t}</h3>
      <Rich text={e.d} />
      {e.sym && <Rich class="muted" text={e.sym} />}
    </div>
  );
}

/** Разобранный пример: условие и шаги решения, открываются по одному. */
function Example({ x, seed, lesson }) {
  const p = lesson.pr[x];
  const inst = useMemo(() => instantiate(p, seed ?? 1, { lesson }), [x, seed]);
  const [open, setOpen] = useState(1);
  const steps = inst.sol;
  return (
    <div class="card example">
      <h3>Разбор</h3>
      <Rich text={inst.q} class="q" />
      <ol>
        {steps.slice(0, open).map((s, i) => (
          <li key={i}>
            <SolStep s={s} scope={inst.scope} />
          </li>
        ))}
      </ol>
      {open < steps.length ? (
        <button type="button" class="btn ghost" onClick={() => setOpen(open + 1)}>
          Следующий шаг
        </button>
      ) : (
        inst.a !== undefined && !Array.isArray(inst.a) && <p class="muted">Готово.</p>
      )}
    </div>
  );
}

function Prediction({ ask, ans }) {
  const [shown, setShown] = useState(false);
  return (
    <div class="card predict">
      <Rich text={ask} class="q" />
      {shown ? (
        <Rich text={ans} class="ans" />
      ) : (
        <button type="button" class="btn ghost" onClick={() => setShown(true)}>
          Показать ответ
        </button>
      )}
    </div>
  );
}

function WidgetScreen({ s }) {
  if (!loaders[s.w])
    return (
      <div class="card widget-stub">
        <p class="muted">Виджет «{s.w}» в разработке.</p>
        {s.cap && <Rich text={s.cap} />}
        {s.ask && <Prediction ask={s.ask} ans={s.ans} />}
      </div>
    );
  return (
    <div class="card">
      <Widget params={s} />
      {s.cap && <Rich text={s.cap} class="cap" />}
      {s.ask && <Prediction ask={s.ask} ans={s.ans} />}
    </div>
  );
}

function Screen({ s, lesson, refs }) {
  if (typeof s === 'string') {
    const m = /^Как решать\.\s*/.exec(s);
    if (m)
      return (
        <div class="card how">
          <h3>Как решать</h3>
          <Rich text={s.slice(m[0].length)} class="text" />
        </div>
      );
    return <Rich text={s} class="text" />;
  }
  // Виджеты тоже могут иметь параметры g (граф) и x (окно по оси).
  if (s.w) return <WidgetScreen s={s} />;
  if (s.g) return <Glossary g={s.g} refs={refs} />;
  if (s.x) return <Example x={s.x} seed={s.seed} lesson={lesson} />;
  if (s.ask) return <Prediction ask={s.ask} ans={s.ans} />;
  return null;
}

const PHASES = [
  ['int', 'Интуиция'],
  ['def', 'Определение'],
  ['ex', 'Пример'],
  ['pr', 'Практика'],
  ['err', 'Ошибки'],
  ['sum', 'Итог'],
];

export function Lesson({ id, data, state, update, onExit }) {
  const lesson = data.lessons[id];
  const card = data.cards[id];
  const refs = data.ref;

  // линейный список экранов до практики
  const pre = useMemo(() => [...lesson.int.map((s) => ['int', s]), ...lesson.def.map((s) => ['def', s]), ...lesson.ex.map((s) => ['ex', s])], [id]);
  const [phase, setPhase] = useState('pre'); // pre | pr | err | sum
  const [sharing, setSharing] = useState(false);
  const [notes, setNotes] = useState(false); // false | 'dock' | 'full'
  const [dockSize, setDockSize] = useState('m');
  const [i, setI] = useState(0);
  const [hist, setHist] = useState([]);
  const [salt] = useState(() => 1 + Math.floor(Math.random() * 900));
  const [taskKey, setTaskKey] = useState(0);
  const [diagSeen, setDiagSeen] = useState({});
  const [stuck, setStuck] = useState(false);
  const [examI, setExamI] = useState(0);
  const exam = useMemo(() => pickExam(lesson.pr, salt), [id]);
  const examInst = useMemo(() => (phase === 'exam' ? instantiate(lesson.pr[exam[examI].pid], exam[examI].seed, { lesson }) : null), [phase, examI]);

  useEffect(() => {
    update((s) => {
      if (s.L[id]?.[0] !== LESSON_DONE) setLessonStatus(s, id, LESSON_STARTED);
      s.cur = { id };
    });
    window.scrollTo(0, 0);
  }, [id]);

  const nextTask = useMemo(() => pickNext(hist, lesson.pr, salt), [hist.length, salt]);
  const inst = useMemo(() => {
    if (phase !== 'pr') return null;
    try {
      return instantiate(lesson.pr[nextTask.pid], nextTask.seed, { lesson });
    } catch (e) {
      console.error(e);
      return null;
    }
  }, [phase, nextTask.pid, nextTask.seed, taskKey]);

  const progress = (() => {
    if (phase === 'pre') return (i + 1) / (pre.length + 4);
    if (phase === 'pr') return (pre.length + Math.min(hist.length, 8) / 8) / (pre.length + 4);
    if (phase === 'err') return (pre.length + 2) / (pre.length + 4);
    return (pre.length + 3.5) / (pre.length + 4);
  })();

  const label = phase === 'exam' || phase === 'examfail' ? 'Экзамен экстерном' : phase === 'pre' ? PHASES.find((p) => p[0] === pre[i][0])[1] : PHASES.find((p) => p[0] === phase)[1];

  // на экранах задач поле — черновик этой задачи (стирается по её окончании), на остальных — тетрадь урока
  const scratch = phase === 'pr' ? `${id}#t${hist.length}` : phase === 'exam' ? `${id}#x${examI}` : null;
  const noteId = scratch ?? id;
  const noteTitle = scratch ? 'Черновик задачи' : 'Заметки к уроку';
  const cycleSize = () => setDockSize((z) => (z === 'm' ? 'l' : z === 'l' ? 's' : 'm'));

  const onProblemDone = ({ ok, diags }) => {
    discardNote(`${id}#t${hist.length}`);
    const h = [...hist, { pid: nextTask.pid, ok }];
    update((s) => {
      recordProblem(s, id, nextTask.pid, ok);
      for (const d of diags) recordMisconception(s, d);
    });
    if (diags.length) {
      setDiagSeen((prev) => {
        const next = { ...prev };
        for (const d of diags) next[d] = (next[d] ?? 0) + 1;
        return next;
      });
    }
    setHist(h);
    if (isMastered(h, lesson.pr)) return setPhase('err');
    if (isStuck(h, lesson.pr)) {
      setStuck(true);
      update((s) => setLessonStatus(s, id, LESSON_RETURN));
      return setPhase('err');
    }
    setTaskKey((k) => k + 1);
  };

  const finish = () => {
    update((s) => {
      if (stuck) setLessonStatus(s, id, LESSON_RETURN);
      else if (s.L[id]?.[0] !== LESSON_DONE) s.L[id] = onMastered(dayNumber()); // первое прохождение: повторение через 1 день
    });
    onExit();
  };

  const onExamDone = ({ ok }) => {
    discardNote(`${id}#x${examI}`);
    if (!ok) return setPhase('examfail');
    if (examI + 1 < exam.length) return setExamI(examI + 1);
    update((s) => void (s.L[id] = onMastered(dayNumber(), true))); // экстерном: повторение через 7 дней
    setPhase('sum');
  };

  // ошибки, которые ученик допустил, идут первыми
  const errOrder = [...lesson.err].sort((a, b) => (diagSeen[b] ?? 0) - (diagSeen[a] ?? 0));

  return (
    <div class={'lesson' + (notes === 'dock' ? ' docked dock-' + dockSize : '')}>
      <header class="topbar">
        <button type="button" class="back" onClick={onExit} aria-label="К списку уроков">
          ←
        </button>
        <div class="title">
          <strong>{card.t}</strong>
          <span class="muted">{label}</span>
        </div>
        <div class="lesson-actions">
          {phase !== 'exam' && <LessonTheory id={id} title={card.t} />}
          <button type="button" class={'note-btn' + (sharing ? ' on' : '')} onClick={() => setSharing(!sharing)} aria-expanded={sharing} aria-label="Поделиться уроком">
            <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M5 19 19 5M6 5h13v13" />
            </svg>
          </button>
          <button type="button" class={'note-btn' + (notes ? ' on' : '')} onClick={() => setNotes(notes ? false : 'dock')} aria-label="Поле для заметок">
            ✎
          </button>
        </div>
      </header>
      {sharing && (
        <div class="lesson-share">
          <ShareBlock url={lessonUrl(location.href, id)} lessonTitle={card.t} />
          <CopyLessonPrompt card={card} lesson={lesson} refs={refs} />
        </div>
      )}
      {notes === 'full' && <Notes key={'f' + noteId} id={noteId} title={noteTitle} onClose={() => setNotes('dock')} />}
      {notes === 'dock' && <Notes key={'d' + noteId} id={noteId} title={noteTitle} dock size={dockSize} onSize={cycleSize} onFull={() => setNotes('full')} onClose={() => setNotes(false)} />}
      <div class="progress" role="progressbar" aria-valuenow={Math.round(progress * 100)}>
        <div style={{ width: `${progress * 100}%` }} />
      </div>

      <main class="screen">
        {phase === 'pre' && (
          <>
            <Screen key={i} s={pre[i][1]} lesson={lesson} refs={refs} />
            <div class="bar">
              {i > 0 && (
                <button type="button" class="btn ghost" onClick={() => setI(i - 1)}>
                  Назад
                </button>
              )}
              <button type="button" class="btn primary" onClick={() => (i + 1 < pre.length ? setI(i + 1) : setPhase('pr'))}>
                Далее
              </button>
            </div>
            {i === 0 && lesson.pr && (
              <button type="button" class="btn ghost wide know" onClick={() => setPhase('exam')}>
                Я это знаю: сдать экстерном
              </button>
            )}
          </>
        )}

        {phase === 'exam' && examInst && (
          <>
            <p class="muted counter">
              Экзамен: задача {examI + 1} из {exam.length}. Одна попытка, без подсказок.
            </p>
            <Problem key={`exam-${examI}`} inst={examInst} refs={refs} exam onDone={onExamDone} />
          </>
        )}

        {phase === 'examfail' && (
          <>
            <p class="feedback warn">Не вышло. Пройди урок целиком: после него экзамен не нужен.</p>
            <div class="bar">
              <button
                type="button"
                class="btn primary"
                onClick={() => {
                  setExamI(0);
                  setI(0);
                  setPhase('pre');
                }}
              >
                К уроку
              </button>
            </div>
          </>
        )}

        {phase === 'pr' &&
          (inst ? (
            <>
              <p class="muted counter">
                Задача {hist.length + 1} · уровень {inst.lv}
                {hist.length >= 5 ? ` · из последних 5 верно: ${hist.slice(-5).filter((h) => h.ok).length}` : ''}
              </p>
              <Problem key={`${nextTask.pid}-${nextTask.seed}-${taskKey}`} inst={inst} refs={refs} onDone={onProblemDone} />
            </>
          ) : (
            <p class="feedback warn">Не удалось построить задачу. Это ошибка в уроке.</p>
          ))}

        {phase === 'err' && (
          <>
            {stuck && (
              <p class="feedback warn">
                За {MAX_TASKS} задач критерий не выполнен. Урок отмечен «вернуться завтра». Перечитай пример и разбор ошибок.
              </p>
            )}
            <h3>Типичные ошибки</h3>
            {errOrder.map((e) => {
              const r = refs.errors[e];
              return (
                r && (
                  <div class={'card err-card' + (diagSeen[e] ? ' mine' : '')} key={e}>
                    <h4>
                      {r.t}
                      {diagSeen[e] ? <span class="badge">ты так ошибся</span> : null}
                    </h4>
                    <Rich text={'**Как ошибаются.** ' + r.bad} />
                    <Rich text={'**Почему неверно.** ' + r.why} />
                    <Rich text={'**Как правильно.** ' + r.fix} />
                  </div>
                )
              );
            })}
            <div class="bar">
              <button type="button" class="btn primary" onClick={() => setPhase('sum')}>
                Далее
              </button>
            </div>
          </>
        )}

        {phase === 'sum' && (
          <>
            <h3>Итог</h3>
            <ul class="summary">
              {lesson.sum.map((s, k) => (
                <li key={k}>
                  <Rich text={s} as="span" />
                </li>
              ))}
            </ul>
            <div class="bar">
              <button type="button" class="btn primary" onClick={finish}>
                {stuck ? 'К списку уроков' : 'Завершить урок'}
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

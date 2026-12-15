import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Rich } from './Rich.jsx';
import { TheoryDemo } from './TheoryDemo.jsx';
import theory from '../../content/theory/pre.json';
import './lessonTheory.css';

function Reader({ title, lesson, close }) {
  const dialog = useRef(null);
  const contents = useRef(null);
  const headings = useRef([]);

  useLayoutEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);

  function jump(index) {
    contents.current.open = false;
    const target = headings.current[index];
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  }

  return (
    <dialog ref={dialog} class="theory-reader" aria-labelledby="theory-title" onClose={close}>
      <div class="theory-toolbar">
        <strong>Теория</strong>
        <button type="button" onClick={() => dialog.current.close()} aria-label="Закрыть теорию">Закрыть</button>
      </div>
      <article class="theory-body">
        <h2 id="theory-title">{title}</h2>
        <details ref={contents} class="theory-contents">
          <summary>Содержание</summary>
          {lesson.sections.map(({ title }, i) => (
            <button type="button" key={i} onClick={() => jump(i)}>{title}</button>
          ))}
          <button type="button" onClick={() => jump(lesson.sections.length)}>Проверь себя</button>
        </details>
        {lesson.sections.map(({ title, body, demo }, i) => (
          <section key={i}>
            <h3 ref={el => { headings.current[i] = el; }} tabIndex={-1}>{title}</h3>
            {body.map((text, j) => <Rich key={j} text={text} />)}
            {demo && <TheoryDemo id={demo} />}
          </section>
        ))}
        <section class="theory-question">
          <h3 ref={el => { headings.current[lesson.sections.length] = el; }} tabIndex={-1}>Проверь себя</h3>
          <Rich text={lesson.ask} />
          <details>
            <summary>Сверить ответ</summary>
            <Rich text={lesson.answer} />
          </details>
        </section>
        <button type="button" class="btn primary wide" onClick={() => dialog.current.close()}>Вернуться к уроку</button>
      </article>
    </dialog>
  );
}

export function LessonTheory({ id, title }) {
  const [open, setOpen] = useState(false);
  const lesson = theory[id];
  if (!lesson) return null;
  return (
    <>
      <button type="button" class="theory-trigger" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <svg aria-hidden="true" width="21" height="18" viewBox="0 0 24 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">
          <path d="M12 5Q8 1 1 3V17Q8 15 12 19Q16 15 23 17V3Q16 1 12 5ZM12 5V19" />
        </svg>
        Теория
      </button>
      {open && <Reader title={title} lesson={lesson} close={() => setOpen(false)} />}
    </>
  );
}

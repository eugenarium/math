import { useState } from 'preact/hooks';
import { lessonPrompt } from '../core/lessonPrompt.js';

export function CopyLessonPrompt({ card, lesson, refs }) {
  const [notice, setNotice] = useState('');
  const [fallback, setFallback] = useState('');

  const copy = async () => {
    const prompt = lessonPrompt(card, lesson, refs);
    setNotice('');
    try {
      await navigator.clipboard.writeText(prompt);
      setFallback('');
      setNotice('Промпт скопирован.');
    } catch {
      setFallback(prompt);
      setNotice('Выдели и скопируй промпт вручную.');
    }
  };

  return (
    <div class="lesson-prompt">
      <button type="button" class="btn ghost" onClick={copy}>
        Скопировать промпт
      </button>
      <span class="muted" role="status">{notice}</span>
      {fallback && (
        <textarea readOnly rows={5} aria-label="Промпт для копирования" value={fallback} onFocus={(event) => event.currentTarget.select()} />
      )}
    </div>
  );
}

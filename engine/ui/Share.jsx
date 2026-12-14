import { useMemo, useState } from 'preact/hooks';
import { encodeQr, qrSvg } from '../core/qr.js';

export function appUrl(href) {
  return new URL('./', href).href;
}

export function lessonUrl(href, id) {
  const url = new URL(appUrl(href));
  url.hash = 'lesson/' + id;
  return url.href;
}

export function linkedLesson(hash) {
  return /^#lesson\/([a-z]+[0-9]?\.[a-z0-9]+)$/.exec(hash)?.[1] ?? null;
}

/** QR, системное меню и копирование ссылки на приложение или урок. */
export function ShareBlock({ url, lessonTitle }) {
  const svg = useMemo(() => {
    try {
      return qrSvg(encodeQr(url));
    } catch {
      return '';
    }
  }, [url]);
  const [note, setNote] = useState(null);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const share = async () => {
    try {
      await navigator.share(lessonTitle
        ? { title: lessonTitle, url }
        : { title: 'Матбук', text: 'Интерактивный учебник математики и статистики', url });
    } catch (e) {
      if (e?.name !== 'AbortError') setNote({ ok: false, text: 'Не удалось открыть меню «Поделиться». Скопируй ссылку.' });
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setNote({ ok: true, text: 'Ссылка скопирована.' });
    } catch {
      setNote({ ok: false, text: 'Не удалось скопировать. Выдели ссылку выше и скопируй вручную.' });
    }
  };

  return (
    <section class="share">
      <h3>{lessonTitle ? 'Поделиться уроком' : 'Поделиться приложением'}</h3>
      <p class="muted">{lessonTitle
        ? 'По этой ссылке или QR-коду откроется этот урок.'
        : 'Покажи QR-код: камера телефона откроет приложение.'}</p>
      {svg && <div class="qr" dangerouslySetInnerHTML={{ __html: svg }} />}
      <p class="share-link">{url}</p>
      <div class="row">
        {canShare && (
          <button type="button" class="btn primary" onClick={share}>
            Отправить ссылку
          </button>
        )}
        <button type="button" class={'btn' + (canShare ? ' ghost' : ' primary')} onClick={copy}>
          Скопировать ссылку
        </button>
      </div>
      {note && <p role="status" class={'feedback ' + (note.ok ? 'ok' : 'warn')}>{note.text}</p>}
    </section>
  );
}

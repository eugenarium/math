import { useState } from 'preact/hooks';
import { Rich } from './Rich.jsx';
import sheets from '../../content/cheatsheets/sections.json';

export function SectionCheatsheet({ section, name }) {
  const [opened, setOpened] = useState(false);
  const blocks = sheets[section];
  if (!blocks) return null;
  return (
    <details class="section-cheatsheet" data-section={section} onToggle={(event) => {
      if (event.currentTarget.open) setOpened(true);
    }}>
      <summary aria-label={`Шпаргалка: ${name}`}>
        <span>Шпаргалка</span>
      </summary>
      {opened && (
        <div class="section-cheatsheet-body">
          {blocks.map(([title, explanation]) => (
            <section key={title}>
              <h3>{title}</h3>
              <Rich text={explanation} />
            </section>
          ))}
        </div>
      )}
    </details>
  );
}

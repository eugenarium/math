"""Проверка уроков через интерфейс курса в Chromium при ширине экрана телефона."""

import json
import os
import re
import socket
import subprocess
import time
from pathlib import Path
from urllib.request import urlopen

import yaml
from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[2]
SECTIONS = ('gr', 'nm', 'de', 'ml', 'op')
OPTIMIZATION_LESSONS = {'op.newton', 'op.kkt', 'op.dual', 'op.sgd', 'op.simplex'}


def button(page, name):
    return page.get_by_role('button', name=name, exact=True)


def move_slider(slider, value):
    slider.evaluate(
        '(el, value) => { el.value = value; el.dispatchEvent(new Event("input", { bubbles: true })); }',
        value,
    )


def exercise_widget(page, step):
    widget = page.locator('.widget')
    name = step['w']
    if name == 'matrix':
        button(page, 'Все шаги').click()
        expect(widget).to_contain_text('Перестановки')
        return
    expect(widget.locator('canvas')).to_be_visible()
    if name == 'graph':
        status = widget.locator('[aria-live]')
        if step.get('algo') == 'flow':
            button(widget, 'Шаг').click()
            expect(status).to_contain_text('общий поток — 1')
            button(widget, 'Шаг').click()
            expect(status).to_contain_text('Уменьшаем поток по дугам a→c')
            button(widget, 'Шаг').click()
            expect(status).to_contain_text('Максимальный поток — 2')
            expect(status).to_contain_text('Минимальный разрез')
            button(widget, 'Назад').click()
            expect(status).to_contain_text('общий поток — 2')
            button(widget, 'Сначала').click()
            expect(status).to_contain_text('чтобы начать')
        elif 'algo' in step:
            for _ in range(10):
                button(widget, 'Шаг').click()
            expect(status).not_to_have_text(re.compile('Нажми|отсутствует'))
            button(widget, 'Назад').click()
            button(widget, 'Сначала').click()
            expect(status).to_contain_text('чтобы начать')
        else:
            button(widget, 'e').click()
            expect(status).to_have_text('Степень вершины e: 0.')
            if step.get('edit'):
                button(widget, 'Рёбра').click()
                for vertex in ('a', 'e'):
                    button(widget, vertex).click()
                expect(status).to_contain_text('Степень вершины e: 1.')
                button(widget, 'Степени').click()
    elif name == 'cgraph':
        status = widget.locator('[aria-live]')
        for _ in range(13):
            button(widget, 'Шаг').click()
        expect(status).to_contain_text('Градиент')
        button(widget, 'Сначала').click()
        expect(status).to_contain_text('Нажми')
    elif name == 'iter' and 'table' in step.get('show', []):
        widget.get_by_text('Таблица приближений', exact=True).click()
        expect(widget.locator('details li').first).to_be_visible()
    elif name == 'ci' and step.get('mode') == 'fp':
        button(widget, '+100').click()
    elif name == 'sample':
        button(widget, '+10').click()
    elif name == 'slope':
        slider = widget.locator('input[type=range]')
        move_slider(slider, '0.3')
        expect(slider).to_have_value('0.3')
        widget.locator('canvas').tap(position={'x': 90, 'y': 85})
    elif name == 'riemann':
        button(widget, 'Симпсон').click()
        expect(button(widget, 'Симпсон')).to_have_class('chip on')
    if name != 'slope' and widget.locator('input[type=range]').count():
        slider = widget.locator('input[type=range]').first
        move_slider(slider, slider.get_attribute('max'))


def solve(page, data):
    if data['k'] == 'num':
        value = format(data['a'], '.12f').rstrip('0').rstrip('.')
        for key in value.translate(str.maketrans('-.', '−,')):
            button(page, key).click()
    elif data['k'] == 'mc':
        for i, choice in enumerate(data['options']):
            if choice['ok']:
                page.locator('.option').nth(i).click()
    elif data['k'] == 'spot':
        page.locator('.steps.spot .step').nth(data['badIndex'] - 1).click()
    elif data['k'] == 'graph' and data['w'].get('mode') == 'do':
        params = data['w']
        order = page.evaluate('''async (p) => {
            const {parseGraph, graphSteps} = await import('/engine/widgets/graphAlgorithms.js');
            return graphSteps(parseGraph(p.g, p.vertices), p.algo, p.from).at(-1).order;
        }''', params)
        widget = page.locator('.widget')
        button(widget, order[1]).click()
        expect(widget.locator('[aria-live]')).to_contain_text('сейчас не следующая')
        button(widget, 'Сначала').click()
        for vertex in order:
            button(widget, vertex).click()
        expect(widget.locator('[aria-live]')).to_contain_text('Обход завершён')
    else:
        raise AssertionError(f'Нет браузерного сценария для типа задачи {data["k"]}')
    button(page, 'Проверить').click()
    expect(page.locator('.feedback.ok')).to_have_text('Верно.')
    button(page, 'Дальше').click()


def check_lesson(page, path, title):
    lesson = yaml.safe_load(path.read_text())
    page.locator('.lesson-row').filter(has_text=title).click()
    expect(page.locator('.topbar .title strong')).to_have_text(title)
    screens = [*lesson['int'], *lesson['def'], *lesson['ex']]
    for step in screens:
        if isinstance(step, dict):
            if 'w' in step:
                exercise_widget(page, step)
            if 'ask' in step:
                button(page, 'Показать ответ').click()
                expect(page.locator('.predict .ans')).to_be_visible()
            if 'x' in step and 'w' not in step:
                for _ in lesson['pr'][step['x']]['sol'][1:]:
                    button(page, 'Следующий шаг').click()
                expect(page.locator('.example li').last).to_be_visible()
        expect(page.locator('.katex-error')).to_have_count(0)
        button(page, 'Далее').click()

    error_heading = page.get_by_role('heading', name='Типичные ошибки')
    for _ in range(15):
        if error_heading.count():
            break
        expect(page.locator('.problem')).to_be_visible()
        solve(page, page.evaluate('window.__inst'))
    expect(error_heading).to_be_visible()
    button(page, 'Далее').click()
    expect(page.get_by_role('heading', name='Итог')).to_be_visible()
    button(page, 'Завершить урок').click()
    expect(page.locator('h1')).to_have_text('Матбук')


def check_shared_lesson(context, page, url):
    context.grant_permissions(['clipboard-read', 'clipboard-write'])
    title = 'Графы, степени вершин и лемма о рукопожатиях'
    page.locator('.lesson-row').filter(has_text=title).click()
    button(page, 'Поделиться уроком').click()
    expect(page.locator('.lesson-share .qr svg')).to_be_visible()
    link = page.locator('.lesson-share .share-link').inner_text()
    assert link == url + '#lesson/gr.basic', link
    button(page, 'Скопировать ссылку').click()
    expect(page.locator('.lesson-share .share [role=status]')).to_have_text('Ссылка скопирована.')
    assert page.evaluate('navigator.clipboard.readText()') == link

    recipient = context.new_page()
    recipient.goto(link)
    expect(recipient.locator('.topbar .title strong')).to_have_text(title)
    button(recipient, 'К списку уроков').click()
    expect(recipient.locator('h1')).to_have_text('Матбук')
    expect(recipient).to_have_url(url)
    recipient.goto(url + '#lesson/gr.flow')
    expect(recipient.get_by_role('status')).to_have_text('Урок по этой ссылке пока недоступен.')
    recipient.close()
    button(page, 'К списку уроков').click()


def check_lesson_prompt(context, page, url):
    page.goto(url + '#lesson/gr.basic')
    expect(button(page, 'Скопировать промпт')).to_have_count(0)
    button(page, 'Поделиться уроком').click()
    button(page, 'Скопировать промпт').click()
    expect(page.locator('.lesson-prompt').get_by_role('status')).to_have_text('Промпт скопирован.')
    prompt = page.evaluate('navigator.clipboard.readText()')
    assert 'Графы, степени вершин и лемма о рукопожатиях' in prompt
    assert 'Каждое ребро имеет два конца.' in prompt
    assert 'Типичные ошибки' in prompt
    assert '@{' not in prompt

    button(page, 'Далее').click()
    button(page, 'Скопировать промпт').click()
    expect(page.locator('.lesson-prompt').get_by_role('status')).to_have_text('Промпт скопирован.')
    assert page.evaluate('navigator.clipboard.readText()') == prompt
    button(page, 'К списку уроков').click()

    fallback_page = context.new_page()
    fallback_page.add_init_script("Object.defineProperty(navigator, 'clipboard', {value: undefined});")
    fallback_page.goto(url + '#lesson/op.newton')
    button(fallback_page, 'Поделиться уроком').click()
    button(fallback_page, 'Скопировать промпт').click()
    field = fallback_page.get_by_role('textbox', name='Промпт для копирования')
    expect(field).to_be_visible()
    fallback = field.input_value()
    assert 'Метод Ньютона и квазиньютоновские методы' in fallback
    assert 'Графы, степени вершин' not in fallback
    fallback_page.close()


def check_theory_demo(page, reader, lesson_id):
    suffix = lesson_id.split('.', 1)[1]
    demo = reader.locator(f'[data-theory-demo="{suffix}"]')
    expect(demo).to_have_count(1)
    demo.scroll_into_view_if_needed()
    expected = {
        'sets': 'Всего разных: 6 + 5 − 3 = 8',
        'func': '3 → 9 → 13',
        'graph': '(1,5; 0)',
        'explog': 'Степень: aˣ = 8',
        'trig': 'cos θ ≈ 0,707',
        'ineq': '−4 > −10',
        'sum': '3 + 5 + 7 = 15',
        'cx': '(−1,225; 0,707)',
    }
    output = demo.locator('output')
    before = output.inner_text()
    state = page.evaluate("localStorage.getItem('mx')")
    if suffix == 'ineq':
        demo.locator('select').select_option(value='-2')
    else:
        slider = demo.get_by_role('slider').first
        expect(slider).to_be_visible()
        slider.press('ArrowRight')
    expect(output).to_contain_text(expected[suffix])
    assert output.inner_text() != before, lesson_id
    assert demo.evaluate('(el) => el.scrollWidth <= el.clientWidth'), lesson_id
    assert page.evaluate("localStorage.getItem('mx')") == state, lesson_id


def check_lesson_theory(page, url):
    cards = yaml.safe_load((ROOT / 'content/cards/pre.yml').read_text())
    theory = json.loads((ROOT / 'content/theory/pre.json').read_text())
    has_demos = any('demo' in section for lesson in theory.values() for section in lesson['sections'])
    viewport = page.viewport_size
    if has_demos:
        page.set_viewport_size({'width': 320, 'height': 690})
    for lesson_id, card in cards.items():
        page.locator('.lesson-row').filter(has_text=card['t']).click()
        expect(button(page, 'Скопировать промпт')).to_have_count(0)
        button(page, 'Теория').click()
        reader = page.get_by_role('dialog', name=card['t'])
        expect(reader).to_be_visible()
        expect(reader.locator('.katex-error')).to_have_count(0)
        assert reader.locator('.katex').count(), lesson_id
        if has_demos:
            check_theory_demo(page, reader, lesson_id)
        reader.get_by_text('Содержание', exact=True).click()
        button(reader, 'Проверь себя').click()
        answer = reader.locator('.theory-question details p')
        expect(answer).to_be_hidden()
        reader.get_by_text('Сверить ответ', exact=True).click()
        expect(answer).to_be_visible()
        button(reader, 'Вернуться к уроку').click()
        expect(reader).to_have_count(0)
        button(page, 'Далее').click()
        progress = page.get_by_role('progressbar').get_attribute('aria-valuenow')
        button(page, 'Теория').click()
        expect(reader).to_be_visible()
        page.keyboard.press('Escape')
        expect(reader).to_have_count(0)
        expect(page.get_by_role('progressbar')).to_have_attribute('aria-valuenow', progress)
        button(page, 'К списку уроков').click()

    if has_demos:
        page.set_viewport_size(viewport)
    page.goto(url + '#lesson/gr.basic')
    expect(page.locator('.topbar')).to_be_visible()
    expect(button(page, 'Теория')).to_have_count(0)
    expect(page.locator('[data-theory-demo]')).to_have_count(0)
    button(page, 'К списку уроков').click()


def check_section_cheatsheets(page):
    sheets = json.loads((ROOT / 'content/cheatsheets/sections.json').read_text())
    card_sections = {path.stem for path in (ROOT / 'content/cards').glob('*.yml') if path.stem != 'samples'}
    assert set(sheets) == card_sections
    expect(page.locator('.section > .section-cheatsheet')).to_have_count(len(card_sections))
    before = page.evaluate('JSON.stringify(Object.entries(localStorage))')
    for section, blocks in sheets.items():
        sheet = page.locator(f'.section-cheatsheet[data-section="{section}"]')
        expect(page.locator(f'.lessons + .section-cheatsheet[data-section="{section}"]')).to_have_count(1)
        toggle = sheet.locator('summary')
        expect(toggle).to_be_visible()
        assert sheet.evaluate('(element) => element.open') is False
        toggle.press('Enter')
        body = sheet.locator('.section-cheatsheet-body')
        expect(body).to_be_visible()
        expect(body.get_by_role('heading', level=3)).to_have_count(len(blocks))
        for title, _ in blocks:
            expect(body.get_by_role('heading', name=title, exact=True)).to_be_visible()
        expect(body.locator('.katex-error')).to_have_count(0)
        assert not body.evaluate(
            '(element) => element.scrollWidth > element.clientWidth',
        ), section
        toggle.press('Enter')
        expect(body).to_be_hidden()
        expect(toggle).to_be_focused()
        print(f'{section}: шпаргалка OK', flush=True)
    assert page.evaluate('JSON.stringify(Object.entries(localStorage))') == before


def check_widget_updates(page):
    updated = {
        'cm.lagr', 'cm.line', 'la.map', 'la.vec', 'op.gd', 'op.lagr', 'op.ls',
        'pr.bayes', 'pr.classic', 'pr.mvn', 'sr.four', 'sr.pow', 'st.bayes', 'st.boot', 'st.descr', 'st.test',
    }
    for lesson_id in sorted(updated):
        section = lesson_id.split('.')[0]
        cards = yaml.safe_load((ROOT / f'content/cards/{section}.yml').read_text())
        lesson = yaml.safe_load((ROOT / f'content/lessons/{section}/{lesson_id}.yml').read_text())
        page.locator('.lesson-row').filter(has_text=cards[lesson_id]['t']).click()
        for screen in lesson['int']:
            if isinstance(screen, dict) and 'w' in screen:
                exercise_widget(page, screen)
                if screen.get('curve'):
                    button(page.locator('.widget'), 'Обратно').click()
                if screen.get('mode') == 'boot':
                    button(page.locator('.widget'), '+1000').click()
                if screen.get('exp') == 'cards':
                    button(page.locator('.widget'), '+10').click()
            button(page, 'Далее').click()
        button(page, 'К списку уроков').click()
        print(f'{lesson_id}: виджеты OK', flush=True)


def run(url):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('MATHBOOK_CHROMIUM'))
        context = browser.new_context(**pw.devices['Pixel 7'])
        context.add_init_script('Math.random = () => 0.53;')
        page = context.new_page()
        page_errors = []
        page.on('pageerror', lambda error: page_errors.append(str(error)))
        page.goto(url, wait_until='domcontentloaded')
        check_section_cheatsheets(page)
        check_shared_lesson(context, page, url)
        check_lesson_prompt(context, page, url)
        check_lesson_theory(page, url)
        check_widget_updates(page)
        assert not page_errors, page_errors
        total = 0
        for section in SECTIONS:
            cards = yaml.safe_load((ROOT / f'content/cards/{section}.yml').read_text())
            for lesson_id, card in cards.items():
                if section == 'op' and lesson_id not in OPTIMIZATION_LESSONS:
                    continue
                path = ROOT / f'content/lessons/{section}/{lesson_id}.yml'
                check_lesson(page, path, card['t'])
                assert not page_errors, (lesson_id, page_errors)
                total += 1
                print(f'{lesson_id}: OK', flush=True)
        print(f'Проверено уроков: {total}', flush=True)


def main():
    if url := os.environ.get('MATHBOOK_TEST_URL'):
        run(url)
        return
    with socket.socket() as reservation:
        reservation.bind(('127.0.0.1', 0))
        port = reservation.getsockname()[1]
    url = f'http://127.0.0.1:{port}/'
    vite = ROOT / 'node_modules/vite/bin/vite.js'
    server = subprocess.Popen(
        ['node', str(vite), '--host', '127.0.0.1', '--port', str(port), '--strictPort'],
        cwd=ROOT,
    )
    try:
        for _ in range(60):
            if server.poll() is not None:
                raise RuntimeError(f'Vite exited with code {server.returncode}')
            try:
                with urlopen(url, timeout=1):
                    break
            except OSError:
                time.sleep(0.5)
        else:
            raise TimeoutError('Vite did not start')
        run(url)
    finally:
        server.terminate()
        server.wait(timeout=10)


if __name__ == '__main__':
    main()

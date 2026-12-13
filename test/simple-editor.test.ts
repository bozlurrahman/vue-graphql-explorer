// @vitest-environment happy-dom
// Autocomplete in the simple editor: picking a suggestion with the mouse and with the keyboard.
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { tokenize, useSimpleEditor } from '../src/composables/useSimpleEditor';

let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = '';
});

async function mountEditor(value: string, caret: number) {
  const Host = defineComponent({
    setup() {
      const el = ref<HTMLElement | null>(null);
      useSimpleEditor(el, {
        mode: 'graphql',
        initialValue: value,
        onComplete: () => [{ label: 'title' }, { label: 'id' }],
      });
      return () => h('div', { ref: el });
    },
  });
  const target = document.createElement('div');
  document.body.appendChild(target);
  app = createApp(Host);
  app.mount(target);
  await nextTick();
  const textarea = target.querySelector('textarea')!;
  textarea.focus();
  textarea.selectionStart = textarea.selectionEnd = caret;
  return textarea;
}

async function openCompletion(textarea: HTMLTextAreaElement) {
  textarea.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', ctrlKey: true, bubbles: true }));
  await new Promise(resolve => setTimeout(resolve, 0));
  return [...document.querySelectorAll<HTMLElement>('.se-ac-item')];
}

describe('simple editor autocomplete', () => {
  it('a click on a hovered suggestion replaces the word', async () => {
    const textarea = await mountEditor('{ titel }', 7);
    const rows = await openCompletion(textarea);
    expect(rows.map(r => r.textContent)).toEqual(['title', 'id']);

    // Hover first, as a real pointer does.
    const label = rows[1].querySelector('.se-ac-label')!;
    label.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    // The row under the pointer must survive the hover; when it was replaced, the browser fired mouseover again
    // (a rebuild loop) and the mousedown landed on the list box.
    expect(document.querySelectorAll('.se-ac-item')[1]).toBe(rows[1]);
    expect(rows[1].classList.contains('se-ac-selected')).toBe(true);
    label.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));

    expect(textarea.value).toBe('{ id }');
    expect(document.querySelector<HTMLElement>('.se-autocomplete')!.style.display).toBe('none');
  });

  it('replaces the whole word when the caret is inside it', async () => {
    const textarea = await mountEditor('{ titel }', 5); // caret in "tit|el"
    const rows = await openCompletion(textarea);
    rows[0].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(textarea.value).toBe('{ title }');
  });

  it('ArrowDown and Enter pick the second suggestion', async () => {
    const textarea = await mountEditor('{ titel }', 7);
    await openCompletion(textarea);
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.querySelectorAll('.se-ac-item')[1].classList.contains('se-ac-selected')).toBe(true);
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(textarea.value).toBe('{ id }');
  });
});

describe('syntax highlighting', () => {
  const spans = (html: string, cls: string) =>
    [...html.matchAll(new RegExp(`<span class="se-${cls}">([^<]*)</span>`, 'g'))].map(m => m[1]);

  it('JSON: digits and keywords inside strings stay string text', () => {
    const html = tokenize(
      '{\n  "id": "637c535108fd541b23e8613b",\n  "note": "true or null",\n  "n": -1.5e3\n}',
      'graphql-results',
    );
    expect(spans(html, 'key')).toEqual(['"id"', '"note"', '"n"']);
    expect(spans(html, 'string')).toEqual(['"637c535108fd541b23e8613b"', '"true or null"']);
    expect(spans(html, 'number')).toEqual(['-1.5e3']);
    expect(spans(html, 'keyword')).toEqual([]);
  });

  it('JSON: escaped quotes, HTML and keywords', () => {
    const html = tokenize('{"a": "say \\"hi\\" <b>", "b": [true, false, null, 2]}', 'json');
    expect(spans(html, 'string')).toEqual(['"say \\"hi\\" &lt;b&gt;"']);
    expect(spans(html, 'keyword')).toEqual(['true', 'false', 'null']);
    expect(spans(html, 'number')).toEqual(['2']);
    expect(html).not.toContain('<b>');
  });

  it('results: comment lines keep their numbers as comment text', () => {
    const html = tokenize('// Payload 2 at 12:00\n{"n": 3}', 'graphql-results');
    expect(spans(html, 'comment')).toEqual(['// Payload 2 at 12:00']);
    expect(spans(html, 'number')).toEqual(['3']);
  });

  it('GraphQL: strings and comments are not split up', () => {
    const html = tokenize(
      '# Query 1 on User\nquery Q($id: ID = "a1 on Type") @live {\n  user(id: 42) { name }\n}',
      'graphql',
    );
    expect(spans(html, 'comment')).toEqual(['# Query 1 on User']);
    expect(spans(html, 'string')).toEqual(['"a1 on Type"']);
    expect(spans(html, 'number')).toEqual(['42']);
    expect(spans(html, 'keyword')).toEqual(['query']);
    expect(spans(html, 'type')).toEqual(['Q', 'ID']);
    expect(spans(html, 'variable')).toEqual(['$id']);
    expect(spans(html, 'directive')).toEqual(['@live']);
    expect(spans(html, 'arg')).toEqual(['id']);
  });
});

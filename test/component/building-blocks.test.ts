// @vitest-environment happy-dom
// Building blocks exported from vue-graphql-explorer/plugin (EXP-16). Runs on Vue 3 and Vue 2.7.
import { afterEach, describe, expect, it } from 'vitest';
import { flushPromises, mountExplorer, vueMajor } from '#mount';
import TreeHost from './fixtures/TreeHost.vue';
import DialogHost from './fixtures/DialogHost.vue';

let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  unmount = undefined;
});

async function mount(component: unknown) {
  const mounted = mountExplorer(component, {});
  unmount = mounted.unmount;
  await flushPromises();
  return mounted.wrapper;
}

const key = (el: Element, k: string) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

describe(`ExplorerTree on Vue ${vueMajor}`, () => {
  it('opens groups, selects items and supports the keyboard', async () => {
    const wrapper = await mount(TreeHost);
    const labels = () =>
      Array.from(wrapper.element.querySelectorAll('[role="treeitem"]')).map(r =>
        [r.querySelector('.graphiql-tree-label'), r.querySelector('.graphiql-tree-hint')]
          .map(el => el?.textContent ?? '')
          .join('|'),
      );
    const row = (id: string) => wrapper.element.querySelector(`[data-id="${id}"]`) as HTMLElement;

    expect(wrapper.find('[role="tree"]').attributes('aria-label')).toBe('Collections');
    expect(labels()).toEqual(['Books|', 'Empty|']);
    expect(row('c1').getAttribute('aria-expanded')).toBe('false');
    expect(row('c1').getAttribute('tabindex')).toBe('0');

    row('c1').click();
    await flushPromises();
    expect(row('c1').getAttribute('aria-expanded')).toBe('true');
    expect(labels()).toEqual(['Books|', 'Admin|', 'List books|query', 'Empty|']);
    expect(row('r1').getAttribute('aria-level')).toBe('2');

    row('r1').click();
    await flushPromises();
    expect(wrapper.find('.test-selected').text()).toBe('r1');
    expect(row('r1').getAttribute('aria-selected')).toBe('true');

    // Action buttons do not select the row.
    (row('f1').querySelector('.test-action') as HTMLElement).click();
    await flushPromises();
    expect(wrapper.find('.test-selected').text()).toBe('r1');

    // Keyboard: Right opens Admin, Down moves to its child, Enter selects it, Left on a leaf goes to the parent.
    row('f1').focus();
    key(row('f1'), 'ArrowRight');
    await flushPromises();
    expect(row('f1').getAttribute('aria-expanded')).toBe('true');
    key(row('f1'), 'ArrowDown');
    await flushPromises();
    expect(document.activeElement).toBe(row('r2'));
    key(row('r2'), 'Enter');
    await flushPromises();
    expect(wrapper.find('.test-selected').text()).toBe('r2');
    key(row('r2'), 'ArrowLeft');
    await flushPromises();
    expect(document.activeElement).toBe(row('f1'));
    key(row('f1'), 'ArrowLeft');
    await flushPromises();
    expect(row('f1').getAttribute('aria-expanded')).toBe('false');
  });
});

describe(`ExplorerDialog on Vue ${vueMajor}`, () => {
  it('opens in <body>, focuses the first button and closes on Escape or an action', async () => {
    const wrapper = await mount(DialogHost);
    const dialog = () =>
      document.body.querySelector('.graphiql-dialog[aria-label="Delete request"]') as HTMLElement | null;
    expect(dialog()).toBeNull();

    (wrapper.find('.test-open-dialog').element as HTMLElement).focus(); // a click focuses the button in a browser
    await wrapper.find('.test-open-dialog').trigger('click');
    await flushPromises();
    expect(dialog()).not.toBeNull();
    expect(dialog()!.parentElement!.parentElement!.parentElement).toBe(document.body); // portalled
    expect(dialog()!.querySelector('h2')!.textContent).toBe('Delete request');
    expect(dialog()!.querySelector('.test-dialog-body')!.textContent).toContain('List books');
    expect(document.activeElement).toBe(dialog()!.querySelector('.test-confirm'));

    key(dialog()!, 'Escape');
    await flushPromises();
    expect(dialog()).toBeNull();
    expect(wrapper.find('.test-closed').text()).toBe('1');
    expect(document.activeElement).toBe(wrapper.find('.test-open-dialog').element); // focus returns

    await wrapper.find('.test-open-dialog').trigger('click');
    await flushPromises();
    (dialog()!.querySelector('.test-confirm') as HTMLElement).click();
    await flushPromises();
    expect(dialog()).toBeNull();
    expect(wrapper.find('.test-closed').text()).toBe('2');
  });
});

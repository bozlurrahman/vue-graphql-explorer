// @vitest-environment happy-dom
// Plugin API contract (EXP-16). Runs on Vue 3 (`npm test`) and Vue 2.7 (`npm run test:vue2`).
import { buildSchema, introspectionFromSchema } from 'graphql';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mountExplorer, vueMajor } from '#mount';
import { GraphqlExplorer } from '../../src/index';
import type { FetcherOpts, FetcherParams } from '../../src/index';
import { defineExplorerPlugin, type ExplorerPluginApi } from '../../src/plugin';
import TabsPanel from './fixtures/TabsPanel.vue';
import ThrowingPanel from './fixtures/ThrowingPanel.vue';
import HeaderItem from './fixtures/HeaderItem.vue';

const schema = buildSchema(`
  type Tag { label: String }
  type Query { tags(first: Int): [Tag!]! }
`);

function mockFetcher() {
  return vi.fn(async (params: FetcherParams, _opts?: FetcherOpts) => {
    if (params.operationName === 'IntrospectionQuery') return { data: introspectionFromSchema(schema) };
    return { data: { tags: [{ label: 'hadith' }] } };
  });
}

const runs = (fetcher: ReturnType<typeof mockFetcher>) =>
  fetcher.mock.calls.filter(([p]) => p.operationName !== 'IntrospectionQuery');

async function settle() {
  for (let i = 0; i < 5; i++) await flushPromises();
}

let unmount: (() => void) | undefined;

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  unmount?.();
  unmount = undefined;
  vi.restoreAllMocks();
});

async function mountWith(props: Record<string, unknown>) {
  const mounted = mountExplorer(GraphqlExplorer, { url: '/graphql', fetcher: mockFetcher(), ...props });
  unmount = mounted.unmount;
  await settle();
  return mounted;
}

/** A plugin whose setup hands its api to the test. */
function capture(extra: Partial<Parameters<typeof defineExplorerPlugin>[0]> = {}) {
  const box: { api: ExplorerPluginApi | null } = { api: null };
  const plugin = defineExplorerPlugin({
    id: 'test',
    title: 'Test plugin',
    icon: '<svg viewBox="0 0 1 1"></svg>',
    apiVersion: 1,
    setup(api) {
      box.api = api;
    },
    ...extra,
  });
  return { plugin, box };
}

const responseText = (wrapper: { find(s: string): { element: HTMLElement } }) =>
  (wrapper.find('.graphiql-response textarea').element as unknown as HTMLTextAreaElement).value;

describe(`plugin API on Vue ${vueMajor}`, () => {
  it('adds the panel after the built-in ones and passes the api prop', async () => {
    const { plugin } = capture({ panel: TabsPanel });
    const { wrapper } = await mountWith({ plugins: [plugin], defaultQuery: 'query First { tags { label } }' });

    const labels = Array.from(wrapper.element.querySelectorAll('.graphiql-sidebar-section:first-child button')).map(b =>
      b.getAttribute('aria-label'),
    );
    expect(labels).toEqual(['Documentation', 'History', 'Explorer', 'Test plugin']);

    await wrapper.find('button[aria-label="Test plugin"]').trigger('click');
    await settle();
    expect(wrapper.find('.test-plugin-id').text()).toBe('test');
    expect(wrapper.find('.test-tab-count').text()).toBe('1');
    expect(wrapper.find('.test-active-title').text()).toBe('First');

    // Reactive: opening a tab from the panel updates the panel.
    await wrapper.find('.test-open').trigger('click');
    await settle();
    expect(wrapper.find('.test-tab-count').text()).toBe('2');
    expect(wrapper.find('.test-active-title').text()).toBe('Saved');

    // focusExisting: the same meta focuses the tab instead of opening a third one.
    await wrapper.find('.test-open').trigger('click');
    await settle();
    expect(wrapper.find('.test-tab-count').text()).toBe('2');
  });

  it('opens, updates and focuses tabs, with meta stored and badges not', async () => {
    const { plugin, box } = capture();
    const { wrapper } = await mountWith({ plugins: [plugin], defaultQuery: 'query First { tags { label } }' });
    const api = box.api!;
    const firstId = api.tabs.list[0]!.id;

    const id = api.tabs.open(
      { query: 'query Two { tags { label } }', variables: '{"first": 2}' },
      { meta: { requestId: 'r2' } },
    );
    await settle();
    expect(api.tabs.active?.id).toBe(id);
    expect(api.tabs.active?.meta).toEqual({ requestId: 'r2' });
    expect(api.tabs.active?.variables).toBe('{"first": 2}');
    const query = wrapper.find('.graphiql-query-editor textarea').element as unknown as HTMLTextAreaElement;
    expect(query.value).toBe('query Two { tags { label } }');

    // Snapshot objects are frozen copies.
    expect(Object.isFrozen(api.tabs.active)).toBe(true);

    api.tabs.update(id, { query: 'query Three { tags { label } }', meta: { requestId: 'r3' } });
    api.tabs.setBadge(id, '•');
    await settle();
    expect(query.value).toBe('query Three { tags { label } }');
    expect(api.tabs.active?.title).toBe('Three');
    expect(api.tabs.active?.badge).toBe('•');
    expect(wrapper.find('.graphiql-tab-active .graphiql-tab-badge').text()).toBe('•');

    const stored = JSON.parse(localStorage.getItem('graphiql:tabState')!) as string; // storage JSON-encodes the text
    expect(stored).toContain('"requestId":"r3"');
    expect(stored).not.toContain('badges');

    // Updating another tab leaves the editors alone.
    api.tabs.update(firstId, { query: 'query FirstChanged { tags { label } }' });
    await settle();
    expect(query.value).toBe('query Three { tags { label } }');

    const changes = vi.fn();
    const stop = api.tabs.onChange(changes);
    api.tabs.focus(firstId);
    await settle();
    expect(query.value).toBe('query FirstChanged { tags { label } }');
    expect(changes).toHaveBeenCalled();
    expect(changes.mock.calls.at(-1)![0].find((t: { active: boolean }) => t.active).id).toBe(firstId);
    stop();

    api.tabs.setBadge(id, null);
    api.tabs.update(id, { meta: null });
    await settle();
    const tab = api.tabs.list.find(t => t.id === id)!;
    expect(tab.badge).toBeNull();
    expect(tab.meta).toBeNull();
  });

  it('runs request hooks in order, without host headers, and keeps history raw', async () => {
    const fetcher = mockFetcher();
    const seen: unknown[] = [];
    const after = vi.fn();
    const first = capture({
      id: 'env',
      setup(api) {
        api.requests.onBeforeRequest(request => {
          seen.push(request.headers);
          return {
            ...request,
            variables: { first: Number(String(request.variables?.first).replace('{{n}}', '3')) },
            headers: { ...request.headers, 'X-Env': 'dev' },
          };
        });
        api.requests.onAfterResponse(after);
      },
    }).plugin;
    const second = capture({
      id: 'second',
      setup(api) {
        api.requests.onBeforeRequest(request => {
          seen.push(request.variables);
        });
      },
    }).plugin;
    const { wrapper } = await mountWith({
      plugins: [first, second],
      fetcher,
      headers: { Authorization: 'Bearer host' },
      defaultQuery: 'query Tags($first: Int) { tags(first: $first) { label } }',
    });
    const variables = wrapper.find('.graphiql-editor-tool textarea').element as unknown as HTMLTextAreaElement;
    variables.value = '{"first": "{{n}}"}';
    variables.dispatchEvent(new Event('input'));
    await settle();

    await wrapper.find('.execute-btn').trigger('click');
    await settle();

    expect(seen[0]).toBeUndefined(); // no header editor headers, and never the host's
    expect(seen[1]).toEqual({ first: 3 }); // the second hook sees the first hook's result
    const [params, opts] = runs(fetcher)[0]!;
    expect(params.variables).toEqual({ first: 3 });
    expect(opts?.headers).toMatchObject({ 'X-Env': 'dev' });
    expect(after).toHaveBeenCalledTimes(1);
    expect(after.mock.calls[0]![0]).toMatchObject({
      operationName: 'Tags',
      variables: { first: 3 },
      result: { data: { tags: [{ label: 'hadith' }] } },
      stream: false,
    });
    expect(after.mock.calls[0]![0]).not.toHaveProperty('headers');

    // History stores the editor text with the placeholder.
    expect(localStorage.getItem('graphiql:queries')).toContain('{{n}}');
  });

  it('stops the request when a hook throws and shows its message', async () => {
    const fetcher = mockFetcher();
    const { plugin } = capture({
      setup(api) {
        api.requests.onBeforeRequest(() => {
          throw new Error('Unknown environment variable {{token}}');
        });
      },
    });
    const { wrapper } = await mountWith({ plugins: [plugin], fetcher, defaultQuery: '{ tags { label } }' });
    await wrapper.find('.execute-btn').trigger('click');
    await settle();
    expect(runs(fetcher)).toHaveLength(0);
    expect(responseText(wrapper)).toBe('Unknown environment variable {{token}}');
  });

  it('namespaces storage and gives host data', async () => {
    const { plugin, box } = capture();
    await mountWith({ plugins: [plugin], storageKey: 'app', headers: async () => ({ Authorization: 'Bearer h' }) });
    const api = box.api!;
    expect(api.storage.set('env', { active: 'dev' })).toBe(true);
    expect(localStorage.getItem('app:plugin:test:env')).toBe('{"active":"dev"}');
    expect(api.storage.get('env')).toEqual({ active: 'dev' });
    api.storage.remove('env');
    expect(api.storage.get('env')).toBeNull();
    expect(localStorage.getItem('app:plugin:test:env')).toBeNull();

    expect(await api.host.getHeaders()).toEqual({ Authorization: 'Bearer h' });
    expect(api.host.url).toBe('/graphql');
    expect(api.host.endpoint).toBe('/graphql');
    expect(api.host.schema?.getQueryType()?.name).toBe('Query');
    // Host headers never end up in storage.
    expect(Object.values({ ...localStorage }).join('\n')).not.toContain('Bearer h');
  });

  it('skips unknown API versions and duplicate ids with a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { wrapper } = await mountWith({
      plugins: [
        { id: 'future', title: 'Future', apiVersion: 2, panel: TabsPanel },
        { id: 'history', title: 'Mine', apiVersion: 1, panel: TabsPanel },
        { id: 'a', title: 'A', apiVersion: 1, panel: TabsPanel },
        { id: 'a', title: 'A again', apiVersion: 1, panel: TabsPanel },
      ],
    });
    expect(wrapper.find('button[aria-label="Future"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="Mine"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="A"]').exists()).toBe(true);
    expect(wrapper.find('button[aria-label="A again"]').exists()).toBe(false);
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it('isolates a plugin whose setup throws or whose panel fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetcher = mockFetcher();
    const broken = defineExplorerPlugin({
      id: 'broken',
      title: 'Broken',
      apiVersion: 1,
      panel: TabsPanel,
      setup(api) {
        api.requests.onBeforeRequest(() => {
          throw new Error('should have been removed');
        });
        throw new Error('no config');
      },
    });
    const throwing = defineExplorerPlugin({ id: 'throwing', title: 'Throwing', apiVersion: 1, panel: ThrowingPanel });
    const { wrapper } = await mountWith({ plugins: [broken, throwing], fetcher, defaultQuery: '{ tags { label } }' });

    await wrapper.find('button[aria-label="Broken"]').trigger('click');
    await settle();
    expect(wrapper.find('.graphiql-plugin-error').text()).toBe('Plugin "Broken" failed to start: no config');

    await wrapper.find('button[aria-label="Throwing"]').trigger('click');
    await settle();
    expect(wrapper.find('.graphiql-plugin-error').text()).toContain('panel exploded');

    // The explorer still works, and the failed plugin's hook is gone.
    await wrapper.find('.execute-btn').trigger('click');
    await settle();
    expect(runs(fetcher)).toHaveLength(1);
  });

  it('adds header items, commands and notices', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const save = vi.fn();
    const { plugin, box } = capture({
      setup(api) {
        box.api = api;
        api.ui.addHeaderItem(HeaderItem);
        api.ui.addCommand({ id: 'save', title: 'Save request', keys: 'Ctrl+S', run: save });
        api.ui.addCommand({ id: 'run', title: 'Taken', keys: 'Ctrl+Enter', run: () => {} });
        api.ui.addCommand({ id: 'plain', title: 'Plain key', keys: 'S', run: () => {} });
      },
    });
    const { wrapper } = await mountWith({ plugins: [plugin] });
    expect(wrapper.find('.graphiql-session-header .test-header-item').text()).toBe('test');
    expect(warn).toHaveBeenCalledTimes(2);

    const query = wrapper.find('.graphiql-query-editor textarea').element;
    const event = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true });
    query.dispatchEvent(event);
    expect(save).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);

    await wrapper.find('button[aria-label="Open keyboard shortcuts"]').trigger('click');
    await settle();
    const dialog = document.body.querySelector('.graphiql-dialog[aria-label="Keyboard shortcuts"]')!;
    expect(dialog.textContent).toContain('Ctrl + S');
    expect(dialog.textContent).toContain('Save request');
    expect(dialog.textContent).not.toContain('Taken');
    (dialog.querySelector('.graphiql-dialog-actions button') as HTMLButtonElement).click();

    box.api!.ui.notify('Saved', 'info');
    box.api!.ui.notify('Conflict', 'error');
    await settle();
    const notices = wrapper.element.querySelectorAll('.graphiql-notice');
    expect(Array.from(notices).map(n => n.textContent?.trim())).toEqual(['Saved', 'Conflict']);
    expect(notices[1]!.getAttribute('role')).toBe('alert');

    box.api!.ui.openPanel();
    await settle();
    expect(wrapper.find('button[aria-label="Test plugin"]').exists()).toBe(false); // no panel, no button
  });

  it('adds toolbar buttons after the Execute button, shown while visible() is true', async () => {
    const run = vi.fn();
    const { plugin, box } = capture({
      panel: TabsPanel,
      setup(api) {
        box.api = api;
        api.ui.addToolbarItem({
          id: 'save',
          title: 'Save request',
          icon: '<svg viewBox="0 0 1 1"></svg>',
          run,
          visible: () => api.ui.visiblePanel === 'test',
        });
      },
    });
    const { wrapper } = await mountWith({ plugins: [plugin] });
    const button = () => wrapper.find('.graphiql-toolbar button[aria-label="Save request"]');
    expect(box.api!.ui.visiblePanel).toBeNull();
    expect(button().exists()).toBe(false);

    box.api!.ui.openPanel();
    await settle();
    expect(box.api!.ui.visiblePanel).toBe('test');
    expect(button().exists()).toBe(true);
    // Right after the Execute button.
    const toolbar = wrapper.find('.graphiql-toolbar').element;
    const order = Array.from(toolbar.querySelectorAll('button')).map(b => b.getAttribute('aria-label') ?? b.className);
    expect(order.indexOf('Save request')).toBe(order.findIndex(x => /execute-btn/.test(x)) + 1);
    await button().trigger('click');
    expect(run).toHaveBeenCalledTimes(1);

    box.api!.ui.openPanel(null);
    await settle();
    expect(button().exists()).toBe(false);
  });

  it('history loads an entry into the active tab through the API', async () => {
    const { wrapper } = await mountWith({ defaultQuery: 'query Tags { tags { label } }' });
    await wrapper.find('.execute-btn').trigger('click');
    await settle();

    const query = wrapper.find('.graphiql-query-editor textarea').element as unknown as HTMLTextAreaElement;
    query.value = 'query Other { tags { label } }';
    query.dispatchEvent(new Event('input'));
    await settle();
    expect(wrapper.find('.graphiql-tab-active').text()).toContain('Other');

    await wrapper.find('button[aria-label="History"]').trigger('click');
    await settle();
    await wrapper.find('.graphiql-history-item-label').trigger('click');
    await settle();
    expect(query.value).toBe('query Tags { tags { label } }');
    // Tab state follows (the old code set only the editor text, so the title kept "Other").
    expect(wrapper.find('.graphiql-tab-active').text()).toContain('Tags');
  });

  it('calls the dispose function on unmount', async () => {
    const dispose = vi.fn();
    const { plugin } = capture({ setup: () => dispose });
    const mounted = await mountWith({ plugins: [plugin] });
    expect(dispose).not.toHaveBeenCalled();
    mounted.unmount();
    unmount = undefined;
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});

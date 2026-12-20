// @vitest-environment happy-dom
// REST tabs (EXP-18). Runs on Vue 3 (`npm test`) and Vue 2.7 (`npm run test:vue2`).
import { buildSchema, introspectionFromSchema } from 'graphql';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mountExplorer, vueMajor } from '#mount';
import { GraphqlExplorer } from '../../src/index';
import type { FetcherParams } from '../../src/index';
import { defineExplorerPlugin, type ExplorerPluginApi, type ExplorerResponse } from '../../src/plugin';
import type { DomWrapper } from './types';

const schema = buildSchema('type Query { ok: Boolean }');

function mockFetcher() {
  return vi.fn(async (params: FetcherParams) => {
    if (params.operationName === 'IntrospectionQuery') return { data: introspectionFromSchema(schema) };
    return { data: { ok: true } };
  });
}

async function settle() {
  for (let i = 0; i < 6; i++) await flushPromises();
}

let unmount: (() => void) | undefined;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  localStorage.clear();
  fetchMock = vi.fn(
    async () =>
      new Response('{"id":7,"name":"Ada"}', {
        status: 201,
        statusText: 'Created',
        headers: { 'content-type': 'application/json', 'x-request-id': 'r-1' },
      }),
  );
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  unmount?.();
  unmount = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function mountWith(props: Record<string, unknown>) {
  const mounted = mountExplorer(GraphqlExplorer, { url: '/graphql', fetcher: mockFetcher(), ...props });
  unmount = mounted.unmount;
  await settle();
  return mounted.wrapper;
}

function capture(extra: Record<string, unknown> = {}) {
  const box: { api: ExplorerPluginApi | null } = { api: null };
  const plugin = defineExplorerPlugin({
    id: 'test',
    title: 'Test plugin',
    apiVersion: 1,
    setup(api) {
      box.api = api;
    },
    ...extra,
  });
  return { plugin, box };
}

const el = <T extends HTMLElement>(wrapper: DomWrapper, selector: string) => wrapper.find(selector).element as T;

async function input(wrapper: DomWrapper, selector: string, value: string, event = 'input') {
  const target = el<HTMLInputElement>(wrapper, selector);
  target.value = value;
  target.dispatchEvent(new Event(event));
  await settle();
}

async function openRestTab(wrapper: DomWrapper) {
  await wrapper.find('button[aria-label="Add tab"]').trigger('click');
  await settle();
  const items = Array.from(wrapper.element.ownerDocument.querySelectorAll<HTMLElement>('.graphiql-tab-add-option'));
  items.find(item => item.textContent?.includes('REST'))!.click();
  await settle();
}

const responseText = (wrapper: DomWrapper) => el<HTMLTextAreaElement>(wrapper, '.graphiql-response textarea').value;

describe(`REST tabs on Vue ${vueMajor}`, () => {
  it('stays GraphQL-only without the rest prop: the add button adds a GraphQL tab', async () => {
    const wrapper = await mountWith({});
    await wrapper.find('button[aria-label="Add tab"]').trigger('click');
    await settle();
    expect(wrapper.find('.graphiql-tab-add-menu').exists()).toBe(false);
    expect(wrapper.element.querySelectorAll('.graphiql-tab').length).toBe(2);
    expect(wrapper.find('.graphiql-url-bar').exists()).toBe(false);
  });

  it('opens a REST tab with a URL bar, a body type select and the variables tab disabled', async () => {
    const wrapper = await mountWith({ rest: true });
    await openRestTab(wrapper);
    expect(wrapper.find('.graphiql-url-bar').exists()).toBe(true);
    expect(el<HTMLSelectElement>(wrapper, '.graphiql-url-method').value).toBe('GET');
    expect(el<HTMLSelectElement>(wrapper, '.graphiql-body-type').value).toBe('none');
    expect(wrapper.find('.graphiql-tab-active').text()).toContain('REST');
    const variables = Array.from(
      wrapper.element.querySelectorAll<HTMLButtonElement>('.graphiql-editor-tools button'),
    ).find(b => b.textContent?.trim() === 'Variables')!;
    expect(variables.disabled).toBe(true);

    await wrapper.find('button[aria-label="Explorer"]').trigger('click');
    await settle();
    expect(wrapper.find('.graphiql-plugin').text()).toContain('The query builder works on GraphQL tabs.');
  });

  it('sends a JSON body with fetch and shows status, body and response headers', async () => {
    const wrapper = await mountWith({ rest: true, headers: { Authorization: 'Bearer host' } });
    await openRestTab(wrapper);
    await input(wrapper, '.graphiql-url-method', 'POST', 'change');
    await input(wrapper, '.graphiql-url-input', '/api/users');
    await input(wrapper, '.graphiql-body-type', 'json', 'change');
    await input(wrapper, '.graphiql-query-editor textarea', '{"name":"Ada"}');
    await input(
      wrapper,
      '.graphiql-editor-tool .se-wrapper:not(.hidden) textarea',
      '{"X-Trace":"1","Authorization":"Bearer typed"}',
    );

    await wrapper.find('.execute-btn').trigger('click');
    await settle();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe('/api/users');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"name":"Ada"}');
    // Same origin as the `url` prop: host headers first, editor headers on top.
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer typed',
      'X-Trace': '1',
      'Content-Type': 'application/json',
    });

    expect(responseText(wrapper)).toBe('{\n  "id": 7,\n  "name": "Ada"\n}');
    expect(wrapper.find('.graphiql-response-status').text()).toBe('201 Created');
    await wrapper.find('.graphiql-response-headers-toggle').trigger('click');
    await settle();
    expect(wrapper.find('.graphiql-response-headers').text()).toContain('x-request-id');
    expect(wrapper.find('.graphiql-tab-active').text()).toContain('POST /api/users');
  });

  it('sends no host headers to another origin', async () => {
    const wrapper = await mountWith({ rest: true, headers: { Authorization: 'Bearer host' } });
    await openRestTab(wrapper);
    await input(wrapper, '.graphiql-url-input', 'https://other.example.com/items');
    await wrapper.find('.execute-btn').trigger('click');
    await settle();
    const [, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(init.headers).toEqual({});
    expect(init.body).toBeUndefined();
  });

  it('stops before sending a form-data file row without a file', async () => {
    const { plugin, box } = capture({ rest: true });
    const wrapper = await mountWith({ plugins: [plugin] });
    box.api!.tabs.open({
      kind: 'http',
      method: 'POST',
      url: '/upload',
      bodyType: 'form-data',
      formFields: [
        { key: 'title', value: 'Hi', type: 'text', enabled: true },
        { key: 'avatar', value: 'me.png', type: 'file', enabled: true },
      ],
    });
    await settle();
    expect(wrapper.find('.graphiql-file-name').text()).toContain('me.png (choose it again)');
    await wrapper.find('.execute-btn').trigger('click');
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(responseText(wrapper)).toBe('Choose a file for `avatar`.');
  });

  it('shows a CORS hint when fetch fails', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const wrapper = await mountWith({ rest: true });
    await openRestTab(wrapper);
    await input(wrapper, '.graphiql-url-input', 'https://api.example.com/x');
    await wrapper.find('.execute-btn').trigger('click');
    await settle();
    expect(responseText(wrapper)).toContain('Request failed: Failed to fetch');
    expect(responseText(wrapper)).toContain('https://api.example.com');
    expect(responseText(wrapper)).toContain('CORS');
  });

  it('records REST sends in History without credential headers and reopens them', async () => {
    const wrapper = await mountWith({ rest: true });
    await openRestTab(wrapper);
    await input(wrapper, '.graphiql-url-input', '/api/books');
    await input(
      wrapper,
      '.graphiql-editor-tool .se-wrapper:not(.hidden) textarea',
      '{"Authorization":"Bearer x","Accept":"text/csv"}',
    );
    await wrapper.find('.execute-btn').trigger('click');
    await settle();

    // Storage JSON-encodes the text.
    const stored = JSON.parse(JSON.parse(localStorage.getItem('graphiql:queries')!)).queries;
    expect(stored).toEqual([
      {
        kind: 'http',
        method: 'GET',
        url: '/api/books',
        bodyType: 'none',
        query: '',
        headers: '{\n  "Accept": "text/csv"\n}',
      },
    ]);

    // Reopen from History into a GraphQL tab: it becomes a REST tab.
    await wrapper.find('button[aria-label="Add tab"]').trigger('click');
    await settle();
    Array.from(wrapper.element.ownerDocument.querySelectorAll<HTMLElement>('.graphiql-tab-add-option'))
      .find(item => item.textContent?.includes('GraphQL'))!
      .click();
    await settle();
    expect(wrapper.find('.graphiql-url-bar').exists()).toBe(false);
    await wrapper.find('button[aria-label="History"]').trigger('click');
    await settle();
    expect(wrapper.find('.graphiql-history-item-label').text()).toBe('GET /api/books');
    await wrapper.find('.graphiql-history-item-label').trigger('click');
    await settle();
    expect(el<HTMLInputElement>(wrapper, '.graphiql-url-input').value).toBe('/api/books');
  });

  it('keeps REST tabs after a reload, without files', async () => {
    const first = await mountWith({ rest: true });
    await openRestTab(first);
    await input(first, '.graphiql-url-input', '/api/a');
    unmount!();
    unmount = undefined;
    const stored = JSON.parse(localStorage.getItem('graphiql:tabState')!) as string;
    expect(stored).toContain('"kind":"http"');

    const second = await mountWith({ rest: true });
    expect(second.find('.graphiql-tab-active').text()).toContain('GET /api/a');
    expect(el<HTMLInputElement>(second, '.graphiql-url-input').value).toBe('/api/a');
  });

  describe('plugin API', () => {
    it('turns REST tabs on with `rest: true` and opens one with values', async () => {
      const { plugin, box } = capture({ rest: true });
      const wrapper = await mountWith({ plugins: [plugin] });
      const id = box.api!.tabs.open({
        kind: 'http',
        method: 'PUT',
        url: 'https://api.example.com/users/1',
        bodyType: 'json',
        body: '{"a":1}',
        headers: '{"Accept":"application/json"}',
      });
      await settle();
      const tab = box.api!.tabs.list.find(t => t.id === id)!;
      expect(tab).toMatchObject({
        kind: 'http',
        method: 'PUT',
        url: 'https://api.example.com/users/1',
        bodyType: 'json',
        body: '{"a":1}',
        query: '{"a":1}',
        title: 'PUT /users/1',
      });
      expect(el<HTMLTextAreaElement>(wrapper, '.graphiql-query-editor textarea').value).toBe('{"a":1}');
      expect(box.api!.tabs.list[0]!.kind).toBe('graphql');

      await wrapper.find('button[aria-label="Add tab"]').trigger('click');
      await settle();
      expect(wrapper.find('.graphiql-tab-add-menu').exists()).toBe(true);
    });

    it('passes REST requests through the hooks: a GraphQL-style hook fills `query`, responses carry status', async () => {
      const responses: ExplorerResponse[] = [];
      const { plugin, box } = capture({
        rest: true,
        setup(api: ExplorerPluginApi) {
          box.api = api;
          // Written for GraphQL: fills placeholders in `query` and `headers` only.
          api.requests.onBeforeRequest(request => ({
            ...request,
            query: request.query.replace('{{id}}', '42'),
            headers: { ...request.headers, 'X-Env': 'dev' },
          }));
          // Knows REST: fills the URL.
          api.requests.onBeforeRequest(request =>
            request.kind === 'http'
              ? { ...request, url: request.url!.replace('{{host}}', 'https://h.example') }
              : undefined,
          );
          api.requests.onAfterResponse(response => {
            responses.push(response);
          });
        },
      });
      const wrapper = await mountWith({ plugins: [plugin] });
      box.api!.tabs.open({ kind: 'http', method: 'POST', url: '{{host}}/x', bodyType: 'json', body: '{"id":{{id}}}' });
      await settle();
      await wrapper.find('.execute-btn').trigger('click');
      await settle();

      const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
      expect(url).toBe('https://h.example/x');
      expect(init.body).toBe('{"id":42}');
      expect(init.headers).toMatchObject({ 'X-Env': 'dev' });
      expect(responses).toHaveLength(1);
      expect(responses[0]).toMatchObject({
        kind: 'http',
        method: 'POST',
        url: 'https://h.example/x',
        status: 201,
        result: { id: 7, name: 'Ada' },
        stream: false,
      });
      expect(responses[0]!.responseHeaders).toMatchObject({ 'x-request-id': 'r-1' });
      // The editor keeps the placeholders.
      expect(el<HTMLTextAreaElement>(wrapper, '.graphiql-query-editor textarea').value).toBe('{"id":{{id}}}');
    });
  });
});

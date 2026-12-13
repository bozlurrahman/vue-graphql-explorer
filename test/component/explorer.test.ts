// @vitest-environment happy-dom
// Component tests for <GraphqlExplorer> (EXP-08). The same file runs on Vue 3 (`npm test`, VTU v2) and on
// Vue 2.7 (`npm run test:vue2`, VTU v1); `#mount` is the per-version adapter.
import { buildSchema, introspectionFromSchema } from 'graphql';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { version } from 'vue';
import { flushPromises, mountExplorer, vueMajor } from '#mount';
import { GraphqlExplorer } from '../../src/index';
import type { FetcherParams, FetcherOpts } from '../../src/index';

const schema = buildSchema(`
  type Tag { label: String }
  type Query {
    """<img src="x" onerror="window.__xss = 1">**Tags**"""
    tags: [Tag!]!
  }
`);

function mockFetcher() {
  return vi.fn(async (params: FetcherParams, _opts?: FetcherOpts) => {
    if (params.operationName === 'IntrospectionQuery') return { data: introspectionFromSchema(schema) };
    return { data: { tags: [{ label: 'hadith' }] } };
  });
}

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
});

async function mountWith(props: Record<string, unknown>) {
  const mounted = mountExplorer(GraphqlExplorer, props);
  unmount = mounted.unmount;
  await settle();
  return mounted.wrapper;
}

describe(`<GraphqlExplorer> on Vue ${vueMajor}`, () => {
  it('mounts and loads the schema through the fetcher', async () => {
    const fetcher = mockFetcher();
    const wrapper = await mountWith({ url: '/graphql', fetcher, defaultQuery: '{ tags { label } }' });

    expect(wrapper.find('.graphiql-container').exists()).toBe(true);
    expect(fetcher.mock.calls.some(([p]) => p.operationName === 'IntrospectionQuery')).toBe(true);
  });

  it('runs the query and shows the response', async () => {
    const fetcher = mockFetcher();
    const wrapper = await mountWith({
      url: '/graphql',
      fetcher,
      headers: () => ({ Authorization: 'Bearer test' }),
      defaultQuery: 'query Tags { tags { label } }',
    });

    await wrapper.find('.execute-btn').trigger('click');
    await settle();

    const run = fetcher.mock.calls.find(([p]) => p.operationName !== 'IntrospectionQuery');
    expect(run).toBeTruthy();
    expect(run![0].query).toContain('tags');
    expect(run![1]?.headers).toMatchObject({ Authorization: 'Bearer test' });

    const response = wrapper.find('.graphiql-response textarea').element as unknown as HTMLTextAreaElement;
    expect(JSON.parse(response.value)).toEqual({ data: { tags: [{ label: 'hadith' }] } });
  });

  it('never writes the Authorization header to localStorage', async () => {
    const wrapper = await mountWith({
      url: '/graphql',
      fetcher: mockFetcher(),
      headers: { Authorization: 'Bearer secret' },
      defaultQuery: '{ tags { label } }',
    });
    await wrapper.find('.execute-btn').trigger('click');
    await settle();

    const stored = Object.keys(localStorage)
      .map(k => localStorage.getItem(k))
      .join('\n');
    expect(stored).not.toContain('Bearer secret');
  });

  it('shows a subscription error in the response pane', async () => {
    const fetcher = vi.fn(async (params: FetcherParams) => {
      if (params.operationName === 'IntrospectionQuery') return { data: introspectionFromSchema(schema) };
      return (async function* () {
        yield { data: { tags: [] } };
        throw new Error('Socket closed with event 4403 Forbidden');
      })();
    });
    const wrapper = await mountWith({ url: '/graphql', fetcher, defaultQuery: 'query Tags { tags { label } }' });

    await wrapper.find('.execute-btn').trigger('click');
    await settle();

    const response = wrapper.find('.graphiql-response textarea').element as unknown as HTMLTextAreaElement;
    expect(response.value).toContain('4403 Forbidden');
  });

  it('toggles the doc explorer', async () => {
    const wrapper = await mountWith({ url: '/graphql', fetcher: mockFetcher(), defaultQuery: '{ tags { label } }' });
    const button = wrapper.find('button[aria-label="Documentation"]');
    expect(button.exists()).toBe(true);

    const visible = () => wrapper.find('.graphiql-plugin-pane .documentation').exists();
    expect(visible()).toBe(false);

    await button.trigger('click');
    await settle();
    expect(visible()).toBe(true);
    expect(wrapper.find('.graphiql-plugin').text()).toContain('Query');

    await button.trigger('click');
    await settle();
    expect(visible()).toBe(false);
  });
});

describe('toolbar, response line and doc search', () => {
  const textarea = (wrapper: Awaited<ReturnType<typeof mountWith>>, selector: string) =>
    wrapper.find(selector).element as unknown as HTMLTextAreaElement;

  it('prettifies the query with the toolbar button', async () => {
    const wrapper = await mountWith({
      url: '/graphql',
      fetcher: mockFetcher(),
      defaultQuery: 'query Tags{tags{label}}',
    });
    await wrapper.find('button[aria-label="Prettify query, variables and headers"]').trigger('click');
    await settle();
    expect(textarea(wrapper, '.graphiql-query-editor textarea').value).toBe(
      'query Tags {\n  tags {\n    label\n  }\n}',
    );
  });

  it('shows duration and size after a run', async () => {
    const wrapper = await mountWith({ url: '/graphql', fetcher: mockFetcher(), defaultQuery: '{ tags { label } }' });
    expect(wrapper.find('.graphiql-response-meta-summary').text()).toBe('');
    await wrapper.find('.execute-btn').trigger('click');
    await settle();
    expect(wrapper.find('.graphiql-response-meta-summary').text()).toMatch(/^\d+ ms · \d+ B$/);
  });

  it('counts events for a subscription', async () => {
    const fetcher = vi.fn(async (params: FetcherParams) => {
      if (params.operationName === 'IntrospectionQuery') return { data: introspectionFromSchema(schema) };
      return (async function* () {
        yield { data: { tags: [] } };
        yield { data: { tags: [{ label: 'a' }] } };
      })();
    });
    const wrapper = await mountWith({ url: '/graphql', fetcher, defaultQuery: 'subscription S { tags { label } }' });
    await wrapper.find('.execute-btn').trigger('click');
    await settle();
    expect(wrapper.find('.graphiql-response-meta-summary').text()).toMatch(
      /^\d+ ms to first event · \d+ B · 2 events$/,
    );
  });

  it('lists subscription payloads newest first and keeps them after an error', async () => {
    const fetcher = vi.fn(async (params: FetcherParams) => {
      if (params.operationName === 'IntrospectionQuery') return { data: introspectionFromSchema(schema) };
      return (async function* () {
        yield { data: { tags: [{ label: 'first' }] } };
        yield { data: { tags: [{ label: 'second' }] } };
        throw new Error('Socket closed with event 1006');
      })();
    });
    const wrapper = await mountWith({ url: '/graphql', fetcher, defaultQuery: 'subscription S { tags { label } }' });
    await wrapper.find('.execute-btn').trigger('click');
    await settle();
    const text = textarea(wrapper, '.graphiql-response textarea').value;
    expect(text).toMatch(/^\/\/ \d\d:\d\d:\d\d · #3\n/);
    expect(text.indexOf('1006')).toBeLessThan(text.indexOf('second'));
    expect(text.indexOf('second')).toBeLessThan(text.indexOf('first'));
    expect(text).toContain('· #1\n');
  });

  it('marks invalid variables JSON while typing', async () => {
    const wrapper = await mountWith({ url: '/graphql', fetcher: mockFetcher(), defaultQuery: '{ tags { label } }' });
    const variables = textarea(wrapper, '.graphiql-editor-tool textarea');
    const typeAndWait = async (value: string) => {
      variables.value = value;
      variables.dispatchEvent(new Event('input'));
      await settle();
      await new Promise(resolve => setTimeout(resolve, 350)); // the badge updates 300 ms after typing stops
      await settle();
    };

    await typeAndWait('{"id": ');
    expect(wrapper.find('.graphiql-json-badge').exists()).toBe(true);
    await typeAndWait('{"id": 1}');
    expect(wrapper.find('.graphiql-json-badge').exists()).toBe(false);
  });

  it('finds a field in the doc search and opens it', async () => {
    const wrapper = await mountWith({ url: '/graphql', fetcher: mockFetcher(), defaultQuery: '{ tags { label } }' });
    await wrapper.find('button[aria-label="Documentation"]').trigger('click');
    await settle();

    const input = wrapper.find('.graphiql-doc-explorer-search input').element as HTMLInputElement;
    input.value = 'lab';
    input.dispatchEvent(new Event('input'));
    await settle();
    const option = wrapper.find('.graphiql-doc-explorer-search [role="option"]');
    expect(option.text()).toBe('Tag.label');

    await option.trigger('mousedown');
    await settle();
    expect(wrapper.find('.documentation .header').text()).toContain('label');
  });
});

describe('endpoint input (urlEditable)', () => {
  const introspection = () =>
    new Response(JSON.stringify({ data: introspectionFromSchema(schema) }), {
      headers: { 'content-type': 'application/json' },
    });
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn(async () => introspection());
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const lastCall = () => {
    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
    return { url, headers: init.headers as Record<string, string> };
  };

  async function typeUrl(wrapper: Awaited<ReturnType<typeof mountWith>>, value: string) {
    const input = wrapper.find('.graphiql-endpoint-input').element as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await wrapper.find('form.graphiql-endpoint').trigger('submit');
    await settle();
  }

  it('is hidden unless the host opts in', async () => {
    const wrapper = await mountWith({ url: 'https://api.example/graphql' });
    expect(wrapper.find('.graphiql-endpoint').exists()).toBe(false);
  });

  it('reloads the schema from the typed URL, and sends host headers only to the url prop origin', async () => {
    const wrapper = await mountWith({
      url: 'https://api.example/graphql',
      headers: { Authorization: 'Bearer secret' },
      urlEditable: true,
    });
    expect(lastCall()).toMatchObject({ url: 'https://api.example/graphql' });
    expect(lastCall().headers.Authorization).toBe('Bearer secret');

    await typeUrl(wrapper, 'https://other.example/graphql');
    expect(lastCall().url).toBe('https://other.example/graphql');
    expect(lastCall().headers.Authorization).toBeUndefined();
    expect(wrapper.find('.graphiql-endpoint-note').exists()).toBe(false); // no note since 0.3.0-beta.2

    await typeUrl(wrapper, 'https://api.example/v2/graphql');
    expect(lastCall().url).toBe('https://api.example/v2/graphql');
    expect(lastCall().headers.Authorization).toBe('Bearer secret');

    await wrapper.find('.graphiql-endpoint-reset').trigger('click');
    await settle();
    expect(lastCall().url).toBe('https://api.example/graphql');
    expect(wrapper.find('.graphiql-endpoint-reset').exists()).toBe(false);
  });

  it.each(['javascript:alert(1)', '/graphql', 'api.example/graphql'])(
    'rejects %s: only a full http(s) URL is accepted',
    async value => {
      const wrapper = await mountWith({ url: 'https://api.example/graphql', urlEditable: true });
      const calls = fetchMock.mock.calls.length;
      await typeUrl(wrapper, value);
      expect(fetchMock.mock.calls.length).toBe(calls);
      expect(wrapper.find('.graphiql-endpoint-input').attributes('aria-invalid')).toBe('true');
    },
  );

  it('shows a relative url prop as a full URL', async () => {
    const wrapper = await mountWith({ url: '/graphql', urlEditable: true });
    const input = wrapper.find('.graphiql-endpoint-input').element as HTMLInputElement;
    expect(input.value).toBe(new URL('/graphql', window.location.href).href);
    expect(input.value).toMatch(/^https?:\/\//);
  });
});

describe('untrusted schema text', () => {
  it('shows a description with HTML as text, never as markup', async () => {
    const wrapper = await mountWith({ url: '/graphql', fetcher: mockFetcher(), defaultQuery: '{ tags { label } }' });
    await wrapper.find('button[aria-label="Documentation"]').trigger('click');
    await settle();
    await wrapper.find('.graphiql-plugin a.graphiql-doc-explorer-type-name').trigger('click'); // Query
    await settle();

    const docs = wrapper.find('.graphiql-plugin');
    expect(docs.text()).toContain('<img src="x"');
    expect(docs.find('img').exists()).toBe(false);
    expect(docs.html()).toContain('<strong>Tags</strong>');
    expect((window as any).__xss).toBeUndefined();
  });
});

describe('history panel and dialogs', () => {
  it('updates the history panel while it is open', async () => {
    const wrapper = await mountWith({
      url: '/graphql',
      fetcher: mockFetcher(),
      defaultQuery: 'query First { tags { label } }',
    });
    await wrapper.find('.execute-btn').trigger('click');
    await settle();
    await wrapper.find('button[aria-label="History"]').trigger('click');
    await settle();
    const labels = () =>
      Array.from(wrapper.element.querySelectorAll('.graphiql-history-item-label')).map(l => l.textContent?.trim());
    expect(labels()).toEqual(['First']);

    await wrapper.find('button[aria-label="Add favorite"]').trigger('click');
    await settle();
    expect(wrapper.find('button[aria-label="Remove favorite"]').exists()).toBe(true);

    await wrapper.find('button[aria-label="Delete from history"]').trigger('click');
    await settle();
    expect(labels()).toEqual([]);
  });

  it('closes the Settings and Shortcuts dialogs with Escape', async () => {
    const wrapper = await mountWith({ url: '/graphql', fetcher: mockFetcher(), defaultQuery: '{ tags { label } }' });
    for (const [button, label] of [
      ['Open settings dialog', 'Settings'],
      ['Open keyboard shortcuts', 'Keyboard shortcuts'],
    ]) {
      await wrapper.find(`button[aria-label="${button}"]`).trigger('click');
      await settle();
      expect(document.querySelector(`.graphiql-dialog[aria-label="${label}"]`)).not.toBeNull();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle();
      expect(document.querySelector(`.graphiql-dialog[aria-label="${label}"]`)).toBeNull();
    }
  });

  it('shows a fetch error without a stack trace', async () => {
    const fetcher = vi.fn(async (params: FetcherParams) => {
      if (params.operationName === 'IntrospectionQuery') return { data: introspectionFromSchema(schema) };
      throw new TypeError('Failed to fetch');
    });
    const wrapper = await mountWith({ url: '/graphql', fetcher, defaultQuery: 'query Tags { tags { label } }' });
    await wrapper.find('.execute-btn').trigger('click');
    await settle();
    const response = (wrapper.find('.graphiql-response textarea').element as unknown as HTMLTextAreaElement).value;
    expect(response).toContain('Failed to fetch');
    expect(response).not.toContain('stack');
  });
});

// Guards the per-version config: this run really uses the Vue major its adapter claims.
it('runs on the expected Vue version', () => {
  expect(version.startsWith(`${vueMajor}.`)).toBe(true);
});

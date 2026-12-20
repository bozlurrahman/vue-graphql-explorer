// Keeps the playground demo server (playground/server/index.mjs) working: it is the backend contributors use.
// Runs it as a child process on a free port and talks to it through the explorer's real fetcher.
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse } from 'graphql';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { useExplorerFetcher } from '../src/composables/useExplorerFetcher';
import { createExplorerStores, disposeExplorerStores, runWithExplorerStores } from '../src/stores/registry';
import type { WsProtocol } from '../src/types/public';

const serverFile = fileURLToPath(new URL('../playground/server/index.mjs', import.meta.url));
let child: ChildProcess;
let httpUrl = '';

beforeAll(async () => {
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env, PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const port = await new Promise<string>((resolve, reject) => {
    child.stdout!.on('data', (chunk: Buffer) => {
      const match = /localhost:(\d+)/.exec(chunk.toString());
      if (match) resolve(match[1]);
    });
    child.on('exit', code => reject(new Error(`demo server exited with ${code}`)));
  });
  httpUrl = `http://127.0.0.1:${port}/graphql`;
});

afterAll(() => {
  child?.kill();
});

function explorerFetcher(wsProtocol: WsProtocol = 'graphql-ws') {
  // wsUrl given explicitly: the default (derived from `url`) needs `window`, which Node does not have.
  const wsUrl = httpUrl.replace(/^http/, 'ws');
  const registry = createExplorerStores({ url: httpUrl, wsUrl, wsProtocol, headers: { 'x-host': '1' } });
  const fetcher = registry.scope.run(() => runWithExplorerStores(registry, () => useExplorerFetcher()))!;
  return { fetcher, dispose: () => disposeExplorerStores(registry) };
}

async function run(fetcher: ReturnType<typeof explorerFetcher>['fetcher'], query: string) {
  const documentAST = parse(query);
  const operationName = (documentAST.definitions[0] as any).name.value;
  const result: any = await fetcher({ query, operationName }, { documentAST, headers: { 'x-editor': '1' } });
  if (!(Symbol.asyncIterator in result)) return [result];
  const values: any[] = [];
  for await (const value of result) values.push(value);
  return values;
}

describe('playground demo server', () => {
  it('answers queries and mutations over HTTP, and reports header names', async () => {
    const { fetcher, dispose } = explorerFetcher();
    const [query] = await run(
      fetcher,
      'query Q { hello(name: "you") requestHeaders books(search: "fowler") { title } }',
    );
    expect(query.data.hello).toBe('Hello, you!');
    expect(query.data.books).toEqual([{ title: 'Refactoring' }]);
    expect(query.data.requestHeaders).toEqual(expect.arrayContaining(['x-host', 'x-editor']));

    const [mutation] = await run(fetcher, 'mutation M { addBook(input: { title: "T", author: "A" }) { title tags } }');
    expect(mutation.data.addBook).toEqual({ title: 'T', tags: [] });
    dispose();
  });

  it.each<WsProtocol>(['graphql-ws', 'subscriptions-transport-ws'])(
    'streams a subscription over %s',
    async protocol => {
      const { fetcher, dispose } = explorerFetcher(protocol);
      const values = await run(fetcher, 'subscription S { countdown(from: 1) }');
      expect(values).toEqual([{ data: { countdown: 1 } }, { data: { countdown: 0 } }]);
      dispose();
    },
    10_000,
  );
});

describe('demo REST API (EXP-18)', () => {
  const restUrl = (path: string) => httpUrl.replace(/\/graphql$/, path);

  it('lists and adds books, and echoes requests without header values', async () => {
    const list = await fetch(restUrl('/rest/books?search=martin'));
    expect(list.status).toBe(200);
    expect(list.headers.get('x-request-id')).toMatch(/^demo-\d+$/);
    expect(((await list.json()) as unknown[]).length).toBeGreaterThan(0);

    const added = await fetch(restUrl('/rest/books'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'REST book', author: 'Me' }),
    });
    expect(added.status).toBe(201);
    expect(await added.json()).toMatchObject({ title: 'REST book', author: 'Me' });

    const echo = await fetch(restUrl('/rest/echo?a=1'), {
      method: 'PUT',
      headers: { authorization: 'Bearer secret', 'content-type': 'text/plain' },
      body: 'hello',
    });
    const text = await echo.text();
    expect(text).not.toContain('secret');
    expect(JSON.parse(text)).toMatchObject({
      method: 'PUT',
      query: { a: '1' },
      contentType: 'text/plain',
      bodyBytes: 5,
    });
  });
});

// REST tab helpers (EXP-18): fetch arguments, response reading, titles, and that files are never stored.
import { describe, expect, it } from 'vitest';
import { buildFetchInit, httpTitle, readResponse, type HttpSendRequest } from '../src/lib/http';
import { createHttpTab, serializeTabState } from '../src/lib/explorer';

const base: HttpSendRequest = {
  method: 'POST',
  url: 'https://api.example.com/x',
  headers: undefined,
  bodyType: 'none',
  body: '',
  formFields: [],
};

describe('buildFetchInit', () => {
  it('needs a URL', () => {
    expect(() => buildFetchInit({ ...base, url: ' ' }, {})).toThrow('Enter a URL.');
  });

  it('refuses a body on GET and HEAD', () => {
    expect(() => buildFetchInit({ ...base, method: 'GET', bodyType: 'json', body: '{}' }, {})).toThrow(
      'A browser cannot send a body with GET. Set the body type to none.',
    );
  });

  it('sets the content type for text bodies unless a header names one', () => {
    expect(buildFetchInit({ ...base, bodyType: 'xml', body: '<a/>' }, {}).headers).toEqual({
      'Content-Type': 'application/xml',
    });
    const init = buildFetchInit(
      { ...base, bodyType: 'json', body: '{}', headers: { 'content-type': 'application/vnd+json' } },
      {},
    );
    expect(init.headers).toEqual({ 'content-type': 'application/vnd+json' });
  });

  it('puts editor headers over host headers', () => {
    const init = buildFetchInit(
      { ...base, headers: { Authorization: 'typed', 'X-N': 1 } },
      { Authorization: 'host', A: 'b' },
    );
    expect(init.headers).toEqual({ Authorization: 'typed', A: 'b', 'X-N': '1' });
  });

  it('builds url-encoded bodies from enabled rows with a key', () => {
    const init = buildFetchInit(
      {
        ...base,
        bodyType: 'x-www-form-urlencoded',
        formFields: [
          { key: 'a', value: '1 2', type: 'text', enabled: true },
          { key: 'b', value: 'x', type: 'text', enabled: false },
          { key: '', value: 'y', type: 'text', enabled: true },
        ],
      },
      {},
    );
    expect(String(init.body)).toBe('a=1+2');
  });

  it('builds form-data with files and drops a typed Content-Type (the browser adds the boundary)', () => {
    const file = new File(['hello'], 'hello.txt', { type: 'text/plain' });
    const init = buildFetchInit(
      {
        ...base,
        bodyType: 'form-data',
        headers: { 'Content-Type': 'multipart/form-data' },
        formFields: [
          { key: 'title', value: 'Hi', type: 'text', enabled: true },
          { key: 'doc', value: 'hello.txt', type: 'file', enabled: true, file },
        ],
      },
      {},
    );
    const body = init.body as FormData;
    expect(body.get('title')).toBe('Hi');
    expect((body.get('doc') as File).name).toBe('hello.txt');
    expect(init.headers).toEqual({});
  });

  it('stops on a file row or binary body without a file', () => {
    expect(() =>
      buildFetchInit(
        { ...base, bodyType: 'form-data', formFields: [{ key: 'doc', value: 'a.png', type: 'file', enabled: true }] },
        {},
      ),
    ).toThrow('Choose a file for `doc`.');
    expect(() => buildFetchInit({ ...base, bodyType: 'binary' }, {})).toThrow('Choose a file for the body.');
  });

  it('sends a binary file with its type', () => {
    const file = new File([new Uint8Array([1, 2])], 'a.bin', { type: '' });
    const init = buildFetchInit({ ...base, bodyType: 'binary', file }, {});
    expect(init.body).toBe(file);
    expect(init.headers).toEqual({ 'Content-Type': 'application/octet-stream' });
  });
});

describe('readResponse', () => {
  it('pretty-prints JSON and keeps the parsed value', async () => {
    const read = await readResponse(
      new Response('{"a":[1]}', { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } }),
    );
    expect(read.display).toBe('{\n  "a": [\n    1\n  ]\n}');
    expect(read.result).toEqual({ a: [1] });
    expect(read.headers['content-type']).toContain('application/json');
    expect(read.bytes).toBe(9);
  });

  it('shows other text as it is', async () => {
    const read = await readResponse(new Response('<h1>é</h1>', { status: 404, statusText: 'Not Found' }));
    expect(read).toMatchObject({ status: 404, statusText: 'Not Found', display: '<h1>é</h1>', result: '<h1>é</h1>' });
    expect(read.bytes).toBe(11);
  });
});

describe('REST tabs in tab state', () => {
  it('titles a tab by method and path', () => {
    expect(httpTitle('GET', '')).toBe('GET request');
    expect(httpTitle('POST', 'https://api.example.com/users?x=1')).toBe('POST /users?x=1');
    expect(httpTitle('GET', '{{base}}/users')).toBe('GET {{base}}/users');
  });

  it('never stores files', () => {
    const file = new File(['x'], 'secret.pdf');
    const tab = {
      ...createHttpTab({
        method: 'POST',
        url: '/u',
        bodyType: 'form-data',
        formFields: [{ key: 'doc', value: 'secret.pdf', type: 'file', enabled: true, file }],
      }),
      bodyFile: file,
    };
    expect(tab.formFields![0]!.file).toBe(file);
    const stored = JSON.parse(serializeTabState({ tabs: [tab], activeTabIndex: 0 }));
    expect(stored.tabs[0].formFields).toEqual([{ key: 'doc', value: 'secret.pdf', type: 'file', enabled: true }]);
    expect('bodyFile' in stored.tabs[0]).toBe(false);
  });
});

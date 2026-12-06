// Unit tests for the editor toolbar helpers (src/lib/format.ts) and the endpoint URL checks.
import { describe, expect, it } from 'vitest';
import {
  byteLength,
  formatBytes,
  formatDuration,
  formatStreamLog,
  jsonObjectStatus,
  prettifyJson,
  prettifyQuery,
  toggleLineComment,
} from '../src/lib/format';
import { isSameOrigin, parseAbsoluteHttpUrl, parseHttpUrl, toAbsoluteUrl } from '../src/stores/endpoint';

describe('prettifyQuery', () => {
  it('prints a valid query', () => {
    expect(prettifyQuery('query A{tags(first:2){label}}')).toBe('query A {\n  tags(first: 2) {\n    label\n  }\n}');
  });

  it('returns null for text that does not parse or is empty', () => {
    expect(prettifyQuery('query {')).toBeNull();
    expect(prettifyQuery('  ')).toBeNull();
  });
});

describe('prettifyJson', () => {
  it('indents valid JSON and rejects the rest', () => {
    expect(prettifyJson('{"a":1}')).toBe('{\n  "a": 1\n}');
    expect(prettifyJson('{a:1}')).toBeNull();
    expect(prettifyJson('')).toBeNull();
    expect(prettifyJson(null)).toBeNull();
  });
});

describe('jsonObjectStatus', () => {
  it.each([
    ['', 'empty'],
    ['  ', 'empty'],
    ['{}', 'valid'],
    ['{"id": 1}', 'valid'],
    ['[1]', 'invalid'],
    ['null', 'invalid'],
    ['{"id": }', 'invalid'],
  ])('%j -> %s', (text, status) => {
    expect(jsonObjectStatus(text)).toBe(status);
  });
});

describe('toggleLineComment', () => {
  it('comments the caret line and keeps the caret on the same character', () => {
    const text = 'query {\n  tags\n}';
    const caret = text.indexOf('tags') + 2;
    const edit = toggleLineComment(text, caret, caret);
    expect(edit.text).toBe('query {\n  # tags\n}');
    expect(edit.text.slice(edit.selectionStart)).toBe('gs\n}');
  });

  it('comments every selected line at the smallest indent, skipping blank lines', () => {
    const text = '{\n  a\n\n    b\n}';
    const edit = toggleLineComment(text, text.indexOf('a'), text.indexOf('b') + 1);
    expect(edit.text).toBe('{\n  # a\n\n  #   b\n}');
  });

  it('uncomments when every selected line is commented', () => {
    const text = '{\n  # a\n  # b\n}';
    const edit = toggleLineComment(text, text.indexOf('a'), text.indexOf('b'));
    expect(edit.text).toBe('{\n  a\n  b\n}');
  });

  it('does not touch the next line when the selection ends after a newline', () => {
    const text = 'a\nb\n';
    const edit = toggleLineComment(text, 0, 2);
    expect(edit.text).toBe('# a\nb\n');
  });
});

describe('sizes and durations', () => {
  it('counts UTF-8 bytes', () => {
    expect(byteLength('abc')).toBe(3);
    expect(byteLength('é')).toBe(2);
    expect(byteLength('ক')).toBe(3);
    expect(byteLength('😀')).toBe(4);
  });

  it('formats bytes and durations', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1234)).toBe('1.2 kB');
    expect(formatBytes(2_500_000)).toBe('2.5 MB');
    expect(formatDuration(42.4)).toBe('42 ms');
    expect(formatDuration(1500)).toBe('1.50 s');
  });
});

describe('endpoint URL checks', () => {
  it('accepts only http and https URLs', () => {
    expect(parseHttpUrl('https://api.example/graphql')?.origin).toBe('https://api.example');
    expect(parseHttpUrl('javascript:alert(1)')).toBeNull();
    expect(parseHttpUrl('ftp://x/y')).toBeNull();
    expect(parseHttpUrl('')).toBeNull();
  });

  it('accepts only full URLs in the endpoint input', () => {
    expect(parseAbsoluteHttpUrl('https://api.example/graphql')?.href).toBe('https://api.example/graphql');
    expect(parseAbsoluteHttpUrl('  HTTP://localhost:4000/graphql ')?.host).toBe('localhost:4000');
    expect(parseAbsoluteHttpUrl('/graphql')).toBeNull();
    expect(parseAbsoluteHttpUrl('api.example/graphql')).toBeNull();
    expect(parseAbsoluteHttpUrl('https://')).toBeNull();
  });

  it('resolves a relative url for display (localhost on the server)', () => {
    expect(toAbsoluteUrl('/graphql')).toBe('http://localhost/graphql');
    expect(toAbsoluteUrl('https://api.example/graphql')).toBe('https://api.example/graphql');
  });

  it('compares origins', () => {
    expect(isSameOrigin('https://a.example/graphql', 'https://a.example/v2')).toBe(true);
    expect(isSameOrigin('https://a.example/graphql', 'https://b.example/graphql')).toBe(false);
    expect(isSameOrigin('http://a.example/graphql', 'https://a.example/graphql')).toBe(false);
    expect(isSameOrigin('not a url ::', 'https://a.example/')).toBe(false);
  });
});

describe('formatStreamLog', () => {
  const at = new Date(2026, 0, 1, 9, 5, 7).getTime();

  it('lists payloads newest first, each under a time and number line', () => {
    const log = formatStreamLog([
      { at, text: '{"a": 1}' },
      { at: at + 1000, text: '{"a": 2}' },
    ]);
    expect(log).toBe('// 09:05:08 · #2\n{"a": 2}\n\n// 09:05:07 · #1\n{"a": 1}');
  });

  it('numbers from the total when old payloads were dropped', () => {
    expect(formatStreamLog([{ at, text: 'x' }], 150)).toBe('// 09:05:07 · #150\nx');
    expect(formatStreamLog([])).toBe('');
  });
});

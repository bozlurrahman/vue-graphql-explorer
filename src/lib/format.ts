// Pure text helpers for the editor toolbar: prettify, JSON status, toggle comment, byte sizes. No DOM, no Vue.
import { parse, print } from 'graphql';

/** The query printed by graphql-js, or `null` when it does not parse (the caller then leaves the text alone). */
export function prettifyQuery(query: string): string | null {
  if (!query.trim()) return null;
  try {
    return print(parse(query));
  } catch {
    return null;
  }
}

/** JSON with 2-space indent, or `null` when the text is empty or not valid JSON. */
export function prettifyJson(text: string | null | undefined): string | null {
  if (!text?.trim()) return null;
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return null;
  }
}

export type JsonStatus = 'empty' | 'valid' | 'invalid';

/** Status for the variables badge: valid means a JSON object, which is what a run accepts. */
export function jsonObjectStatus(text: string | null | undefined): JsonStatus {
  if (!text?.trim()) return 'empty';
  try {
    const value = JSON.parse(text);
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? 'valid' : 'invalid';
  } catch {
    return 'invalid';
  }
}

export interface TextEdit {
  text: string;
  selectionStart: number;
  selectionEnd: number;
}

/**
 * Toggles `# ` comments on every line the selection touches. When all non-blank lines are commented, it removes
 * the comments; otherwise it comments every non-blank line at the smallest indent.
 */
export function toggleLineComment(text: string, selectionStart: number, selectionEnd: number): TextEdit {
  const blockStart = text.lastIndexOf('\n', selectionStart - 1) + 1;
  // A selection that ends right after a newline does not include the next line.
  const endAnchor = selectionEnd > selectionStart && text[selectionEnd - 1] === '\n' ? selectionEnd - 1 : selectionEnd;
  const nextBreak = text.indexOf('\n', endAnchor);
  const blockEnd = nextBreak === -1 ? text.length : nextBreak;

  const lines = text.slice(blockStart, blockEnd).split('\n');
  const content = lines.filter(line => line.trim() !== '');
  const uncomment = content.length > 0 && content.every(line => /^\s*#/.test(line));
  const indent = Math.min(...content.map(line => line.length - line.trimStart().length), Infinity);

  let firstLineDelta = 0;
  const changed = lines.map((line, i) => {
    if (line.trim() === '') return line;
    let next: string;
    if (uncomment) {
      next = line.replace(/^(\s*)# ?/, '$1');
    } else {
      const at = Number.isFinite(indent) ? indent : 0;
      next = line.slice(0, at) + '# ' + line.slice(at);
    }
    if (i === 0) firstLineDelta = next.length - line.length;
    return next;
  });

  const block = changed.join('\n');
  const delta = block.length - (blockEnd - blockStart);
  const firstLine = lines[0] ?? '';
  // Keep the caret on the same character: move it only when it sits after the inserted or removed marker.
  const markerAt = blockStart + (firstLine.length - firstLine.trimStart().length);
  const start = selectionStart > markerAt ? Math.max(markerAt, selectionStart + firstLineDelta) : selectionStart;
  return {
    text: text.slice(0, blockStart) + block + text.slice(blockEnd),
    selectionStart: start,
    selectionEnd: selectionEnd === selectionStart ? start : Math.max(start, selectionEnd + delta),
  };
}

/** UTF-8 byte length (what the response weighs on the wire, before compression). */
export function byteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4; // surrogate pair: one 4-byte character
      i++;
    } else bytes += 3;
  }
  return bytes;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1000 * 1000) return `${(bytes / 1000).toFixed(1)} kB`;
  return `${(bytes / 1000 / 1000).toFixed(1)} MB`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

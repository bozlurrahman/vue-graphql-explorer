// REST tabs (EXP-18): request shape, body building and sending with `fetch`. No Vue.
//
// A REST tab keeps its body in the query editor (`query` in tab state). Files chosen in the browser stay in memory
// only: `FormField.file` and `TabState.bodyFile` are dropped when tabs are stored, copied to plugins or written to
// History.
export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

export const BODY_TYPES = ['none', 'json', 'text', 'xml', 'form-data', 'x-www-form-urlencoded', 'binary'] as const;
export type BodyType = (typeof BODY_TYPES)[number];

export const BODY_TYPE_LABELS: Record<BodyType, string> = {
  none: 'none',
  json: 'JSON',
  text: 'text',
  xml: 'XML',
  'form-data': 'form-data',
  'x-www-form-urlencoded': 'x-www-form-urlencoded',
  binary: 'binary',
};

export interface FormField {
  key: string;
  /** Text rows: the value. File rows: the file's name (the file itself is in `file`, in memory only). */
  value: string;
  type: 'text' | 'file';
  enabled: boolean;
  /** The chosen file. Never stored. */
  file?: File;
}

export function isHttpMethod(value: unknown): value is HttpMethod {
  return typeof value === 'string' && (HTTP_METHODS as readonly string[]).includes(value);
}

export function isBodyType(value: unknown): value is BodyType {
  return typeof value === 'string' && (BODY_TYPES as readonly string[]).includes(value);
}

export function isFormBody(bodyType: BodyType | undefined): boolean {
  return bodyType === 'form-data' || bodyType === 'x-www-form-urlencoded';
}

/** Body types whose text lives in the query editor. */
export function isTextBody(bodyType: BodyType | undefined): boolean {
  return bodyType === 'json' || bodyType === 'text' || bodyType === 'xml';
}

/** Form rows from plugin or stored data: unknown entries are dropped, `file` is kept only when it is a File. */
export function normalizeFormFields(value: unknown): FormField[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(row => {
    if (!row || typeof row !== 'object') return [];
    const r = row as Record<string, unknown>;
    const field: FormField = {
      key: typeof r.key === 'string' ? r.key : '',
      value: typeof r.value === 'string' ? r.value : '',
      type: r.type === 'file' ? 'file' : 'text',
      enabled: r.enabled !== false,
    };
    if (typeof File !== 'undefined' && r.file instanceof File) field.file = r.file;
    return [field];
  });
}

/** Form rows without files, for storage, plugins and History. */
export function formFieldsForStorage(fields: readonly FormField[] | undefined): FormField[] {
  return (fields ?? []).map(({ key, value, type, enabled }) => ({ key, value, type, enabled }));
}

/** Short tab title: method and URL without scheme and host when the URL has a path. */
export function httpTitle(method: string | undefined, url: string | undefined): string {
  const text = (url ?? '').trim();
  if (!text) return `${method ?? 'GET'} request`;
  const shown = text.replace(/^https?:\/\/[^/?#]+(?=[/?#])/i, '');
  return `${method ?? 'GET'} ${shown.length > 40 ? shown.slice(0, 39) + '…' : shown}`;
}

const CONTENT_TYPES: Partial<Record<BodyType, string>> = {
  json: 'application/json',
  text: 'text/plain',
  xml: 'application/xml',
};

export interface HttpSendRequest {
  method: HttpMethod;
  url: string;
  headers: Record<string, unknown> | undefined;
  bodyType: BodyType;
  body: string;
  formFields: FormField[];
  /** The `binary` body. */
  file?: File;
}

export interface HttpSendResult {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  /** The body as text. */
  text: string;
  /** Parsed JSON when the body is JSON, else the text. */
  result: unknown;
  /** Pretty JSON when the body is JSON, else the text. */
  display: string;
  bytes: number;
}

function headerName(headers: Record<string, string>, wanted: string): string | undefined {
  return Object.keys(headers).find(name => name.toLowerCase() === wanted);
}

/**
 * Builds the `fetch` arguments. Throws an Error with a message for the response pane when the request cannot be
 * sent (no URL, a missing file, a body on GET).
 */
export function buildFetchInit(request: HttpSendRequest, hostHeaders: Record<string, string>): RequestInit {
  if (!request.url.trim()) throw new Error('Enter a URL.');
  const headers: Record<string, string> = { ...hostHeaders };
  for (const [name, value] of Object.entries(request.headers ?? {})) {
    if (value !== undefined && value !== null) headers[name] = String(value);
  }

  let body: BodyInit | undefined;
  const { bodyType } = request;
  if (bodyType !== 'none') {
    if (request.method === 'GET' || request.method === 'HEAD') {
      throw new Error(`A browser cannot send a body with ${request.method}. Set the body type to none.`);
    }
    if (isTextBody(bodyType)) {
      body = request.body;
      if (!headerName(headers, 'content-type')) headers['Content-Type'] = CONTENT_TYPES[bodyType]!;
    } else if (bodyType === 'x-www-form-urlencoded') {
      const params = new URLSearchParams();
      for (const field of request.formFields) if (field.enabled && field.key) params.append(field.key, field.value);
      body = params;
    } else if (bodyType === 'form-data') {
      const data = new FormData();
      for (const field of request.formFields) {
        if (!field.enabled || !field.key) continue;
        if (field.type === 'file') {
          if (!field.file) throw new Error(`Choose a file for \`${field.key}\`.`);
          data.append(field.key, field.file, field.file.name);
        } else {
          data.append(field.key, field.value);
        }
      }
      body = data;
      // The browser sets multipart/form-data with its boundary; a typed Content-Type would break it.
      const typed = headerName(headers, 'content-type');
      if (typed) delete headers[typed];
    } else if (bodyType === 'binary') {
      if (!request.file) throw new Error('Choose a file for the body.');
      body = request.file;
      if (!headerName(headers, 'content-type'))
        headers['Content-Type'] = request.file.type || 'application/octet-stream';
    }
  }
  return { method: request.method, headers, body };
}

function utf8Length(text: string): number {
  return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(text).length : text.length;
}

/** Reads a fetch Response for the response pane and the plugin hooks. */
export async function readResponse(response: Response): Promise<HttpSendResult> {
  const headers: Record<string, string> = {};
  response.headers.forEach((value, name) => {
    headers[name] = value;
  });
  const text = await response.text();
  let result: unknown = text;
  let display = text;
  const type = headers['content-type'] ?? '';
  if (text.trim() && (/[/+]json\b/i.test(type) || /^\s*[[{]/.test(text))) {
    try {
      result = JSON.parse(text);
      display = JSON.stringify(result, null, 2);
    } catch {
      // Not JSON after all: show the text.
    }
  }
  return {
    status: response.status,
    statusText: response.statusText,
    headers,
    text,
    result,
    display,
    bytes: utf8Length(text),
  };
}

/** The message for a fetch that failed before a response (network, CORS, abort). */
export function fetchErrorText(error: unknown, url: string): string {
  const message = error instanceof Error ? error.message : String(error);
  let origin = url;
  try {
    origin = new URL(url, typeof window === 'undefined' ? 'http://localhost/' : window.location.href).origin;
  } catch {
    // keep the URL as given
  }
  return (
    `Request failed: ${message}\n\n` +
    `The server at ${origin} may be down, or it does not allow cross-origin requests (CORS) from this page.`
  );
}

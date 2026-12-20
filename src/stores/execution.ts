// src/stores/execution.ts
import type { ExecutionResult, FragmentDefinitionNode, OperationDefinitionNode } from 'graphql';
import { Kind, print } from 'graphql';
import { getFragmentDependenciesForAST } from 'graphql-language-service';
import { defineExplorerStore, type ExplorerStore } from './registry';
import type { Observable } from 'subscriptions-transport-ws';
import { ref, shallowRef } from 'vue-demi';
import {
  formatError,
  formatResult,
  mergeIncrementalResult,
  parseQuery,
  tryParseJsonObject,
  type Fetcher,
  type UnSubscribable,
} from '../lib/explorer';
import { byteLength, formatStreamLog, STREAM_EVENT_LIMIT, type StreamEvent } from '../lib/format';
import { isAsyncIterable } from '../lib/iterator';
import { useEditorStore } from './editor';
import { useHistoryStore } from './history';
import { usePluginStore } from './plugin';
import type { ExplorerRequest } from '../types/plugin';
import { useExplorerOptions } from './registry';
import { isSameOrigin } from './endpoint';
import { resolveHeaders } from '../composables/useExplorerFetcher';
import {
  buildFetchInit,
  fetchErrorText,
  formFieldsForStorage,
  isBodyType,
  isHttpMethod,
  normalizeFormFields,
  readResponse,
} from '../lib/http';

function isObservable(value: unknown): value is Observable<ExecutionResult> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'subscribe' in value &&
    typeof (value as any).subscribe === 'function'
  );
}

function executionStoreSetup() {
  const editor = useEditorStore();
  const history = useHistoryStore();
  const plugins = usePluginStore();
  const options = useExplorerOptions();
  const isFetching = ref(false);
  const isSubscribed = ref(false);
  const operationName = ref<string | null>(null);
  const fetcher = shallowRef<Fetcher | null>(null);
  // Raw: Vue 2's reactive() would rewrite a subscription or iterator object in place.
  const subscription = shallowRef<UnSubscribable | null>(null);
  const queryIdCounter = ref<number>(0);
  // Last run, for the line above the response. Not stored in tab state.
  // durationMs: until the full result, or until the first payload of a stream. events: payloads received.
  // REST runs (EXP-18) add the response status and headers.
  const lastRun = shallowRef<{
    durationMs: number;
    bytes: number;
    events: number;
    stream: boolean;
    status?: number;
    statusText?: string;
    headers?: Record<string, string>;
  } | null>(null);

  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  function init(options: { fetcher: Fetcher; operationName?: string }): void {
    fetcher.value = options.fetcher;
    operationName.value = options.operationName ?? null;
  }

  function stop(): void {
    if (!subscription.value && !isFetching.value) {
      return;
    }
    queryIdCounter.value++;
    subscription.value?.unsubscribe();
    subscription.value = null;
    isFetching.value = false;
    isSubscribed.value = false;
  }

  async function run(_operationName?: string): Promise<void> {
    if (editor.activeTab?.kind === 'http') return runHttp();
    if (!fetcher.value) {
      console.error('[ExecutionStore] Store not initialized. Call `init({ fetcher })` first.');
      return;
    }
    if (isFetching.value) {
      return;
    }
    if (subscription.value) {
      stop();
      return;
    }

    isFetching.value = true;
    const runId = ++queryIdCounter.value;

    const setResponse = (value: string) => {
      editor.responseEditor?.setValue(value);
      editor.updateActiveTabValues({ response: value });
    };

    let query = editor.queryEditor?.getValue() ?? '';

    let variables: Record<string, unknown> | undefined;
    try {
      variables = tryParseJsonObject({
        json: editor.variableEditor?.getValue(),
        errorMessageParse: 'Variables are invalid JSON',
        errorMessageType: 'Variables are not a JSON object.',
      });
    } catch (error) {
      setResponse(error instanceof Error ? error.message : String(error));
      isFetching.value = false;
      return;
    }

    let headers: Record<string, unknown> | undefined;
    try {
      headers = tryParseJsonObject({
        json: editor.headerEditor?.getValue(),
        errorMessageParse: 'Headers are invalid JSON',
        errorMessageType: 'Headers are not a JSON object.',
      });
    } catch (error) {
      setResponse(error instanceof Error ? error.message : String(error));
      isFetching.value = false;
      return;
    }

    let documentAST = editor.activeParsedQuery;

    // The selected name can be stale or missing: tab switches and history entries replace the query without the
    // editor's change event. A name the document does not define falls back to its first operation, as the editor
    // selects it; otherwise the fetcher cannot tell a subscription from a query and sends it over HTTP.
    const requestedName = _operationName ?? operationName.value ?? editor.queryEditor?.operationName ?? undefined;
    const pickOperationName = (doc: typeof documentAST, wanted: string | undefined) => {
      const names = (doc?.definitions ?? []).flatMap(def =>
        def.kind === Kind.OPERATION_DEFINITION ? [def.name?.value] : [],
      );
      return wanted && names.includes(wanted) ? wanted : names.length ? names[0] : wanted;
    };
    let opName = pickOperationName(documentAST, requestedName);

    // History keeps the editor text (with {{placeholders}}, before plugin hooks), never credential headers.
    history.addToHistory({
      query,
      variables: editor.variableEditor?.getValue(),
      headers: editor.headerEditor?.getValue(),
      operationName: opName,
    });

    setResponse('');
    lastRun.value = null;

    // Plugin hooks (EXP-16), in plugin order. A hook that throws stops the request and shows its message.
    if (plugins.beforeRequest.length) {
      let request: ExplorerRequest = { query, variables, headers, operationName: opName ?? null };
      for (const hook of plugins.beforeRequest) {
        try {
          const changed = await hook.value({ ...request });
          if (changed && typeof changed === 'object') request = { ...request, ...changed };
        } catch (error) {
          if (runId === queryIdCounter.value) {
            setResponse(error instanceof Error ? error.message : String(error));
            isFetching.value = false;
          }
          return;
        }
        if (runId !== queryIdCounter.value) return; // stopped while a hook ran
      }
      if (request.query !== query) {
        query = String(request.query ?? '');
        documentAST = parseQuery(query) || documentAST;
      }
      variables = request.variables ?? undefined;
      headers = request.headers ?? undefined;
      opName = pickOperationName(documentAST, request.operationName ?? undefined);
    }
    const requestInfo = { query, variables, operationName: opName ?? null };

    if (editor.externalFragments.size > 0 && documentAST) {
      const deps = getFragmentDependenciesForAST(documentAST, editor.externalFragments);
      if (deps.length > 0) {
        query += '\n' + deps.map((n: FragmentDefinitionNode) => print(n)).join('\n');
      }
    }

    const notifyAfter = (payload: { result?: unknown; error?: string; stream: boolean }) => {
      for (const hook of plugins.afterResponse) {
        try {
          hook.value({ ...requestInfo, ...payload, durationMs: now() - startedAt });
        } catch (error) {
          console.warn(`[vue-graphql-explorer] plugin "${hook.pluginId}" response hook failed:`, error);
        }
      }
    };

    // ── Incremental result accumulator ────────────────────────────────────
    const fullResponse: ExecutionResult = {};
    let startedAt = now();
    // The built-in HTTP fetcher returns an async iterable for every request (incremental delivery), so a
    // run counts as a stream only for a subscription or once a second payload arrives.
    const operation = documentAST?.definitions.find(
      (def): def is OperationDefinitionNode =>
        def.kind === Kind.OPERATION_DEFINITION && (!opName || def.name?.value === opName),
    );
    const isSubscription = operation?.operation === 'subscription';
    // A subscription lists every payload, newest first, instead of showing only the last one.
    const streamEvents: StreamEvent[] = [];
    let streamTotal = 0;
    const showStreamEvent = (text: string) => {
      streamEvents.push({ at: Date.now(), text });
      streamTotal++;
      if (streamEvents.length > STREAM_EVENT_LIMIT) streamEvents.shift();
      setResponse(formatStreamLog(streamEvents, streamTotal));
    };
    // An error ends the run: a subscription keeps the payloads it already received.
    const showError = (error: unknown) => {
      const text = formatError(error);
      notifyAfter({ error: text, stream: isSubscription || (lastRun.value?.events ?? 0) > 0 });
      if (isSubscription && streamTotal > 0) showStreamEvent(text);
      else setResponse(text);
    };

    const recordPayload = (text: string) => {
      const previous = lastRun.value;
      const events = (previous?.events ?? 0) + 1;
      const stream = isSubscription || events > 1;
      lastRun.value = {
        // A stream reports the time to its first payload; anything else the time to its (last) result.
        durationMs: previous && stream ? previous.durationMs : now() - startedAt,
        bytes: byteLength(text),
        events,
        stream,
      };
    };

    const handleResponse = (result: ExecutionResult): void => {
      if (runId !== queryIdCounter.value) return; // stale — drop

      const maybeMultipart: ExecutionResult[] | false = Array.isArray(result)
        ? result
        : typeof result === 'object' && result !== null && 'hasNext' in result
          ? [result]
          : false;

      if (maybeMultipart) {
        for (const part of maybeMultipart) {
          mergeIncrementalResult(fullResponse as any, part as any);
        }
        const text = formatResult(fullResponse);
        setResponse(text);
        recordPayload(text);
        notifyAfter({ result: fullResponse, stream: !!lastRun.value?.stream });
      } else {
        const text = formatResult(result);
        if (isSubscription) showStreamEvent(text);
        else setResponse(text);
        recordPayload(text);
        notifyAfter({ result, stream: !!lastRun.value?.stream });
      }
    };

    // ── Execute ───────────────────────────────────────────────────────────
    try {
      startedAt = now();
      const fetchResult = fetcher.value({ query, variables, operationName: opName }, { headers, documentAST });
      const value = await Promise.resolve(fetchResult);

      if (runId !== queryIdCounter.value) {
        isFetching.value = false;
        return;
      }

      if (isObservable(value)) {
        subscription.value = value.subscribe({
          next(result) {
            handleResponse(result);
          },
          error(error: Error) {
            isFetching.value = false;
            if (error) showError(error);
            subscription.value = null;
            isSubscribed.value = false;
          },
          complete() {
            isFetching.value = false;
            subscription.value = null;
            isSubscribed.value = false;
          },
        });
        isSubscribed.value = true;
        isFetching.value = false;
      } else if (isAsyncIterable(value)) {
        // ── AsyncIterable (graphql-ws, @defer, @stream) ───────────────────
        const iterator = (value as AsyncIterable<ExecutionResult>)[Symbol.asyncIterator]();

        subscription.value = {
          unsubscribe: () => {
            iterator.return?.();
          },
        };
        isSubscribed.value = true;
        isFetching.value = false;

        try {
          let step = await iterator.next();
          while (!step.done) {
            if (runId !== queryIdCounter.value) break; // stop() was called
            handleResponse(step.value);
            step = await iterator.next();
          }
        } catch (err) {
          // Socket closed, connection rejected or resolver error: show it, unless the user stopped this run.
          if (runId === queryIdCounter.value) showError(err);
        } finally {
          isFetching.value = false;
          subscription.value = null;
          isSubscribed.value = false;
        }
      } else {
        // ── Plain single result ───────────────────────────────────────────
        isFetching.value = false;
        handleResponse(value as ExecutionResult);
      }
    } catch (error) {
      isFetching.value = false;
      setResponse(formatError(error));
      notifyAfter({ error: formatError(error), stream: false });
      subscription.value = null;
      isSubscribed.value = false;
    }
  }

  /** Sends the active REST tab with `fetch` (EXP-18). Host headers only to the origin of the `url` prop. */
  async function runHttp(): Promise<void> {
    if (isFetching.value) return;
    const tab = editor.activeTab;
    if (!tab || tab.kind !== 'http') return;
    isFetching.value = true;
    const runId = ++queryIdCounter.value;

    const setResponse = (value: string) => {
      editor.responseEditor?.setValue(value);
      editor.updateActiveTabValues({ response: value });
    };
    const fail = (text: string) => {
      if (runId !== queryIdCounter.value) return;
      setResponse(text);
      isFetching.value = false;
      subscription.value = null;
    };

    const body = editor.queryEditor?.getValue() ?? tab.query ?? '';
    const headerText = editor.headerEditor?.getValue() ?? tab.headers ?? '';
    let headers: Record<string, unknown> | undefined;
    try {
      headers = tryParseJsonObject({
        json: headerText,
        errorMessageParse: 'Headers are invalid JSON',
        errorMessageType: 'Headers are not a JSON object.',
      });
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
      return;
    }

    // History keeps the editor text (with {{placeholders}}), never files or credential headers.
    history.addToHistory({
      kind: 'http',
      query: body,
      headers: headerText,
      method: tab.method,
      url: tab.url,
      bodyType: tab.bodyType,
      formFields: formFieldsForStorage(tab.formFields),
    });

    setResponse('');
    lastRun.value = null;

    let request: ExplorerRequest = {
      kind: 'http',
      query: body,
      variables: undefined,
      headers,
      operationName: null,
      method: tab.method ?? 'GET',
      url: tab.url ?? '',
      bodyType: tab.bodyType ?? 'none',
      body,
      formFields: (tab.formFields ?? []).map(field => ({ ...field })),
      ...(tab.bodyFile ? { file: tab.bodyFile } : {}),
    };
    for (const hook of plugins.beforeRequest) {
      try {
        const before = request;
        const changed = await hook.value({ ...request });
        if (changed && typeof changed === 'object') {
          request = { ...request, ...changed };
          // A hook written for GraphQL changes `query`; one that knows REST changes `body`.
          if (request.body === before.body && request.query !== before.query) request.body = request.query;
          request.query = request.body ?? '';
        }
      } catch (error) {
        fail(error instanceof Error ? error.message : String(error));
        return;
      }
      if (runId !== queryIdCounter.value) return; // stopped while a hook ran
    }

    const method = isHttpMethod(request.method) ? request.method : 'GET';
    const url = String(request.url ?? '');
    let init: RequestInit;
    try {
      const sameOrigin = isSameOrigin(url, options.url);
      const hostHeaders = sameOrigin ? await resolveHeaders(options.headers) : {};
      init = buildFetchInit(
        {
          method,
          url,
          headers: request.headers,
          bodyType: isBodyType(request.bodyType) ? request.bodyType : 'none',
          body: String(request.body ?? ''),
          formFields: normalizeFormFields(request.formFields),
          file: request.file,
        },
        hostHeaders,
      );
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
      return;
    }
    if (runId !== queryIdCounter.value) return;

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    subscription.value = { unsubscribe: () => controller?.abort() };
    const startedAt = now();
    const notify = (payload: {
      result?: unknown;
      error?: string;
      status?: number;
      responseHeaders?: Record<string, string>;
    }) => {
      for (const hook of plugins.afterResponse) {
        try {
          hook.value({
            kind: 'http',
            query: String(request.body ?? ''),
            variables: undefined,
            operationName: null,
            method,
            url,
            ...payload,
            durationMs: now() - startedAt,
            stream: false,
          });
        } catch (error) {
          console.warn(`[vue-graphql-explorer] plugin "${hook.pluginId}" response hook failed:`, error);
        }
      }
    };

    try {
      const response = await fetch(url, { ...init, signal: controller?.signal });
      const read = await readResponse(response);
      if (runId !== queryIdCounter.value) return;
      lastRun.value = {
        durationMs: now() - startedAt,
        bytes: read.bytes,
        events: 1,
        stream: false,
        status: read.status,
        statusText: read.statusText,
        headers: read.headers,
      };
      setResponse(read.display);
      isFetching.value = false;
      subscription.value = null;
      notify({ result: read.result, status: read.status, responseHeaders: read.headers });
    } catch (error) {
      if (runId !== queryIdCounter.value) return; // stopped
      const text = fetchErrorText(error, url);
      fail(text);
      notify({ error: text });
    }
  }

  return {
    isFetching,
    isSubscribed,
    operationName,
    lastRun,
    init,
    run,
    stop,
  };
}

export const useExecutionStore: () => ExplorerStore<ReturnType<typeof executionStoreSetup>> = defineExplorerStore(
  'execution',
  executionStoreSetup,
);

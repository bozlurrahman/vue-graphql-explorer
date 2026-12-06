// Builds the explorer's fetcher from the <GraphqlExplorer> props. Props are read per request, so changes to
// `url`, `headers`, `fetcher` or `wsProtocol` apply to the next request without remounting.
//
// Headers: host `headers` first, then the header editor's headers on top. The merged headers go to the HTTP
// request, or to the websocket connection params for subscriptions. Host headers go only to the origin of the
// `url` prop: for a URL typed into the endpoint input with another origin, they are left out (EXP-06).
//
// The endpoint is `useEndpointStore().url`: the `url` prop, or the typed URL when `urlEditable` is on.
import { SubscriptionClient } from 'subscriptions-transport-ws';
import { onScopeDispose } from 'vue-demi';
import { createGraphiQLFetcher, type Fetcher } from '../lib/explorer';
import { useEndpointStore } from '../stores/endpoint';
import { useExplorerOptions } from '../stores/registry';
import type { GraphqlExplorerProps } from '../types/public';

export async function resolveHeaders(headers: GraphqlExplorerProps['headers']): Promise<Record<string, string>> {
  if (!headers) return {};
  return typeof headers === 'function' ? ((await headers()) ?? {}) : headers;
}

/**
 * Websocket URL for subscriptions: `wsUrl` as given, or `url` with ws:// / wss:// (browser only). A trailing slash
 * is dropped from the derived URL: HTTP servers usually accept `/graphql/` for `/graphql`, but websocket servers
 * (Apollo, graphql-ws) match the path exactly and refuse the upgrade with 400.
 */
export function resolveWsUrl(options: Pick<GraphqlExplorerProps, 'url' | 'wsUrl'>): string {
  if (options.wsUrl) return options.wsUrl;
  if (typeof window === 'undefined') return '';
  const url = new URL(options.url, window.location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '') || '/';
  return url.toString();
}

export function useExplorerFetcher(): Fetcher {
  const options = useExplorerOptions();
  const endpoint = useEndpointStore();

  // Host headers, or none when the endpoint is on another origin than the `url` prop.
  const hostHeaders = () => (endpoint.isForeignOrigin ? Promise.resolve({}) : resolveHeaders(options.headers));
  // `wsUrl` belongs to the `url` prop's server; a foreign endpoint gets its own ws:// / wss:// URL.
  const wsUrl = () => resolveWsUrl({ url: endpoint.url, wsUrl: endpoint.isForeignOrigin ? undefined : options.wsUrl });

  // subscriptions-transport-ws sends its connection params once, when the socket opens. One client is kept per URL
  // and headers (host and header editor), so a changed header opens a new socket. `lazy`: it connects on the first
  // subscription only. The headers stay in memory only (EXP-06).
  let legacyClient: SubscriptionClient | null = null;
  let legacyClientKey = '';
  function getLegacyClient(headers: Record<string, unknown>): SubscriptionClient {
    const url = wsUrl();
    const key = JSON.stringify([url, headers]);
    if (!legacyClient || legacyClientKey !== key) {
      legacyClient?.close();
      legacyClient = new SubscriptionClient(url, {
        lazy: true,
        reconnect: true,
        reconnectionAttempts: 10,
        connectionParams: () => headers,
      });
      legacyClientKey = key;
    }
    return legacyClient;
  }
  onScopeDispose(() => legacyClient?.close());

  return async (params, opts) => {
    const headers = { ...(await hostHeaders()), ...(opts?.headers ?? {}) };
    const merged = { ...opts, headers };

    if (options.fetcher) return options.fetcher(params, merged);

    const legacy = options.wsProtocol === 'subscriptions-transport-ws';
    const builtIn = createGraphiQLFetcher({
      url: endpoint.url,
      // Called lazily by the fetcher, for subscriptions only.
      ...(legacy ? { legacyClient: { request: (p: any) => getLegacyClient(headers).request(p) } } : {}),
      ...(!legacy ? { subscriptionUrl: wsUrl() } : {}),
    });
    return builtIn(params, merged);
  };
}

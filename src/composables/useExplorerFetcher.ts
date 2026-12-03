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

/** Websocket URL for subscriptions: `wsUrl`, or `url` with ws:// / wss:// (browser only). */
export function resolveWsUrl(options: Pick<GraphqlExplorerProps, 'url' | 'wsUrl'>): string {
  if (options.wsUrl) return options.wsUrl;
  if (typeof window === 'undefined') return '';
  const url = new URL(options.url, window.location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

export function useExplorerFetcher(): Fetcher {
  const options = useExplorerOptions();
  const endpoint = useEndpointStore();

  // Host headers, or none when the endpoint is on another origin than the `url` prop.
  const hostHeaders = () => (endpoint.isForeignOrigin ? Promise.resolve({}) : resolveHeaders(options.headers));
  // `wsUrl` belongs to the `url` prop's server; a foreign endpoint gets its own ws:// / wss:// URL.
  const wsUrl = () => resolveWsUrl({ url: endpoint.url, wsUrl: endpoint.isForeignOrigin ? undefined : options.wsUrl });

  // subscriptions-transport-ws keeps one client per URL. `lazy`: it connects on the first subscription only.
  let legacyClient: SubscriptionClient | null = null;
  let legacyClientUrl = '';
  function getLegacyClient(): SubscriptionClient {
    const url = wsUrl();
    if (!legacyClient || legacyClientUrl !== url) {
      legacyClient?.close();
      legacyClient = new SubscriptionClient(url, {
        lazy: true,
        reconnect: true,
        reconnectionAttempts: 10,
        connectionParams: () => hostHeaders(),
      });
      legacyClientUrl = url;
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
      ...(legacy ? { legacyClient: { request: (p: any) => getLegacyClient().request(p) } } : {}),
      ...(!legacy ? { subscriptionUrl: wsUrl() } : {}),
    });
    return builtIn(params, merged);
  };
}

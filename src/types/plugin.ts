// Public plugin API (EXP-16). Exported from `vue-graphql-explorer/plugin`.
// Version 1. Plain data and functions only: plugins never see the internal stores, so stores can change without
// breaking plugins. A breaking change here needs a new `apiVersion`.
import type { Component } from 'vue-demi';
import type { GraphQLSchema } from 'graphql';
import type { BodyType, FormField, HttpMethod } from '../lib/http';

export type { BodyType, FormField, HttpMethod } from '../lib/http';

/** `graphql` or `http` (a REST tab, EXP-18). */
export type TabKind = 'graphql' | 'http';

export const PLUGIN_API_VERSION = 1;

export interface ExplorerPlugin {
  /** Unique per explorer. Namespaces storage, tab meta, badges and commands. Built-in ids: documentation, history, explorer. */
  id: string;
  /** Sidebar tooltip. */
  title: string;
  /** SVG markup (rendered as HTML: only trusted, static markup) or a component. */
  icon?: string | Component;
  /** Must be 1. The explorer skips a plugin with another version and warns in the console. */
  apiVersion: number;
  /** Sidebar panel. Receives the `api` prop. Without a panel the plugin has no sidebar button. */
  panel?: Component;
  /** Runs once per explorer instance, before the first render. May return a dispose function. */
  setup?: (api: ExplorerPluginApi) => void | (() => void);
  /** Turns on REST tabs (EXP-18), as the host's `rest` prop does. For plugins that open or save REST requests. */
  rest?: boolean;
}

/** A tab as plugins see it. A snapshot: change tabs through `api.tabs`, never by writing to this object. */
export interface PluginTab {
  readonly id: string;
  readonly title: string;
  readonly kind: TabKind;
  /** GraphQL tabs: the query. REST tabs: the body text (also in `body`). */
  readonly query: string;
  readonly variables: string;
  /** Header editor text. Credential headers are never stored with tabs, but they are here while the tab is open. */
  readonly headers: string;
  readonly operationName: string | null;
  /** REST tabs only (`undefined` on GraphQL tabs). */
  readonly method?: HttpMethod;
  readonly url?: string;
  readonly bodyType?: BodyType;
  readonly body?: string;
  /** Form rows without files: a file row's `value` is the file name. */
  readonly formFields?: readonly FormField[];
  /** The `binary` body's file name, or null. */
  readonly fileName?: string | null;
  /** This plugin's data for the tab (`null` when it has none). Stored with the tabs in localStorage. */
  readonly meta: unknown;
  /** This plugin's badge on the tab (`null` when none). */
  readonly badge: string | null;
  readonly active: boolean;
}

export interface TabValues {
  /** `http` opens a REST tab; on `update`, changes the tab's kind. Default for `open`: `graphql`. */
  kind?: TabKind;
  query?: string;
  variables?: string;
  headers?: string;
  operationName?: string | null;
  /** REST tabs (EXP-18). `body` is the same as `query`; when both are given, `body` wins. */
  method?: HttpMethod;
  url?: string;
  bodyType?: BodyType;
  body?: string;
  /** File rows keep only their name; the user picks the file. */
  formFields?: FormField[];
  fileName?: string | null;
}

export interface OpenTabOptions {
  /** This plugin's data for the new tab, stored with it (JSON-serializable). */
  meta?: unknown;
  /**
   * Focus a tab that already holds this content instead of opening another: `true` matches a tab whose meta is
   * JSON-equal to `meta`; a function matches any tab it returns true for.
   */
  focusExisting?: boolean | ((tab: PluginTab) => boolean);
}

/**
 * A request as the editors hold it, before host headers are added. For a REST request (`kind: 'http'`) `query`
 * holds the body too, so a hook written for GraphQL that fills `query` and `headers` also works for REST; a hook
 * that only knows GraphQL may check `kind` and return early.
 */
export interface ExplorerRequest {
  /** `graphql` when absent (hooks written before 0.4.0 never see `http` unless REST tabs are on). */
  kind?: TabKind;
  query: string;
  variables: Record<string, unknown> | undefined;
  /** Header editor headers only; host `headers` are added after the hooks and never passed to them. */
  headers: Record<string, unknown> | undefined;
  operationName: string | null;
  /** REST requests only. */
  method?: HttpMethod;
  url?: string;
  bodyType?: BodyType;
  body?: string;
  /** With the chosen `File` in `file` for file rows. Files are never stored. */
  formFields?: FormField[];
  /** The `binary` body. */
  file?: File;
}

/**
 * Runs before every request, in plugin order. Return changed values (or nothing to keep them). Throw to stop the
 * request: the error message is shown in the response pane.
 */
export type BeforeRequestHook = (request: ExplorerRequest) => ExplorerRequest | void | Promise<ExplorerRequest | void>;

export interface ExplorerResponse {
  kind?: TabKind;
  query: string;
  variables: Record<string, unknown> | undefined;
  operationName: string | null;
  /** The result (for a stream: one payload). Absent when the request failed. */
  result?: unknown;
  /** Error text when the request failed. */
  error?: string;
  /** Milliseconds since the request started. */
  durationMs: number;
  /** True for subscriptions and other multi-payload results; the hook then runs once per payload. */
  stream: boolean;
  /** REST requests only: the request, and the response status and headers (names in lower case). */
  method?: HttpMethod;
  url?: string;
  status?: number;
  responseHeaders?: Record<string, string>;
}

export type AfterResponseHook = (response: ExplorerResponse) => void;

export interface ExplorerCommand {
  /** Unique within the plugin. */
  id: string;
  /** Shown in the keyboard shortcuts dialog. */
  title: string;
  /** For example `Ctrl+S` or `Ctrl+Shift+K`. `Ctrl` also matches Cmd on macOS. */
  keys: string;
  run: () => void;
}

/** A button in the editor toolbar, after the Execute button, drawn like the Prettify and Copy buttons. */
export interface ExplorerToolbarItem {
  /** Unique within the plugin. */
  id: string;
  /** Tooltip and accessible name. */
  title: string;
  /** SVG markup (trusted, static). */
  icon: string;
  run: () => void;
  /** Shown only while this returns true. Reactive: may read `api.ui.visiblePanel`, `api.tabs.active`, ... */
  visible?: () => boolean;
}

/** One item of `ExplorerTree`. */
export interface ExplorerTreeItem {
  id: string;
  label: string;
  /** Present (even empty) for items that can open, such as folders. */
  children?: ExplorerTreeItem[];
  /** Small text after the label (for example a count). */
  hint?: string;
}

export interface ExplorerPluginApi {
  readonly apiVersion: 1;
  /** The plugin's own id. */
  readonly pluginId: string;

  tabs: {
    /** All tabs, reactive (read inside a computed, a watcher or a template to track changes). */
    readonly list: readonly PluginTab[];
    readonly active: PluginTab | null;
    /** Opens a tab with these values and returns its id (or focuses a matching tab, see `focusExisting`). */
    open(values: TabValues, options?: OpenTabOptions): string;
    /** Changes a tab's values. `meta` replaces this plugin's meta (`null` removes it). */
    update(id: string, values: TabValues & { meta?: unknown }): void;
    focus(id: string): void;
    /** A short text after the tab title (for example `•` for unsaved changes), or `null` to remove it. Not stored. */
    setBadge(id: string, badge: string | null): void;
    /** Called after any tab change. Returns a function that removes the listener. */
    onChange(fn: (tabs: readonly PluginTab[]) => void): () => void;
  };

  requests: {
    onBeforeRequest(fn: BeforeRequestHook): () => void;
    onAfterResponse(fn: AfterResponseHook): () => void;
  };

  ui: {
    /** A component in the session header, next to the tabs. Receives the `api` prop. */
    addHeaderItem(component: Component): () => void;
    /** A button in the editor toolbar, after the Execute button. */
    addToolbarItem(item: ExplorerToolbarItem): () => void;
    /** A keyboard shortcut that works anywhere in the explorer, listed in the shortcuts dialog. */
    addCommand(command: ExplorerCommand): () => void;
    /** Id of the open sidebar panel, or null. Reactive. */
    readonly visiblePanel: string | null;
    /** Shows a plugin's panel (`null` closes the panel). Default: this plugin. */
    openPanel(id?: string | null): void;
    /** A short message in the corner of the explorer. */
    notify(text: string, kind?: 'info' | 'error'): void;
  };

  /** localStorage under `<storageKey>:plugin:<id>:`; memory only when storage is blocked. */
  storage: {
    get<T = unknown>(key: string): T | null;
    /** Returns false when the value could not be stored (quota, blocked storage). */
    set(key: string, value: unknown): boolean;
    remove(key: string): void;
  };

  host: {
    /** Resolves the host `headers` prop, for the plugin's own HTTP calls. Never stored by the explorer. */
    getHeaders(): Promise<Record<string, string>>;
    /** The `url` prop. */
    readonly url: string;
    /** The endpoint requests go to (differs from `url` when the user typed another one). */
    readonly endpoint: string;
    /** The introspected schema, reactive; null until loaded. Read-only. */
    readonly schema: GraphQLSchema | null;
  };
}

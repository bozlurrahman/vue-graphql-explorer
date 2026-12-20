// Installs the built-in panels and the host's plugins (EXP-16) into the plugin store, and builds each plugin's
// `ExplorerPluginApi`. Called once from GraphiQLInterface.vue; everything runs in the explorer's effect scope, so
// watchers and plugin dispose functions end when the explorer unmounts.
import { computed, markRaw, onScopeDispose, watch, type Component } from 'vue-demi';
import { DOC_EXPLORER_PLUGIN, EXPLORER_PLUGIN, HISTORY_PLUGIN, type TabState } from '../lib/explorer';
import { useEditorStore } from '../stores/editor';
import { useEndpointStore } from '../stores/endpoint';
import { useExecutionStore } from '../stores/execution';
import { usePluginStore, type PanelEntry, type ParsedKeys } from '../stores/plugin';
import { useExplorerRegistry } from '../stores/registry';
import { useSchemaStore } from '../stores/schema';
import { useStorageStore } from '../stores/storage';
import { resolveHeaders } from '../composables/useExplorerFetcher';
import type { TabValuesInput } from '../stores/editor';
import { formFieldsForStorage, isBodyType, isHttpMethod, normalizeFormFields } from '../lib/http';
import {
  PLUGIN_API_VERSION,
  type ExplorerCommand,
  type ExplorerPlugin,
  type ExplorerPluginApi,
  type ExplorerToolbarItem,
  type PluginTab,
} from '../types/plugin';

const BUILT_IN = [DOC_EXPLORER_PLUGIN, HISTORY_PLUGIN, EXPLORER_PLUGIN];

/** Shortcuts the explorer itself uses; plugins cannot take them. */
const RESERVED_KEYS = ['Ctrl+Enter', 'Ctrl+Shift+P', 'Ctrl+/', 'Ctrl+Space'];

function warn(message: string) {
  console.warn(`[vue-graphql-explorer] ${message}`);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Parses `Ctrl+Shift+S`. Returns null when there is no key or no Ctrl/Alt (plain keys would break typing). */
export function parseKeys(keys: string): ParsedKeys | null {
  const parts = String(keys)
    .split('+')
    .map(p => p.trim())
    .filter(Boolean);
  const key = parts.pop();
  if (!key) return null;
  const mods = parts.map(p => p.toLowerCase());
  const parsed: ParsedKeys = {
    ctrl: mods.some(m => m === 'ctrl' || m === 'cmd' || m === 'meta' || m === 'mod'),
    shift: mods.includes('shift'),
    alt: mods.includes('alt') || mods.includes('option'),
    key: key.toLowerCase() === 'space' ? ' ' : key.toLowerCase(),
  };
  return parsed.ctrl || parsed.alt ? parsed : null;
}

export function sameKeys(a: ParsedKeys, b: ParsedKeys): boolean {
  return a.ctrl === b.ctrl && a.shift === b.shift && a.alt === b.alt && a.key === b.key;
}

export function matchesKeys(event: KeyboardEvent, keys: ParsedKeys): boolean {
  return (
    (event.ctrlKey || event.metaKey) === keys.ctrl &&
    event.shiftKey === keys.shift &&
    event.altKey === keys.alt &&
    event.key.toLowerCase() === keys.key
  );
}

function isPlugin(value: unknown): value is ExplorerPlugin {
  const p = value as ExplorerPlugin;
  return !!p && typeof p === 'object' && typeof p.id === 'string' && p.id.trim() !== '' && typeof p.title === 'string';
}

export function installPlugins(hostPlugins: readonly ExplorerPlugin[] | undefined): void {
  const registry = useExplorerRegistry();
  const pluginStore = usePluginStore();
  // History's panel uses the plugin API for tabs (EXP-16 dogfood); its recording and storage stay in the history
  // store, so stored history keeps its keys and the editor text with {{placeholders}}.
  const entries: PanelEntry[] = BUILT_IN.map(p => ({
    ...p,
    api: p.id === HISTORY_PLUGIN.id ? registry.scope.run(() => createPluginApi(p.id))! : null,
    error: null,
  }));
  const accepted: { plugin: ExplorerPlugin; api: ExplorerPluginApi }[] = [];

  for (const plugin of hostPlugins ?? []) {
    if (!isPlugin(plugin)) {
      warn('a plugin without an `id` and a `title` was skipped.');
      continue;
    }
    if (plugin.apiVersion !== PLUGIN_API_VERSION) {
      warn(
        `plugin "${plugin.id}" needs plugin API version ${plugin.apiVersion}; this explorer has version 1. Skipped.`,
      );
      continue;
    }
    if (entries.some(e => e.id === plugin.id) || accepted.some(a => a.plugin.id === plugin.id)) {
      warn(`plugin id "${plugin.id}" is already in use. Skipped.`);
      continue;
    }
    const api = registry.scope.run(() => createPluginApi(plugin.id))!;
    accepted.push({ plugin, api });
    if (plugin.rest === true) useEditorStore().restFromPlugins = true;
    pluginStore.apis[plugin.id] = api;
    if (plugin.panel) {
      entries.push({
        id: plugin.id,
        title: plugin.title,
        icon: plugin.icon ?? '',
        content: plugin.panel,
        api,
        error: null,
      });
    }
  }

  pluginStore.registerPlugins(entries);

  for (const { plugin, api } of accepted) {
    if (!plugin.setup) continue;
    try {
      const dispose = registry.scope.run(() => plugin.setup!(api));
      if (typeof dispose === 'function') {
        registry.scope.run(() =>
          onScopeDispose(() => {
            try {
              dispose();
            } catch (error) {
              warn(`plugin "${plugin.id}" failed to dispose: ${errorText(error)}`);
            }
          }),
        );
      }
    } catch (error) {
      // Only this plugin stops: its hooks, header items and commands go, its panel shows the error.
      pluginStore.removePlugin(plugin.id);
      pluginStore.setError(plugin.id, `Plugin "${plugin.title}" failed to start: ${errorText(error)}`);
      warn(`plugin "${plugin.id}" failed to start: ${errorText(error)}`);
    }
  }
}

/** Builds one plugin's API. Runs in the explorer's effect scope. */
export function createPluginApi(pluginId: string): ExplorerPluginApi {
  const editor = useEditorStore();
  const execution = useExecutionStore();
  const pluginStore = usePluginStore();
  const storage = useStorageStore();
  const schema = useSchemaStore();
  const endpoint = useEndpointStore();
  const options = useExplorerRegistry().options;

  const toPluginTab = (tab: TabState, index: number): PluginTab =>
    Object.freeze({
      id: tab.id,
      title: tab.title,
      kind: tab.kind === 'http' ? 'http' : 'graphql',
      query: tab.query ?? '',
      variables: tab.variables ?? '',
      headers: tab.headers ?? '',
      operationName: tab.operationName,
      ...(tab.kind === 'http'
        ? {
            method: tab.method,
            url: tab.url ?? '',
            bodyType: tab.bodyType,
            body: tab.query ?? '',
            formFields: Object.freeze(formFieldsForStorage(tab.formFields)),
            fileName: tab.fileName ?? null,
          }
        : {}),
      meta: copy(tab.meta?.[pluginId] ?? null),
      badge: tab.badges?.[pluginId] ?? null,
      active: index === editor.activeTabIndex,
    });

  const list = computed<readonly PluginTab[]>(() => Object.freeze(editor.tabs.map(toPluginTab)));
  const active = computed(() => list.value.find(tab => tab.active) ?? null);

  const focus = (id: string) => {
    const index = editor.tabs.findIndex(tab => tab.id === id);
    if (index === -1 || index === editor.activeTabIndex) return;
    // Same as a click on the tab: a running request belongs to the tab being left.
    if (execution.isSubscribed || execution.isFetching) execution.stop();
    editor.changeTab(index);
  };

  const prefix = `plugin:${pluginId}:`;

  const api: ExplorerPluginApi = {
    apiVersion: 1,
    pluginId,
    tabs: {
      get list() {
        return list.value;
      },
      get active() {
        return active.value;
      },
      open(values, openOptions = {}) {
        const { meta, focusExisting } = openOptions;
        if (focusExisting) {
          const metaJson = JSON.stringify(meta ?? null);
          const match =
            typeof focusExisting === 'function'
              ? list.value.find(tab => focusExisting(tab))
              : list.value.find(tab => tab.meta !== null && JSON.stringify(tab.meta) === metaJson);
          if (match) {
            focus(match.id);
            return match.id;
          }
        }
        if (execution.isSubscribed || execution.isFetching) execution.stop();
        return editor.openTab(
          textValues(values as Record<string, unknown>),
          meta === undefined ? undefined : { [pluginId]: copy(meta) },
        );
      },
      update(id, values) {
        const extra = 'meta' in values ? { meta: { [pluginId]: copy(values.meta ?? null) } } : {};
        editor.updateTab(id, textValues(values as Record<string, unknown>), extra);
      },
      focus,
      setBadge(id, badge) {
        editor.updateTab(id, {}, { badges: { [pluginId]: badge ? String(badge) : null } });
      },
      onChange(fn) {
        return watch(list, tabs => {
          try {
            fn(tabs);
          } catch (error) {
            warn(`plugin "${pluginId}" tab listener failed: ${errorText(error)}`);
          }
        });
      },
    },
    requests: {
      onBeforeRequest(fn) {
        return pluginStore.add('beforeRequest', { pluginId, value: fn });
      },
      onAfterResponse(fn) {
        return pluginStore.add('afterResponse', { pluginId, value: fn });
      },
    },
    ui: {
      addHeaderItem(component: Component) {
        return pluginStore.add('headerItems', { pluginId, value: markRaw(component) });
      },
      addToolbarItem(item: ExplorerToolbarItem) {
        if (!item || typeof item.run !== 'function' || typeof item.icon !== 'string') {
          warn(`plugin "${pluginId}" toolbar item "${item?.id}" needs an SVG icon string and a run function.`);
          return () => {};
        }
        return pluginStore.add('toolbarItems', { pluginId, value: { ...item } });
      },
      get visiblePanel() {
        return pluginStore.visiblePlugin?.id ?? null;
      },
      addCommand(command: ExplorerCommand) {
        const parsed = parseKeys(command?.keys);
        if (!parsed || typeof command.run !== 'function') {
          warn(`plugin "${pluginId}" command "${command?.id}" needs keys with Ctrl or Alt and a run function.`);
          return () => {};
        }
        const taken =
          RESERVED_KEYS.some(k => sameKeys(parseKeys(k)!, parsed)) ||
          pluginStore.commands.some(c => sameKeys(c.parsed, parsed));
        if (taken) {
          warn(`plugin "${pluginId}" command "${command.id}": ${command.keys} is already in use.`);
          return () => {};
        }
        return pluginStore.addCommand({ ...command, pluginId, parsed });
      },
      openPanel(id = pluginId) {
        pluginStore.setVisiblePlugin(id);
      },
      notify(text, kind = 'info') {
        pluginStore.notify(text, kind === 'error' ? 'error' : 'info');
      },
    },
    storage: {
      get<T = unknown>(key: string) {
        return copy(storage.get(prefix + key)) as T | null;
      },
      set(key, value) {
        const result = storage.set(prefix + key, copy(value) as any);
        return !result?.error;
      },
      remove(key) {
        storage.remove(prefix + key);
      },
    },
    host: {
      getHeaders: () => resolveHeaders(options.headers),
      get url() {
        return options.url;
      },
      get endpoint() {
        return endpoint.url;
      },
      get schema() {
        return schema.schema;
      },
    },
  };
  return markRaw(api);
}

function textValues(values: Record<string, unknown> | null | undefined): TabValuesInput {
  const out: TabValuesInput = {};
  if (!values || typeof values !== 'object') return out;
  if (values.kind === 'http' || values.kind === 'graphql') out.kind = values.kind;
  if (typeof values.query === 'string') out.query = values.query;
  if (typeof values.body === 'string') out.query = values.body;
  if (typeof values.variables === 'string') out.variables = values.variables;
  if (typeof values.headers === 'string') out.headers = values.headers;
  if ('operationName' in values) {
    out.operationName = typeof values.operationName === 'string' ? values.operationName : null;
  }
  if (isHttpMethod(values.method)) out.method = values.method;
  if (typeof values.url === 'string') out.url = values.url;
  if (isBodyType(values.bodyType)) out.bodyType = values.bodyType;
  // Plugins never hand files in: rows keep key, value (the file name) and type.
  if (Array.isArray(values.formFields)) out.formFields = formFieldsForStorage(normalizeFormFields(values.formFields));
  if ('fileName' in values) out.fileName = typeof values.fileName === 'string' ? values.fileName : null;
  return out;
}

/** JSON copy: plugins get and store plain data, never live objects of the explorer or of another plugin. */
function copy<T>(value: T): T {
  return value === null || value === undefined ? value : JSON.parse(JSON.stringify(value));
}

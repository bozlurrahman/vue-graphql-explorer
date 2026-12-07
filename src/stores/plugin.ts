// Sidebar panels and the plugin registry (EXP-16): built-in panels, host plugins from the `plugins` prop, and what
// host plugins add (request hooks, header items, commands, notices). `src/plugins/install.ts` fills it.
import { defineExplorerStore, type ExplorerStore } from './registry';
import { markRaw, ref, shallowRef, type Component } from 'vue-demi';
import type { GraphiQLPlugin } from '../lib/explorer';
import type {
  AfterResponseHook,
  BeforeRequestHook,
  ExplorerCommand,
  ExplorerPluginApi,
  ExplorerToolbarItem,
} from '../types/plugin';

/** One sidebar button and its panel. Built-in panels have no `api`. */
export interface PanelEntry extends GraphiQLPlugin {
  /** Set for host plugins: the panel receives it as the `api` prop. */
  api: ExplorerPluginApi | null;
  /** Set when the plugin failed (setup or panel render); the panel then shows this text. */
  error: string | null;
}

export interface Registered<T> {
  pluginId: string;
  value: T;
}

export interface Notice {
  id: number;
  text: string;
  kind: 'info' | 'error';
}

export interface ParsedKeys {
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  key: string;
}

export interface RegisteredCommand extends ExplorerCommand {
  pluginId: string;
  parsed: ParsedKeys;
}

function pluginStoreSetup() {
  const plugins = ref<PanelEntry[]>([]);
  const visiblePlugin = ref<PanelEntry | null>(null);
  // Functions and components: kept raw (Vue 2's reactive() would walk into components).
  const beforeRequest = shallowRef<Registered<BeforeRequestHook>[]>([]);
  const afterResponse = shallowRef<Registered<AfterResponseHook>[]>([]);
  const headerItems = shallowRef<Registered<Component>[]>([]);
  const toolbarItems = shallowRef<Registered<ExplorerToolbarItem>[]>([]);
  const commands = shallowRef<RegisteredCommand[]>([]);
  const notices = ref<Notice[]>([]);
  // Every accepted host plugin's API by id (also plugins without a panel). Raw: never observed.
  const apis = markRaw({} as Record<string, ExplorerPluginApi>);
  let noticeId = 0;

  function findPlugin(plugin: PanelEntry | string | null) {
    if (!plugin) return null;
    return plugins.value.find(p => (typeof plugin === 'string' ? p.id === plugin : p === plugin)) || null;
  }

  function setVisiblePlugin(plugin: PanelEntry | string | null) {
    const newPlugin = findPlugin(plugin);
    if (visiblePlugin.value === newPlugin) return;
    visiblePlugin.value = newPlugin;
  }

  function registerPlugins(entries: PanelEntry[]) {
    plugins.value = entries.map(entry => ({
      ...entry,
      icon: typeof entry.icon === 'string' ? entry.icon : entry.icon && markRaw(entry.icon),
      content: entry.content && markRaw(entry.content),
      // `api` is already raw (createPluginApi).
    }));
  }

  function setError(id: string, error: string) {
    const entry = findPlugin(id);
    if (entry) entry.error = error;
  }

  const lists = { beforeRequest, afterResponse, headerItems, toolbarItems };

  /** Adds an item to one of the plugin lists and returns a function that removes it again. */
  function add<K extends keyof typeof lists>(name: K, item: (typeof lists)[K]['value'][number]): () => void {
    const list = lists[name] as { value: unknown[] };
    list.value = [...list.value, item];
    return () => {
      list.value = list.value.filter(x => x !== item);
    };
  }

  function addCommand(command: RegisteredCommand): () => void {
    commands.value = [...commands.value, command];
    return () => {
      commands.value = commands.value.filter(c => c !== command);
    };
  }

  /** Removes everything a plugin registered (when its setup fails). */
  function removePlugin(pluginId: string) {
    beforeRequest.value = beforeRequest.value.filter(x => x.pluginId !== pluginId);
    afterResponse.value = afterResponse.value.filter(x => x.pluginId !== pluginId);
    headerItems.value = headerItems.value.filter(x => x.pluginId !== pluginId);
    toolbarItems.value = toolbarItems.value.filter(x => x.pluginId !== pluginId);
    commands.value = commands.value.filter(x => x.pluginId !== pluginId);
  }

  function notify(text: string, kind: 'info' | 'error' = 'info', timeoutMs = 4000) {
    const notice = { id: ++noticeId, text: String(text), kind };
    notices.value = [...notices.value.slice(-4), notice];
    if (typeof window !== 'undefined') setTimeout(() => dismiss(notice.id), timeoutMs);
  }

  function dismiss(id: number) {
    notices.value = notices.value.filter(n => n.id !== id);
  }

  return {
    plugins,
    visiblePlugin,
    beforeRequest,
    afterResponse,
    headerItems,
    toolbarItems,
    commands,
    notices,
    apis,
    findPlugin,
    setVisiblePlugin,
    registerPlugins,
    setError,
    add,
    addCommand,
    removePlugin,
    notify,
    dismiss,
  };
}

export const usePluginStore: () => ExplorerStore<ReturnType<typeof pluginStoreSetup>> = defineExplorerStore(
  'plugin',
  pluginStoreSetup,
);

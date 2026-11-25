// src/stores/plugin.ts
import { defineExplorerStore, type ExplorerStore } from './registry';
import { ref } from 'vue-demi';
import { DOC_EXPLORER_PLUGIN, HISTORY_PLUGIN, type GraphiQLPlugin } from '../lib/explorer';

function pluginStoreSetup() {
  const plugins = ref<GraphiQLPlugin[]>([DOC_EXPLORER_PLUGIN, HISTORY_PLUGIN]);
  const visiblePlugin = ref<GraphiQLPlugin | null>(null);

  function findPlugin(plugin: GraphiQLPlugin | string | null) {
    if (!plugin) return null;

    return plugins.value.find(p => (typeof plugin === 'string' ? p.title === plugin : p === plugin)) || null;
  }

  function setVisiblePlugin(plugin: GraphiQLPlugin | string | null) {
    const newPlugin = findPlugin(plugin);

    if (visiblePlugin.value === newPlugin) return;

    visiblePlugin.value = newPlugin;
  }

  function initialize(initialVisible?: GraphiQLPlugin | string) {
    if (initialVisible) {
      visiblePlugin.value = findPlugin(initialVisible);
    }
  }

  function registerPlugins(pluginList: GraphiQLPlugin[]) {
    plugins.value = pluginList;
  }

  return {
    plugins,
    visiblePlugin,
    setVisiblePlugin,
    initialize,
    registerPlugins,
  };
}

export const usePluginStore: () => ExplorerStore<ReturnType<typeof pluginStoreSetup>> = defineExplorerStore(
  'plugin',
  pluginStoreSetup,
);

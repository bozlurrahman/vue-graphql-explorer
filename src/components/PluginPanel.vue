<!-- One sidebar panel. Host plugins get their `api` prop; a render error disables only that panel (EXP-16). -->
<script setup lang="ts">
import { onErrorCaptured } from 'vue-demi';
import type { PanelEntry } from '../stores/plugin';
import { usePluginStore } from '../stores/plugin';

const props = defineProps<{
  entry: PanelEntry;
}>();

const pluginStore = usePluginStore();

onErrorCaptured(error => {
  // Built-in panels keep Vue's normal error handling; a host plugin's error stays in its panel.
  if (!props.entry.api) return;
  const message = error instanceof Error ? error.message : String(error);
  pluginStore.setError(props.entry.id, `Plugin "${props.entry.title}" failed: ${message}`);
  console.warn(`[vue-graphql-explorer] plugin "${props.entry.id}" failed:`, error);
  return false;
});
</script>

<template>
  <div class="graphiql-plugin">
    <p v-if="entry.error" class="graphiql-plugin-error" role="alert">{{ entry.error }}</p>
    <component :is="entry.content" v-else-if="entry.api" :api="entry.api" />
    <component :is="entry.content" v-else />
  </div>
</template>

<style scoped>
.graphiql-plugin-error {
  color: hsl(var(--color-error));
  margin: 0;
}
</style>

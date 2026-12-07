<!-- Test plugin panel: shows what the api prop gives and opens a tab. -->
<script setup lang="ts">
import { computed } from 'vue-demi';
import type { ExplorerPluginApi } from '../../../src/plugin';

interface Props {
  api: ExplorerPluginApi;
}
const props = defineProps<Props>();
const count = computed(() => props.api.tabs.list.length);
const activeTitle = computed(() => props.api.tabs.active?.title ?? '');
const open = () =>
  props.api.tabs.open({ query: 'query Saved { tags { label } }' }, { meta: { id: 'r1' }, focusExisting: true });
</script>

<template>
  <div class="test-panel">
    <span class="test-plugin-id">{{ api.pluginId }}</span>
    <span class="test-tab-count">{{ count }}</span>
    <span class="test-active-title">{{ activeTitle }}</span>
    <button class="test-open" type="button" @click="open">open</button>
  </div>
</template>

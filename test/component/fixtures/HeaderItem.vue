<!-- Test header item: proves it gets the api prop. -->
<script setup lang="ts">
import type { ExplorerPluginApi } from '../../../src/plugin';

interface Props {
  api: ExplorerPluginApi;
}
defineProps<Props>();
</script>

<template>
  <span class="test-header-item">{{ api.pluginId }}</span>
</template>

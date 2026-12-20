<!-- URL bar of a REST tab (EXP-18): method select before the URL input. Enter sends the request. -->
<script setup lang="ts">
import { computed } from 'vue-demi';
import { HTTP_METHODS, type HttpMethod } from '../../lib/http';
import { useEditorStore } from '../../stores/editor';
import { useExecutionStore } from '../../stores/execution';

const editorStore = useEditorStore();
const execution = useExecutionStore();

const method = computed(() => editorStore.activeTab?.method ?? 'GET');
const url = computed(() => editorStore.activeTab?.url ?? '');

const setMethod = (event: Event) =>
  editorStore.updateActiveHttp({ method: (event.target as HTMLSelectElement).value as HttpMethod });
const setUrl = (event: Event) => editorStore.updateActiveHttp({ url: (event.target as HTMLInputElement).value });

function send() {
  if (!execution.isFetching) execution.run();
}
</script>

<template>
  <form class="graphiql-url-bar" novalidate @submit.prevent="send">
    <select class="graphiql-url-method" aria-label="HTTP method" :value="method" @change="setMethod">
      <option v-for="m in HTTP_METHODS" :key="m" :value="m">{{ m }}</option>
    </select>
    <input
      class="graphiql-url-input"
      type="text"
      spellcheck="false"
      autocomplete="off"
      aria-label="Request URL"
      placeholder="https://api.example.com/users"
      :value="url"
      @input="setUrl"
    />
  </form>
</template>

<style scoped>
.graphiql-container .graphiql-url-bar {
  display: flex;
  gap: var(--px-8);
  padding: 0 var(--px-8) var(--px-8);
}

.graphiql-container .graphiql-url-method,
.graphiql-container .graphiql-url-input {
  background-color: hsl(var(--color-base));
  border: 1px solid hsla(var(--color-neutral), var(--alpha-background-heavy));
  border-radius: var(--border-radius-4);
  color: hsl(var(--color-neutral));
  font-family: var(--font-family-mono);
  font-size: var(--font-size-hint);
  padding: var(--px-6) var(--px-8);
}

.graphiql-container .graphiql-url-method {
  font-weight: var(--font-weight-medium, 500);
}

.graphiql-container .graphiql-url-input {
  flex: 1;
  min-width: 0;
}

.graphiql-container .graphiql-url-method:focus,
.graphiql-container .graphiql-url-input:focus {
  border-color: hsla(var(--color-neutral), var(--alpha-secondary));
  outline: none;
}
</style>

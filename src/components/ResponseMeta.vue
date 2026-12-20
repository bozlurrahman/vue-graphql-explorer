<!-- Line above the response: duration, size, stream events, and a copy button. -->
<script setup lang="ts">
import { computed, ref } from 'vue-demi';
import { useCopyText } from '../composables/useCopyText';
import { formatBytes, formatDuration } from '../lib/format';
import { useEditorStore } from '../stores/editor';
import { useExecutionStore } from '../stores/execution';
import { CopyIcon } from './icons';
import UnStyledButton from './UnStyledButton.vue';

const editorStore = useEditorStore();
const executionStore = useExecutionStore();
const { copied, copy } = useCopyText();

// REST runs (EXP-18): the status first, and a toggle for the response headers.
const status = computed(() => {
  const run = executionStore.lastRun;
  if (!run || run.status === undefined) return null;
  return { text: `${run.status}${run.statusText ? ' ' + run.statusText : ''}`, ok: run.status < 400 };
});
const responseHeaders = computed(() => Object.entries(executionStore.lastRun?.headers ?? {}));
const showHeaders = ref(false);

const summary = computed(() => {
  const run = executionStore.lastRun;
  if (!run) return '';
  const parts = [`${formatDuration(run.durationMs)}${run.stream ? ' to first event' : ''}`, formatBytes(run.bytes)];
  if (run.stream) parts.push(`${run.events} ${run.events === 1 ? 'event' : 'events'}`);
  return parts.join(' · ');
});

const copyResponse = () => copy('response', editorStore.responseEditor?.getValue());
</script>

<template>
  <!-- One root: Vue 2.7 needs it. -->
  <div class="graphiql-response-meta-root">
    <div class="graphiql-response-meta">
      <span v-if="status" class="graphiql-response-status" :class="{ error: !status.ok }">{{ status.text }}</span>
      <span class="graphiql-response-meta-summary" aria-live="polite">{{ summary }}</span>
      <UnStyledButton
        v-if="status"
        type="button"
        class="graphiql-response-headers-toggle"
        :aria-expanded="showHeaders ? 'true' : 'false'"
        @click="showHeaders = !showHeaders"
      >
        Headers ({{ responseHeaders.length }})
      </UnStyledButton>
      <UnStyledButton
        type="button"
        class="graphiql-response-copy"
        :aria-label="copied === 'response' ? 'Response copied' : 'Copy response'"
        :title="copied === 'response' ? 'Copied' : 'Copy response'"
        @click="copyResponse"
      >
        <CopyIcon aria-hidden="true" />
        <span>{{ copied === 'response' ? 'Copied' : 'Copy' }}</span>
      </UnStyledButton>
    </div>
    <dl v-if="status && showHeaders" class="graphiql-response-headers" aria-label="Response headers">
      <div v-for="[name, value] in responseHeaders" :key="name" class="graphiql-response-header">
        <dt>{{ name }}</dt>
        <dd>{{ value }}</dd>
      </div>
    </dl>
  </div>
</template>

<style scoped>
.graphiql-container .graphiql-response-status {
  color: hsl(var(--color-success, var(--color-primary)));
  font-weight: 500;
  margin-right: auto;
}

.graphiql-container .graphiql-response-status.error {
  color: hsl(var(--color-error));
}

.graphiql-container button.graphiql-response-headers-toggle {
  font-size: var(--font-size-hint);
  padding: var(--px-2) var(--px-6);
}

.graphiql-container .graphiql-response-header {
  display: contents;
}

.graphiql-container .graphiql-response-headers {
  display: grid;
  font-family: var(--font-family-mono);
  font-size: var(--font-size-hint);
  gap: var(--px-2) var(--px-12);
  grid-template-columns: max-content 1fr;
  margin: var(--px-4) var(--px-16) 0;
  max-height: 160px;
  overflow: auto;
}

.graphiql-container .graphiql-response-headers dt {
  color: hsla(var(--color-neutral), var(--alpha-secondary));
}

.graphiql-container .graphiql-response-headers dd {
  margin: 0;
  overflow-wrap: anywhere;
}

/* Line above the response: duration, size, events, copy */
.graphiql-container .graphiql-response-meta {
  align-items: center;
  color: hsla(var(--color-neutral), var(--alpha-secondary));
  display: flex;
  font-size: var(--font-size-hint);
  gap: var(--px-8);
  justify-content: flex-end;
  min-height: var(--px-24);
  padding: var(--px-4) var(--px-16) 0;
}

.graphiql-container .graphiql-response-meta button.graphiql-response-copy {
  align-items: center;
  display: flex;
  gap: var(--px-4);
  padding: var(--px-2) var(--px-6);
}

.graphiql-container .graphiql-response-copy > span:first-child {
  display: flex;
}

.graphiql-container .graphiql-response-copy :deep(svg) {
  display: block;
  height: var(--px-12);
  width: var(--px-12);
}
</style>

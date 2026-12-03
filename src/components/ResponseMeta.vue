<!-- Line above the response: duration, size, stream events, and a copy button. -->
<script setup lang="ts">
import { computed } from 'vue-demi';
import { useCopyText } from '../composables/useCopyText';
import { formatBytes, formatDuration } from '../lib/format';
import { useEditorStore } from '../stores/editor';
import { useExecutionStore } from '../stores/execution';
import { CopyIcon } from './icons';
import UnStyledButton from './UnStyledButton.vue';

const editorStore = useEditorStore();
const executionStore = useExecutionStore();
const { copied, copy } = useCopyText();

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
  <div class="graphiql-response-meta">
    <span class="graphiql-response-meta-summary" aria-live="polite">{{ summary }}</span>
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
</template>

<style scoped>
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

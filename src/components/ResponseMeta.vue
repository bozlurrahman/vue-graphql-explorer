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

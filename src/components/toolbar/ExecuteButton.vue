<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue-demi';
import PlayIcon from '../icons/play.svg?raw';
import StopIcon from '../icons/stop.svg?raw';
import { useEditorStore } from '../../stores/editor';
import { useExecutionStore } from '../../stores/execution';

const execution = useExecutionStore();
const editorStore = useEditorStore();

const showDropdown = ref(false);
const rootRef = ref<HTMLElement | null>(null);
const isRunning = computed(() => execution.isFetching || execution.isSubscribed);

const toggle = () => {
  // A REST request can be stopped while it runs (fetch abort); a GraphQL HTTP request cannot.
  if (editorStore.activeIsHttp) {
    if (isRunning.value) execution.stop();
    else execution.run();
    return;
  }
  if (execution.isFetching) return;

  if (editorStore.activeOperations.length < 2) {
    if (isRunning.value) {
      execution.stop();
    } else {
      execution.run();
    }
  } else {
    if (isRunning.value) {
      execution.stop();
    } else {
      showDropdown.value = !showDropdown.value;
      // Focus the first operation so the menu works from the keyboard.
      if (showDropdown.value) nextTick(() => rootRef.value?.querySelector<HTMLElement>('[role="menuitem"]')?.focus());
    }
  }
};

function runOperation(name?: string) {
  showDropdown.value = false;
  execution.run(name);
}

// Close on a click outside the button and menu, or on Escape.
function onDocumentPointer(event: Event) {
  if (showDropdown.value && !rootRef.value?.contains(event.target as Node)) showDropdown.value = false;
}
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') showDropdown.value = false;
}
onMounted(() => document.addEventListener('mousedown', onDocumentPointer));
onBeforeUnmount(() => document.removeEventListener('mousedown', onDocumentPointer));
</script>

<template>
  <div ref="rootRef" class="execute-root" @keydown="onKeydown">
    <button
      class="execute-btn"
      :class="{ running: isRunning }"
      :title="
        isRunning
          ? 'Stop execution'
          : editorStore.activeIsHttp
            ? 'Send request (Ctrl+Enter)'
            : 'Execute query (Ctrl+Enter)'
      "
      :aria-haspopup="editorStore.activeOperations.length > 1 ? 'menu' : undefined"
      :aria-expanded="editorStore.activeOperations.length > 1 ? showDropdown : undefined"
      @click="toggle"
    >
      <!-- eslint-disable-next-line vue/no-v-html -- static SVG icon bundled with the package -->
      <div v-if="isRunning" v-html="StopIcon"></div>
      <!-- eslint-disable-next-line vue/no-v-html -- static SVG icon bundled with the package -->
      <div v-else v-html="PlayIcon"></div>
    </button>
    <div v-if="showDropdown && editorStore.activeOperations.length > 1" class="execute-menu" role="menu">
      <button
        v-for="(operation, index) in editorStore.activeOperations"
        :key="index"
        type="button"
        role="menuitem"
        class="execute-menu-item"
        @click="runOperation(operation.name?.value)"
      >
        <span class="execute-menu-type">{{ 'operation' in operation ? operation.operation : 'fragment' }}</span>
        {{ operation.name?.value || 'Unnamed' }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.execute-root {
  position: relative;
}

.execute-btn {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: #007bff;
  color: white;
  border: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.2s;
}

.execute-btn.running {
  background: #dc3545;
}

.execute-btn:hover {
  opacity: 0.9;
}

/* Operation picker: opens below the button, aligned to its right edge so it stays inside the editor. */
.execute-menu {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 10;
  min-width: 180px;
  max-height: 240px;
  overflow-y: auto;
  padding: 4px;
  background: hsl(var(--color-base));
  border: 1px solid hsla(var(--color-neutral), var(--alpha-background-heavy));
  border-radius: var(--border-radius-8);
}

.execute-menu-item {
  display: flex;
  align-items: baseline;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  background: none;
  border: none;
  border-radius: var(--border-radius-4);
  color: hsl(var(--color-neutral));
  cursor: pointer;
  font: inherit;
  font-size: var(--font-size-inline-code);
  text-align: left;
  white-space: nowrap;
}

.execute-menu-item:hover,
.execute-menu-item:focus-visible {
  background: hsla(var(--color-neutral), var(--alpha-background-light));
  outline: none;
}

.execute-menu-type {
  width: 64px;
  flex-shrink: 0;
  color: hsla(var(--color-neutral), var(--alpha-secondary));
  font-size: var(--font-size-hint);
}
</style>

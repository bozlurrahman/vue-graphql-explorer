<!-- src/components/gql/Tabs.vue -->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue-demi';
import ToolTip from './ToolTip.vue';
import { CloseIcon, PlusIcon } from './icons';
import UnStyledButton from './UnStyledButton.vue';
import { useEditorStore } from '../stores/editor';
import { useExecutionStore } from '../stores/execution';

const editorStore = useEditorStore();
const executionStore = useExecutionStore();
const tabs = computed(() => editorStore.tabs);
const activeIndex = computed(() => editorStore.activeTabIndex);

// With REST tabs on (EXP-18), the add button opens a menu: GraphQL or REST.
const menuOpen = ref(false);
const addRef = ref<HTMLElement | null>(null);
const menuStyle = ref<Record<string, string>>({});

const addTab = () => {
  if (!editorStore.restEnabled) {
    editorStore.addTab();
    return;
  }
  menuOpen.value = !menuOpen.value;
  // Fixed position under the button: the tab list scrolls sideways and would clip the menu.
  const rect = addRef.value?.getBoundingClientRect();
  menuStyle.value = rect ? { top: `${rect.bottom + 4}px`, left: `${rect.left}px` } : {};
  if (menuOpen.value) nextTick(() => addRef.value?.querySelector<HTMLElement>('[role="menuitem"]')?.focus());
};

const addKind = (kind: 'graphql' | 'http') => {
  menuOpen.value = false;
  if (executionStore.isSubscribed || executionStore.isFetching) executionStore.stop();
  if (kind === 'http') editorStore.addHttpTab();
  else editorStore.addTab();
};

function onDocumentPointer(event: Event) {
  if (menuOpen.value && !addRef.value?.contains(event.target as Node)) menuOpen.value = false;
}
function onMenuKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') menuOpen.value = false;
}
onMounted(() => document.addEventListener('mousedown', onDocumentPointer));
onBeforeUnmount(() => document.removeEventListener('mousedown', onDocumentPointer));

const switchTab = (index: number) => {
  if (index === activeIndex.value) return; // ✅ no-op if same tab

  if (executionStore.isSubscribed || executionStore.isFetching) {
    executionStore.stop(); // ✅ only stop if something is actually running
  }

  editorStore.changeTab(index);
};

const closeTab = (index: number) => {
  editorStore.closeTab(index);
};

const draggingIndex = ref<number | null>(null);

function onDragStart(index: number) {
  draggingIndex.value = index;
}

function onDragOver(event: DragEvent, index: number) {
  event.preventDefault();

  if (draggingIndex.value === null || draggingIndex.value === index) return;

  const newValues = [...editorStore.tabs];
  const [moved] = newValues.splice(draggingIndex.value, 1);
  if (moved) newValues.splice(index, 0, moved);

  draggingIndex.value = index;
  editorStore.moveTab(newValues);
}

function onDragEnd() {
  draggingIndex.value = null;
}
</script>

<template>
  <ul class="graphiql-tabs" role="tablist">
    <li
      v-for="(tab, i) in tabs"
      :key="tab.id"
      class="graphiql-tab"
      :class="{ 'graphiql-tab-active': i === activeIndex }"
      draggable="true"
      role="tab"
      :aria-selected="i === activeIndex ? 'true' : undefined"
      @dragstart="onDragStart(i)"
      @dragover="onDragOver($event, i)"
      @dragend="onDragEnd"
    >
      <UnStyledButton type="button" class="graphiql-tab-button" @click="switchTab(i)">
        <span v-if="tab.kind === 'http'" class="graphiql-tab-kind">REST</span>
        {{ tab.title || 'Untitled' }}
        <span v-for="(badge, pluginId) in tab.badges" :key="pluginId" class="graphiql-tab-badge">{{ badge }}</span>
      </UnStyledButton>

      <ToolTip label="Close Tab">
        <UnStyledButton type="button" aria-label="Close Tab" class="graphiql-tab-close" @click.stop="closeTab(i)">
          <CloseIcon />
        </UnStyledButton>
      </ToolTip>
    </li>
    <li ref="addRef" class="graphiql-tab-add-item" role="presentation" @keydown="onMenuKeydown">
      <ToolTip label="Add tab">
        <UnStyledButton
          type="button"
          class="graphiql-tab-add"
          aria-label="Add tab"
          :aria-haspopup="editorStore.restEnabled ? 'menu' : undefined"
          :aria-expanded="editorStore.restEnabled ? (menuOpen ? 'true' : 'false') : undefined"
          @click="addTab"
        >
          <PlusIcon aria-hidden="true" />
        </UnStyledButton>
      </ToolTip>
      <div v-if="menuOpen" class="graphiql-tab-add-menu" role="menu" :style="menuStyle">
        <button type="button" role="menuitem" class="graphiql-tab-add-option" @click="addKind('graphql')">
          GraphQL request
        </button>
        <button type="button" role="menuitem" class="graphiql-tab-add-option" @click="addKind('http')">
          REST request
        </button>
      </div>
    </li>
  </ul>
</template>

<style scoped>
.graphiql-tabs {
  display: flex;
  align-items: center;
  overflow-x: auto;
  padding: var(--px-12);
}
.graphiql-tabs > :not(:first-child) {
  margin-left: var(--px-12);
}

.graphiql-tab {
  align-items: stretch;
  border-radius: var(--border-radius-8);
  color: hsla(var(--color-neutral), var(--alpha-secondary));
  display: flex;
}
/* The close button sits inside a ToolTip span, so these are descendant selectors. */
.graphiql-tab .graphiql-tab-close {
  visibility: hidden;
}
.graphiql-tab.graphiql-tab-active .graphiql-tab-close,
.graphiql-tab:hover .graphiql-tab-close,
.graphiql-tab:focus-within .graphiql-tab-close {
  visibility: unset;
}

.graphiql-tab.graphiql-tab-active {
  background-color: hsla(var(--color-neutral), var(--alpha-background-heavy));
  color: hsla(var(--color-neutral), 1);
}

.graphiql-tab-badge {
  margin-left: var(--px-4);
  opacity: 0.8;
}

button.graphiql-tab-button {
  padding: var(--px-4) 0 var(--px-4) var(--px-8);
}

button.graphiql-tab-close {
  align-items: center;
  display: flex;
  padding: var(--px-4) var(--px-8);
}
/* Icons render as <span><svg>, so the svg is not a direct child. */
button.graphiql-tab-close :deep(svg) {
  height: var(--px-8);
  width: var(--px-8);
}

/* REST tabs (EXP-18): kind label before the title, and the add menu */
.graphiql-tab-kind {
  border: 1px solid currentColor;
  border-radius: var(--border-radius-4);
  font-size: 10px;
  margin-right: var(--px-4);
  opacity: 0.7;
  padding: 0 var(--px-2);
}

.graphiql-tab-add-item {
  display: flex;
  list-style: none;
  position: relative;
}

.graphiql-tab-add-menu {
  background: hsl(var(--color-base));
  border: 1px solid hsla(var(--color-neutral), var(--alpha-background-heavy));
  border-radius: var(--border-radius-4);
  box-shadow: var(--popover-box-shadow, 0 2px 8px rgba(0, 0, 0, 0.15));
  display: flex;
  flex-direction: column;
  min-width: 160px;
  padding: var(--px-4);
  position: fixed;
  z-index: 30;
}

.graphiql-tab-add-option {
  background: none;
  border: 0;
  border-radius: var(--border-radius-4);
  color: hsl(var(--color-neutral));
  cursor: pointer;
  font: inherit;
  padding: var(--px-6) var(--px-8);
  text-align: left;
}

.graphiql-tab-add-option:hover,
.graphiql-tab-add-option:focus {
  background: hsla(var(--color-neutral), var(--alpha-background-light));
  outline: none;
}

/* The button to add a new tab */
button.graphiql-tab-add {
  height: 100%;
  padding: var(--px-4);
}

button.graphiql-tab-add > :deep(svg) {
  color: hsla(var(--color-neutral), var(--alpha-secondary));
  display: block;
  height: var(--px-16);
  width: var(--px-16);
}
</style>

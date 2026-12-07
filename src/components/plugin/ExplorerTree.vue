<!-- Tree list for plugins (EXP-16 building block), for example collections and folders.
     Controlled: the caller owns `expanded` and `selected` and updates them on the `toggle` and `select` events.
     Rendered flat (one row per visible item, indented by depth), so it needs no recursive component; keyboard:
     Up / Down move, Right opens or goes to the first child, Left closes or goes to the parent, Enter selects. -->
<script setup lang="ts">
import { computed, ref } from 'vue-demi';
import type { ExplorerTreeItem } from '../../types/plugin';

interface Props {
  items: ExplorerTreeItem[];
  expanded: string[];
  selected?: string | null;
  /** Accessible name of the tree. */
  label?: string;
}
const props = withDefaults(defineProps<Props>(), { selected: null, label: 'Tree' });
const emit = defineEmits<{
  (e: 'toggle', id: string): void;
  (e: 'select', id: string): void;
}>();

interface Row {
  item: ExplorerTreeItem;
  depth: number;
  parentId: string | null;
  isOpen: boolean;
  isGroup: boolean;
}

const rows = computed<Row[]>(() => {
  const out: Row[] = [];
  const open = new Set(props.expanded);
  const walk = (items: ExplorerTreeItem[], depth: number, parentId: string | null) => {
    for (const item of items) {
      const isGroup = Array.isArray(item.children);
      const isOpen = isGroup && open.has(item.id);
      out.push({ item, depth, parentId, isOpen, isGroup });
      if (isOpen) walk(item.children!, depth + 1, item.id);
    }
  };
  walk(props.items, 0, null);
  return out;
});

// Roving focus: one row is in the tab order.
const focusedId = ref<string | null>(null);
const tabStop = computed(() => focusedId.value ?? props.selected ?? rows.value[0]?.item.id ?? null);
const treeRef = ref<HTMLElement | null>(null);

function focusRow(id: string) {
  focusedId.value = id;
  const rowsEl = treeRef.value?.querySelectorAll<HTMLElement>('[data-id]') ?? [];
  Array.from(rowsEl)
    .find(el => el.dataset.id === id)
    ?.focus();
}

function onKeyDown(event: KeyboardEvent, index: number) {
  const row = rows.value[index]!;
  const move = (to: number) => {
    const target = rows.value[to];
    if (target) focusRow(target.item.id);
  };
  switch (event.key) {
    case 'ArrowDown':
      move(index + 1);
      break;
    case 'ArrowUp':
      move(index - 1);
      break;
    case 'ArrowRight':
      if (row.isGroup && !row.isOpen) emit('toggle', row.item.id);
      else if (row.isOpen) move(index + 1);
      break;
    case 'ArrowLeft':
      if (row.isOpen) emit('toggle', row.item.id);
      else if (row.parentId) focusRow(row.parentId);
      break;
    case 'Enter':
    case ' ':
      if (row.isGroup) emit('toggle', row.item.id);
      else emit('select', row.item.id);
      break;
    default:
      return;
  }
  event.preventDefault();
}

function onClick(row: Row) {
  focusedId.value = row.item.id;
  if (row.isGroup) emit('toggle', row.item.id);
  else emit('select', row.item.id);
}
</script>

<template>
  <ul ref="treeRef" class="graphiql-tree" role="tree" :aria-label="label">
    <li
      v-for="(row, index) in rows"
      :key="row.item.id"
      class="graphiql-tree-row"
      :class="{ 'graphiql-tree-selected': row.item.id === selected }"
      role="treeitem"
      :data-id="row.item.id"
      :aria-level="row.depth + 1"
      :aria-expanded="row.isGroup ? (row.isOpen ? 'true' : 'false') : undefined"
      :aria-selected="row.item.id === selected ? 'true' : undefined"
      :tabindex="row.item.id === tabStop ? 0 : -1"
      :style="{ paddingLeft: 8 + row.depth * 16 + 'px' }"
      @click="onClick(row)"
      @keydown="onKeyDown($event, index)"
      @focus="focusedId = row.item.id"
    >
      <span class="graphiql-tree-chevron" aria-hidden="true">{{ row.isGroup ? (row.isOpen ? '▾' : '▸') : '' }}</span>
      <span class="graphiql-tree-label">{{ row.item.label }}</span>
      <span v-if="row.item.hint" class="graphiql-tree-hint">{{ row.item.hint }}</span>
      <span class="graphiql-tree-actions" @click.stop>
        <slot name="actions" :item="row.item" />
      </span>
    </li>
  </ul>
</template>

<style scoped>
.graphiql-tree {
  list-style: none;
  margin: 0;
  padding: 0;
}

.graphiql-tree-row {
  align-items: center;
  border-radius: var(--border-radius-4);
  color: hsl(var(--color-neutral));
  cursor: pointer;
  display: flex;
  gap: var(--px-4);
  min-height: 28px;
  padding-right: var(--px-4);
}

.graphiql-tree-row:hover,
.graphiql-tree-row:focus-visible {
  background: hsla(var(--color-neutral), var(--alpha-background-light));
  outline: none;
}

.graphiql-tree-selected {
  background: hsla(var(--color-neutral), var(--alpha-background-medium));
}

.graphiql-tree-chevron {
  color: hsla(var(--color-neutral), var(--alpha-secondary));
  flex-shrink: 0;
  width: 12px;
}

.graphiql-tree-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.graphiql-tree-hint {
  color: hsla(var(--color-neutral), var(--alpha-secondary));
  font-size: var(--font-size-hint);
}

.graphiql-tree-actions {
  display: flex;
  gap: var(--px-2);
  opacity: 0;
}

.graphiql-tree-row:hover .graphiql-tree-actions,
.graphiql-tree-row:focus-within .graphiql-tree-actions,
.graphiql-tree-selected .graphiql-tree-actions {
  opacity: 1;
}
</style>

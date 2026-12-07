<!-- Test host for ExplorerTree: owns expanded and selected. -->
<script setup lang="ts">
import { ref } from 'vue-demi';
import { ExplorerTree, type ExplorerTreeItem } from '../../../src/plugin';

const items: ExplorerTreeItem[] = [
  {
    id: 'c1',
    label: 'Books',
    children: [
      { id: 'f1', label: 'Admin', children: [{ id: 'r2', label: 'Delete book' }] },
      { id: 'r1', label: 'List books', hint: 'query' },
    ],
  },
  { id: 'c2', label: 'Empty', children: [] },
];
const expanded = ref<string[]>([]);
const selected = ref<string | null>(null);
const toggle = (id: string) => {
  expanded.value = expanded.value.includes(id) ? expanded.value.filter(x => x !== id) : [...expanded.value, id];
};
const select = (id: string) => {
  selected.value = id;
};
</script>

<template>
  <div>
    <ExplorerTree
      :items="items"
      :expanded="expanded"
      :selected="selected"
      label="Collections"
      @toggle="toggle"
      @select="select"
    >
      <template #actions="{ item }">
        <button type="button" class="test-action">{{ item.id }}</button>
      </template>
    </ExplorerTree>
    <span class="test-selected">{{ selected }}</span>
  </div>
</template>

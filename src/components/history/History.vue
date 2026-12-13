<template>
  <section aria-label="History" class="graphiql-history">
    <div class="graphiql-history-header">
      <strong>History</strong>
      <UnStyledButton
        v-if="clearStatus || items.length > 0"
        type="button"
        class="graphiql-history-clear"
        :disabled="!items.length"
        @click="handleClearStatus"
      >
        {{ clearStatus ? { success: 'Cleared', error: 'Failed to clear' }[clearStatus] : 'Clear' }}
      </UnStyledButton>
    </div>

    <div class="graphiql-history-body">
      <p v-if="!favorites.length && !items.length" class="graphiql-history-empty">Queries you run show here.</p>

      <template v-if="favorites.length">
        <h3 class="graphiql-history-section">Favorites</h3>
        <ul class="graphiql-history-items">
          <HistoryItem v-for="item in favorites" :key="item.index" :item="item" :api="api" />
        </ul>
      </template>

      <template v-if="items.length">
        <h3 v-if="favorites.length" class="graphiql-history-section">Recent</h3>
        <ul class="graphiql-history-items">
          <HistoryItem v-for="item in items" :key="item.index" :item="item" :api="api" />
        </ul>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue-demi';
import HistoryItem from './HistoryItem.vue';
import UnStyledButton from '../UnStyledButton.vue';
import { useHistoryStore } from '../../stores/history';
import type { ExplorerPluginApi } from '../../types/plugin';

interface Props {
  /** Plugin API (EXP-16): history loads entries into the active tab through it. */
  api: ExplorerPluginApi;
}
defineProps<Props>();

// Not destructured: the store is reactive, and a destructured `items` would be a copy that never updates.
const historyStore = useHistoryStore();

const items = computed(() => {
  const reversed = historyStore.items
    .slice()
    .map((item, i) => ({ ...item, index: i }))
    .reverse();
  const favorites = reversed.filter(item => item.favorite);
  return favorites.length ? reversed.filter(item => !item.favorite) : reversed;
});

const favorites = computed(() =>
  historyStore.items
    .slice()
    .map((item, i) => ({ ...item, index: i }))
    .reverse()
    .filter(item => item.favorite),
);

const clearStatus = ref<'success' | 'error' | null>(null);

watch(clearStatus, newStatus => {
  if (newStatus) {
    setTimeout(() => {
      clearStatus.value = null;
    }, 2000);
  }
});

function handleClearStatus() {
  try {
    for (const item of items.value) {
      historyStore.deleteFromHistory(item, true);
    }
    clearStatus.value = 'success';
  } catch {
    clearStatus.value = 'error';
  }
}
</script>

<style scoped>
/* History panel: header like the doc explorer's, one row per query, actions on hover */
.graphiql-history {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.graphiql-history-header {
  align-items: center;
  border-bottom: 1px solid hsla(var(--color-neutral), var(--alpha-background-heavy));
  display: flex;
  justify-content: space-between;
  padding: var(--px-12);
}

.graphiql-history-header > button.graphiql-history-clear {
  color: hsla(var(--color-neutral), var(--alpha-secondary));
  font-size: var(--font-size-hint);
  padding: var(--px-4) var(--px-8);
}

.graphiql-history-header > button.graphiql-history-clear:hover {
  background: hsla(var(--color-neutral), var(--alpha-background-light));
  color: hsl(var(--color-neutral));
}

.graphiql-history-body {
  flex: 1;
  overflow-y: auto;
  padding: var(--px-8);
}

.graphiql-history-empty {
  color: hsla(var(--color-neutral), var(--alpha-secondary));
  font-size: var(--font-size-hint);
  margin: var(--px-8) var(--px-4);
}

.graphiql-history-section {
  color: hsla(var(--color-neutral), var(--alpha-secondary));
  font-size: var(--font-size-hint);
  font-weight: var(--font-weight-medium);
  margin: var(--px-8) var(--px-4) var(--px-4);
}

.graphiql-history-items {
  list-style: none;
  margin: 0;
  padding: 0;
}
</style>

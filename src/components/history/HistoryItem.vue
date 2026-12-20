<!-- components/HistoryItem.vue -->
<template>
  <li :class="clsx('graphiql-history-item', isEditable && 'editable')">
    <template v-if="isEditable">
      <input ref="inputRef" type="text" :value="item.label" placeholder="Type a label" @keydown="handleKeyDown" />
      <UnStyledButton type="button" class="graphiql-history-item-action" @click="handleSave">Save</UnStyledButton>
      <UnStyledButton type="button" class="graphiql-history-item-action" aria-label="Cancel" @click="handleClose">
        <CloseIcon aria-hidden="true" />
      </UnStyledButton>
    </template>
    <template v-else>
      <!-- Native titles, not ToolTip: its wrapper span would sit between the row's flex box and the buttons. -->
      <UnStyledButton
        type="button"
        class="graphiql-history-item-label"
        :title="displayName"
        @click="handleHistoryItemClick"
      >
        {{ displayName }}
      </UnStyledButton>
      <UnStyledButton
        type="button"
        class="graphiql-history-item-action"
        title="Edit label"
        aria-label="Edit label"
        @click="handleEditLabel"
      >
        <PenIcon aria-hidden="true" />
      </UnStyledButton>
      <UnStyledButton
        type="button"
        :class="clsx('graphiql-history-item-action', item.favorite && 'is-favorite')"
        :title="item.favorite ? 'Remove favorite' : 'Add favorite'"
        :aria-label="item.favorite ? 'Remove favorite' : 'Add favorite'"
        @click="handleToggleFavorite"
      >
        <component :is="item.favorite ? StarFilledIcon : StarIcon" aria-hidden="true" />
      </UnStyledButton>
      <UnStyledButton
        type="button"
        class="graphiql-history-item-action"
        title="Delete from history"
        aria-label="Delete from history"
        @click="handleDeleteItemFromHistory"
      >
        <TrashIcon aria-hidden="true" />
      </UnStyledButton>
    </template>
  </li>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue-demi';
import { clsx } from '../../lib/clsx';
import { formatQuery } from '../../lib/explorer';
import type { QueryStoreItem } from '../../stores/history';
import { CloseIcon, PenIcon, StarFilledIcon, StarIcon, TrashIcon } from '../icons';
import UnStyledButton from '../UnStyledButton.vue';
import type { ExplorerPluginApi } from '../../types/plugin';
import { useHistoryStore } from '../../stores/history';

interface Props {
  item: QueryStoreItem & { index?: number };
  api: ExplorerPluginApi;
}
const props = defineProps<Props>();

const { editLabel, toggleFavorite, deleteFromHistory, setActive } = useHistoryStore();

const inputRef = ref<HTMLInputElement | null>(null);
const isEditable = ref(false);

onMounted(() => {
  if (isEditable.value) {
    inputRef.value?.focus();
  }
});

watch(isEditable, value => {
  if (value) {
    nextTick(() => inputRef.value?.focus());
  }
});

const displayName = computed(
  () =>
    props.item.label ||
    (props.item.kind === 'http'
      ? `${props.item.method ?? 'GET'} ${props.item.url ?? ''}`
      : props.item.operationName || formatQuery(props.item.query)),
);

function handleSave() {
  isEditable.value = false;
  const { index, ...item } = props.item;
  editLabel({ ...item, label: inputRef.value?.value }, index);
}

function handleClose() {
  isEditable.value = false;
}

function handleEditLabel() {
  isEditable.value = true;
}

function handleHistoryItemClick() {
  // Through the plugin API: the active tab's state, title and editors change together.
  const { query, variables, headers, operationName } = props.item;
  const active = props.api.tabs.active;
  if (active && props.item.kind === 'http') {
    props.api.tabs.update(active.id, {
      kind: 'http',
      method: props.item.method,
      url: props.item.url ?? '',
      bodyType: props.item.bodyType,
      formFields: props.item.formFields ?? [],
      body: query ?? '',
      headers: headers ?? '',
    });
  } else if (active) {
    props.api.tabs.update(active.id, {
      kind: 'graphql',
      query: query ?? '',
      variables: variables ?? '',
      headers: headers ?? '',
      operationName: operationName ?? null,
    });
  }
  setActive(props.item);
}

function handleDeleteItemFromHistory() {
  deleteFromHistory(props.item);
}

function handleToggleFavorite() {
  toggleFavorite(props.item);
}

function handleKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    isEditable.value = false;
  } else if (e.key === 'Enter') {
    handleSave();
  }
}
</script>

<style scoped>
.graphiql-history-item {
  align-items: center;
  border-radius: var(--border-radius-4);
  color: hsla(var(--color-neutral), var(--alpha-secondary));
  display: flex;
  font-family: var(--font-family-mono);
  font-size: var(--font-size-inline-code);
  height: 30px;
}

.graphiql-history-item:hover,
.graphiql-history-item:focus-within,
.graphiql-history-item.editable {
  background: hsla(var(--color-neutral), var(--alpha-background-light));
  color: hsl(var(--color-neutral));
}

.graphiql-history-item > input {
  background: transparent;
  border: none;
  flex: 1;
  min-width: 0;
  outline: none;
  padding: 0 var(--px-8);
}

.graphiql-history-item > button.graphiql-history-item-label {
  flex: 1;
  background: none;
  min-width: 0;
  overflow: hidden;
  padding: 0 var(--px-8);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.graphiql-history-item > button.graphiql-history-item-action {
  background: none;
  display: flex;
  padding: var(--px-4);
}

.graphiql-history-item > button.graphiql-history-item-action:hover {
  color: hsl(var(--color-primary));
}

.graphiql-history-item-action :deep(svg) {
  height: 14px;
  width: 14px;
}

/* Actions show on hover or keyboard focus; a favorite keeps its star. */
.graphiql-history-item:not(:hover):not(:focus-within):not(.editable)
  > button:not(.graphiql-history-item-label):not(.is-favorite) {
  visibility: hidden;
}
</style>

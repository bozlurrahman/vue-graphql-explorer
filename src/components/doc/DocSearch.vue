<!-- Search over schema types and fields. Picking a result opens it in the doc explorer. -->
<script setup lang="ts">
import type { GraphQLField, GraphQLInputField, GraphQLNamedType, GraphQLSchema } from 'graphql';
import { isInputObjectType, isInterfaceType, isObjectType } from 'graphql';
import { computed, ref } from 'vue-demi';
import { useDocumentationStore } from '../../stores/documentation';
import { MagnifyingGlassIcon } from '../icons';

const props = defineProps<{ schema: GraphQLSchema }>();

const MAX_RESULTS = 20;

interface Result {
  key: string;
  type: GraphQLNamedType;
  field?: GraphQLField<unknown, unknown> | GraphQLInputField;
}

const docStore = useDocumentationStore();
const query = ref('');
const active = ref(0);
const listId = `graphiql-doc-search-${Math.random().toString(36).slice(2, 8)}`;

const types = computed(() => Object.values(props.schema.getTypeMap()).filter(type => !type.name.startsWith('__')));

const results = computed<{ types: Result[]; fields: Result[] }>(() => {
  const needle = query.value.trim().toLowerCase();
  if (!needle) return { types: [], fields: [] };

  const typeHits: Result[] = [];
  const fieldHits: Result[] = [];
  for (const type of types.value) {
    if (typeHits.length + fieldHits.length >= MAX_RESULTS) break;
    if (type.name.toLowerCase().includes(needle)) typeHits.push({ key: type.name, type });
    if (isObjectType(type) || isInterfaceType(type) || isInputObjectType(type)) {
      for (const field of Object.values(type.getFields())) {
        if (typeHits.length + fieldHits.length >= MAX_RESULTS) break;
        if (field.name.toLowerCase().includes(needle)) {
          fieldHits.push({ key: `${type.name}.${field.name}`, type, field });
        }
      }
    }
  }
  return { types: typeHits, fields: fieldHits };
});

const flat = computed(() => [...results.value.types, ...results.value.fields]);

function open(result: Result) {
  docStore.reset();
  docStore.push({ name: result.type.name, def: result.type });
  if (result.field) docStore.push({ name: result.field.name, def: result.field });
  query.value = '';
}

function onInput(event: Event) {
  query.value = (event.target as HTMLInputElement).value;
  active.value = 0;
}

function onKeyDown(event: KeyboardEvent) {
  const count = flat.value.length;
  if (event.key === 'ArrowDown' && count) {
    event.preventDefault();
    active.value = (active.value + 1) % count;
  } else if (event.key === 'ArrowUp' && count) {
    event.preventDefault();
    active.value = (active.value - 1 + count) % count;
  } else if (event.key === 'Enter' && count) {
    event.preventDefault();
    open(flat.value[active.value]);
  } else if (event.key === 'Escape') {
    query.value = '';
  }
}

const optionId = (index: number) => `${listId}-${index}`;
</script>

<template>
  <div class="graphiql-doc-explorer-search">
    <div class="graphiql-doc-explorer-search-input">
      <MagnifyingGlassIcon aria-hidden="true" />
      <input
        :value="query"
        type="search"
        role="combobox"
        aria-label="Search the schema"
        aria-autocomplete="list"
        :aria-expanded="query.trim() ? 'true' : 'false'"
        :aria-controls="listId"
        :aria-activedescendant="flat.length ? optionId(active) : undefined"
        placeholder="Search types and fields"
        spellcheck="false"
        autocomplete="off"
        @input="onInput"
        @keydown="onKeyDown"
      />
    </div>
    <ul v-if="query.trim()" :id="listId" role="listbox" aria-label="Search results">
      <li v-if="!flat.length" class="graphiql-doc-explorer-search-empty">No results</li>
      <template v-if="results.types.length">
        <li class="graphiql-doc-explorer-search-divider" role="presentation">Types</li>
        <li
          v-for="(result, i) in results.types"
          :id="optionId(i)"
          :key="result.key"
          role="option"
          :aria-selected="active === i ? 'true' : 'false'"
          :class="{ active: active === i }"
          @mousedown.prevent="open(result)"
        >
          <span class="graphiql-doc-explorer-search-type">{{ result.type.name }}</span>
        </li>
      </template>
      <template v-if="results.fields.length">
        <li class="graphiql-doc-explorer-search-divider" role="presentation">Fields</li>
        <li
          v-for="(result, i) in results.fields"
          :id="optionId(results.types.length + i)"
          :key="result.key"
          role="option"
          :aria-selected="active === results.types.length + i ? 'true' : 'false'"
          :class="{ active: active === results.types.length + i }"
          @mousedown.prevent="open(result)"
        >
          <span class="graphiql-doc-explorer-search-type">{{ result.type.name }}</span>
          <span class="graphiql-doc-explorer-search-field">.{{ result.field?.name }}</span>
        </li>
      </template>
    </ul>
  </div>
</template>

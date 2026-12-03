<!-- src/components/gql/Documentation.vue -->
<script setup lang="ts">
import type { GraphQLSchema } from 'graphql';
import { isType } from 'graphql';
import { computed } from 'vue-demi';
import type { ExplorerFieldDef } from '../lib/explorer';
import { useDocumentationStore } from '../stores/documentation';
import { useSchemaStore } from '../stores/schema';
import DocSearch from './doc/DocSearch.vue';
import FieldDocumentation from './doc/FieldDocumentation.vue';
import SchemaDocumentation from './doc/SchemaDocumentation.vue';
import TypeDocumentation from './doc/TypeDocumentation.vue';

const docStore = useDocumentationStore();
const schemaStore = useSchemaStore();

const current = computed(() => docStore.navStack.at(-1));

const goBack = () => docStore.pop();

// Vue 2.7 templates cannot hold TypeScript casts; casts live here.
const asSchema = (value: unknown) => value as GraphQLSchema;
const asField = (value: unknown) => value as ExplorerFieldDef;
</script>

<template>
  <div class="documentation">
    <div class="header">
      <button v-if="docStore.navStack.length > 1" class="back" @click="goBack">←</button>
      <strong>{{ current?.name || 'Schema' }}</strong>
    </div>

    <div class="content">
      <DocSearch v-if="schemaStore.schema && !schemaStore.isFetching" :schema="asSchema(schemaStore.schema)" />
      <div v-if="schemaStore.isFetching">Loading...</div>
      <div v-else-if="schemaStore.fetchError">{{ schemaStore.fetchError }}</div>
      <div v-else-if="!schemaStore.schema">No schema</div>
      <div v-else-if="docStore.navStack.length == 1">
        <SchemaDocumentation :schema="asSchema(schemaStore.schema)"></SchemaDocumentation>
      </div>
      <div v-else-if="isType(current?.def)">
        <TypeDocumentation :type="current?.def"></TypeDocumentation>
      </div>
      <div v-else-if="current?.def">
        <FieldDocumentation :field="asField(current.def)"></FieldDocumentation>
      </div>
    </div>
  </div>
</template>

<style scoped>
.documentation {
  height: 100%;
  display: flex;
  flex-direction: column;
}
.header {
  padding: 12px;
  border-bottom: 1px solid hsla(var(--color-neutral), var(--alpha-background-heavy));
  display: flex;
  align-items: center;
  gap: 12px;
}
.back {
  background: none;
  border: none;
  color: inherit;
  cursor: pointer;
}
.content {
  flex: 1;
  padding: 16px;
  overflow: auto;
}
/* :deep: the spaced elements are rendered by the type, field and schema documentation components. */
.content > div > :deep(*) {
  margin-bottom: var(--px-20);
}
</style>

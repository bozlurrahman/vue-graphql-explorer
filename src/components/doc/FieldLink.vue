<!-- components/gql/doc/FieldLink.vue -->
<template>
  <a class="graphiql-doc-explorer-field-name" href="#" @click.prevent="push">
    {{ field.name }}
  </a>
</template>

<script setup lang="ts">
import type { ExplorerFieldDef } from '../../lib/explorer';
import { useDocumentationStore } from '../../stores/documentation';

const props = defineProps<{
  field: ExplorerFieldDef;
}>();

const docStore = useDocumentationStore();

function push() {
  docStore.push({ name: props.field.name, def: props.field });
}
</script>

<style scoped>
a.graphiql-doc-explorer-field-name {
  color: hsl(var(--color-info));
  text-decoration: none;
}

a.graphiql-doc-explorer-field-name:hover {
  text-decoration: underline;
}

a.graphiql-doc-explorer-field-name:focus {
  outline: hsl(var(--color-info)) auto 1px;
}
</style>

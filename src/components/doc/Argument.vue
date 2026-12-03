<!-- components/gql/doc/Argument.vue -->
<template>
  <div v-if="!inline" class="graphiql-doc-explorer-argument">
    <span>
      <span class="graphiql-doc-explorer-argument-name">{{ arg.name }}:</span>

      <TypeLink :type="arg.type" />
      <DefaultValue v-if="showDefaultValue" :field="arg" />
    </span>
    <MarkdownContent v-if="arg.description" type="description" :markdown="arg.description" />
    <div v-if="arg.deprecationReason" class="graphiql-doc-explorer-argument-deprecation">
      <div class="graphiql-doc-explorer-argument-deprecation-label">Deprecated</div>
      <MarkdownContent type="deprecation" :markdown="arg.deprecationReason" />
    </div>
  </div>
  <span v-else>
    <span class="graphiql-doc-explorer-argument-name">{{ arg.name }}:</span>

    <TypeLink :type="arg.type" />
    <DefaultValue v-if="showDefaultValue" :field="arg" />
  </span>
</template>

<script setup lang="ts">
import type { GraphQLArgument } from 'graphql';
import DefaultValue from './DefaultValue.vue';
import MarkdownContent from './MarkdownContent.vue';
import TypeLink from './TypeLink.vue';

defineProps<{
  arg: GraphQLArgument;
  showDefaultValue?: boolean;
  inline?: boolean;
}>();
</script>

<style scoped>
.graphiql-doc-explorer-argument > * + * {
  margin-top: var(--px-12);
}

.graphiql-doc-explorer-argument-name {
  color: hsl(var(--color-secondary));
}

.graphiql-doc-explorer-argument-deprecation {
  background-color: hsla(var(--color-warning), var(--alpha-background-light));
  border: 1px solid hsl(var(--color-warning));
  border-radius: var(--border-radius-4);
  color: hsl(var(--color-warning));
  padding: var(--px-8);
}

.graphiql-doc-explorer-argument-deprecation-label {
  font-size: var(--font-size-hint);
  font-weight: var(--font-weight-medium);
}
</style>

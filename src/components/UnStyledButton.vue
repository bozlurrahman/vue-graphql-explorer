<!-- /components/gql/explorer/UnStyledButton.vue -->
<template>
  <button v-bind="$attrs" :class="buttonClasses" @click="handleClick">
    <slot />
  </button>
</template>

<script setup lang="ts">
import type { ButtonHTMLAttributes } from 'vue-demi';
import { computed } from 'vue-demi';
interface UnStyledButtonProps extends /* @vue-ignore */ ButtonHTMLAttributes {
  [key: string]: any;
}

const props = defineProps<UnStyledButtonProps>();
const emit = defineEmits<{
  (e: 'click', event: MouseEvent): void;
}>();
const buttonClasses = computed(() => ['graphiql-un-styled', props.class]);

const handleClick = (event: MouseEvent) => {
  emit('click', event);
};
</script>

<style scoped>
/* :where() keeps these at the lowest specificity, so a caller's class always overrides them. */
:where(.graphiql-un-styled) {
  all: unset;
  border-radius: var(--border-radius-4);
  cursor: pointer;
}
:where(.graphiql-un-styled):hover {
  background-color: hsla(var(--color-neutral), var(--alpha-background-light));
}
:where(.graphiql-un-styled):active {
  background-color: hsla(var(--color-neutral), var(--alpha-background-medium));
}
:where(.graphiql-un-styled):focus-visible {
  outline: hsla(var(--color-neutral), var(--alpha-background-heavy)) auto 1px;
}
</style>

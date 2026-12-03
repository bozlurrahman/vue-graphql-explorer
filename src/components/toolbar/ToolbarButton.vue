<script setup lang="ts">
defineProps<{
  label: string;
  active?: boolean;
}>();

const emit = defineEmits(['click']);
</script>

<template>
  <button class="toolbar-btn" :class="{ active }" :title="label" :aria-label="label" @click="emit('click', $event)">
    <slot />
  </button>
</template>

<style scoped>
.toolbar-btn {
  width: 36px;
  height: 36px;
  background: transparent;
  border: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--border-radius-4);
  color: hsla(var(--color-neutral), var(--alpha-secondary));
}

.toolbar-btn:hover {
  background: hsla(var(--color-neutral), var(--alpha-background-light));
  color: hsl(var(--color-neutral));
}

.toolbar-btn.active {
  background: hsla(var(--color-neutral), var(--alpha-background-medium));
  color: hsl(var(--color-neutral));
}

/* Plugin icons come in as HTML strings of different sizes. */
.toolbar-btn :deep(svg) {
  height: 18px;
  width: 18px;
}
</style>

<!-- Dialog for plugins (EXP-16 building block): the explorer's dialog look, portalled to <body>.
     Controlled: the host of the dialog owns `open` and closes it on the `close` event (Escape, overlay click). -->
<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useSlots, watch } from 'vue-demi';
import { vPortal } from '../../directives/portal';

interface Props {
  open: boolean;
  title: string;
  /** Width in px. Default 420. */
  width?: number;
}
const props = withDefaults(defineProps<Props>(), { width: 420 });
const emit = defineEmits<{ (e: 'close'): void }>();

const slots = useSlots();
const hasActions = () => !!slots.actions;
const dialogRef = ref<HTMLElement | null>(null);
let previousFocus: Element | null = null;

function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.stopPropagation();
    emit('close');
  }
}

watch(
  () => props.open,
  open => {
    if (typeof document === 'undefined') return;
    if (open) {
      previousFocus = document.activeElement;
      // Focus the first field or button, else the dialog itself.
      nextTick(() => {
        const first = dialogRef.value?.querySelector<HTMLElement>('input, select, textarea, button, [tabindex]');
        (first ?? dialogRef.value)?.focus();
      });
    } else if (previousFocus instanceof HTMLElement) {
      previousFocus.focus();
      previousFocus = null;
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  previousFocus = null;
});
</script>

<template>
  <div class="graphiql-contents">
    <!-- Portal to body: first child, always rendered. -->
    <div v-portal>
      <div v-if="open" class="graphiql-dialog-overlay" @click.self="emit('close')" @keydown="onKeyDown">
        <div
          ref="dialogRef"
          class="graphiql-dialog"
          role="dialog"
          aria-modal="true"
          :aria-label="title"
          tabindex="-1"
          :style="{ width: width + 'px' }"
          @click.stop
        >
          <h2>{{ title }}</h2>
          <slot />
          <div v-if="hasActions()" class="graphiql-dialog-actions">
            <slot name="actions" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

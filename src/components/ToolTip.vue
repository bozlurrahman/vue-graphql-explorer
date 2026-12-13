<script setup lang="ts">
import { vPortal } from '../directives/portal';
import { nextTick, onMounted, onUnmounted, ref } from 'vue-demi';

interface Props {
  label: string | number | null;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'bottom' | 'left' | 'right';
  sideOffset?: number;
}

const props = withDefaults(defineProps<Props>(), {
  align: 'start',
  side: 'bottom',
  sideOffset: 5,
});

const isVisible = ref(false);
const triggerRef = ref<HTMLElement | null>(null);
const tooltipRef = ref<HTMLElement | null>(null);

function show() {
  isVisible.value = true;
  updatePosition();
  // Again once v-show has made it visible: its size is needed to keep it inside the window.
  nextTick(updatePosition);
}

function hide() {
  isVisible.value = false;
}

function updatePosition() {
  if (!triggerRef.value || !tooltipRef.value) return;

  const triggerRect = triggerRef.value.getBoundingClientRect();
  const tooltipEl = tooltipRef.value;

  let top = 0;
  let left = 0;

  switch (props.side) {
    case 'top':
      top = triggerRect.top - tooltipEl.offsetHeight - props.sideOffset;
      break;
    case 'bottom':
      top = triggerRect.bottom + props.sideOffset;
      break;
    case 'left':
      left = triggerRect.left - tooltipEl.offsetWidth - props.sideOffset;
      break;
    case 'right':
      left = triggerRect.right + props.sideOffset;
      break;
  }

  if (props.side === 'top' || props.side === 'bottom') {
    if (props.align === 'start') {
      left = triggerRect.left;
    } else if (props.align === 'center') {
      left = triggerRect.left + triggerRect.width / 2 - tooltipEl.offsetWidth / 2;
    } else {
      left = triggerRect.right - tooltipEl.offsetWidth;
    }
  } else {
    if (props.align === 'start') {
      top = triggerRect.top;
    } else if (props.align === 'center') {
      top = triggerRect.top + triggerRect.height / 2 - tooltipEl.offsetHeight / 2;
    } else {
      top = triggerRect.bottom - tooltipEl.offsetHeight;
    }
  }

  // Keep it inside the window: flip to the other side when it would leave it, then clamp.
  const margin = 4;
  const width = tooltipEl.offsetWidth;
  const height = tooltipEl.offsetHeight;
  if (props.side === 'bottom' && top + height > window.innerHeight - margin) {
    top = triggerRect.top - height - props.sideOffset;
  } else if (props.side === 'top' && top < margin) {
    top = triggerRect.bottom + props.sideOffset;
  }
  top = Math.max(margin, Math.min(top, window.innerHeight - height - margin));
  left = Math.max(margin, Math.min(left, window.innerWidth - width - margin));

  tooltipEl.style.top = `${top}px`;
  tooltipEl.style.left = `${left}px`;
}

function onClickOutside(event: MouseEvent) {
  if (
    tooltipRef.value &&
    !tooltipRef.value.contains(event.target as Node) &&
    triggerRef.value &&
    !triggerRef.value.contains(event.target as Node)
  ) {
    hide();
  }
}

onMounted(() => {
  window.addEventListener('scroll', updatePosition);
  window.addEventListener('resize', updatePosition);
  document.addEventListener('click', onClickOutside);
});

onUnmounted(() => {
  window.removeEventListener('scroll', updatePosition);
  window.removeEventListener('resize', updatePosition);
  document.removeEventListener('click', onClickOutside);
});
</script>

<template>
  <span ref="triggerRef" @mouseenter="show" @mouseleave="hide" @focus="show" @blur="hide">
    <!-- Portal to body (was <Teleport>): first child, so slot updates never use it as an anchor. -->
    <div v-show="isVisible" ref="tooltipRef" v-portal class="graphiql-tooltip" role="tooltip">
      {{ label }}
    </div>
    <slot />
  </span>
</template>

<style scoped>
.graphiql-tooltip {
  position: fixed;
  /* Over the editors' own layers and over dialogs (overlay 9999), whose buttons have tooltips too. */
  z-index: 10000;
  pointer-events: none;
  background: hsl(var(--color-base));
  border: var(--popover-border);
  border-radius: var(--border-radius-4);
  box-shadow: var(--popover-box-shadow);
  color: hsl(var(--color-neutral));
  font-size: inherit;
  padding: var(--px-4) var(--px-6);
  font-family: var(--font-family);
}
</style>

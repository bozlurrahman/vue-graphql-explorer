<!-- Test plugin panel that fails to render. -->
<script setup lang="ts">
import { computed } from 'vue-demi';

const broken = computed<string>(() => {
  throw new Error('panel exploded');
});
</script>

<template>
  <div class="test-throwing">{{ broken }}</div>
</template>

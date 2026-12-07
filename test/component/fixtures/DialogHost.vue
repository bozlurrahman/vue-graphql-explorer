<!-- Test host for ExplorerDialog. -->
<script setup lang="ts">
import { ref } from 'vue-demi';
import { ExplorerDialog } from '../../../src/plugin';

const open = ref(false);
const closed = ref(0);
const close = () => {
  open.value = false;
  closed.value++;
};
</script>

<template>
  <div>
    <button type="button" class="test-open-dialog" @click="open = true">open</button>
    <span class="test-closed">{{ closed }}</span>
    <ExplorerDialog :open="open" title="Delete request" @close="close">
      <p class="test-dialog-body">Delete "List books"?</p>
      <template #actions>
        <button type="button" class="test-confirm" @click="close">Delete</button>
      </template>
    </ExplorerDialog>
  </div>
</template>

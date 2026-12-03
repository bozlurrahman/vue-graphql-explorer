<!-- src/components/gql/ShortcutsDialog.vue -->
<script setup lang="ts">
import { vPortal } from '../directives/portal';
import { onBeforeUnmount, ref } from 'vue-demi';
import UnStyledButton from './UnStyledButton.vue';
import { KeyboardShortcutIcon } from './icons';

const show = ref(false);

const open = () => {
  show.value = true;
};

const close = () => {
  show.value = false;
};

onBeforeUnmount(() => {
  show.value = false;
});

const shortcuts = [
  { key: 'Ctrl + Enter', desc: 'Execute query' },
  { key: 'Ctrl + Shift + P', desc: 'Prettify query' },
  { key: 'Ctrl + /', desc: 'Toggle comment' },
  { key: 'Ctrl + Space', desc: 'Autocomplete' },
];
</script>

<template>
  <div>
    <!-- Portal to body (was <Teleport>): first child, always rendered. -->
    <div v-portal>
      <div v-if="show" class="graphiql-dialog-overlay" @click.self="close">
        <div class="graphiql-dialog" role="dialog" aria-label="Keyboard shortcuts" @click.stop>
          <h2>Keyboard shortcuts</h2>
          <table>
            <tr v-for="s in shortcuts" :key="s.key">
              <td>
                <kbd>{{ s.key }}</kbd>
              </td>
              <td>{{ s.desc }}</td>
            </tr>
          </table>
          <div class="graphiql-dialog-actions">
            <button @click="close">Close</button>
          </div>
        </div>
      </div>
    </div>
    <div title="Open keyboard shortcuts">
      <UnStyledButton type="button" data-value="short-keys" aria-label="Open keyboard shortcuts" @click="open">
        <KeyboardShortcutIcon aria-hidden="true" />
      </UnStyledButton>
    </div>
  </div>
</template>

<style scoped>
td {
  padding: 4px 12px 4px 0;
}
kbd {
  background: hsla(var(--color-neutral), var(--alpha-background-light));
  border-radius: 4px;
  font-family: var(--font-family-mono);
  font-size: 13px;
  padding: 2px 6px;
}
</style>

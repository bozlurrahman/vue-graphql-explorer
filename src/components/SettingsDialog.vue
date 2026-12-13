<!-- src/components/gql/SettingsDialog.vue -->
<script setup lang="ts">
import { vPortal } from '../directives/portal';
import { onBeforeUnmount, ref, watch } from 'vue-demi';
import UnStyledButton from './UnStyledButton.vue';
import { SettingsIcon } from './icons';
import { useEditorStore } from '../stores/editor';

const show = ref(false);
const persistHeaders = ref(false);
const editorStore = useEditorStore();

const open = () => {
  persistHeaders.value = editorStore.shouldPersistHeaders;
  show.value = true;
};

const close = () => {
  show.value = false;
};

const save = () => {
  editorStore.shouldPersistHeaders = persistHeaders.value;
  close();
};

// Escape closes the dialog, as in the plugin ExplorerDialog.
function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') close();
}
watch(show, visible => {
  if (typeof document === 'undefined') return;
  if (visible) document.addEventListener('keydown', onKeyDown);
  else document.removeEventListener('keydown', onKeyDown);
});

onBeforeUnmount(() => {
  show.value = false;
  if (typeof document !== 'undefined') document.removeEventListener('keydown', onKeyDown);
});
</script>

<template>
  <div class="graphiql-contents">
    <!-- Portal to body (was <Teleport>): first child, always rendered. -->
    <div v-portal>
      <div v-if="show" class="graphiql-dialog-overlay" @click.self="close">
        <div class="graphiql-dialog" role="dialog" aria-label="Settings" @click.stop>
          <h2>Settings</h2>

          <label>
            <input v-model="persistHeaders" type="checkbox" />
            Persist headers
          </label>
          <p class="hint">Credential headers (Authorization, Cookie, tokens, keys) are never saved.</p>

          <div class="graphiql-dialog-actions">
            <button @click="save">Save</button>
            <button @click="close">Cancel</button>
          </div>
        </div>
      </div>
    </div>
    <div title="Open settings dialog">
      <UnStyledButton type="button" data-value="settings" aria-label="Open settings dialog" @click="open">
        <SettingsIcon aria-hidden="true" />
      </UnStyledButton>
    </div>
  </div>
</template>

<style scoped>
.hint {
  margin: 4px 0 0;
  font-size: 12px;
  opacity: 0.7;
}
</style>

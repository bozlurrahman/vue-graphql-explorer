<!-- src/components/gql/GraphiQLInterface.vue -->
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue-demi';
import '../styles/explorer.css';
import '../styles/simple-editor.css';
import { DOC_EXPLORER_PLUGIN, ExplorerPlugin, HISTORY_PLUGIN, TAB_CLASS_PREFIX } from '../lib/explorer';
import { useDragResize } from '../composables/useDragResize';

import ToolTip from './ToolTip.vue';
import Spinner from './Spinner.vue';
import HeaderEditor from './HeaderEditor.vue';
import { CopyIcon, PrettifyIcon, ReloadIcon } from './icons';
import EndpointInput from './EndpointInput.vue';
import ResponseMeta from './ResponseMeta.vue';
import QueryEditor from './QueryEditor.vue';
import ResponseEditor from './ResponseEditor.vue';
import SettingsDialog from './SettingsDialog.vue';
import ShortcutsDialog from './ShortcutsDialog.vue';
import Tabs from './Tabs.vue';
import ExecuteButton from './toolbar/ExecuteButton.vue';
import ToolbarButton from './toolbar/ToolbarButton.vue';
import UnStyledButton from './UnStyledButton.vue';
import VariableEditor from './VariableEditor.vue';
import { useEditorStore } from '../stores/editor';
import { useExecutionStore } from '../stores/execution';
import { usePluginStore } from '../stores/plugin';
import { useSchemaStore } from '../stores/schema';
import { useExplorerOptions } from '../stores/registry';
import { useExplorerFetcher } from '../composables/useExplorerFetcher';
import { useCopyText } from '../composables/useCopyText';
import { jsonObjectStatus, type JsonStatus } from '../lib/format';
import { useDocumentationStore } from '../stores/documentation';
import { useEndpointStore } from '../stores/endpoint';

const pluginResizeFirstRef = ref<HTMLElement | null>(null);
const pluginResizeDragBarRef = ref<HTMLElement | null>(null);
const pluginResizeSecondRef = ref<HTMLElement | null>(null);

const editorResizeFirstRef = ref<HTMLElement | null>(null);
const editorResizeDragBarRef = ref<HTMLElement | null>(null);
const editorResizeSecondRef = ref<HTMLElement | null>(null);

const editorToolsResizeFirstRef = ref<HTMLElement | null>(null);
const editorToolsResizeDragBarRef = ref<HTMLElement | null>(null);
const editorToolsResizeSecondRef = ref<HTMLElement | null>(null);

const options = useExplorerOptions();

const editorStore = useEditorStore();
editorStore.init({ defaultQuery: options.defaultQuery });

const fetcher = useExplorerFetcher();
const executionStore = useExecutionStore();
executionStore.init({ fetcher });

const endpoint = useEndpointStore();
const docStore = useDocumentationStore();
const { copied, copy } = useCopyText();
const copyQuery = () => copy('query', editorStore.queryEditor?.getValue());

// "Invalid JSON" next to the Variables tab, updated 300 ms after typing stops.
const variablesStatus = ref<JsonStatus>(jsonObjectStatus(editorStore.activeTab?.variables));
let variablesTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => editorStore.activeTab?.variables,
  value => {
    clearTimeout(variablesTimer);
    variablesTimer = setTimeout(() => (variablesStatus.value = jsonObjectStatus(value)), 300);
  },
);
onBeforeUnmount(() => clearTimeout(variablesTimer));
const variablesInvalid = computed(() => variablesStatus.value === 'invalid');

const pluginStore = usePluginStore();
const schemaStore = useSchemaStore();
const refetchSchema = () => schemaStore.introspect(fetcher, { force: true });
schemaStore.introspect(fetcher);

// A different endpoint or credentials can mean a different schema.
watch(
  () => [endpoint.url, options.headers, options.fetcher],
  () => {
    schemaStore.reset();
    // Doc pages point into the old schema.
    docStore.reset();
    refetchSchema();
  },
);

pluginStore.plugins = [DOC_EXPLORER_PLUGIN, HISTORY_PLUGIN, ExplorerPlugin];

const pluginResize = useDragResize({
  firstRef: pluginResizeFirstRef,
  dragBarRef: pluginResizeDragBarRef,
  secondRef: pluginResizeSecondRef,
  defaultSizeRelation: 1 / 3,
  direction: 'horizontal',
  initiallyHidden: pluginStore?.visiblePlugin ? undefined : 'first',
  onHiddenElementChange(resizableElement) {
    if (resizableElement === 'first') {
      pluginStore?.setVisiblePlugin(null);
    }
  },
  sizeThresholdSecond: 200,
  storageKey: 'docExplorerFlex',
});

useDragResize({
  firstRef: editorResizeFirstRef,
  dragBarRef: editorResizeDragBarRef,
  secondRef: editorResizeSecondRef,
  direction: 'horizontal',
  storageKey: 'editorFlex',
});

const editorToolsResize = useDragResize({
  firstRef: editorToolsResizeFirstRef,
  dragBarRef: editorToolsResizeDragBarRef,
  secondRef: editorToolsResizeSecondRef,
  defaultSizeRelation: 3,
  direction: 'vertical',
  initiallyHidden: editorStore.initialVariables || editorStore.initialHeaders ? undefined : 'second',
  sizeThresholdSecond: 60,
  storageKey: 'secondaryEditorFlex',
});

// ─── Active secondary tool tab ─────────────────────────────────
const activeSecondaryEditor = ref<'variables' | 'headers'>('variables');

const handleToolsTabClick = (name: 'variables' | 'headers') => {
  if (editorToolsResize.hiddenElement.value === 'second') {
    editorToolsResize.hiddenElement.value = null;
  }
  activeSecondaryEditor.value = name;
};

const onClickReference = () => {
  if (pluginResize.hiddenElement.value === 'first') {
    pluginResize.hiddenElement.value = null;
  }
};

const toggleEditorTools = () => {
  editorToolsResize.hiddenElement.value = editorToolsResize.hiddenElement.value === 'second' ? null : 'second';
};
</script>

<template>
  <div class="graphiql-container">
    <div class="graphiql-sidebar">
      <div class="graphiql-sidebar-section">
        <ToolbarButton
          v-for="plugin in pluginStore.plugins"
          :key="plugin.title"
          :label="plugin.title"
          :active="pluginStore.visiblePlugin === plugin"
          @click="pluginStore.visiblePlugin = pluginStore.visiblePlugin === plugin ? null : plugin"
        >
          <!-- eslint-disable-next-line vue/no-v-html -- static SVG icon bundled with the package -->
          <span v-html="plugin.icon" />
        </ToolbarButton>
      </div>

      <div class="graphiql-sidebar-section">
        <div title="Re-fetch GraphQL schema">
          <UnStyledButton
            type="button"
            :disabled="schemaStore.isFetching"
            aria-label="Re-fetch GraphQL schema"
            @click="refetchSchema"
          >
            <ReloadIcon :class="{ 'graphiql-spin': schemaStore.isFetching }" aria-hidden="true" />
          </UnStyledButton>
        </div>
        <ShortcutsDialog />
        <SettingsDialog />
      </div>
    </div>

    <div class="graphiql-main">
      <div
        v-if="pluginStore.visiblePlugin"
        ref="pluginResizeFirstRef"
        class="graphiql-plugin-pane"
        :style="{ minWidth: '200px', display: 'flex', flex: '0.333333 1 0%' }"
      >
        <div class="graphiql-plugin">
          <component :is="pluginStore.visiblePlugin.content" />
        </div>
      </div>

      <div
        v-if="pluginStore.visiblePlugin"
        ref="pluginResizeDragBarRef"
        class="graphiql-horizontal-drag-bar"
        style="display: flex"
      />

      <div ref="pluginResizeSecondRef" class="graphiql-sessions">
        <div class="graphiql-session-header">
          <Tabs aria-label="Select active operation" />
          <EndpointInput v-if="endpoint.isEditable" />
        </div>

        <div
          id="graphiql-session"
          role="tabpanel"
          class="graphiql-session"
          :aria-labelledby="`${TAB_CLASS_PREFIX}${editorStore.activeTabIndex}`"
        >
          <div ref="editorResizeFirstRef" style="display: flex; flex: 1 1 0%">
            <div :class="['graphiql-editors full-height']">
              <div ref="editorToolsResizeFirstRef" style="display: flex; flex: 3 1 0%">
                <section class="graphiql-query-editor" aria-label="Query Editor">
                  <QueryEditor
                    :editor-theme="undefined"
                    :key-map="undefined"
                    :read-only="undefined"
                    @on-click-reference="onClickReference"
                  />
                  <div class="graphiql-toolbar" role="toolbar" aria-label="Editor Commands">
                    <ExecuteButton />
                    <ToolTip label="Prettify (Ctrl+Shift+P)">
                      <UnStyledButton
                        type="button"
                        class="graphiql-toolbar-button"
                        aria-label="Prettify query, variables and headers"
                        @click="editorStore.prettifyEditors()"
                      >
                        <PrettifyIcon class="graphiql-toolbar-icon" aria-hidden="true" />
                      </UnStyledButton>
                    </ToolTip>
                    <ToolTip :label="copied === 'query' ? 'Copied' : 'Copy query'">
                      <UnStyledButton
                        type="button"
                        class="graphiql-toolbar-button"
                        :aria-label="copied === 'query' ? 'Query copied' : 'Copy query'"
                        @click="copyQuery"
                      >
                        <CopyIcon class="graphiql-toolbar-icon" aria-hidden="true" />
                      </UnStyledButton>
                    </ToolTip>
                    <slot name="toolbar" />
                  </div>
                </section>
              </div>

              <div ref="editorToolsResizeDragBarRef" style="display: flex">
                <div class="graphiql-editor-tools">
                  <UnStyledButton
                    type="button"
                    :class="{
                      active:
                        activeSecondaryEditor === 'variables' && editorToolsResize.hiddenElement.value !== 'second',
                    }"
                    @click="handleToolsTabClick('variables')"
                  >
                    Variables
                  </UnStyledButton>
                  <span v-if="variablesInvalid" class="graphiql-json-badge" role="status">Invalid JSON</span>

                  <UnStyledButton
                    type="button"
                    :class="{
                      active: activeSecondaryEditor === 'headers' && editorToolsResize.hiddenElement.value !== 'second',
                    }"
                    @click="handleToolsTabClick('headers')"
                  >
                    Headers
                  </UnStyledButton>

                  <ToolTip
                    :label="
                      editorToolsResize.hiddenElement.value === 'second' ? 'Show editor tools' : 'Hide editor tools'
                    "
                  >
                    <UnStyledButton
                      type="button"
                      :aria-label="
                        editorToolsResize.hiddenElement.value === 'second' ? 'Show editor tools' : 'Hide editor tools'
                      "
                      class="graphiql-toggle-editor-tools"
                      @click="toggleEditorTools"
                    >
                      <svg
                        v-if="editorToolsResize.hiddenElement.value === 'second'"
                        class="graphiql-chevron-icon"
                        aria-hidden="true"
                        height="1em"
                        viewBox="0 0 14 9"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path d="M13 8L7 2L1 8" stroke="currentColor" stroke-width="1.5" />
                      </svg>
                      <svg
                        v-else
                        class="graphiql-chevron-icon"
                        aria-hidden="true"
                        height="1em"
                        viewBox="0 0 14 9"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path d="M1 1L7 7L13 1" stroke="currentColor" stroke-width="1.5" />
                      </svg>
                    </UnStyledButton>
                  </ToolTip>
                </div>
              </div>
              <div ref="editorToolsResizeSecondRef" style="display: flex; flex: 1 1 0%">
                <section
                  class="graphiql-editor-tool"
                  :aria-label="activeSecondaryEditor === 'variables' ? 'Variables' : 'Headers'"
                >
                  <VariableEditor
                    :on-click-reference="onClickReference"
                    :is-hidden="activeSecondaryEditor !== 'variables'"
                  />
                  <HeaderEditor :is-hidden="activeSecondaryEditor !== 'headers'" />
                </section>
              </div>
            </div>
          </div>
          <div ref="editorResizeDragBarRef" class="graphiql-horizontal-drag-bar" />
          <div ref="editorResizeSecondRef" style="display: flex; flex: 1 1 0%">
            <div class="graphiql-response">
              <span v-if="executionStore.isSubscribed">Listening...</span>
              <Spinner v-else-if="executionStore.isFetching" />
              <ResponseMeta />
              <ResponseEditor />
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Everything */
.graphiql-container {
  background-color: hsl(var(--color-base));
  display: flex;
  height: 100%;
  margin: 0;
  overflow: hidden;
  width: 100%;
}

/* The sidebar */
.graphiql-container .graphiql-sidebar {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: var(--px-8);
  width: var(--sidebar-width);
}

.graphiql-container .graphiql-sidebar .graphiql-sidebar-section {
  display: flex;
  flex-direction: column;
  gap: var(--px-8);
}

/* :deep: the settings and shortcuts buttons are rendered by child components. */
.graphiql-container .graphiql-sidebar :deep(button) {
  display: flex;
  align-items: center;
  justify-content: center;
  color: hsla(var(--color-neutral), var(--alpha-secondary));
  height: calc(var(--sidebar-width) - (2 * var(--px-8)));
  width: calc(var(--sidebar-width) - (2 * var(--px-8)));
}

.graphiql-container .graphiql-sidebar :deep(button.active) {
  color: hsl(var(--color-neutral));
}

.graphiql-container .graphiql-sidebar :deep(button:not(:first-child)) {
  margin-top: var(--px-4);
}

.graphiql-container .graphiql-sidebar :deep(button > svg) {
  height: var(--px-20);
  width: var(--px-20);
}

/* The main content, i.e. everything except the sidebar */
.graphiql-container .graphiql-main {
  display: flex;
  flex: 1;
  min-width: 0;
}

/* The current session and tabs */
.graphiql-container .graphiql-sessions {
  background-color: hsla(var(--color-neutral), var(--alpha-background-light));
  /* Adding the 8px of padding to the inner border radius of the query editor */
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  max-height: 100%;
  min-width: 0;
}

/* The session header containing tabs and the logo */
.graphiql-container .graphiql-session-header {
  align-items: center;
  display: flex;
  justify-content: space-between;
  height: var(--session-header-height);
}

/* The editor of the session */
.graphiql-container .graphiql-session {
  display: flex;
  flex: 1;
  padding: 0 var(--px-8) var(--px-8);
}

/* All editors (query, variable, headers) */
.graphiql-container .graphiql-editors {
  background-color: hsl(var(--color-base));
  border: 1px solid hsla(var(--color-neutral), var(--alpha-background-heavy));
  border-radius: var(--border-radius-8);
  display: flex;
  flex: 1;
  flex-direction: column;
}

.graphiql-container .graphiql-editors.full-height {
  /* margin-top: calc(var(--px-8) - var(--session-header-height)); */
  margin-top: 0;
}

/* The query editor and the toolbar */
.graphiql-container .graphiql-query-editor {
  border-bottom: 1px solid hsla(var(--color-neutral), var(--alpha-background-heavy));
  padding: var(--px-16);
  column-gap: var(--px-16);
  display: flex;
  width: 100%;
}

/* The vertical toolbar next to the query editor */
.graphiql-container .graphiql-toolbar {
  width: var(--toolbar-width);
}

.graphiql-container .graphiql-toolbar > * + * {
  margin-top: var(--px-8);
}

/* The tab bar for editor tools */
.graphiql-container .graphiql-editor-tools {
  cursor: row-resize;
  display: flex;
  width: 100%;
  column-gap: var(--px-8);
  padding: var(--px-8);
}

.graphiql-container .graphiql-editor-tools button {
  color: hsla(var(--color-neutral), var(--alpha-secondary));
}

.graphiql-container .graphiql-editor-tools button.active {
  color: hsl(var(--color-neutral));
}

/* The tab buttons to switch between editor tools */
.graphiql-container .graphiql-editor-tools > button:not(.graphiql-toggle-editor-tools) {
  padding: var(--px-8) var(--px-12);
}

.graphiql-container .graphiql-editor-tools .graphiql-toggle-editor-tools {
  margin-left: auto;
}

/* An editor tool, e.g. variable or header editor */
.graphiql-container .graphiql-editor-tool {
  flex: 1;
  padding: var(--px-16);
}

.graphiql-container .graphiql-toolbar,
.graphiql-container .graphiql-editor-tools,
.graphiql-container .graphiql-editor-tool {
  position: relative;
}

/* The response view */
.graphiql-container .graphiql-response {
  --editor-background: transparent;
  display: flex;
  width: 100%;
  flex-direction: column;
}

/* The results editor wrapping container */
.graphiql-container .graphiql-response .result-window {
  position: relative;
  flex: 1;
}

/* The plugin container */
.graphiql-container .graphiql-plugin {
  border-left: 1px solid hsla(var(--color-neutral), var(--alpha-background-heavy));
  flex: 1;
  overflow-y: auto;
  padding-right: 0;
}

/* Generic drag bar for horizontal resizing */
.graphiql-horizontal-drag-bar {
  width: var(--px-12);
  cursor: col-resize;
  width: var(--px-4);
}

.graphiql-horizontal-drag-bar:hover::after {
  border: var(--px-2) solid hsla(var(--color-neutral), var(--alpha-background-heavy));
  border-radius: var(--border-radius-2);
  content: '';
  display: block;
  height: 25%;
  margin: 0 auto;
  position: relative;
  /* (100% - 25%) / 2 = 37.5% */
  top: 37.5%;
  width: 0;
}

.graphiql-container .graphiql-chevron-icon {
  color: hsla(var(--color-neutral), var(--alpha-tertiary));
  display: block;
  height: var(--px-12);
  margin: var(--px-12);
  width: var(--px-12);
}

/* Generic spin animation */
.graphiql-spin {
  animation: spin 0.8s linear 0s infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

/* Toolbar buttons next to the query editor (prettify, copy query) */
.graphiql-toolbar > span {
  display: block;
}

.graphiql-container .graphiql-toolbar button.graphiql-toolbar-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--toolbar-width);
  height: var(--toolbar-width);
}

.graphiql-toolbar-icon {
  color: hsla(var(--color-neutral), var(--alpha-tertiary));
  display: block;
  height: calc(var(--toolbar-width) - (var(--px-8) * 2));
  width: calc(var(--toolbar-width) - (var(--px-8) * 2));
}

.graphiql-toolbar-icon :deep(svg) {
  display: block;
  height: 100%;
  width: 100%;
}

/* "Invalid JSON" next to the Variables tab */
.graphiql-container .graphiql-json-badge {
  align-self: center;
  border-radius: var(--border-radius-4);
  background-color: hsla(var(--color-error), var(--alpha-background-heavy));
  color: hsl(var(--color-error));
  font-size: var(--font-size-hint);
  padding: var(--px-2) var(--px-6);
}
</style>

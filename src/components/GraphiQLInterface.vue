<!-- src/components/gql/GraphiQLInterface.vue -->
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue-demi';
import '../styles/explorer.css';
import '../styles/simple-editor.css';
import { TAB_CLASS_PREFIX } from '../lib/explorer';
import { installPlugins, matchesKeys } from '../plugins/install';
import { useDragResize } from '../composables/useDragResize';

import ToolTip from './ToolTip.vue';
import Spinner from './Spinner.vue';
import PluginPanel from './PluginPanel.vue';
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
import UrlBar from './rest/UrlBar.vue';
import RequestBody from './rest/RequestBody.vue';
import { isTextBody } from '../lib/http';
import { useEditorStore } from '../stores/editor';
import { useExecutionStore } from '../stores/execution';
import { usePluginStore, type PanelEntry } from '../stores/plugin';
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
const isHttp = computed(() => editorStore.activeIsHttp);
// REST tabs show the query editor only for text bodies (JSON, text, XML).
const showQueryEditor = computed(() => !isHttp.value || isTextBody(editorStore.activeTab?.bodyType));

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

// Built-in panels plus the host's `plugins` (read once: later changes to the prop are ignored).
installPlugins(options.plugins);
const apiFor = (pluginId: string) => pluginStore.apis[pluginId] ?? null;
// The store unwraps the entry's types; the panel takes the entry as stored.
const visibleEntry = computed(() => pluginStore.visiblePlugin as PanelEntry | null);

// Plugin toolbar buttons (EXP-16), after the Execute button. `visible()` may read reactive plugin API values.
const visibleToolbarItems = computed(() =>
  pluginStore.toolbarItems.flatMap(({ pluginId, value }) => {
    let shown: boolean;
    try {
      shown = value.visible ? !!value.visible() : true;
    } catch {
      shown = false;
    }
    return shown ? [{ key: `${pluginId}:${value.id}`, title: value.title, icon: value.icon, run: value.run }] : [];
  }),
);
const runToolbarItem = (item: { run: () => void }) => {
  try {
    item.run();
  } catch (error) {
    pluginStore.notify(error instanceof Error ? error.message : String(error), 'error');
  }
};

// Plugin commands (EXP-16) work anywhere in the explorer, editors included.
const onKeyDown = (event: KeyboardEvent) => {
  const command = pluginStore.commands.find(c => matchesKeys(event, c.parsed));
  if (!command) return;
  event.preventDefault();
  try {
    command.run();
  } catch (error) {
    pluginStore.notify(error instanceof Error ? error.message : String(error), 'error');
  }
};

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

// REST tabs have no variables: their tool area shows the headers.
watch(
  isHttp,
  http => {
    if (http) activeSecondaryEditor.value = 'headers';
  },
  { immediate: true },
);

const handleToolsTabClick = (name: 'variables' | 'headers') => {
  if (name === 'variables' && isHttp.value) return;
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
  <div class="graphiql-container" @keydown="onKeyDown">
    <div class="graphiql-sidebar">
      <div class="graphiql-sidebar-section">
        <ToolbarButton
          v-for="plugin in pluginStore.plugins"
          :key="plugin.id"
          :label="plugin.title"
          :active="pluginStore.visiblePlugin === plugin"
          @click="pluginStore.visiblePlugin = pluginStore.visiblePlugin === plugin ? null : plugin"
        >
          <!-- eslint-disable-next-line vue/no-v-html -- static SVG icon from the package or the host's own plugin -->
          <span v-if="typeof plugin.icon === 'string'" v-html="plugin.icon" />
          <component :is="plugin.icon" v-else />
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
        <PluginPanel v-if="visibleEntry" :key="visibleEntry.id" :entry="visibleEntry" />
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
          <div v-if="pluginStore.headerItems.length" class="graphiql-header-items">
            <component
              :is="item.value"
              v-for="(item, i) in pluginStore.headerItems"
              :key="item.pluginId + ':' + i"
              :api="apiFor(item.pluginId)"
            />
          </div>
          <EndpointInput v-if="endpoint.isEditable" />
        </div>
        <UrlBar v-if="isHttp" />

        <div
          id="graphiql-session"
          role="tabpanel"
          class="graphiql-session"
          :aria-labelledby="`${TAB_CLASS_PREFIX}${editorStore.activeTabIndex}`"
        >
          <div ref="editorResizeFirstRef" style="display: flex; flex: 1 1 0%">
            <div :class="['graphiql-editors full-height']">
              <div ref="editorToolsResizeFirstRef" style="display: flex; flex: 3 1 0%">
                <section class="graphiql-query-editor" :aria-label="isHttp ? 'Request body' : 'Query Editor'">
                  <div class="graphiql-query-column">
                    <RequestBody v-if="isHttp" :class="{ grow: !showQueryEditor }" />
                    <QueryEditor
                      v-show="showQueryEditor"
                      :editor-theme="undefined"
                      :key-map="undefined"
                      :read-only="undefined"
                      @on-click-reference="onClickReference"
                    />
                  </div>
                  <div class="graphiql-toolbar" role="toolbar" aria-label="Editor Commands">
                    <ExecuteButton />
                    <ToolTip v-for="item in visibleToolbarItems" :key="item.key" :label="item.title">
                      <UnStyledButton
                        type="button"
                        class="graphiql-toolbar-button"
                        :aria-label="item.title"
                        @click="runToolbarItem(item)"
                      >
                        <!-- eslint-disable-next-line vue/no-v-html -- static SVG icon from the host's own plugin -->
                        <span class="graphiql-toolbar-icon" aria-hidden="true" v-html="item.icon" />
                      </UnStyledButton>
                    </ToolTip>
                    <ToolTip label="Prettify (Ctrl+Shift+P)">
                      <UnStyledButton
                        type="button"
                        class="graphiql-toolbar-button"
                        :aria-label="isHttp ? 'Prettify body and headers' : 'Prettify query, variables and headers'"
                        @click="editorStore.prettifyEditors()"
                      >
                        <PrettifyIcon class="graphiql-toolbar-icon" aria-hidden="true" />
                      </UnStyledButton>
                    </ToolTip>
                    <ToolTip :label="copied === 'query' ? 'Copied' : isHttp ? 'Copy body' : 'Copy query'">
                      <UnStyledButton
                        type="button"
                        class="graphiql-toolbar-button"
                        :aria-label="copied === 'query' ? 'Query copied' : isHttp ? 'Copy body' : 'Copy query'"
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
                    :disabled="isHttp"
                    :title="isHttp ? 'Variables are for GraphQL requests' : undefined"
                    @click="handleToolsTabClick('variables')"
                  >
                    Variables
                  </UnStyledButton>
                  <span v-if="variablesInvalid && !isHttp" class="graphiql-json-badge" role="status">Invalid JSON</span>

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
    <ul v-if="pluginStore.notices.length" class="graphiql-notices" aria-live="polite">
      <li
        v-for="notice in pluginStore.notices"
        :key="notice.id"
        class="graphiql-notice"
        :class="{ 'graphiql-notice-error': notice.kind === 'error' }"
        :role="notice.kind === 'error' ? 'alert' : 'status'"
        @click="pluginStore.dismiss(notice.id)"
      >
        {{ notice.text }}
      </li>
    </ul>
  </div>
</template>

<style scoped>
/* Plugin header items (EXP-16), next to the tabs */
.graphiql-container .graphiql-header-items {
  align-items: center;
  display: flex;
  flex-shrink: 0;
  gap: var(--px-8);
  padding: 0 var(--px-8);
}

/* Plugin notices */
.graphiql-container .graphiql-notices {
  bottom: var(--px-16);
  display: flex;
  flex-direction: column;
  gap: var(--px-8);
  list-style: none;
  margin: 0;
  padding: 0;
  position: absolute;
  right: var(--px-16);
  z-index: 20;
}

.graphiql-container .graphiql-notice {
  background: hsl(var(--color-base));
  border: 1px solid hsla(var(--color-neutral), var(--alpha-background-heavy));
  border-radius: var(--border-radius-4);
  color: hsl(var(--color-neutral));
  cursor: pointer;
  max-width: 320px;
  padding: var(--px-8) var(--px-12);
}

.graphiql-container .graphiql-notice-error {
  border-color: hsl(var(--color-error));
  color: hsl(var(--color-error));
}

/* Everything */
.graphiql-container {
  position: relative;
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

/* Query editor, or for REST tabs the body bar above it (EXP-18) */
.graphiql-container .graphiql-query-column {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--px-8);
  min-width: 0;
}

.graphiql-container .graphiql-query-column > .graphiql-editor {
  flex: 1;
  min-height: 0;
}

.graphiql-container .graphiql-editor-tools button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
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

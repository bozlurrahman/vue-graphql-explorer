// stores/editor.ts
import type { DocumentNode, ExecutableDefinitionNode, FragmentDefinitionNode, ValidationRule } from 'graphql';
import { Kind, parse, visit } from 'graphql';
import { defineExplorerStore, type ExplorerStore } from './registry';
import {
  DEFAULT_DOCUMENT,
  DEFAULT_QUERY,
  STORAGE_KEY_TABS,
  createHttpTab,
  createTab,
  getDefaultTabState,
  parseQuery,
  serializeTabState,
  setPropertiesInActiveTab,
  setPropertiesInTab,
  type SimpleEditorInstanceWithOperationFacts,
  type TabDefinition,
  type TabState,
  type TabsState,
} from '../lib/explorer';
import { useStorageStore } from './storage';
import { useExplorerOptions } from './registry';
import { normalizeFormFields, type BodyType, type FormField, type HttpMethod } from '../lib/http';
import { prettifyJson, prettifyQuery } from '../lib/format';
import { computed, ref, shallowRef } from 'vue-demi';
import type { SimpleEditorInstance } from '../composables/useSimpleEditor';

/** Tab values from plugins and History. `kind` switches a tab between GraphQL and REST (EXP-18). */
export interface TabValuesInput {
  query?: string;
  variables?: string;
  headers?: string;
  operationName?: string | null;
  kind?: 'graphql' | 'http';
  method?: HttpMethod;
  url?: string;
  bodyType?: BodyType;
  formFields?: FormField[];
  fileName?: string | null;
}

const HTTP_KEYS = ['method', 'url', 'bodyType', 'formFields', 'fileName'] as const;
const EDITOR_KEYS = ['query', 'variables', 'headers'] as const;

/** The tab with `values` applied, switching kind when `values.kind` asks for it. */
function withValues(tab: TabState, values: TabValuesInput): Partial<TabState> {
  const { kind, ...rest } = values;
  const partial: Partial<TabState> = { ...rest } as Partial<TabState>;
  if ('formFields' in values) partial.formFields = normalizeFormFields(values.formFields);
  if (kind === 'http' && tab.kind !== 'http') {
    const fresh = createHttpTab({ ...tab, ...partial, variables: null } as Partial<TabState>);
    for (const key of HTTP_KEYS) (partial as any)[key] = fresh[key];
    partial.kind = 'http';
    partial.variables = null;
    partial.operationName = null;
  } else if (kind === 'graphql' && tab.kind === 'http') {
    partial.kind = undefined;
    for (const key of HTTP_KEYS) (partial as any)[key] = undefined;
    partial.bodyFile = undefined;
  }
  return partial;
}

function editorStoreSetup() {
  const storage = useStorageStore();
  const options = useExplorerOptions();
  const tabs = ref<TabState[]>([]);
  const activeTabIndex = ref(0);
  // Editor instances, the fragment Map and validation rules are replaced, never mutated in place:
  // keep them raw (no deep proxies; Vue 2 cannot observe a Map anyway).
  const headerEditor = shallowRef<SimpleEditorInstance | null>(null);
  const queryEditor = shallowRef<SimpleEditorInstanceWithOperationFacts | null>(null);
  const variableEditor = shallowRef<SimpleEditorInstance | null>(null);
  const responseEditor = shallowRef<SimpleEditorInstance | null>(null);
  const shouldPersistHeaders = ref<boolean>(false);
  const initialQuery = ref('');
  const initialVariables = ref('');
  const initialHeaders = ref('');
  const initialResponse = ref('');
  const externalFragments = shallowRef(new Map<string, FragmentDefinitionNode>());
  // REST tabs (EXP-18): on with the `rest` prop or a plugin with `rest: true` (set by installPlugins).
  const restFromPlugins = ref(false);
  const restEnabled = computed(() => !!options.rest || restFromPlugins.value);
  const validationRules = shallowRef<ValidationRule[]>([]);

  const tabState = computed<TabsState>(() => ({
    tabs: tabs.value,
    activeTabIndex: activeTabIndex.value,
  }));

  const activeTab = computed<TabState | null>(() => tabs.value[activeTabIndex.value] ?? null);
  const activeQuery = computed<string | null>(() => activeTab.value?.query ?? null);
  const activeParsedQuery = computed<DocumentNode>(() => parseQuery(activeQuery.value || '') || DEFAULT_DOCUMENT);
  const activeIsHttp = computed(() => activeTab.value?.kind === 'http');
  const activeOperations = computed<ExecutableDefinitionNode[]>(() => {
    if (activeIsHttp.value) return [];
    return activeParsedQuery.value.definitions.filter(
      def => def.kind === Kind.OPERATION_DEFINITION || def.kind === Kind.FRAGMENT_DEFINITION,
    ) as ExecutableDefinitionNode[];
  });

  // Query for new tabs: the host's `defaultQuery`, else the built-in welcome text.
  let defaultQueryForNewTabs = DEFAULT_QUERY;

  function init({
    defaultQuery,
    externalFragments,
    defaultTabs,
    theValidationRules,
    defaultHeaders,
  }: {
    defaultQuery?: string;
    externalFragments?: string | FragmentDefinitionNode[];
    headers?: string;
    defaultTabs?: TabDefinition[];
    response?: string;
    theValidationRules?: ValidationRule[];
    variables?: string;
    defaultHeaders?: string;
  }) {
    const storedState = storage?.get(STORAGE_KEY_TABS) ?? null;
    if (defaultQuery !== undefined) defaultQueryForNewTabs = defaultQuery;

    const tabState = getDefaultTabState({
      defaultQuery: defaultQueryForNewTabs,
      defaultTabs,
      defaultHeaders,
      storedState,
    });

    tabs.value = tabState.tabs;
    activeTabIndex.value = tabState.activeTabIndex;

    initialQuery.value = tabs.value[activeTabIndex.value]?.query ?? '';
    initialVariables.value = tabs.value[activeTabIndex.value]?.variables ?? '';
    initialHeaders.value = tabs.value[activeTabIndex.value]?.headers ?? defaultHeaders ?? '';
    initialResponse.value = tabs.value[activeTabIndex.value]?.response ?? '';

    setExternalFragments(externalFragments);
    validationRules.value = theValidationRules || [];

    storeTabs();
  }

  function setExternalFragments(fragments?: string | FragmentDefinitionNode[]) {
    const map = new Map<string, FragmentDefinitionNode>();
    if (Array.isArray(fragments)) {
      for (const fragment of fragments) {
        map.set(fragment.name.value, fragment);
      }
    } else if (typeof fragments === 'string') {
      visit(parse(fragments, {}), {
        FragmentDefinition(fragment) {
          map.set(fragment.name.value, fragment);
        },
      });
    } else if (fragments) {
      throw new Error(
        'The `externalFragments` must either be a string that contains the fragment definitions in SDL or a list of FragmentDefinitionNode objects.',
      );
    }
    externalFragments.value = map;
  }

  function addTab(defaultHeaders?: string, defaultQuery: string = defaultQueryForNewTabs) {
    const updatedValues = synchronizeActiveTabValues();
    const newTab = createTab({
      headers: defaultHeaders,
      query: defaultQuery,
    });
    tabs.value = [...updatedValues.tabs, newTab];
    activeTabIndex.value = updatedValues.tabs.length;
    storeTabs();
    setEditorValues(newTab);
    // Call onTabChange if needed (assume handled externally)
  }

  /** Opens an empty REST tab (EXP-18). */
  function addHttpTab(defaultHeaders?: string) {
    const updatedValues = synchronizeActiveTabValues();
    const newTab = createHttpTab({ headers: defaultHeaders ?? null });
    tabs.value = [...updatedValues.tabs, newTab];
    activeTabIndex.value = updatedValues.tabs.length;
    storeTabs();
    setEditorValues(newTab);
  }

  /** Opens a tab with the given values (plugins, EXP-16). Returns the new tab's id. */
  function openTab(values: TabValuesInput, meta?: Record<string, unknown>): string {
    const updatedValues = synchronizeActiveTabValues();
    let newTab =
      values.kind === 'http'
        ? createHttpTab({ ...values, kind: 'http', query: values.query ?? '', headers: values.headers ?? null })
        : createTab({
            query: values.query ?? defaultQueryForNewTabs,
            variables: values.variables ?? null,
            headers: values.headers ?? null,
          });
    if (meta && Object.keys(meta).length) newTab.meta = meta;
    if (values.operationName && newTab.kind !== 'http') {
      // Recomputes the title from the operation name.
      newTab = setPropertiesInTab({ tabs: [newTab], activeTabIndex: 0 }, 0, {
        operationName: values.operationName,
      }).tabs[0]!;
    }
    tabs.value = [...updatedValues.tabs, newTab];
    activeTabIndex.value = updatedValues.tabs.length;
    storeTabs();
    setEditorValues(newTab);
    return newTab.id;
  }

  /**
   * Changes any tab by id (plugins, EXP-16). `meta` / `badges` entries are merged per plugin id; a `null` or
   * `undefined` entry removes it. The editors are updated only when the active tab's text changes.
   */
  function updateTab(
    id: string,
    values: TabValuesInput,
    extra: { meta?: Record<string, unknown>; badges?: Record<string, string | null> } = {},
  ): void {
    const index = tabs.value.findIndex(tab => tab.id === id);
    if (index === -1) return;
    const current = tabs.value[index]!;
    const partial = withValues(current, values);
    if (extra.meta) partial.meta = mergeEntries(current.meta, extra.meta);
    if (extra.badges) partial.badges = mergeEntries(current.badges, extra.badges) as Record<string, string>;
    tabs.value = [...setPropertiesInTab(tabState.value, index, partial).tabs];
    const editorText = EDITOR_KEYS.some(key => key in values) || 'kind' in values;
    if (extra.meta || editorText || HTTP_KEYS.some(key => key in values)) storeTabs();
    if (index === activeTabIndex.value && editorText) setEditorValues(tabs.value[index]!);
  }

  /** Changes REST fields of the active tab (URL bar, body type, form rows). Leaves the editors alone. */
  function updateActiveHttp(partial: Partial<Pick<TabState, (typeof HTTP_KEYS)[number] | 'bodyFile'>>): void {
    if (!activeIsHttp.value) return;
    tabs.value = [...setPropertiesInActiveTab(tabState.value, partial).tabs];
    storeTabs();
  }

  function mergeEntries<T>(current: Record<string, T> | undefined, changes: Record<string, T | null | undefined>) {
    const next: Record<string, T> = { ...(current ?? {}) };
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === undefined) delete next[key];
      else next[key] = value;
    }
    return Object.keys(next).length ? next : undefined;
  }

  function changeTab(index: number) {
    activeTabIndex.value = index;
    storeTabs();
    const currentTab = tabs.value[index];
    if (currentTab) setEditorValues(currentTab);
  }

  function moveTab(newOrder: TabState[]) {
    const activeTab = tabs.value[activeTabIndex.value]!;
    tabs.value = newOrder;
    activeTabIndex.value = newOrder.indexOf(activeTab);
    storeTabs();
    const updatedTab = tabs.value[activeTabIndex.value];
    if (updatedTab) setEditorValues(updatedTab);
  }

  function closeTab(index: number) {
    tabs.value = tabs.value.filter((_tab, i) => index !== i);
    activeTabIndex.value = Math.max(activeTabIndex.value - 1, 0);
    storeTabs();
    const currentTab = tabs.value[activeTabIndex.value];
    if (currentTab) setEditorValues(currentTab);
  }

  /** Formats the query (graphql-js `print`) and the variables and headers (JSON). Text that does not parse stays. */
  function prettifyEditors(): void {
    const tab = activeTab.value;
    const editors: [SimpleEditorInstance | null, (text: string) => string | null][] =
      tab?.kind === 'http'
        ? [
            [tab.bodyType === 'json' ? queryEditor.value : null, prettifyJson],
            [headerEditor.value, prettifyJson],
          ]
        : [
            [queryEditor.value, prettifyQuery],
            [variableEditor.value, prettifyJson],
            [headerEditor.value, prettifyJson],
          ];
    for (const [editor, format] of editors) {
      if (!editor) continue;
      const current = editor.getValue();
      const formatted = format(current);
      // notify: the editors' onChange updates tab state (and the query's operation facts).
      if (formatted !== null && formatted !== current) editor.setValue(formatted, true);
    }
  }

  function updateActiveTabValues(partialTab: Partial<Omit<TabState, 'id' | 'hash' | 'title'>>) {
    const updated = setPropertiesInActiveTab(tabState.value, partialTab);
    tabs.value = [...updated.tabs];

    storeTabs();
    const currentTab = updated.tabs[activeTabIndex.value];
    if (currentTab) setEditorValues(currentTab);
  }

  function setOperationName(operationName: string) {
    if (!queryEditor.value) return;
    updateActiveTabValues({ operationName });
  }

  function synchronizeActiveTabValues(): TabsState {
    const query = queryEditor.value?.getValue() ?? null;
    const variables = activeIsHttp.value ? null : (variableEditor.value?.getValue() ?? null);
    const headers = headerEditor.value?.getValue() ?? null;
    const operationName = null;
    const response = responseEditor.value?.getValue() ?? null;
    return setPropertiesInActiveTab(tabState.value, {
      query,
      variables,
      headers,
      response,
      operationName,
    });
  }

  function setEditorValues(tab: TabState) {
    queryEditor.value?.setValue(tab.query ?? '');
    variableEditor.value?.setValue(tab.variables ?? '');
    headerEditor.value?.setValue(tab.headers ?? '');
    responseEditor.value?.setValue(tab.response ?? '');
  }

  function storeTabs() {
    const serialized = serializeTabState(tabState.value, shouldPersistHeaders.value);
    storage?.set(STORAGE_KEY_TABS, serialized);
  }

  function setVariableEditor(editor: SimpleEditorInstance | null) {
    variableEditor.value = editor;
  }
  function setQueryEditor(editor: SimpleEditorInstanceWithOperationFacts | null) {
    queryEditor.value = editor;
  }
  function setResponseEditor(editor: SimpleEditorInstance | null) {
    responseEditor.value = editor;
  }

  return {
    tabs,
    tabState,
    activeTabIndex,
    activeTab,
    activeQuery,
    activeParsedQuery,
    activeOperations,
    headerEditor,
    queryEditor,
    responseEditor,
    variableEditor,
    shouldPersistHeaders,
    initialQuery,
    initialVariables,
    initialHeaders,
    initialResponse,
    externalFragments,
    validationRules,
    restFromPlugins,
    restEnabled,
    activeIsHttp,
    init,
    setExternalFragments,
    setVariableEditor,
    setQueryEditor,
    setResponseEditor,
    addTab,
    addHttpTab,
    openTab,
    updateActiveHttp,
    updateTab,
    changeTab,
    moveTab,
    closeTab,
    updateActiveTabValues,
    prettifyEditors,
    setOperationName,
    synchronizeActiveTabValues,
    setEditorValues,
    storeTabs,
  };
}

export const useEditorStore: () => ExplorerStore<ReturnType<typeof editorStoreSetup>> = defineExplorerStore(
  'editor',
  editorStoreSetup,
);

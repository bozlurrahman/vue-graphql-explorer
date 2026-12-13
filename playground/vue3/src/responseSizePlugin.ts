// Example plugin (EXP-16): shows the size and time of recent responses. Uses only the public plugin entry.
// The same file is in both playgrounds; only the import path differs.
/* eslint-disable vue/one-component-per-file -- two tiny render-function components keep the example in one file */
import { defineComponent, h, ref } from 'vue';
import { defineExplorerPlugin } from 'vue-graphql-explorer/vue3/plugin';

type Row = { operationName: string | null; bytes: number; durationMs: number; error: boolean };
const rows = ref<Row[]>([]);

const kb = (bytes: number) => (bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} kB`);
const label = (row: Row) =>
  `${row.operationName ?? 'anonymous'}: ${row.error ? 'error' : kb(row.bytes)}, ${Math.round(row.durationMs)} ms`;

// h(tag, { class }, children) means the same in Vue 2 and Vue 3.
const HeaderItem = defineComponent({
  name: 'ResponseSizeHeaderItem',
  // Header items get the plugin `api`; declared so it does not land on the <span> as an attribute.
  props: { api: { type: Object, default: null } },
  render: () => h('span', { class: 'response-size-last' }, rows.value[0] ? `Last: ${label(rows.value[0])}` : ''),
});

const Panel = defineComponent({
  name: 'ResponseSizePanel',
  render: () =>
    h('section', { class: 'response-size-panel' }, [
      h('strong', 'Recent responses'),
      rows.value.length
        ? h(
            'ol',
            rows.value.map(row => h('li', label(row))),
          )
        : h('p', 'Run a query to see its size here. Ctrl+Alt+L clears the list.'),
    ]),
});

export const responseSizePlugin = defineExplorerPlugin({
  id: 'response-size',
  title: 'Response sizes',
  apiVersion: 1,
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  panel: Panel,
  setup(api) {
    api.ui.addHeaderItem(HeaderItem);
    api.ui.addCommand({
      id: 'clear',
      title: 'Clear response sizes',
      keys: 'Ctrl+Alt+L',
      run: () => {
        rows.value = [];
        api.ui.notify('Response sizes cleared');
      },
    });
    return api.requests.onAfterResponse(response => {
      const bytes = response.result === undefined ? 0 : new Blob([JSON.stringify(response.result)]).size;
      rows.value = [
        { operationName: response.operationName, bytes, durationMs: response.durationMs, error: !!response.error },
        ...rows.value,
      ].slice(0, 10);
    });
  },
});

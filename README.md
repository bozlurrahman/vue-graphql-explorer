# vue-graphql-explorer

GraphiQL-style GraphQL explorer as a component library for Vue 2.7 and Vue 3: query editor with schema-aware
completion and linting, variables and headers, response view with duration and size, searchable documentation
explorer, history, and a point-and-click query builder.

Status: 0.x. Minor versions may break the API; see [`CHANGELOG.md`](CHANGELOG.md).
Plan and status: [`docs/PLAN.md`](docs/PLAN.md).

![Build a query with the explorer, run it, then open the type in the documentation](https://raw.githubusercontent.com/bozlurrahman/vue-graphql-explorer/main/docs/media/explorer.gif)

## Features

<table>
  <tr>
    <td width="50%"><img src="https://raw.githubusercontent.com/bozlurrahman/vue-graphql-explorer/main/docs/media/explorer.png" alt="Query builder with arguments and a response"></td>
    <td width="50%"><img src="https://raw.githubusercontent.com/bozlurrahman/vue-graphql-explorer/main/docs/media/editor.png" alt="Query editor with completion and a lint error"></td>
  </tr>
  <tr>
    <td><b>Query builder.</b> Check fields and arguments; the query updates as you click. Enums get a dropdown,
      lists and input objects get their own editors, and the <code>$</code> button turns a value into a variable.</td>
    <td><b>Query editor.</b> Completion from the schema (<kbd>Ctrl</kbd>+<kbd>Space</kbd>), linting, prettify, and
      variables and headers editors.</td>
  </tr>
  <tr>
    <td><img src="https://raw.githubusercontent.com/bozlurrahman/vue-graphql-explorer/main/docs/media/docs.png" alt="Documentation explorer with search results"></td>
    <td><img src="https://raw.githubusercontent.com/bozlurrahman/vue-graphql-explorer/main/docs/media/subscription.png" alt="Subscription payloads, newest first"></td>
  </tr>
  <tr>
    <td><b>Documentation.</b> Browse types and fields, or search them by name.</td>
    <td><b>Subscriptions.</b> Both websocket protocols. Each payload shows its time and number, newest first.</td>
  </tr>
</table>

Also: tabs, history with favorites, response time and size, keyboard shortcuts, and optional
[REST tabs](#rest-tabs). The pictures show the demo
server from the repository (see [Contributing](#contributing)).

## Install

```bash
npm install vue-graphql-explorer graphql
```

`vue` (`^2.7` or `^3.3`) and `graphql` (`^16`) are peer dependencies. On install, the package picks the build
that matches your `vue`; to switch by hand run `npx vue-graphql-explorer-switch 2` or `3`. With
`--ignore-scripts` (or a package manager that skips install scripts) the root entry stays on Vue 3: import
`vue-graphql-explorer/vue2` and `vue-graphql-explorer/vue2/style.css` on Vue 2.7.

The explorer fills its parent, so give the parent a height.

## Vue 3

```vue
<template>
  <div style="height: 100vh">
    <GraphqlExplorer url="/graphql" :headers="headers" storage-key="my-app-explorer" />
  </div>
</template>

<script setup lang="ts">
import { GraphqlExplorer } from 'vue-graphql-explorer';
import 'vue-graphql-explorer/style.css';

// Called before every request, so a refreshed token is picked up.
const headers = () => ({ Authorization: `Bearer ${getAccessToken()}` });
</script>
```

## Vue 2.7

The same component and props. Import the Vue 2 build explicitly if install scripts did not run:

```vue
<template>
  <div style="height: 100vh">
    <GraphqlExplorer url="/graphql" :headers="headers" />
  </div>
</template>

<script setup>
import { GraphqlExplorer } from 'vue-graphql-explorer/vue2';
import 'vue-graphql-explorer/vue2/style.css';

const headers = () => ({ Authorization: `Bearer ${getAccessToken()}` });
</script>
```

## Nuxt 3 / Nuxt 4

The package imports without touching `window`, but the explorer is interactive only in the browser: wrap it in
`<ClientOnly>`.

```vue
<template>
  <div style="height: 100vh">
    <ClientOnly>
      <GraphqlExplorer url="/graphql" :headers="headers" storage-key="admin-explorer" />
    </ClientOnly>
  </div>
</template>

<script setup lang="ts">
import { GraphqlExplorer } from 'vue-graphql-explorer';
import 'vue-graphql-explorer/style.css';

const token = useCookie('access_token');
const headers = () => (token.value ? { Authorization: `Bearer ${token.value}` } : {});
</script>
```

## Nuxt 2 (2.16+, Vue 2.7)

Nuxt 2 builds with webpack 4, which ignores `exports`, cannot parse newer syntax in `graphql` and its helpers,
and loads `.mjs` files strictly. Tested with Nuxt 2.18.1:

```js
// nuxt.config.js
export default {
  build: {
    transpile: ['graphql', 'graphql-ws', 'graphql-language-service', 'meros'],
    extend(config) {
      // graphql and vue-demi ship .mjs files that import CommonJS.
      config.module.rules.push({ test: /\.mjs$/, include: /node_modules/, type: 'javascript/auto' });
      // One Vue instance: without this, vue-demi's .mjs loads the CommonJS build next to the app's ESM build.
      config.resolve.alias.vue$ = 'vue/dist/vue.runtime.esm.js';
    },
  },
};
```

```vue
<template>
  <div style="height: 100vh">
    <client-only>
      <GraphqlExplorer url="/graphql" :headers="headers" />
    </client-only>
  </div>
</template>

<script>
import { GraphqlExplorer } from 'vue-graphql-explorer';
// webpack 4 ignores `exports`, so use the file path for the stylesheet.
import 'vue-graphql-explorer/dist/style.css';

export default {
  components: { GraphqlExplorer },
  methods: {
    // Called before every request, so a refreshed token is picked up.
    headers() {
      return { Authorization: `Bearer ${getAccessToken()}` };
    },
  },
};
</script>
```

With npm 7 or newer, a fresh Nuxt 2 install may hoist webpack 5 and fail with
`Cannot find module 'webpack/lib/LoaderTargetPlugin'`; add `webpack@4` to your dependencies. This is a Nuxt 2
install issue, not specific to this package.

## Props

| Prop | Type | Default | |
|---|---|---|---|
| `url` | `string` | required | GraphQL HTTP endpoint, absolute or relative to the page. |
| `wsUrl` | `string` | `url` with ws:// or wss://, without a trailing slash | Websocket endpoint for subscriptions. Used as given. |
| `wsProtocol` | `'graphql-ws' \| 'subscriptions-transport-ws'` | `'graphql-ws'` | Subscription protocol. The websocket opens on the first subscription only. |
| `headers` | object, or function returning one (may be async) | none | Sent with every request (introspection included) and as websocket connection params. Headers typed in the header editor override them. |
| `fetcher` | `Fetcher` | built-in | Replaces the HTTP / websocket fetcher. Receives the merged headers in `opts.headers`. |
| `storageKey` | `string` | `'graphiql'` | Prefix for `localStorage` keys (tabs, history). Give each explorer on one origin its own. |
| `defaultQuery` | `string` | welcome text | Query for new tabs. |
| `urlEditable` | `boolean` | `false` | Shows an endpoint input that takes a full URL (`https://api.example.com/graphql`); a relative `url` is shown resolved against the page. Host `headers` go only to the origin of `url`: for another origin, only the header editor's headers are sent and `wsUrl` is ignored. No effect with a custom `fetcher`. The typed URL is stored under `storageKey`. |
| `rest` | `boolean` | `false` | Turns on [REST tabs](#rest-tabs). A plugin with `rest: true` turns them on too. |
| `plugins` | `ExplorerPlugin[]` | none | Plugins from `vue-graphql-explorer/plugin` (plugin API version 1). Their panels follow the built-in ones in the sidebar, in array order. Read once when the explorer mounts. A plugin that fails is switched off on its own. |

Changing `url`, `headers` or `fetcher`, or applying a typed endpoint, refetches the schema.

## REST tabs

With the `rest` prop (or a plugin that sets `rest: true`), the add-tab button offers a **REST request** next to a
GraphQL request. Without it, nothing changes.

```vue
<GraphqlExplorer url="/graphql" rest />
```

A REST tab uses the same editors:

- A URL bar under the tabs: the method (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`), then the URL.
  <kbd>Enter</kbd> or <kbd>Ctrl</kbd>+<kbd>Enter</kbd> sends.
- The query editor holds the body. A body type select above it: `none`, `JSON` (highlighting and Prettify), `text`,
  `XML`, `form-data` and `x-www-form-urlencoded` (a key / value table; `form-data` rows can be files), and `binary`
  (one file).
- The header editor holds the headers, as JSON. The variables editor is off.
- The response pane shows the body (JSON pretty-printed). The line above it shows the status, time and size, and a
  button shows the response headers.

Rules:

- Requests go out with the browser's `fetch`, never through the `fetcher` prop. An API on another origin must allow
  CORS; when a call fails, the response pane says so.
- Host `headers` go only to the origin of the `url` prop, as for GraphQL. A REST request to another origin gets only
  the headers typed in the header editor.
- Chosen files stay in memory. Tabs and History keep a file row's name only; after a reload, choose the file again.
- History keeps REST sends (method, URL, body, headers without credential headers).

## Keyboard shortcuts

| Keys | Action |
|---|---|
| Ctrl/Cmd + Enter | Run the query |
| Ctrl + Shift + P | Prettify the query, variables and headers (the toolbar button does the same) |
| Ctrl/Cmd + / | Comment or uncomment the selected lines of the query |
| Ctrl/Cmd + Space | Autocomplete |
| Ctrl/Cmd + click | Show details for a field or type |
 Types: `GraphqlExplorerProps`, `Fetcher`,
`HeadersOption`, `WsProtocol` are exported.

## Writing a plugin

A plugin adds a sidebar panel, header items or keyboard shortcuts, works with tabs, and can change requests before
they are sent. Plugins import only from `vue-graphql-explorer/plugin` (plugin API version 1), so they keep working
when the explorer's internals change. The official example is
[`vue-graphql-explorer-collections`](https://github.com/bozlurrahman/vue-graphql-explorer-collections): saved
requests, folders and environments.

```ts
// last-status.ts
import { defineComponent, h, ref } from 'vue';
import { defineExplorerPlugin } from 'vue-graphql-explorer/plugin';

const last = ref('');

export const lastStatusPlugin = defineExplorerPlugin({
  id: 'last-status',               // unique; namespaces storage, tab meta and commands
  title: 'Last status',            // sidebar tooltip
  apiVersion: 1,
  icon: '<svg viewBox="0 0 24 24">...</svg>', // trusted static SVG, or a component
  panel: defineComponent({ render: () => h('p', last.value || 'Run a query.') }), // gets the `api` prop
  setup(api) {
    api.ui.addCommand({ id: 'clear', title: 'Clear status', keys: 'Ctrl+Alt+L', run: () => (last.value = '') });
    return api.requests.onAfterResponse(r => {
      last.value = `${r.operationName ?? 'anonymous'}: ${r.error ?? 'ok'} in ${Math.round(r.durationMs)} ms`;
    }); // a returned function runs when the explorer unmounts
  },
});
```

```vue
<GraphqlExplorer url="/graphql" :plugins="[lastStatusPlugin]" />
```

The `api` (also passed to the panel as the `api` prop):

| Part | What it gives |
|---|---|
| `api.tabs` | `list` and `active` (reactive, read-only snapshots), `open(values, { meta, focusExisting })`, `update(id, values)`, `focus(id)`, `setBadge(id, text)`, `onChange(fn)`. `meta` is the plugin's own data for a tab, stored with the tabs. Each tab has `kind` (`graphql` or `http`); REST tabs also have `method`, `url`, `bodyType`, `body`, `formFields` and `fileName`, and `open({ kind: 'http', ... })` opens one. |
| `api.requests` | `onBeforeRequest(fn)`: gets `{ query, variables, headers, operationName }` from the editors and may return changed values; throwing stops the request and shows the message. A REST request has `kind: 'http'`, `method`, `url`, `bodyType`, `body` (also in `query`) and `formFields` (with the chosen `File`s). `onAfterResponse(fn)`: result or error, duration, `stream`; for REST also `status` and `responseHeaders`. Hooks run in plugin order. Host `headers` are added after the hooks and never passed to them. |
| `api.ui` | `addToolbarItem({ id, title, icon, run, visible })` (editor toolbar, after the Execute button), `visiblePanel` (id of the open panel), `addHeaderItem(component)` (next to the tabs, gets `api`), `addCommand({ id, title, keys, run })` (needs Ctrl or Alt; listed in the shortcuts dialog), `openPanel(id)`, `notify(text, 'info' \| 'error')`. |
| `api.storage` | `get`, `set`, `remove` in `localStorage` under `<storageKey>:plugin:<id>:`. |
| `api.host` | `getHeaders()` (the host `headers` prop, for the plugin's own HTTP calls), `url`, `endpoint`, `schema`. |

Rules the explorer applies:

- A plugin with another `apiVersion` or an `id` already in use is skipped with a console warning.
- A plugin whose `setup` throws, or whose panel fails to render, is switched off on its own and shows the error in its
  panel. The explorer keeps working.
- Plugins never see credential headers from the host. Before saving request headers anywhere, remove credentials
  with `stripCredentialHeaders` from the plugin entry.

The plugin entry also exports building blocks that work in Vue 2.7 and Vue 3 and use the explorer's theme:
`ExplorerDialog`, `ExplorerTree`, `ToolTip`, `UnStyledButton`, icons, `vPortal`, and `hWithProps` / `hWithHtml`
(render helpers that hide the Vue 2 / Vue 3 `h()` difference). A plugin package with `.vue` files builds once per Vue
version, like this package; see its `vite.config.ts`.

## Contributing

Contributions are welcome. [`CONTRIBUTING.md`](CONTRIBUTING.md) explains how to:
- set up the project
- run the playgrounds against the included demo GraphQL server, with no other project or credentials needed
- run the checks before you open a pull request

To report a bug or suggest a feature, [open an issue](https://github.com/bozlurrahman/vue-graphql-explorer/issues/new/choose).
Report security problems privately; see [`SECURITY.md`](SECURITY.md).

## License

MIT

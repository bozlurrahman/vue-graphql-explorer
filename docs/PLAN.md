# Plan: vue-graphql-explorer 1.0 (EXP-01 to EXP-12)

This plan moved here from `intelli-app-operations/docs/MasterPlan.md` on 2026-11-19. Only the consumer-side
items (EXP-09 nuxt integration, EXP-11 server introspection) are also listed there, because they change that repo.

## Background

The GraphiQL-style explorer lived in the Intelli Apps admin panel (`intelli-app-operations/nuxt`, about 7,600 lines in
`components/gql/`, 8 Pinia stores, 7 composables, `lib/explorer.ts`, 2 CSS files). There it was a public page at
`/explorer` that renders only outside production. It becomes a standalone npm package that works in Vue 2.7 and
Vue 3. The nuxt admin panel (Vue 3) is its first user and installs it from npm like any other dependency.

## Decisions

- 2026-11-18: extract the explorer into an npm package for Vue 2.7 and Vue 3, named `vue-graphql-explorer`
  (unscoped; free on the registry on 2026-11-18), published by the npm account `bozlur`.
- 2026-11-19: the package has its own git repository at `/var/www/html/bysl/vue-graphql-explorer`, a sibling of
  `intelli-app-operations`. GitHub: `bozlurrahman/vue-graphql-explorer` (personal account), remote
  `git@github-intelli:bozlurrahman/vue-graphql-explorer.git` (SSH host alias `github-intelli`). This repo owns its
  CI, release tags, `CHANGELOG.md` and coding rules. This plan tracks the work until 1.0.0; after that, GitHub issues.
- 2026-12-06: saved APIs (collections, like Postman) come as a **plugin**, at the owner's choice. The explorer first
  gets a public plugin API (EXP-16); the collections plugin is a separate package built on it (EXP-17), with the
  browser UI and an optional Node server part that stores data in SQLite (default), PostgreSQL, MySQL/MariaDB or
  MongoDB.
- 2026-12-07: the collections plugin has its own git repository, `/var/www/html/bysl/vue-graphql-explorer-collections`
  (sibling of this one; npm `vue-graphql-explorer-collections`, free on 2026-12-07), not `plugins/collections/` here.
  It uses only the published `vue-graphql-explorer/plugin` entry, which proves the API works for third parties.

## Package shape

- Supported Vue versions: **2.7** and **3.x**. Vue 2.0 to 2.6 are not supported (no built-in Composition API, no
  `<script setup>`). Vue 2 reached end of life on 2023-12-31, so Vue 2 support gets fixes only after 1.x.
- `vue` (`^2.7.0 || ^3.3.0`) and `graphql` (`^16`) are `peerDependencies`. `vue-demi`, `graphql-language-service`,
  `graphql-ws`, `subscriptions-transport-ws`, `meros` and `copy-to-clipboard` are `dependencies`.
- No Pinia (Pinia 3 is Vue 3 only). Stores use `defineExplorerStore` (`src/stores/registry.ts`), one registry per
  `<GraphqlExplorer>`: two explorers on one page never share state, and the host's Pinia is never touched.
- Exports: the `GraphqlExplorer` component, `createGraphiQLFetcher`, the prop and plugin types, and `style.css`.
- No Nuxt imports, no `~/` aliases, no auto-imports, no project URLs. Everything the host knows comes in through props.

How one source serves Vue 2 and Vue 3:

- Single-file components with `<script setup lang="ts">`; Vue 2.7 compiles these too.
- Composition API imports go through `vue-demi`.
- Two builds from the same `src/`: `dist/vue3/` with `@vitejs/plugin-vue`, `dist/vue2/` with `@vitejs/plugin-vue2`
  and Vue 2.7 from `toolchain/vue2/` (own `node_modules`, because Vue 2 and Vue 3 cannot share one install).
- `exports`: `.` (picked by `postinstall` from the host's `vue`), `./vue3`, `./vue2`, and the matching `style.css`.
  Hosts can switch by hand with `npx vue-graphql-explorer-switch 2|3`.
- The code rules for the shared source are in `CONTRIBUTING.md`.

## Steps

- [x] **EXP-01 Scaffold.** Done 2026-11-19 (`4f8a679`). `package.json` exports, the two Vite library builds,
      `vue-tsc` type output, ESLint flat config, Prettier settings copied from nuxt, Vitest config, `playground/vue3` and
      `playground/vue2`, `scripts/switch.mjs` + `postinstall`. `vitest` pinned to `~4.0`: 4.1 crashes npm 10.9
      (`Cannot read properties of null (reading 'edgesOut')`).
- [x] **EXP-02 Move the code.** Done 2026-11-19 (`7a10dd8` unchanged copy from intelli-app-operations `59d01d14e`,
      `99b44a1` import paths). Layout `src/{components,stores,composables,lib,styles,types}`. `git mv` cannot cross
      repositories, so the import commit names the source commit. The files stay in nuxt until EXP-09 deletes them.
- [x] **EXP-03 Vue 2 and Vue 3 compatible source.** Done 2026-11-19 (`92f7bdf`).
  - Pinia replaced by `defineExplorerStore` (Pinia's setup-store API; stores run in the registry's effect scope).
  - `vue-demi` imports; the Nuxt auto-imports made explicit.
  - `useTemplateRef` to `ref(null)`; `Teleport` to the `v-portal` directive; `Fragment` to `<template>`;
    `capitalize` to `src/lib/strings.ts`; multi-root templates wrapped in `.graphiql-contents` (`display: contents`);
    keys moved off `<template v-for>`; TypeScript casts moved out of templates; prop types declared in the same file.
  - Render functions through `src/lib/h.ts` (Vue 2 nests `props` / `domProps`).
  - `shallowRef` for the schema, GraphQL types, editor instances and Maps; `markRaw` where Vue 2's in-place
    `reactive()` broke a store.
  - Vue 2 build: `whitespace: 'condense'` plus `toolchain/vue2/trim-edge-whitespace.mjs`, so text matches Vue 3.
  - ESLint guards against `vue` / `pinia` imports and Vue 3-only APIs.
  - Checked: lint and `vue-tsc` 0 errors, both builds, both playgrounds in headless Chrome against the local
    intelli-app-operations server (query, docs navigation, history, explorer plugin, dialog portal), no console warnings.
- [x] **EXP-04 Remove the Nuxt coupling.** Done 2026-11-19.
  - Props on `GraphqlExplorer`: `url` (required), `wsUrl`, `wsProtocol` (`graphql-ws` default |
    `subscriptions-transport-ws`), `headers` (object or function, called per request), `fetcher`, `storageKey`
    (default `graphiql`), `defaultQuery`. Types in `src/types/public.ts`, exported from the entry.
  - The props live on the store registry (`useExplorerOptions()`); `src/composables/useExplorerFetcher.ts` reads them
    per request. Host headers first, header-editor headers on top; the result goes to HTTP and to the websocket
    connection params. Introspection uses the same fetcher, so admin-only introspection (EXP-11) can work.
  - The websocket opens on the first subscription only (no client at mount). The schema reloads when `url`,
    `headers` or `fetcher` change; the reload button forces a refetch (before, it did nothing once a schema was loaded).
  - Storage: `storageKey` prefix; keys set with Vue `set` / `del` (Vue 2 tracking); the `storage` listener is
    removed on unmount.
  - Console: the websocket lifecycle logs, the schema success log and two "ignoring" warnings removed. The remaining
    `console.error` / `console.warn` report real errors and never print headers.
  - Checked in headless Chrome, Vue 3 and Vue 2.7, both websocket protocols, against the local server: host header on
    introspection, queries and `connection_init`; `playground:` storage keys; `defaultQuery` on a fresh tab;
    subscription reaches the server (auth error, as expected without a token); no websocket at load; no console
    warnings. Not checked in the browser: prop changes after mount.
- [x] **EXP-05 Transport.** Keep both websocket protocols, because the intelli server runs both. When its UPG-02 drops
      `subscriptions-transport-ws`, remove the legacy client from the package in a major version.
  - `test/websocket.test.ts`: one local server speaks both protocols; the real `useExplorerFetcher` streams values,
    sends `headers` as connection params, receives resolver errors, and stops the server-side subscription when
    the iterator closes. Checked live against the intelli server on 30011: both protocols reach it, and the guard
    rejects an anonymous `application_deleted` subscription with `UNAUTHENTICATED`.
  - Fixed:
    - Subscription errors (socket closed, connection rejected) went to `console.error`; the response pane now
      shows them.
    - Each subscription error also caused an unhandled promise rejection (`src/lib/iterator.ts`).
    - `err instanceof CloseEvent` threw a `ReferenceError` where `CloseEvent` is not a global (Node 22), hiding
      the real close reason. Now duck-typed.
    - The built-in fetcher used only `window.fetch`; it now uses `globalThis.fetch`.
  - Known limits:
    - `graphql-ws` opens one socket per subscription (lazy, closed when the subscription ends).
    - `subscriptions-transport-ws` keeps one socket per URL, with connection params from the host `headers`
      when it opens. Headers typed in the header editor do not reach it.
- [x] **EXP-06 Auth and secrets.** Done 2026-11-19.
  - The host passes the token through the `headers` prop (EXP-04), which is never stored. The package never reads
    cookies (checked: no `cookie` access in `src/`).
  - `src/lib/credentials.ts`: `isCredentialHeader` (Authorization, Proxy-Authorization, Cookie, Set-Cookie, and any
    name containing token, secret, password, api-key, session, auth, jwt, bearer, credential) and
    `stripCredentialHeaders` (header-editor JSON without them; text that is not a JSON object is dropped, because it
    cannot be filtered).
  - Saved tabs: headers only with "persist headers" on, and then without credentials; responses never. History:
    credentials removed on add, push and edit; history saved by older versions is rewritten without them on load.
    The settings dialog says credential headers are never saved.
  - `storage.set` reports quota errors instead of throwing (history's retry-on-quota path now works).
  - Logs: no `console` call prints headers or responses (checked).
  - Tests: `test/credentials.test.ts` (24 tests). Headless Chrome, Vue 3 and Vue 2.7: a typed `Authorization` header
    is sent but not in `localStorage` before or after reload; `x-keep` is persisted; old history with a token is
    cleaned on load.
  - Open: variables are stored as typed (tabs and history). A login mutation's `password` variable ends up in
    `localStorage`. Decide whether to filter variable names too.
- [x] **EXP-07 SSR safety.** No `window`, `document` or `localStorage` access at import or setup time, so the package
      can be imported in Nuxt 2 and Nuxt 3/4 SSR. The host still renders it client-side only (`<ClientOnly>` / `<client-only>`).
  - Audit: both builds already imported and server-rendered in plain Node. DOM work sits in `onMounted` or in
    event handlers; `navigator` and `window` reads at module level were already guarded.
  - Fix: `src/stores/storage.ts` read `localStorage` without a guard on the client. When the browser blocks storage
    (sandboxed iframe, cookies disabled), reading it throws a `SecurityError` and setup failed. Every access now goes
    through `getLocalStorage()`, which returns null on SSR or when storage is blocked; state then stays in memory.
  - Checks: `test/ssr.test.ts` (Vue 3 source, Vitest `node` environment: import, render with every prop, render
    with blocked storage) and `npm run test:ssr:vue2` (`scripts/ssr-check-vue2.mjs`: imports `dist/vue2` and renders
    it with `vue-server-renderer` 2.7.16 from `toolchain/vue2`). EXP-08 CI runs both.
- [x] **EXP-08 Tests and CI.**
  - Vitest unit tests for the query builder in `lib/explorer.ts`, the fetcher and the header filter from EXP-06.
  - Component tests with `@vue/test-utils` v2 (Vue 3) and v1 (Vue 2.7): mount, run a query against a mock fetcher,
    toggle the doc explorer.
  - GitHub Actions matrix Vue 2.7 and the latest Vue 3: lint, typecheck, tests, build. Bundle-size report.
  - Commit `package-lock.json` (`git add -f`: the global gitignore excludes it) so CI can run `npm ci`.
  - Done: `test/explorer.test.ts` (query builder, operation names, tab state, incremental delivery, HTTP and
    legacy-websocket fetcher), `test/fetcher.test.ts` (`headers` prop, websocket URL), `test/component/explorer.test.ts`
    (one spec, run by `npm test` on Vue 3 and `npm run test:vue2` on Vue 2.7 through the `#mount` adapter).
    `.github/workflows/ci.yml` runs both legs; `npm run size` writes the bundle sizes to the job summary.
  - Bug found and fixed: `mergeIncrementalResult` replaced the object at a `@defer` path instead of merging into it,
    so fields from the initial payload disappeared.
  - Open, not fixed (upstream GraphiQL behaves the same):
    - `defaultGetDefaultFieldNames` skips non-null leaf fields (`title: String!`) when it picks default fields.
    - The websocket sink drops a value when `next` and `complete` arrive in the same tick. Real sockets deliver
      them in separate tasks.
- [x] **EXP-09 Nuxt admin integration** (work in intelli-app-operations). Built 2026-11-22 on intelli-app-operations
      branch `exp-09-explorer-package` (`b1c152156`), with `"vue-graphql-explorer": "^0.1.1"` from npm. `components/gql/`
      and `pages/explorer/` are deleted; a migration adds `admin_explorer_list`. The branch was later merged into the
      local `dev` branch.
  - 2026-12-03: `^0.2.0` on intelli-app-operations `dev` (`660650b0c`). Checked: the installed package is 0.2.0
    (`dist/vue3`), ESLint passes on the page, `nuxi typecheck` reports no error in it (248 errors in other files), and
    in `nuxt dev` the page module resolves the package and the route redirects to login without a session. Not
    checked: the page in a browser while signed in as an admin.
  - Open: `dev` (36 commits ahead of `main`, with other work too) is not pushed or merged to `main`.
  - Develop against this repo (`npm link`, or `"file:../../vue-graphql-explorer"` in `nuxt/package.json`). Never
    commit the `file:` path; switch to the npm version range before merging.
  - New admin page `/admin/developer/explorer` behind `AuthMiddleware` with a new permission `admin_explorer_list`. It passes
    `graphqlHttpUrl()`, `graphqlWsUrl()` and the admin Bearer token.
  - Sidebar entry in `data/navigation-data.ts`.
  - Delete `pages/explorer/` and the moved files from nuxt. Keep a redirect from `/explorer` to `/admin/developer/explorer`.
- [x] **EXP-10 Publish.** Done 2026-11-19: `0.1.0` and `0.1.1` are on npm (`latest` = `0.1.1`), both with
      provenance attestations (checked 2026-11-25 with `npm view`).
  - npm user `bozlur` with 2FA. Publish from this repo's CI on a `v*` tag, with a granular publish-only `NPM_TOKEN`
    limited to `vue-graphql-explorer`, and `--provenance`. Nobody publishes from a laptop.
  - Semantic versioning, `CHANGELOG.md`, README usage for Vue 3, Vue 2.7, Nuxt 3/4 and Nuxt 2.
  - Before the first publish, check the tarball (`npm run pack:check`): no `.env`, no internal URLs, no source maps
    that expose local paths.
  - Done:
    - `.github/workflows/release.yml` on a `v*` tag. It runs the full CI (`ci.yml` is reusable), checks that the
      tag matches `package.json` and that `CHANGELOG.md` has the section, then runs build and `pack:check`. It
      publishes with `--provenance` (`latest`, or `next` for a version with a hyphen) and creates the GitHub
      release from the changelog section. The npm token sits in the GitHub environment `npm`.
    - `prepublishOnly` (`scripts/prepublish-guard.mjs`) refuses to publish outside that workflow.
      `publishConfig`: public access, provenance.
    - `npm run pack:check` (`scripts/pack-check.mjs`) checks the file allowlist and rejects source maps, env
      files, internal hosts, local paths and a root entry not on vue3. Tarball for 0.1.0: 88 files, 123 kB.
    - Version `0.1.0`, `CHANGELOG.md`, README sections for Vue 3, Vue 2.7, Nuxt 3/4 and Nuxt 2, and release steps
      in `CONTRIBUTING.md`.
    - Nuxt 2.18.1 + Vue 2.7 checked with a real build and headless Chrome. Fixed on the way: `dist/vue2` is now
      ES2019, because webpack 4 cannot parse `?.`, `??` or `||=`. Host setup the README now documents:
      transpile `graphql` and its helpers, the `.mjs` `javascript/auto` rule, and the `vue$` alias to avoid two
      Vue instances.
  - Owner steps (1 and 2 done, because the versions are published; 3 not checked from here):
    1. Create the npm token. The first one needs publish rights on all packages, because a granular token can
       only be limited to packages that already exist. Store it as `NPM_TOKEN` in the GitHub environment `npm`.
    2. Push `main`, then `git tag v0.1.0 && git push origin v0.1.0`.
    3. After the first publish, replace the token with one limited to `vue-graphql-explorer`, or switch to npm
       trusted publishing.
- [x] **EXP-11 Server introspection in production** (work in intelli-app-operations `server/`). Apollo turns
      introspection off when `NODE_ENV=production`, so the admin explorer has no schema there. Options were:
  - (a) the explorer stays dev and staging only, or
  - (b) introspection only for authenticated admin requests (Apollo plugin), off for everyone else.
  - Chose (b). Done 2026-11-22 on branch `exp-09-explorer-package` (`b1c152156`, `58e596d77`), tracked there as
    SEC-19: `IntrospectionPlugin` allows production introspection over HTTP only for admins with
    `admin_explorer_list`. Both websocket protocols refuse it in production and now also apply the query depth and
    field limits. Tests: `server/test/security/introspection.spec.ts`, `ws-checks.spec.ts`.
- [x] **EXP-13 UX additions.** Done 2026-11-25. Ideas from the uipkge "GraphQL Query Explorer"
      block (https://uipkge.dev/vue/blocks/graphql-query-explorer/), rebuilt here. That block is a static mock: it
      sends no request, the licence is unknown, and it needs Tailwind, shadcn-vue and Vue 3. So no code was copied.
  - Prettify (toolbar button and Ctrl+Shift+P): `print(parse())` for the query, JSON for variables and headers.
  - Copy query and copy response.
  - Response line: duration and size; for subscriptions, the time to the first event and the event count.
  - "Invalid JSON" badge on the Variables tab.
  - Doc explorer search over type and field names.
  - Ctrl+/ toggle comment. The shortcuts dialog listed it and Ctrl+Shift+P before; neither worked.
  - `urlEditable` prop: endpoint input with a reset button. Host `headers` go only to the origin of `url`, so
    the admin token never reaches a typed URL (EXP-06). The typed URL is stored under `storageKey`. Doc
    navigation resets when the endpoint changes.
  - Code: `src/lib/format.ts`, `src/stores/endpoint.ts`, `src/composables/useEditorShortcuts.ts`,
    `useCopyText.ts`, `src/components/{EndpointInput,ResponseMeta}.vue`, `src/components/doc/DocSearch.vue`.
  - Checked:
    - `test/format.test.ts` (18 tests) and 9 new component tests, on Vue 3 and Vue 2.7.
    - Both playgrounds (`url-editable` on) in headless Chrome against 30011. Every feature works, with no
      console warnings.
    - A typed `localhost:30011` endpoint received no `x-playground` host header. After reset, it is sent again.
  - Not done (from that page): HTTP status and response headers, because the `Fetcher` returns only the result
    and showing them needs an API change; a tracing tab.
- [x] **EXP-14 Open for public contributions.** Done 2026-11-25.
  - `CONTRIBUTING.md` rewritten for outside contributors: prerequisites, setup, playgrounds, project layout,
    pre-PR checklist, PR rules, source rules, and releases (maintainers).
  - New: `SECURITY.md` (private reporting through GitHub security advisories), `.github/ISSUE_TEMPLATE/` (bug,
    feature, security link), `.github/PULL_REQUEST_TEMPLATE.md`, and a Contributing section in the README.
  - Demo backend `playground/server/index.mjs` (`npm run playground:server`, port 4000).
    - HTTP with open CORS, and both websocket protocols on `/graphql`, picked by subprotocol.
    - Books schema with a query, a mutation and two subscriptions. `requestHeaders` returns header names only.
    - The playgrounds now proxy to it by default. The intelli server is used through
      `VITE_PROXY_TARGET=http://localhost:30011`.
    - `test/playground-server.test.ts` runs it and checks HTTP and both protocols.
  - Root commands `npm run playground` (Vue 3) and `npm run playground:vue2` (`scripts/playground.mjs`): build
    `dist/` and install the playground when missing, start the demo server unless port 4000 is in use or
    `VITE_PROXY_TARGET` is set, then run Vite as a direct child so Ctrl+C stops both.
  - Endpoint input: only full `http(s)://` URLs are accepted; a relative `url` prop is shown as a full URL.
  - Open, for the owner:
    - Turn on private vulnerability reporting in the GitHub repository settings, which `SECURITY.md` relies on.
    - Optionally add a `CODE_OF_CONDUCT.md`. It needs a contact address for reports.
- [x] **EXP-15 UI preview in the README.** Done 2026-12-06.
  - README: an animated GIF under the intro (query builder, run, documentation) and a Features section with four
    screenshots (query builder, editor completion and lint, documentation search, subscription log). The images
    live in `docs/media/` (not in the npm package) and are linked by `raw.githubusercontent.com` URL, so npm shows
    them too.
  - `scripts/readme-media.mjs` (`npm run media`) records them. It starts the demo server, the Vue 3 playground
    (port 5199) and headless Chrome, and drives the page through the DevTools protocol over `ws` (no new
    dependency). A fake cursor shows the clicks in the GIF; ffmpeg makes the GIF (960 px wide, 12 fps).
  - Found while recording: completion labels used the editor text colour on the dark popup and were nearly
    invisible. Fixed in `src/styles/simple-editor.css`.
- [x] **EXP-16 Public plugin API.** Planned 2026-12-06. Stable `0.3.0` released 2026-12-13. Needed by EXP-17; usable by any host for its own panels.
  - **Today.** Sidebar panels are a fixed internal list (`GraphiQLInterface.vue` sets `pluginStore.plugins` to
    Documentation, History, Explorer; type `GraphiQLPlugin { title, icon, content }` in `src/lib/explorer.ts`). A
    panel cannot reach tabs, requests or the header bar except through internal stores, which are not public.
  - **Host side.** New prop `plugins: ExplorerPlugin[]`. Their panels are added after the built-in ones in the
    sidebar; order follows the array. A plugin with an `id` already in use is skipped with a console warning.
  - **Plugin side.** New entry `vue-graphql-explorer/plugin` (Vue 2.7 and Vue 3 builds like the main entry):
    ```ts
    export default defineExplorerPlugin({
      id: 'collections',            // unique; namespaces storage and commands
      title: 'Collections',         // sidebar tooltip
      icon: '<svg ...>',            // SVG string or component
      apiVersion: 1,                // explorer refuses (with a warning) an unknown version
      panel: CollectionsPanel,      // component; receives the `api` prop
      setup(api) { ...; return () => { /* dispose */ } },  // once per explorer instance
    });
    ```
  - **`ExplorerPluginApi` (version 1).** Plain data and functions, no store internals, so stores can change
    without breaking plugins:
    - `tabs`: read-only reactive list `{ id, title, query, variables, headers, operationName, meta }`,
      `activeTab`, `openTab(values, { meta, focusExisting })`, `updateTab(id, values)`, `focusTab(id)`,
      `onTabsChange(fn)`. `meta` is per-plugin data stored with the tab (for example the saved request a tab came
      from), namespaced by plugin id. Credential headers are still stripped when tabs are stored (EXP-06).
    - `requests`: `onBeforeRequest(fn)` gets `{ query, variables, headers, operationName }` from the editors and
      may return changed values (environment placeholders); `onAfterResponse(fn)` gets the result and duration.
      Hooks run in plugin order; a hook that throws stops the request and shows its message in the response pane.
      Host `headers` are added after the hooks and are never passed to them.
    - `ui`: `addHeaderItem(component)` (session header, next to the tabs; for an environment picker),
      `addCommand({ id, title, keys, run })` (keyboard shortcut, listed in the shortcuts dialog; `Ctrl+S` free
      today), `openPanel(id)`, `notify(text, 'info' | 'error')` (small toast).
    - `storage`: `get`, `set`, `remove` in localStorage under `<storageKey>:plugin:<id>:`, memory only when
      storage is blocked (same rules as `src/stores/storage.ts`).
    - `host`: `getHeaders()` (resolves the host `headers` prop, so a plugin's own HTTP calls carry the host's
      auth; never stored by the explorer), `url`, `schema` (read-only, may be null).
  - **Building blocks** exported from `vue-graphql-explorer/plugin` so plugins look native and work in both Vue
    versions: `h` helpers (`src/lib/h.ts`), `v-portal`, icons, `ToolTip`, `UnStyledButton`, a dialog, a tree list,
    and the CSS variables. A plugin package builds twice (Vue 2.7 / Vue 3) with the same Vite setup as this repo.
  - **Isolation.** `setup` errors and panel render errors (`onErrorCaptured`) disable only that plugin and show an
    error in its panel; the explorer keeps working.
  - **Dogfood.** History moves onto the API (it needs tabs, `onAfterResponse` and storage), which proves the API
    covers a real panel. Documentation and Explorer stay internal for now.
  - **Docs and tests.** README section "Writing a plugin", which lists `vue-graphql-explorer-collections` as the
    official example plugin (owner, 2026-12-07); example plugin in `playground/` (shows the last response size). Tests: API contract (tabs, hooks order, meta, storage namespace, version refusal, isolation) on
    Vue 3 and Vue 2.7; both playgrounds in headless Chrome. Release 0.3.0 (new API, no breaking change).
  - **For external plugins** (the collections plugin lives in its own repository, EXP-17): exports `./plugin`,
    `./vue2/plugin` and `./vue3/plugin` (picked by the same switch as `.`), with types; `stripCredentialHeaders`
    exported there. Before 0.3.0, publish `0.3.0-beta.N` under the npm dist-tag `next` from CI, so the plugin's CI
    installs the API from npm and never from a `file:` path.
  - **Progress 2026-12-07 (not committed): API version 1 built.**
    - Done: `plugins` prop; `src/plugin.ts` entry (second Vite entry, shared chunks with stable names, switch writes
      `dist/plugin.js`, exports `./plugin`, `./vue2/plugin`, `./vue3/plugin`); `src/types/plugin.ts`;
      `src/plugins/install.ts` (checks, API objects, setup, dispose); plugin store with hooks, header items,
      commands and notices; `PluginPanel.vue` (render errors stay in the panel); tab `meta` (stored) and `badges`
      (not stored) in `TabState`; hooks in `execution.ts` (history keeps the editor text from before the hooks).
    - Names differ from the sketch above: the API is grouped, `api.tabs.{list, active, open, update, focus,
setBadge, onChange}`, `api.requests.{onBeforeRequest, onAfterResponse}`, `api.ui.{addHeaderItem,
addCommand, openPanel, notify}`, `api.storage.{get, set, remove}`, `api.host.{getHeaders, url, endpoint,
schema}`. `setBadge` is new (collections' unsaved dot). Commands need Ctrl or Alt; the explorer's own
      shortcuts (Ctrl+Enter, Ctrl+Shift+P, Ctrl+/, Ctrl+Space) and keys another plugin took are refused with a
      warning.
    - Checked: lint, typecheck, 158 tests on Vue 3 and 28 component tests on Vue 2.7 (9 new in
      `test/component/plugins.test.ts`: panel and api prop, tabs and meta, hooks order and isolation from host
      headers, throwing hook, storage namespace and host data, version and duplicate refusal, setup and render
      errors, header items, commands, notices, dispose), build, SSR (Vue 2.7), `pack:check`. Example plugin
      `responseSizePlugin.ts` in both playgrounds (header item, panel, Ctrl+Alt+L command, notice), checked in
      headless Chrome on Vue 3 and Vue 2.7: no console warnings or errors.
    - Committed as `5850135`.
  - **Progress 2026-12-07, second part:**
    - History on the API, limited: the History panel gets an `api` and loads entries with `api.tabs.update` (this
      also fixes the tab keeping its old title and query). Recording and storage stay in the history store: moving
      them to `api.storage` would change the stored keys, and `onBeforeRequest` sees parsed variables, not the
      editor text with `{{placeholders}}` that history keeps.
    - Building blocks `ExplorerDialog` (portalled, Escape and overlay close, focus in and back) and `ExplorerTree`
      (flat rows with depth, no recursive component; Up/Down/Left/Right/Enter; `actions` slot per row); icons.
    - README "Writing a plugin" with the API table and the collections plugin as the official example.
    - Checked: tests on Vue 3 and Vue 2.7 (`test/component/building-blocks.test.ts`, history case in
      `plugins.test.ts`), build, SSR (Vue 2.7), `pack:check`.
    - Committed as `a1e0961`. Release `0.3.0-beta.1` (dist-tag `next`) tagged 2026-12-07 so COL-03 can start.
  - **Addition 2026-12-07 (owner's request: the collections Save button sits after the Execute button while the
    Collections panel is open):** `api.ui.addToolbarItem({ id, title, icon, run, visible })`, drawn by the explorer
    like Prettify and Copy (same tooltip and icon size), and `api.ui.visiblePanel`. Additive, so still API version
    1. Test in `plugins.test.ts` (order after Execute, `visible()` follows the open panel, click runs). Committed as
       `ccc7a51`; release `0.3.0-beta.2` (dist-tag `next`) tagged 2026-12-07.
- [ ] **EXP-17 Collections plugin (like Postman).** Planned 2026-12-06. Depends on EXP-16. Moved on 2026-12-07 to
      its own repository, `/var/www/html/bysl/vue-graphql-explorer-collections` (npm `vue-graphql-explorer-collections`,
      GitHub `bozlurrahman/vue-graphql-explorer-collections`). Full plan and status there: `docs/PLAN.md`, items COL-01
      to COL-10. This repository only ships what that plan needs from EXP-16 (exports, `0.3.0-beta.N` prereleases); the
      demo server here does not mount the collections handler (that repository has its own demo server).
- [ ] **EXP-18 REST tabs.** Planned 2026-12-17, for REST requests in the collections plugin (design in that
      repository's `docs/PLAN.md`, "REST requests"; owner's layout 2026-12-17). Release `0.4.0`.
  - Tab kind `graphql | http`. Off by default (owner, 2026-12-17): on with the prop `rest`, or when a plugin
    declares `rest: true` (the collections plugin does). A GraphQL-only host sees no change after the upgrade.
  - URL bar between the tab bar and the editors: method select (`GET` ... `OPTIONS`) before the URL input.
  - Query editor holds the body, with a body type select: `none`, `JSON` (highlighting, Prettify), `text`, `XML`,
    `form-data`, `x-www-form-urlencoded`, `binary`. Form types show a key / value table; `form-data` rows are text
    or file (file picker); `binary` picks one file. Files are never stored (tabs, History); GraphQL language
    features are off in REST tabs.
  - Header editor holds the headers; variables editor disabled; response editor shows the body (JSON pretty); the
    response line shows status, duration and size, with a toggle for response headers.
  - Sending with `fetch`; host headers only to the origin of `url` (EXP-13 rule). History entries for REST sends
    (method, URL, without files and credential headers).
  - Plugin API, additive (`apiVersion` 1): `kind`, `method`, `url`, `bodyType`, `formFields` on `TabValues`,
    `PluginTab` and `ExplorerRequest`; `status` and `responseHeaders` on `ExplorerResponse`; `rest` on
    `ExplorerPlugin`. Later, with the collections relay: `requests.setHttpSender`.
  - Tests in both Vue builds; README section.
  - Built 2026-12-20:
    - `src/lib/http.ts` (methods, body types, form rows, `buildFetchInit`, `readResponse`, CORS message);
      `src/components/rest/` (`UrlBar.vue`, `RequestBody.vue`). Tab state gets `kind: 'http'`, `method`, `url`,
      `bodyType`, `formFields`, `fileName`; GraphQL tabs keep no new field, so stored tabs from 0.3.x stay valid.
    - New tabs: with REST on, the add button opens a menu (GraphQL request / REST request). REST tabs show a `REST`
      label before the title (`POST /users`).
    - Files: `FormField.file` and `TabState.bodyFile` stay in memory; storage, plugins and History get the file name
      only. A file row without a file stops the send with "Choose a file for `avatar`."
    - A browser cannot send a body with `GET` or `HEAD`: the send stops and asks for body type `none`.
    - Hooks: for REST, `query` mirrors `body`, so a GraphQL-only hook that fills `query` and `headers` (as the
      collections plugin's placeholder hook does today) works unchanged.
    - The `fetcher` prop is not used for REST. The Execute button stops a running REST request (fetch abort).
    - Demo server: `GET`/`POST /rest/books`, `/rest/echo` (header names only); the playgrounds set `rest` and proxy
      `/rest`.
    - Checks: lint, typecheck, `npm test` (192), `npm run test:vue2` (45), build, pack check, Vue 2 SSR; headless
      Chrome in both playgrounds against the demo server (GET, POST JSON, form-data with a file, response headers,
      Prettify, History; no console warnings).
    - Release `0.4.0` prepared 2026-12-21 (changelog, version, all checks green: 192 + 45 tests, pack 104 files,
      185.0 kB). Open: push `main` and tag `v0.4.0`; the collections plugin then sets `rest: true` (COL-13).
- [x] **EXP-12 Docs.** Done 2026-11-19: `docs/PLAN.md`, `CONTRIBUTING.md`, `CLAUDE.md`, README with props. In
      intelli-app-operations: `CLAUDE.md` (related repositories), EXP-09 / EXP-11 only in its plan, and the consumer rule
      in `docs/CODING-STANDARDS.md` (npm version range; `npm link` / `file:` never committed). Keep these in step.

## Maintenance

- 2026-11-25 (`5731f8f`): dead code removed: 6 unused source files, 8 unused icons, about 40 unused exports
  and the commented-out code in `src/`, and about 1,900 lines of unused CSS (CodeMirror, radix and unused dialog and
  toolbar rules; the `graphiql-dark`, `graphiql-light` and `se-light` theme classes stay). Checked: lint, typecheck,
  tests on Vue 3 and Vue 2.7, build, and 14 UI states in both playgrounds in headless Chrome, pixel-identical to
  `5696127`.
- 2026-11-25: session tabs fixed. The tab and close buttons were plain `<button>`s with browser
  styling, and the close-button rules used child selectors that never matched (the button sits inside `ToolTip`, the
  svg inside a `<span>`), so the close icon was large and always visible. Now `UnStyledButton`, descendant selectors,
  and the unused duplicate tab rules in `explorer.css` removed. Checked in both playgrounds: add, switch and close a
  tab; the close icon shows only on the active or hovered tab.
- 2026-12-03 (not committed): history panel and flat design. History rows wrapped and overlapped because each
  button sat inside a `ToolTip` span and `UnStyledButton`'s scoped `all: unset` beat the row styles. History now uses
  native titles, and `UnStyledButton` wraps its base rule in `:where()` so any caller's class wins. The sidebar
  icons for settings and shortcuts were swapped, and the dialogs were unstyled (portalled outside the theme
  variables). Shadows replaced with borders, emoji icons replaced with SVGs, and dead CSS removed (`Button.vue`,
  `.graphiql-button`, unused rules in `Documentation.vue`). Checked: lint, typecheck, tests on Vue 3 and Vue 2.7,
  build, and screenshots in headless Chrome of the history panel (rows, hover, edit), Docs, Explorer and both
  dialogs in both playgrounds, plus history in the dark theme.
  - Execute-button operation menu: it was unstyled, laid out inline, with `<div>` items. Now a positioned flat menu
    with button items, focus on open, and Escape or an outside click closes it. Checked in both playgrounds:
    picking `Hello` runs it, Escape and an outside click close the menu; screenshots light (Vue 3) and dark (Vue 2.7).
  - Scrollbars: `explorer.css` styled `::-webkit-scrollbar` for the whole page (the host's too), and the editors,
    autocomplete and info panel each had their own colors. Now one rule scoped to `.graphiql-container` and the
    dialogs, in theme colors, plus `scrollbar-color` for Firefox only. Checked in screenshots, light (Vue 3) and
    dark (Vue 2.7). The intelli admin page still darkens the editor scrollbar thumbs in its own CSS.
  - Editor selection on long lines: `.se-textarea` (selection, transparent text) and `.se-highlight` (visible text)
    wrapped differently: the textarea had the UA's 2px padding and a 5px scrollbar that the `overflow: hidden`
    highlight did not reserve. Fix: `padding: 0` and `scrollbar-gutter: stable` on both. Checked in headless Chrome
    with a 2000-char line: a mouse drag over visible characters 1500 to 1640 selected
    `|0291…` before the fix and exactly the visible text after it, in both playgrounds. Not testable in jsdom (no layout).
  - CSS moved to components: `explorer.css` from 803 to 236 lines (theme, base, scrollbars, shared editor and dialog
    rules). Each component's rules went into an unscoped `<style>` in that component, selectors unchanged
    (`GraphiQLInterface.vue` took the layout). Duplicates removed: rules already in `DeprecationReason`,
    `DefaultValue`, `Directive`, `MarkdownContent`, `TypeLink`, `ExplorerSection`, and scoped copies in `FieldLink`,
    `EnumValue`, `SchemaDocumentation`, `Argument`, `Arguments`. One global rule never applied
    (`section-content > * + *` 16px, overridden by the component's 8px) and was dropped. Checked: 28 screenshots
    (14 states, both playgrounds, light and dark) pixel-identical to before except the request duration text.
  - Then scoped: every component block is `<style scoped>` except `doc/MarkdownContent.vue` (styles v-html markdown).
    `:deep()` for v-html icons (`svg`), the sidebar buttons that `SettingsDialog` and `ShortcutsDialog` render, the
    explorer's selects and toolbar buttons in child views, and `Documentation.vue`'s `.content > div > :deep(*)`
    (moved there from `ExplorerSection`). Without that last `:deep`, Vue 2.7 lost a 20px gap (only a child's root
    gets the parent scope there). Removed: a dead `.graphiql-doc-explorer-section-title > svg` rule and a duplicate
    tooltip rule. Checked: same 28 screenshots, identical except the request duration and the wider scrollbar; Vue 3
    and Vue 2.7 doc panels identical to each other.
  - Scrollbars 5px to 8px with a darker thumb on hover: 5px was hard to grab in the editor (it was 6px before the
    unification). Drag test: the editor scrolls with its scrollbar, and the long-line selection test still matches.
  - Autocomplete click: `renderAc()` on every `mouseover` rebuilt the rows, so the row under the pointer kept being
    replaced and the `mousedown` hit `.se-autocomplete`. Now hover toggles the class (`selectAc`), one delegated
    `mousedown` on the box, and accept replaces `wordStart..wordEnd` (was `wordStart..caret`). Test:
    `test/simple-editor.test.ts` (fails on the old code: hover replaced the row, inner-caret accept left a tail).
    Headless Chrome, both playgrounds: real Ctrl+Space and click on `titel` with the caret at the end, inside and at
    the start.
  - Explorer dropdowns (enum and Boolean arguments): a change set the argument to `null` in the query, because
    `ArgView`, `AbstractArgView` and `InputArgView` read the value only from an `HTMLInputElement`. New
    `controlValue()` in `src/lib/explorer.ts` reads `<input>` and `<select>`. Test: `test/control-value.test.ts`.
    Headless Chrome, both playgrounds against the intelli-app-operations server (:30011): `ayahs(distinct: id)`,
    picking `number` then `text` updates the editor (old build: `distinct: null`).
  - Lists of input objects (`orderBy: [XOrderByInput!]`): the explorer unwrapped the list and wrote one object, which
    Prisma rejects (`BAD_USER_INPUT`, checked on :30011). New helpers in `src/lib/explorer.ts`: `isInputObjectList`,
    `inputObjectValue` (list or object read as one object for the view) and `inputObjectFieldsValue` (writes one
    element per field, in check order). Used in `ArgView`, `InputArgView` (add and child changes) and
    `AbstractArgView` (view). Test: `test/input-object-list.test.ts`. Headless Chrome, both playgrounds on :30011:
    open `orderBy`, check `id`, pick `desc`, check `number` gives `[{id: desc}, {number: asc}]`, unchecking `id` leaves
    `[{number: asc}]`, a typed list shows its values in the dropdowns. Opening `orderBy` with nothing checked writes
    `orderBy: []` (was `{}`).
  - Dropped variable left `null`: `devariablize` used `variableDefinition.defaultValue || null`; `addArg` then
    restored the saved null value, and the toggle treated `null` as set, so the object never expanded. Now
    `devariablize` uses the variables-editor value (`astFromValue`), else the default value, else new
    `defaultArgValue()` (shared by both `addArg`s). `addArg` skips a saved null and replaces an argument already
    present instead of adding a second one. `AbstractArgView` has `isSet` (null counts as unset). Headless Chrome,
    both playgrounds on :30011: `$where1` with `{"where1": {"id": {"equals": 5}}}` gives `where: {id: {equals: "5"}}`,
    without a value `where: {}` with its fields listed, typed `where: null` shows closed and a click gives `{}`.
  - Variablize keeps the value: `variablize` ran the visitor that builds the default value but set
    `defaultValue: undefined`. Now the visitor's result is the default value (nested variables replaced by their
    defaults); none when a nested variable has no default or the value is null. The type loses `!` only when a
    default is set. Headless Chrome, both playgrounds on :30011: `$` on `where`, `take`, `orderBy` gives
    `$where: AyahWhereInput = {number: {equals: 10}}`, `$take: Int = 2`,
    `$orderBy: [AyahOrderByWithRelationInput!] = [{id: desc}]`; `$` again restores the literals. The server runs the
    generated query.
  - Uncheck drops the unused variable: new `dropUnusedVariables(before, after)` in `src/lib/explorer.ts`, applied in
    `Operation.vue` `handleOperationEdit` (every explorer edit of an operation passes there). It removes only the
    definitions the edit stopped using. The arg views save the unchecked value through new `literalValue()`
    (variables replaced by their defaults), so a later check does not restore a `$take` that no longer exists. Test:
    `test/variables.test.ts`. Headless Chrome, both playgrounds on :30011: `($take: Int = 2) ayahs(take: $take)`,
    uncheck gives `ayahs(skip: 10)` with no variables, check gives `take: 2`; the same for `$n` nested in `where`.
  - `$` on nested input fields: `variablize` and `devariablize` built the new document themselves from
    `props.selection.arguments`, which holds only top-level arguments (console: "Missing arg selection when setting
    arg value"). Now both only emit the new value through the arg views, like any edit. `variablize` puts its
    definition in the new context list `ctx.newVariableDefinitions`; `Operation.vue` adds it with new
    `addNewVariables()` and `dropUnusedVariables()` removes the old one. Removed about 250 lines (`setArgValue`,
    `getSelection` and the visit/print code in AbstractArgView). Free names: `$text`, `$text1`... Test: more cases in
    `test/variables.test.ts`. Headless Chrome, both playgrounds on :30011: `where.text` to
    `$text: StringFilter = {in: "sss"}` and back; with `$text` taken, `$text1`; `$` on `where` then folds `$number`
    and `$text1` into `$where`'s default value and drops them; the top-level and uncheck runs above give the same
    results as before. The server runs the generated query.
  - Review of the removed AbstractArgView code (user asked): the old `setArgValue` also removed `__typename` and
    added a placeholder on an empty operation; `RootView.modifySelections` does the same on every edit, so nothing
    lost. One real loss: in a fragment the old `variablize` added the definition to the first named operation, the
    new code to none. Fixed by replacing `dropUnusedVariables` and `addNewVariables` with the document-level
    `syncVariableDefinitions(before, after, newDefinitions)`. It counts variables through fragment spreads at any
    depth, so a definition used only by a fragment is kept, added to the operations that spread the fragment, and
    dropped when the fragment stops using it. `literalValue` now takes a definition list; new
    `variableDefinitionsFor()` gives a fragment the definitions of all operations. Old behavior also kept: free
    variable names, sub-variable cleanup (now general), `devariablize` when the definition is missing (now falls
    back instead of doing nothing). Headless Chrome, both playgrounds: `$` on `take` and `where.text` inside
    `fragment F`, then back, puts the definitions on `getAudioAyahs` and removes them; the earlier runs unchanged.
  - List repeater for lists of scalars and enums (`in: [Int!]`): `AbstractArgView` sent such a list to `ScalarInput`
    (`values.toString()` gave `[object Object]`, a change wrote one value). New `type: 'list'` input: one
    `ScalarInput` (or enum/Boolean select, or the `$name` of a variable element) per value, `×` and `+` buttons, all
    writing a `ListValue` through `set-arg-value`. `defaultArgValue` gives a list of leaves a one-element list. Scoped
    flat CSS (`.list-input`, wraps). Headless Chrome, both playgrounds on :30011 with
    `where: {numberinsurah: {in: [5,10]}}`: shows 5 and 10, edit to 7, add, remove, uncheck and check again;
    `distinct: [id, number]` shows two dropdowns, change and add. Screenshots on the demo server
    (`addBook.input.tags`) after :30011 stopped answering.

## Exit check 1 (2026-11-25)

`npm pack` of `0.1.1` + this work installed into new Vite apps (Vue 3.5 and Vue 2.7.16) that import the root entry
`vue-graphql-explorer` and `vue-graphql-explorer/style.css`. `postinstall` picked `dist/vue3` and `dist/vue2`. In
headless Chrome against the local server on 30011, both apps and both websocket protocols: schema and docs load, a
query returns data, and a subscription reaches the server through the websocket (`connection_init` carries the host
header) and shows the server's answer in the response pane. No console warnings or errors. Not checked: a
subscription that delivers events, because every subscription on this server needs a signed-in admin token.

## Exit (1.0.0)

- `npm pack` gives a package that installs into a new Vite + Vue 3 app and a new Vite + Vue 2.7 app. In both, it runs
  a query and a subscription against the local intelli-app-operations server.
- The nuxt admin panel uses the npm version at `/admin/developer/explorer`; a staff user without `admin_explorer_list` gets the
  unauthorized page.
- Credential headers are not in `localStorage` after a reload.
- intelli-app-operations `nuxt/` has no `components/gql/` folder and no `pages/explorer/` page.

## Verification

```bash
npm run lint && npm run typecheck && npm test && npm run build   # build runs the Vue 3 and Vue 2.7 builds
```

Then update the status table below.

## Status

| ID     | Item                                                                                                 | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------ | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EXP-01 | Scaffold: dual build, exports, switch, lint, types, playgrounds                                      | done 2026-11-19 (`4f8a679`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| EXP-02 | Move the explorer source out of nuxt                                                                 | done 2026-11-19 (`7a10dd8`, `99b44a1`); nuxt copies removed in EXP-09                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| EXP-03 | Vue 2.7 + Vue 3 source                                                                               | done 2026-11-19 (`92f7bdf`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| EXP-04 | Props API, no Nuxt coupling, no console logs                                                         | done 2026-11-19                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| EXP-05 | Both websocket protocols                                                                             | done 2026-11-19                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| EXP-06 | Token through `headers`; credential headers never persisted or logged                                | done 2026-11-19 (variables open)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| EXP-07 | SSR-safe import                                                                                      | done 2026-11-19                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| EXP-08 | Unit and component tests; CI matrix Vue 2.7 / Vue 3; lockfile                                        | done 2026-11-19                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| EXP-09 | Nuxt admin uses the npm package at `/admin/developer/explorer`                                       | done 2026-11-22 (`b1c152156`); `^0.2.0` 2026-12-03 (`660650b0c`) on intelli-app-operations local `dev`, not pushed or merged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| EXP-10 | Publish from CI with provenance                                                                      | done 2026-11-19 (`0.1.0`, `0.1.1` on npm with provenance); `0.2.0` published 2026-12-03 with provenance (EXP-13, EXP-14)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| EXP-11 | Admin-only introspection in production                                                               | done 2026-11-22, option (b), intelli-app-operations SEC-19 (`b1c152156`, `58e596d77`); same branch, not merged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| EXP-12 | Docs                                                                                                 | done 2026-11-19                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| EXP-14 | Public contribution docs, demo server, full-URL endpoint input                                       | done 2026-11-25                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| EXP-13 | UX additions: prettify, copy, response line, JSON badge, doc search, Ctrl+/, `urlEditable`           | done 2026-11-25                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| EXP-15 | UI preview (GIF and screenshots) in the README, `npm run media`                                      | done 2026-12-06                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| EXP-16 | Public plugin API (`plugins` prop, `vue-graphql-explorer/plugin`), History on it                     | API version 1, History panel on it, dialog and tree list, README done 2026-12-07; `0.3.0-beta.1` tagged 2026-12-07 (dist-tag `next`); 0.3.0 after the collections plugin has used it (COL-03); 2026-12-07 `ui.addToolbarItem` and `ui.visiblePanel` added (for the collections Save button), `0.3.0-beta.2` tagged 2026-12-07; 2026-12-13 full browser test in both playgrounds (fixes: tooltips, one-pass highlighting, History panel live update, schema error in the response pane, no stack in errors, Escape on Settings/Shortcuts); `0.3.0` released 2026-12-13 (`d267b88`, tag `v0.3.0`, npm `latest` with provenance) |
| EXP-17 | Collections plugin: collections, folders, environments, import; server stores SQLite / SQL / MongoDB | planned 2026-12-06; own repository `vue-graphql-explorer-collections` since 2026-12-07 (COL-01 to COL-10 there)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| EXP-18 | REST tabs: URL bar, method, body types, file picker, plugin API                                      | built 2026-12-20; release `0.4.0` prepared 2026-12-21, tag not pushed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

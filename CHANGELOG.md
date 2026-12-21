# Changelog

All notable changes to this package. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the package uses [Semantic Versioning](https://semver.org/). While the version is 0.x, a minor version may
contain breaking changes; they are listed under **Breaking**.

## [Unreleased]

## [0.4.0] - 2026-12-21

### Added

- REST tabs (EXP-18), off by default: the `rest` prop, or a plugin with `rest: true`, turns them on. The add-tab
  button then offers a REST request: a URL bar with the method, a body type select (`none`, JSON, text, XML,
  `form-data` with file rows, `x-www-form-urlencoded`, `binary`), the header editor for headers, and the response
  status, time, size and headers. Requests go out with `fetch`; host `headers` only to the origin of `url`. Files
  stay in memory; tabs and History keep only file names. History records REST sends without credential headers.
- Plugin API (still version 1, additive): `rest` on `ExplorerPlugin`; `kind`, `method`, `url`, `bodyType`, `body`,
  `formFields`, `fileName` on tabs and `TabValues`; the same on `ExplorerRequest` (with `File`s), and `status` and
  `responseHeaders` on `ExplorerResponse`. For a REST request `query` holds the body, so a hook written for GraphQL
  that fills `query` and `headers` also works. New exports: `BODY_TYPES`, `HTTP_METHODS`, and the types
  `BodyType`, `FormField`, `HttpMethod`, `TabKind`.
- Demo server: `/rest/books` and `/rest/echo`, for REST tabs in the playgrounds.

## [0.3.0] - 2026-12-13

First stable release with the plugin API (version 1). Everything from `0.3.0-beta.1` and `0.3.0-beta.2` is in it;
the `vue-graphql-explorer-collections` plugin uses it.

### Fixed

- Tooltips draw above the editors and the response text (`z-index`), also over dialogs, and stay inside the window
  (a tooltip at the bottom edge flips above its button). They no longer catch the mouse.
- Syntax highlighting in the response, variables and query editors works in one pass: digits, `true` or `on` inside
  a string stay string text (an id like `"637c5351..."` was colored piece by piece). JSON keys and strings are now
  colored at all, in the explorer theme's colors like GraphiQL (keys blue, strings amber, numbers green), light and
  dark.
- History panel: a run, a favorite, a label edit, a delete or Clear showed only after the panel was closed and opened
  again. The panel now updates at once.
- A schema that fails to load after the explorer mounted (for example after a new endpoint) now shows its error in
  the response pane too, not only in the doc explorer.
- Errors in the response pane no longer carry a JavaScript `stack` (it pointed into the bundled library); the
  message stays.
- Escape closes the Settings and Keyboard shortcuts dialogs. The shortcuts dialog lists Ctrl+click (details for a
  field or type).

## [0.3.0-beta.2] - 2026-12-07

### Added

- Plugin API: `api.ui.addToolbarItem({ id, title, icon, run, visible })` adds a button to the editor toolbar, right
  after the Execute button, drawn like the Prettify and Copy buttons. `visible()` decides when it shows.
  `api.ui.visiblePanel` is the id of the open sidebar panel (reactive). Still plugin API version 1.

### Changed

- Endpoint input: no "Host headers not sent" note next to a URL of another origin. The behaviour is unchanged: host
  `headers` still go only to the `url` prop's origin.

## [0.3.0-beta.1] - 2026-12-07

### Added

- Plugin API (version 1). New prop `plugins` and new entry `vue-graphql-explorer/plugin` (also `/vue2/plugin` and
  `/vue3/plugin`) with `defineExplorerPlugin`. A plugin can add a sidebar panel, read and open tabs and keep its own
  data with them (`meta`), show a badge on a tab, change requests before they are sent (`onBeforeRequest`) and see
  responses (`onAfterResponse`), add items to the session header, add keyboard shortcuts (listed in the shortcuts
  dialog), show short notices, and keep data in its own part of `localStorage`. Host `headers` are never passed to
  request hooks; plugins read them with `api.host.getHeaders()` for their own calls. A plugin that fails to start or
  to render is switched off on its own and shows the error in its panel; the explorer keeps working. The entry also
  exports `stripCredentialHeaders`, `isCredentialHeader`, `ExplorerDialog`, `ExplorerTree` (keyboard-friendly tree
  list), `ToolTip`, `UnStyledButton`, some icons, `vPortal` and the Vue 2/3 render helpers. README section "Writing a
  plugin".

### Changed

- Subscriptions: the response pane lists every payload, newest first, instead of showing only the last one. Each
  payload starts with a `// HH:MM:SS · #n` line (local time, count from the first payload). The pane keeps the last
  100 payloads. An error that ends the subscription is added on top, and the payloads received before it stay.

### Fixed

- History: a click on an entry put its text into the editors but left the tab unchanged, so the tab kept the old
  title and a tab switch brought the old query back. The entry now updates the active tab (through the plugin API).
- Editor completion: the suggestion names were drawn in the editor's dark text colour on the dark popup, so they
  were nearly invisible. They now use the popup's text colour.
- Subscriptions to an endpoint with a trailing slash (`https://api.example.com/graphql/`) never connected: the
  websocket URL kept the slash, and websocket servers such as Apollo match the path exactly and refuse the upgrade
  with 400. The websocket URL derived from the endpoint now drops a trailing slash. A `wsUrl` prop is used as given.
- `wsProtocol: 'subscriptions-transport-ws'`: headers from the header editor (such as `authorization`) were not sent
  as connection params, only the host `headers`. They are now sent; a changed header opens a new socket.

- History panel: rows no longer wrap or overlap. Long queries and labels are cut off with an ellipsis, the actions
  (edit, favorite, delete) show on hover or keyboard focus, and a favorite keeps its star. The panel has a header
  like the doc explorer, "Favorites" and "Recent" sections, a flat "Clear" button and an empty-state line.
- Execute button menu (shown when the query has more than one operation): it had no styling, rendered its items in
  the toolbar's flow and spilled over the response pane. It now opens as a flat menu below the button with the
  operation type next to each name. Items are buttons, the first one gets focus, and Escape or a click outside
  closes it.
- Autocomplete (Ctrl+Space): clicking a suggestion did nothing. Hovering rebuilt the list, the rebuilt row under
  the pointer fired another hover, and the click landed on the list box instead of the row. Hover now only moves the
  highlight. Accepting a suggestion also replaces the whole word around the caret, so a correction made inside a
  misspelled name (`resource_iden|tfier`) leaves no tail behind.
- Explorer: choosing a value in a dropdown (enum and Boolean arguments, such as `distinct`) wrote `null` into the
  query instead of the chosen value.
- Explorer: arguments that take a list of input objects, such as Prisma's `orderBy: [AyahOrderByWithRelationInput!]`,
  were written as one object (`orderBy: {id: desc, number: asc}`), which Prisma rejects. They are now written with
  one field per element, in the order the fields were checked: `orderBy: [{id: desc}, {number: asc}]`. A typed list
  shows in the explorer as before. The same applies to nested lists such as `AND`, `OR` and `NOT`; for `OR` and
  `NOT` the split form means each field is its own condition.
- Explorer: turning a variable argument back into a literal (the `$` button) wrote `null` when the variable had no
  default value, and an input object set to `null` could not be expanded again. The argument now takes the
  variable's value from the variables editor, else the variable's default value, else the value checking the
  argument writes (`{}` for an input object). A `null` argument shows unchecked, and a click gives it a value.
- Explorer: turning an argument with a value into a variable (the `$` button) dropped the value. The value now
  becomes the variable's default value: `where: {number: {equals: 10}}` gives
  `$where: AyahWhereInput = {number: {equals: 10}}`, and the `$` button turns it back into the same literal. When
  the value holds another variable without a default value, the new variable gets no default value.
- Explorer: unchecking an argument that held a variable (`take: $take`) left `$take` declared but unused, a
  validation error. The definition is now removed with the argument; definitions the operation did not use before
  stay. Checking the argument again writes the variable's default value (`take: 2`).
- Explorer: the `$` button of a field inside an input object (`where: {text: {in: "sss"}}`) wrote `text: $text`
  without defining `$text`, and a second click did nothing. Both directions now work at any depth:
  `$text: StringFilter = {in: "sss"}` and back to the literal. A taken name gets a number (`$text1`).
  In a fragment the variable is defined in the operations that spread it, and dropped from them again when no
  longer used.
- Explorer: arguments that take a list of scalars or enums (`in: [Int!]`, `distinct: [AyahScalarFieldEnum!]`)
  showed one text box that printed `[object Object]` for a list and wrote a single value back. They now show a list
  editor: one input (or dropdown for enums and Boolean) per value, `×` to remove a value and `+` to add one. A
  single value in the query shows as a one-element list. A newly checked list argument starts with one value.
- Editors: on a long wrapped line, a mouse selection covered other characters than the ones shown, so copy gave
  different text (and a different length). The visible text and the hidden textarea that holds the selection wrapped
  at different widths: the textarea had the browser's 2px padding and a scrollbar the visible layer did not reserve.
  Both layers now have no padding and the same scrollbar gutter.
- History label editing: Escape now cancels, and Enter saves to the right history entry.
- The settings and keyboard-shortcuts buttons in the sidebar had each other's icon and label.
- Dialogs (settings, keyboard shortcuts) used the page's default font and browser buttons, and stayed white in the
  dark theme. They now use the explorer's font, colors and flat buttons.

### Changed

- Flatter look: the editor card has a thin border instead of a shadow, and tooltips and dialogs use a border too.
- Scrollbars: one 8px style for every scrolling area (panels, editors, response, autocomplete, dialogs), in the
  theme's colors for light and dark. The explorer no longer restyles the host page's scrollbars.
- Sidebar: the documentation and history buttons use line icons instead of emoji. The active button is grey, not
  pink, and the sidebar buttons follow the dark theme.

## [0.2.0] - 2026-12-03

### Added

- Prettify: a toolbar button and Ctrl+Shift+P format the query (graphql-js `print`) and the variables and headers
  (JSON). Text that does not parse is left as it is.
- Copy query (toolbar) and copy response (response pane), with "Copied" feedback.
- A line above the response with the duration, the size, and for subscriptions the time to the first event and
  the event count.
- An "Invalid JSON" badge on the Variables tab while the variables do not parse as a JSON object.
- Search in the documentation explorer over type and field names. Arrow keys and Enter pick a result.
- Ctrl+/ comments or uncomments the selected lines in the query editor.
- `urlEditable` prop: an endpoint input in the session header, with a reset to `url`.
  - It takes a full `http://` or `https://` URL. A relative `url` prop is shown as a full URL.
  - Host `headers` are sent only to the origin of `url`. For another origin, only the header editor's headers
    are sent and `wsUrl` is ignored.
- For contributors:
  - Rewritten `CONTRIBUTING.md`, plus `SECURITY.md` and GitHub issue and pull request templates.
  - A demo GraphQL server for the playgrounds (`npm run playground:server`), with HTTP and both websocket
    protocols, so no other project is needed.

### Fixed

- Session tabs: the tab and close buttons showed browser button styling, and the close icon was large and always
  visible. They now match the rest of the toolbar, and the close icon shows only on the active or hovered tab.

### Removed

- Unused internal code: source files, icons and exports that nothing imported, commented-out code, and about 1,900
  lines of CSS for elements the explorer does not render (CodeMirror, radix). The public API and the rendered UI
  do not change.

## [0.1.1] - 2026-11-19

### Security

- Schema descriptions and deprecation reasons in the documentation explorer were inserted as raw HTML. A GraphQL
  server whose schema text contains markup (for example `<img onerror=...>`) could run script in the host page.
  They are now escaped, and only a small markdown subset (paragraphs, code, bold, italic, http(s)/mailto links)
  is rendered. `vue/no-v-html` is now a lint error, with a stated reason at each remaining use (static icons).

### Changed

- CI uses `actions/checkout@v5` and `actions/setup-node@v5` (Node 24).
- Lint: Prettier owns template layout; `vue/max-attributes-per-line` and
  `vue/singleline-html-element-content-newline` are off. Lint reports no warnings.

## [0.1.0] - 2026-11-19

First public release.

### Added

- `<GraphqlExplorer>` for Vue 3 (`^3.3`) and Vue 2.7 from one source. On install the package picks the build that
  matches the host's `vue`; `vue-graphql-explorer/vue3` and `vue-graphql-explorer/vue2` select one explicitly, and
  `npx vue-graphql-explorer-switch 2|3` switches by hand.
- Query editor with schema-aware completion and linting, variables and headers editors, response view, tabs,
  history, documentation explorer and a point-and-click query builder.
- Props: `url`, `wsUrl`, `wsProtocol`, `headers` (object or function, may be async, read on every request),
  `fetcher`, `storageKey`, `defaultQuery`. Exported types: `GraphqlExplorerProps`, `Fetcher`, `FetcherParams`,
  `FetcherOpts`, `FetcherResult`, `HeadersOption`, `WsProtocol`. Also exports `createGraphiQLFetcher`.
- Subscriptions over `graphql-ws` (default) or `subscriptions-transport-ws`. The websocket opens on the first
  subscription; `headers` are sent as connection params.
- Incremental delivery (`@defer`, `@stream`) over `multipart/mixed`.
- The Vue 2 build is emitted as ES2019, so webpack 4 hosts (Nuxt 2, Vue CLI 4) can parse it without
  transpiling it. The README lists the Nuxt 2 setup for `graphql` and `vue-demi`.

### Security

- Credential headers (`Authorization`, `Cookie`, and any header whose name contains token, secret, password,
  api-key, session, auth, jwt, bearer or credential) are sent but never written to `localStorage`, in tabs or in
  history. History saved before this rule is cleaned when it loads.
- No console logging of requests, headers or responses.

### Fixed (compared with the explorer this package was extracted from)

- `@defer` payloads are merged into the existing result instead of replacing the object at their path.
- Subscription errors (socket closed, connection rejected) show in the response pane instead of only in the
  console, and no longer cause an unhandled promise rejection.
- Works where `CloseEvent` or `window.fetch` do not exist (SSR, Node, workers).
- Importing the package and server-side rendering do not touch `window`, `document` or `localStorage`. When the
  browser blocks storage, the explorer keeps its state in memory.

[Unreleased]: https://github.com/bozlurrahman/vue-graphql-explorer/compare/v0.4.0...HEAD
[0.4.0]: https://github.com/bozlurrahman/vue-graphql-explorer/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/bozlurrahman/vue-graphql-explorer/compare/v0.3.0-beta.2...v0.3.0
[0.3.0-beta.2]: https://github.com/bozlurrahman/vue-graphql-explorer/compare/v0.3.0-beta.1...v0.3.0-beta.2
[0.3.0-beta.1]: https://github.com/bozlurrahman/vue-graphql-explorer/compare/v0.2.0...v0.3.0-beta.1
[0.2.0]: https://github.com/bozlurrahman/vue-graphql-explorer/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/bozlurrahman/vue-graphql-explorer/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/bozlurrahman/vue-graphql-explorer/releases/tag/v0.1.0

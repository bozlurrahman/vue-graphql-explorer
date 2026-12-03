# Changelog

All notable changes to this package. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the package uses [Semantic Versioning](https://semver.org/). While the version is 0.x, a minor version may
contain breaking changes; they are listed under **Breaking**.

## [Unreleased]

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

[Unreleased]: https://github.com/bozlurrahman/vue-graphql-explorer/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/bozlurrahman/vue-graphql-explorer/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/bozlurrahman/vue-graphql-explorer/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/bozlurrahman/vue-graphql-explorer/releases/tag/v0.1.0

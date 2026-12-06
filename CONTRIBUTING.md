# Contributing

Thank you for helping with `vue-graphql-explorer`. Bug reports, ideas, documentation fixes and code are all
welcome.

- **Found a bug?** [Open an issue](https://github.com/bozlurrahman/vue-graphql-explorer/issues/new/choose). Say
  which Vue version (2.7 or 3), which browser, and give the steps to reproduce it.
- **Have an idea?** Open a feature request first, so we can agree on the approach before you write code.
- **Found a security problem?** Do not open a public issue. See [`SECURITY.md`](SECURITY.md).
- **Small fixes** (typos, docs, an obvious bug) can go straight to a pull request.

By contributing, you agree that your work is released under the project's [MIT licence](LICENSE).

## What you need

- Node.js 22 (what CI uses) and npm 10. The published package supports Node 18 and later, but develop on 22.
- Git and a GitHub account.
- A browser, to try your change in the playgrounds.

No other project, account or credentials are needed. The repository includes a demo GraphQL server.

## Get started

```bash
# Fork the repository on GitHub, then:
git clone https://github.com/<your-user>/vue-graphql-explorer.git
cd vue-graphql-explorer
npm run setup        # installs the root (Vue 3) and toolchain/vue2 (the Vue 2.7 compiler)
npm run build        # builds dist/vue3 and dist/vue2, which the playgrounds use
```

## Try it in the playgrounds

There are two small apps: `playground/vue3` (Vue 3) and `playground/vue2` (Vue 2.7). Both talk to the demo server.
Run them from the root:

```bash
npm run playground         # demo server + Vue 3 app, the URL is printed (usually :5173)
npm run playground:vue2    # Vue 2.7 app (next free port), reuses the demo server if it already runs
```

Each command builds `dist/` and installs the playground's packages when they are missing. It starts the demo server
on port 4000 unless that port is already in use or `VITE_PROXY_TARGET` is set. Ctrl+C stops everything it started.

To run the parts by hand instead:

```bash
npm run playground:server                           # demo server on http://localhost:4000/graphql
cd playground/vue3 && npm install && npm run dev    # Vue 3 app
cd playground/vue2 && npm install && npm run dev    # Vue 2.7 app
```

Things to try against the demo server:

```graphql
query Books {
  books(search: "martin", sort: YEAR) {
    title
    author
    year
  }
}
mutation Add {
  addBook(input: { title: "My book", author: "Me" }) {
    id
    title
  }
}
subscription Countdown {
  countdown(from: 3)
} # one number per second
subscription Added {
  bookAdded {
    title
  }
} # run Add in another tab to see events
query Headers {
  requestHeaders
} # header names the server received (never values)
```

- **Build after each change.** The playgrounds use the built `dist/`, not `src/`. After a change, run
  `npm run build` in the root, then restart `npm run dev` in the playground.
- **Websocket protocol.** Add `?ws=legacy` to the playground URL to use the older `subscriptions-transport-ws`
  protocol instead of `graphql-ws`.
- **Endpoint input.** The playgrounds turn on `url-editable`, so you can type another full endpoint URL
  (`https://...`) in the session header. The server must allow CORS.
- **Your own GraphQL server.** Start the playground with `VITE_PROXY_TARGET=http://localhost:PORT npm run dev`.
  The playground then forwards `/graphql` to that server.
- **README pictures.** `npm run media` records `docs/media/` (the GIF and screenshots in the README) from the
  Vue 3 playground and the demo server. It needs Google Chrome or Chromium and ffmpeg, and a built `dist/`. Run it
  after a visible UI change. If a step can no longer find its element, the script saves a screenshot of the page.

## Project layout

| Path               | What it is                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------ |
| `src/index.ts`     | Public entry: `GraphqlExplorer`, `createGraphiQLFetcher`, types                                        |
| `src/components/`  | Single-file components (`GraphqlExplorer.vue` is the public one)                                       |
| `src/stores/`      | State, one registry per explorer (`registry.ts`; no Pinia)                                             |
| `src/composables/` | Editor, fetcher, drag-resize, shortcuts                                                                |
| `src/lib/`         | Query builder and fetcher (`explorer.ts`), text helpers (`format.ts`), Vue 2/3 render helpers (`h.ts`) |
| `src/styles/`      | Shared CSS (no Tailwind): theme variables for light and dark mode, base rules, the editor              |
| `test/`            | Vitest: unit tests, and `test/component/` for component tests on both Vue versions                     |
| `playground/`      | The two playground apps and the demo server (`playground/server/index.mjs`)                            |
| `toolchain/vue2/`  | Vue 2.7 compiler and test setup, with its own `node_modules`                                           |
| `scripts/`         | Build helpers: picking the Vue build on install, pack checks, size report                              |

How one source serves both Vue versions: `src/` is built twice.

- `vite build --mode vue3` uses `@vitejs/plugin-vue`.
- `--mode vue2` uses `@vitejs/plugin-vue2` and Vue 2.7 from `toolchain/vue2/node_modules`. That folder is separate
  because Vue 2 and Vue 3 cannot share one `node_modules`.
- On install, `scripts/postinstall.mjs` points `dist/index.js` at the build that matches the host's `vue`.

## Before you open a pull request

Run all of these; CI runs the same:

```bash
npm run lint
npm run typecheck
npm test               # Vue 3: unit, SSR, demo-server and component tests
npm run test:vue2      # Vue 2.7: the same component tests
npm run build
npm run test:ssr:vue2  # after build: server-renders dist/vue2 with Vue 2.7
npm run format         # Prettier
```

Also check:

- [ ] You tried the change in **both** playgrounds. Some Vue 2 bugs show only at runtime, not in the build.
- [ ] New behaviour has tests. Component tests in `test/component/` run on Vue 3 and Vue 2.7. Use only the
      wrapper methods both Test Utils versions share (`test/component/types.ts`).
- [ ] A user-visible change has an entry under `## [Unreleased]` in [`CHANGELOG.md`](CHANGELOG.md) (Added,
      Changed, Fixed, Removed, Security, or **Breaking**).
- [ ] A new or changed prop is documented in the README props table. It is also declared in **both**
      `src/types/public.ts` and the `Props` interface in `src/components/GraphqlExplorer.vue`, because the Vue 2.7
      compiler reads only types declared in the same file.
- [ ] If you changed dependencies, `package-lock.json` (and `toolchain/vue2/package-lock.json`) is committed.

## Pull requests

- Keep one topic per pull request. Small pull requests are reviewed faster.
- Branch from `main`. Use a short, imperative commit message, for example "Add search to the doc explorer".
- Fill in the pull request template. For UI changes, add a screenshot, and dark mode if it changed.
- CI must pass. A maintainer reviews, may ask for changes, and merges.

## Rules for the shared source (Vue 2.7 + Vue 3)

ESLint enforces most of these (`eslint.config.mjs`). The Vue 2 build and the playgrounds catch the rest.

- Import Composition API functions from `vue-demi`, never from `vue`. No Pinia: stores use
  `defineExplorerStore` (`src/stores/registry.ts`), one registry per `<GraphqlExplorer>`. A store that uses
  another store looks it up at the top of its setup, not inside an action.
- One root element per template (`<div class="graphiql-contents">` adds no box).
- Not allowed: `Teleport`, `Suspense`, `Fragment`, `defineModel`, `useTemplateRef`, `useId`, `capitalize`.
  - Template refs: `const fooRef = ref<HTMLElement | null>(null)` with `ref="fooRef"`.
  - Portals: `v-portal` (`src/directives/portal.ts`) on an always-rendered element that is the first child of its
    parent.
- `v-model` on components: use an explicit prop and event pair. Vue 2 uses `value` / `input` and Vue 3 uses
  `modelValue` / `update:modelValue`. No `$listeners`, `.sync` or `.native`; declare events with `defineEmits`.
- No TypeScript in templates (`as`, `!`): put casts in the script.
- `defineProps<Props>()` with `Props` declared in the same file (the Vue 2.7 compiler cannot read imported types).
- `<template v-for>`: put `:key` on the child elements.
- Render functions:
  - Use `hWithProps` / `hWithHtml` (`src/lib/h.ts`), not `h()` with a Vue 3 data object.
  - A plugin's `content` is a component, never a bare render function (Vue 2 treats that as an async component).
- Large or class-based values (GraphQL schema and types, editor instances, Maps) go in `shallowRef` and are
  replaced, not mutated. Vue 2 cannot observe Maps or `shallowReactive` arrays.
- A store that returns an object holding refs it still uses itself wraps it in `markRaw()`: Vue 2's
  `reactive()` converts nested objects in place.
- CSS:
  - Plain CSS with the existing CSS variables, so light and dark mode keep working.
  - A component's styles live in that component, in `<style scoped>`, with `graphiql-` prefixed class names.
    - Use `:deep()` for markup a child component renders, and for icons and other `v-html` content (for example
      `.my-button :deep(svg)`). Vue 2.7 gives a parent's scope only to a child's root element, so check both
      playgrounds.
    - Unscoped only when nearly everything is `v-html` content, as in `doc/MarkdownContent.vue`; say why in a comment.
  - `src/styles/explorer.css` holds only what several components share: theme variables, base font and resets,
    scrollbars, the `graphiql-contents` wrapper, editor and dialog rules. `src/styles/simple-editor.css` styles the
    editor that `useSimpleEditor` builds in plain DOM.
  - Use `:deep()` only (no `>>>` or `/deep/`).
  - `UnStyledButton` resets its button with `:where()`, so any class you add to it wins.
- SSR safety:
  - No `window`, `document`, `navigator` or `localStorage` at module level or in `setup`.
  - Put DOM work in `onMounted` or in event handlers.
  - Browser storage only through the storage store (`src/stores/storage.ts`).
- Security:
  - Never log or store credential headers (see `src/lib/credentials.ts`).
  - Host `headers` go only to the origin of the `url` prop (`src/stores/endpoint.ts`).
  - Never render schema text as HTML: use `MarkdownContent.vue`, which escapes it.
- No project-specific code: no Nuxt imports, URLs or secrets. Everything the host knows comes in through props.

## Good to know

- `vitest` is pinned to `~4.0`. `vitest@4.1` makes npm 10.9 crash while it builds the dependency tree
  (`Cannot read properties of null (reading 'edgesOut')`).
- `npm run size` prints the raw and gzip bundle sizes after a build. `npm run pack:check` checks what would be
  published.
- The maintainers' work plan is in [`docs/PLAN.md`](docs/PLAN.md).

## Releases (maintainers)

Semantic versioning. While the version is 0.x, a minor version may break the API (list it under **Breaking** in
`CHANGELOG.md`). Releases are published by `.github/workflows/release.yml` on a `v*` tag, with npm provenance.
Nobody publishes from a laptop: `prepublishOnly` (`scripts/prepublish-guard.mjs`) refuses outside that workflow.

1. Move the `[Unreleased]` entries in `CHANGELOG.md` to a new `## [x.y.z] - YYYY-MM-DD` section and update the
   compare links at the bottom.
2. `npm version x.y.z --no-git-tag-version` (updates `package.json` and `package-lock.json`).
3. `npm run build && npm run pack:check`. This checks the tarball allowlist: no source maps or env files, no
   internal hosts or local paths.
4. Commit, then `git tag vx.y.z && git push origin main vx.y.z`.

The workflow does the rest:

- runs the full CI
- checks that the tag matches `package.json` and that `CHANGELOG.md` has the section
- publishes (`latest`, or `next` for a version with a hyphen)
- creates the GitHub release from the changelog section

One-time setup:

- **Token.** A granular npm access token for the account `bozlur` (2FA on), with publish rights on
  `vue-graphql-explorer` only. Store it as the `NPM_TOKEN` secret of the GitHub environment `npm`. Add required
  reviewers to that environment to approve each release by hand.
- **First publish.** npm only lets a granular token be limited to packages that already exist. For `0.1.0`, use a
  short-lived token with publish rights on all packages, then replace it with one limited to
  `vue-graphql-explorer`.
- **Alternative without a stored token.** npm trusted publishing (OIDC) for this repository and `release.yml`.
  Configure it on the package's npm settings page after the first publish, then drop `NODE_AUTH_TOKEN` from the
  workflow.

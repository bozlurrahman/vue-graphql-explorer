import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue2';

// The package is linked from ../.. and has Vue 3 in its own node_modules; dedupe so Vue 2.7 is used.
export default defineConfig({
  plugins: [vue()],
  resolve: { dedupe: ['vue', 'vue-demi', 'graphql'] },
  // Same-origin proxy to the demo server (`npm run playground:server` in the root); ws for subscriptions.
  // VITE_PROXY_TARGET=http://host:port points it at another GraphQL server.
  server: {
    proxy: {
      '/graphql': { target: process.env.VITE_PROXY_TARGET ?? 'http://localhost:4000', ws: true },
      // Demo REST API for REST tabs (EXP-18).
      '/rest': { target: process.env.VITE_PROXY_TARGET ?? 'http://localhost:4000' },
    },
  },
});

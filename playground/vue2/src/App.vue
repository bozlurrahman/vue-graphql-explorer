<template>
  <div style="height: 100%">
    <GraphqlExplorer
      :url="url"
      :ws-protocol="wsProtocol"
      :headers="headers"
      storage-key="playground"
      :default-query="defaultQuery"
      url-editable
      rest
      :plugins="plugins"
    />
  </div>
</template>

<script setup lang="ts">
import { GraphqlExplorer } from 'vue-graphql-explorer/vue2';
import { responseSizePlugin } from './responseSizePlugin';

// Example plugin (EXP-16): sizes of recent responses, in the header and in a sidebar panel.
const plugins = [responseSizePlugin];

// Proxied by vite.config.ts to the demo server (or VITE_PROXY_TARGET).
const url = import.meta.env.VITE_GRAPHQL_URL ?? '/graphql';

// ?ws=legacy switches subscriptions to subscriptions-transport-ws.
const wsProtocol =
  new URLSearchParams(window.location.search).get('ws') === 'legacy' ? 'subscriptions-transport-ws' : 'graphql-ws';

// Host headers: sent with every request and as websocket connection params. A real host passes its token here.
const headers = () => ({ 'x-playground': 'vue2' });
const defaultQuery = '# Playground default query\nquery Playground { __typename }\n';
</script>

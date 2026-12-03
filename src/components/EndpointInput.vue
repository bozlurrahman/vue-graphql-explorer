<!-- Endpoint input (`urlEditable`). Applies on Enter or blur; host headers stay with the `url` prop's origin. -->
<script setup lang="ts">
import { ref, watch } from 'vue-demi';
import { toAbsoluteUrl, useEndpointStore } from '../stores/endpoint';
import { useExplorerOptions } from '../stores/registry';
import UnStyledButton from './UnStyledButton.vue';

const options = useExplorerOptions();
const endpoint = useEndpointStore();

// Always a full URL: a relative `url` prop (for example `/graphql`) is shown resolved against the page.
const draft = ref(toAbsoluteUrl(endpoint.url));
const invalid = ref(false);

// Keep the field in step when the prop changes or the URL is reset.
watch(
  () => endpoint.url,
  url => {
    draft.value = toAbsoluteUrl(url);
    invalid.value = false;
  },
);

function apply() {
  invalid.value = !endpoint.apply(draft.value);
}

function reset() {
  endpoint.reset();
  draft.value = toAbsoluteUrl(endpoint.url);
  invalid.value = false;
}
</script>

<template>
  <!-- novalidate: our own check runs on submit (the browser's type="url" check would block it). -->
  <form class="graphiql-endpoint" novalidate @submit.prevent="apply">
    <input
      v-model="draft"
      class="graphiql-endpoint-input"
      :class="{ invalid }"
      type="url"
      spellcheck="false"
      autocomplete="off"
      aria-label="GraphQL endpoint URL"
      :aria-invalid="invalid ? 'true' : undefined"
      placeholder="https://api.example.com/graphql"
      :title="
        invalid ? 'Enter a full URL, for example https://api.example.com/graphql' : 'GraphQL endpoint (Enter to apply)'
      "
      @blur="apply"
    />
    <span v-if="endpoint.isForeignOrigin" class="graphiql-endpoint-note">Host headers not sent</span>
    <UnStyledButton
      v-if="endpoint.url !== options.url"
      type="button"
      class="graphiql-endpoint-reset"
      aria-label="Reset endpoint"
      title="Reset to the default endpoint"
      @click="reset"
    >
      Reset
    </UnStyledButton>
  </form>
</template>

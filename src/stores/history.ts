// nuxt/lib/history.ts
import { parse } from 'graphql';
import { stripCredentialHeaders } from '../lib/credentials';
import { defineExplorerStore, type ExplorerStore } from './registry';
import { computed, markRaw, ref } from 'vue-demi';
import { useStorageStore } from './storage';
import { formFieldsForStorage, type BodyType, type FormField, type HttpMethod } from '../lib/http';

export type QueryStoreItem = {
  /** `http` for a REST send (EXP-18): `query` is then the body. */
  kind?: 'http';
  method?: HttpMethod;
  url?: string;
  bodyType?: BodyType;
  /** Without files: a file row keeps its name only. */
  formFields?: FormField[];
  query?: string;
  variables?: string;
  headers?: string;
  operationName?: string;
  label?: string;
  favorite?: boolean;
};

function historyStoreSetup() {
  const MAX_HISTORY_LENGTH = 20;

  // Two separate storage instances
  const historyStorage = createQueryStorage('queries', MAX_HISTORY_LENGTH);
  const favoritesStorage = createQueryStorage('favorites', null);

  const allItems = computed(() => [...historyStorage.items.value, ...favoritesStorage.items.value]);

  const MAX_QUERY_SIZE = 100000;

  const shouldSaveQuery = (item: QueryStoreItem, lastSaved?: QueryStoreItem) => {
    const { query } = item;
    if (item.kind === 'http') {
      if (!item.url) return false;
      if ((query?.length ?? 0) > MAX_QUERY_SIZE) return false;
    } else {
      if (!query) return false;
      if (query.length > MAX_QUERY_SIZE) return false;
      try {
        parse(query);
      } catch {
        return false;
      }
    }

    if (!lastSaved) return true;
    return !sameItem(item, lastSaved);
  };

  // ==================== Public API ====================

  const addToHistory = (input: QueryStoreItem) => {
    // Credential headers never enter history (it is stored in localStorage), nor do files.
    const { query, variables, operationName } = input;
    const headers = stripCredentialHeaders(input.headers) ?? undefined;
    const item: QueryStoreItem =
      input.kind === 'http'
        ? {
            kind: 'http',
            method: input.method,
            url: input.url,
            bodyType: input.bodyType,
            ...(input.formFields?.length ? { formFields: formFieldsForStorage(input.formFields) } : {}),
            query,
            headers,
          }
        : { query, variables, headers, operationName };
    if (!shouldSaveQuery(item, historyStorage.fetchRecent())) return;
    historyStorage.push(item);
  };

  const toggleFavorite = (item: QueryStoreItem) => {
    const newItem = { ...item };

    if (item.favorite) {
      newItem.favorite = false;
      favoritesStorage.remove(newItem);
      historyStorage.push(newItem);
    } else {
      newItem.favorite = true;
      favoritesStorage.push(newItem);
      historyStorage.remove(newItem);
    }
  };

  const editLabel = (item: QueryStoreItem, index?: number) => {
    if (item.favorite) {
      favoritesStorage.edit({ ...item, favorite: true }, index);
    } else {
      historyStorage.edit(item, index);
    }
  };

  const deleteFromHistory = (item: QueryStoreItem, clearFavorites = false) => {
    if (item.favorite || clearFavorites) {
      favoritesStorage.remove(item);
    }
    if (!item.favorite || clearFavorites) {
      historyStorage.remove(item);
    }
  };

  const setActive = (_item: QueryStoreItem) => {
    // You can extend this later to load into editors
  };

  return {
    items: allItems,
    addToHistory,
    toggleFavorite,
    editLabel,
    deleteFromHistory,
    setActive,
    // Optional: expose raw storages if needed. markRaw: Vue 2's reactive() converts nested objects in
    // place and unwraps their refs, which would break `items.value` inside the storages.
    historyStorage: markRaw(historyStorage),
    favoritesStorage: markRaw(favoritesStorage),
  };
}

export const useHistoryStore: () => ExplorerStore<ReturnType<typeof historyStoreSetup>> = defineExplorerStore(
  'history',
  historyStoreSetup,
);

// ==================== Reusable Query Storage Logic ====================

/** Same request: the REST fields count too (EXP-18). */
function sameItem(a: QueryStoreItem, b: QueryStoreItem): boolean {
  return (
    a.query === b.query &&
    a.variables === b.variables &&
    a.headers === b.headers &&
    (a.operationName ?? undefined) === (b.operationName ?? undefined) &&
    a.kind === b.kind &&
    a.method === b.method &&
    a.url === b.url &&
    a.bodyType === b.bodyType &&
    JSON.stringify(a.formFields ?? []) === JSON.stringify(b.formFields ?? [])
  );
}

function withoutCredentials(item: QueryStoreItem): QueryStoreItem {
  return { ...item, headers: stripCredentialHeaders(item.headers) ?? undefined };
}

const createQueryStorage = (key: string, maxSize: number | null = null) => {
  const items = ref<QueryStoreItem[]>([]);
  const storage = useStorageStore();
  const load = () => {
    const raw = storage.get(key);
    const stored: QueryStoreItem[] = raw ? JSON.parse(String(raw))[key] || [] : [];
    items.value = stored.map(withoutCredentials);
    // History written before EXP-06 may hold credential headers: rewrite it without them.
    if (stored.some((item, i) => item.headers !== items.value[i].headers)) save();
  };

  const save = () => {
    storage.set(key, JSON.stringify({ [key]: items.value }));
  };

  const push = (item: QueryStoreItem) => {
    const newItems = [...items.value, withoutCredentials(item)];

    if (maxSize && newItems.length > maxSize) {
      newItems.shift();
    }

    // Retry logic for quota errors
    for (let attempts = 0; attempts < 5; attempts++) {
      const response = storage.set(key, JSON.stringify({ [key]: newItems }));
      if (!(response as any)?.error) {
        items.value = newItems;
        return;
      } else if ((response as any).isQuotaError && maxSize) {
        newItems.shift();
      } else {
        return;
      }
    }
  };

  const edit = (item: QueryStoreItem, index?: number) => {
    item = withoutCredentials(item);
    if (typeof index === 'number' && items.value[index]) {
      items.value.splice(index, 1, item);
      save();
      return;
    }

    const existingIndex = items.value.findIndex(x => sameItem(x, item));

    if (existingIndex !== -1) {
      items.value.splice(existingIndex, 1, item);
      save();
    }
  };

  const remove = (item: QueryStoreItem) => {
    const index = items.value.findIndex(x => sameItem(x, item));
    if (index !== -1) {
      items.value.splice(index, 1);
      save();
    }
  };

  const contains = (item: QueryStoreItem) => items.value.some(x => sameItem(x, item));

  const fetchRecent = () => items.value.at(-1);

  // Initial load
  load();

  return {
    items,
    push,
    edit,
    remove,
    contains,
    fetchRecent,
    save,
  };
};

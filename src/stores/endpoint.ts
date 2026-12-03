// The endpoint the explorer talks to: the `url` prop, or a URL typed into the endpoint input (`urlEditable`).
//
// Security (EXP-06): host `headers` usually carry the host's token. They go only to the origin of the `url` prop.
// When the typed URL has another origin, `isForeignOrigin` is true and the fetcher sends only the headers typed in
// the header editor, and ignores `wsUrl`.
import { computed, ref } from 'vue-demi';
import { defineExplorerStore, useExplorerOptions, type ExplorerStore } from './registry';
import { useStorageStore } from './storage';

const STORAGE_KEY_URL = 'url';

function baseHref(): string {
  return typeof window === 'undefined' ? 'http://localhost/' : window.location.href;
}

/** The URL when it parses (relative to the page) with http: or https:, else null. */
export function parseHttpUrl(input: string): URL | null {
  if (!input.trim()) return null;
  try {
    const url = new URL(input.trim(), baseHref());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/** The URL when the input is a full http:// or https:// URL (no relative paths), else null. */
export function parseAbsoluteHttpUrl(input: string): URL | null {
  return /^https?:\/\//i.test(input.trim()) ? parseHttpUrl(input) : null;
}

/** `url` as a full URL (relative paths resolve against the page), for display in the endpoint input. */
export function toAbsoluteUrl(url: string): string {
  return parseHttpUrl(url)?.href ?? url;
}

export function isSameOrigin(a: string, b: string): boolean {
  const left = parseHttpUrl(a);
  const right = parseHttpUrl(b);
  return !!left && !!right && left.origin === right.origin;
}

function endpointStoreSetup() {
  const options = useExplorerOptions();
  const storage = useStorageStore();

  /** True when the host allows typing a URL and the built-in fetcher is in use. */
  const isEditable = computed(() => !!options.urlEditable && !options.fetcher);

  const stored = isEditable.value ? storage.get<string>(STORAGE_KEY_URL) : null;
  const typedUrl = ref<string | null>(typeof stored === 'string' && parseAbsoluteHttpUrl(stored) ? stored : null);

  const url = computed(() => (isEditable.value && typedUrl.value ? typedUrl.value : options.url));
  const isForeignOrigin = computed(() => url.value !== options.url && !isSameOrigin(url.value, options.url));

  /**
   * Applies a typed URL. It must be a full http:// or https:// URL; anything else returns false and changes
   * nothing. An empty input or the `url` prop itself (as given, or as a full URL) resets to the default.
   */
  function apply(input: string): boolean {
    const value = input.trim();
    if (!value || value === options.url || value === toAbsoluteUrl(options.url)) {
      reset();
      return true;
    }
    if (!parseAbsoluteHttpUrl(value)) return false;
    typedUrl.value = value;
    storage.set(STORAGE_KEY_URL, value);
    return true;
  }

  function reset(): void {
    typedUrl.value = null;
    storage.remove(STORAGE_KEY_URL);
  }

  return { isEditable, url, isForeignOrigin, apply, reset };
}

export const useEndpointStore: () => ExplorerStore<ReturnType<typeof endpointStoreSetup>> = defineExplorerStore(
  'endpoint',
  endpointStoreSetup,
);

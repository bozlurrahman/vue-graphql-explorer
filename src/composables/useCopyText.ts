// Copies text with copy-to-clipboard and remembers which button copied, for 2 s of "Copied" feedback.
import copyToClipboard from 'copy-to-clipboard';
import { onBeforeUnmount, ref } from 'vue-demi';

export function useCopyText() {
  const copied = ref<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;

  function copy(key: string, text: string | null | undefined): void {
    if (!text) return;
    if (!copyToClipboard(text)) return;
    copied.value = key;
    clearTimeout(timer);
    timer = setTimeout(() => (copied.value = null), 2000);
  }

  onBeforeUnmount(() => clearTimeout(timer));

  return { copied, copy };
}

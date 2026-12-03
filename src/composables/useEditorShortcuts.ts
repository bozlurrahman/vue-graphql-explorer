// Shortcuts shared by the query, variables and headers editors (listed in ShortcutsDialog.vue).
// Ctrl+/ and Ctrl+Space live in useSimpleEditor, because they act on one editor's text.
import { useEditorStore } from '../stores/editor';
import { useExecutionStore } from '../stores/execution';

export function useEditorShortcuts(): (e: KeyboardEvent) => void {
  const editorStore = useEditorStore();
  const executionStore = useExecutionStore();

  return (e: KeyboardEvent) => {
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.key === 'Enter') {
      e.preventDefault();
      executionStore.run();
    } else if (e.ctrlKey && e.shiftKey && (e.key === 'P' || e.key === 'p')) {
      e.preventDefault();
      editorStore.prettifyEditors();
    }
  };
}

<!-- src/components/gql/QueryEditor.vue -->
<script setup lang="ts">
import type { GraphQLSchema } from 'graphql';
import {
  getAutocompleteSuggestions,
  getDiagnostics,
  getHoverInformation,
  getOperationFacts,
  type IPosition,
} from 'graphql-language-service';
import { ref, watch } from 'vue-demi';
import {
  useSimpleEditor,
  type ClickInfo,
  type CompletionItem,
  type LintDiagnostic,
} from '../composables/useSimpleEditor';
import { useEditorShortcuts } from '../composables/useEditorShortcuts';
import { getSelectedOperationName, type SimpleEditorInstanceWithOperationFacts } from '../lib/explorer';
import { useEditorStore } from '../stores/editor';
import { useSchemaStore } from '../stores/schema';

// ── Stores ───────────────────────────────────────────────────────────────────
const schemaStore = useSchemaStore();
const editorStore = useEditorStore();
const { initialQuery, setQueryEditor, updateActiveTabValues } = editorStore;

// ── Helpers: offset ↔ line/column ────────────────────────────────────────────
function offsetToPos(text: string, offset: number): IPosition {
  const lines = text.slice(0, offset).split('\n');
  return {
    line: lines.length - 1,
    character: lines[lines.length - 1]?.length || 0,
    setLine(line: number) {
      this.line = line;
    },
    setCharacter(character: number) {
      this.character = character;
    },
    lessThanOrEqualTo(position: IPosition) {
      if (this.line < position.line) return true;
      if (this.line === position.line && this.character <= position.character) return true;
      return false;
    },
  };
}

function posToOffset(text: string, line: number, character: number): number {
  const lines = text.split('\n');
  return lines.slice(0, line).reduce((a, l) => a + l.length + 1, 0) + character;
}

// ── Lint ──────────────────────────────────────────────────────────────────────
async function handleLint(value: string): Promise<LintDiagnostic[]> {
  const schema = schemaStore.schema as GraphQLSchema | null;
  if (!schema || !value.trim() || editorStore.activeIsHttp) return [];

  try {
    const raw = getDiagnostics(value, schema);
    return raw.map(d => ({
      from: posToOffset(value, d.range.start.line, d.range.start.character),
      to: posToOffset(value, d.range.end.line, d.range.end.character),
      severity: (d.severity === 1 ? 'error' : d.severity === 2 ? 'warning' : 'info') as LintDiagnostic['severity'],
      message: typeof d.message === 'string' ? d.message : d.message.value,
    }));
  } catch {
    return [];
  }
}

// ── Autocomplete ──────────────────────────────────────────────────────────────
async function handleComplete(value: string, cursorOffset: number): Promise<CompletionItem[]> {
  const schema = schemaStore.schema as GraphQLSchema | null;
  if (!schema || editorStore.activeIsHttp) return [];

  try {
    const pos = offsetToPos(value, cursorOffset);
    const suggestions = getAutocompleteSuggestions(schema, value, pos);

    return suggestions.map(s => ({
      label: s.label,
      detail: s.detail ?? (s.type ? String(s.type) : undefined),
      documentation: s.documentation ? String(s.documentation) : undefined,
      insertText: s.insertText ?? s.label,
    }));
  } catch {
    return [];
  }
}

// ── Ctrl+Click info ───────────────────────────────────────────────────────────
async function handleClickToken(info: ClickInfo, value: string): Promise<string | null> {
  const schema = schemaStore.schema as GraphQLSchema | null;
  if (!schema || editorStore.activeIsHttp) return null;

  try {
    const pos = offsetToPos(value, info.from);
    const hover = getHoverInformation(schema, value, pos);
    if (!hover) return null;

    const contents = Array.isArray(hover) ? hover : [hover];

    const lines = contents.map(c => (typeof c === 'string' ? c : (c.value ?? ''))).filter(Boolean);

    if (!lines.length) return null;

    // Build a small info card
    const title = info.token;
    const body = lines.join('\n').trim();

    return `
      <h4>${escHtml(title)}</h4>
      <p style="white-space:pre-wrap;font-size:11.5px;color:#a6adc8">${escHtml(body)}</p>
    `;
  } catch {
    return null;
  }
}

function escHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ── Editor init ───────────────────────────────────────────────────────────────
const containerRef = ref<HTMLDivElement | null>(null);

function getAndUpdateOperationFacts(editorInstance: SimpleEditorInstanceWithOperationFacts) {
  const schema = schemaStore.schema as GraphQLSchema | null;
  const operationFacts = getOperationFacts(schema, editorInstance.getValue());

  // Update operation name should any query names change.
  const operationName = getSelectedOperationName(
    editorInstance.operations ?? undefined,
    editorInstance.operationName ?? undefined,
    operationFacts?.operations,
  );

  // Store the operation facts on editor properties
  editorInstance.documentAST = operationFacts?.documentAST ?? null;
  editorInstance.operationName = operationName ?? null;
  editorInstance.operations = operationFacts?.operations ?? null;

  return operationFacts ? { ...operationFacts, operationName } : null;
}
const editor = useSimpleEditor(containerRef, {
  mode: 'graphql',
  initialValue: initialQuery,
  onChange(value, instance) {
    if (!editorStore.activeIsHttp) getAndUpdateOperationFacts(instance as SimpleEditorInstanceWithOperationFacts);
    updateActiveTabValues({ query: value, operationName: null });
  },
  onLint: handleLint,
  onComplete: handleComplete,
  onClickToken: handleClickToken,
});

watch(
  editor,
  inst => {
    if (inst) {
      const queryEditor = inst as SimpleEditorInstanceWithOperationFacts;
      queryEditor.documentAST = null;
      queryEditor.operationName = null;
      queryEditor.operations = null;
      queryEditor.variableToType = null;

      setQueryEditor(queryEditor);
    }
  },
  { immediate: true },
);

// REST tabs (EXP-18): the editor holds the body. JSON gets JSON highlighting; text and XML are plain.
watch(
  [editor, () => editorStore.activeIsHttp, () => editorStore.activeTab?.bodyType],
  ([inst, http, bodyType]) => {
    inst?.setMode(!http ? 'graphql' : bodyType === 'json' ? 'json' : 'text');
  },
  { immediate: true },
);

// ── Keyboard shortcuts (Ctrl+Enter, Ctrl+Shift+P) ────────────────────────────
const handleKeyDown = useEditorShortcuts();
</script>

<template>
  <div ref="containerRef" class="graphiql-editor se-wrapper" @keydown="handleKeyDown" />
</template>

<style scoped>
.se-wrapper {
  width: 100%;
  height: 100%;
}
</style>

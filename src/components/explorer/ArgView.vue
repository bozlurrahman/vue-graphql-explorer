<!-- nuxt/components/gql/explorer/ArgView.vue -->
<template>
  <AbstractArgView
    :arg-value="argValue || null"
    :arg="props.arg"
    :parent-field="props.parentField"
    :definition="props.definition"
    :selection="props.selection"
    :selections="props.selections"
    :implementing-type="props.implementingType"
    @add-arg="addArg"
    @remove-arg="removeArg"
    @set-arg-fields="setArgFields"
    @set-arg-value="setArgValue"
  />
</template>

<script setup lang="ts">
import {
  isLeafType,
  Kind,
  type ArgumentNode,
  type DefinitionNode,
  type FieldNode,
  type GraphQLArgument,
  type GraphQLObjectType,
  type ObjectFieldNode,
  type ValueNode,
  type VariableDefinitionNode,
} from 'graphql';
import { computed, ref } from 'vue-demi';
import { useExplorerContext } from '../../composables/useExplorerContext';
import { useEditorStore } from '../../stores/editor';
import {
  coerceArgValue,
  controlValue,
  defaultArgValue,
  literalValue,
  variableDefinitionsFor,
  inputObjectFieldsValue,
  unwrapInputType,
  type Field,
  type Selections,
} from '../../lib/explorer';
import AbstractArgView from './AbstractArgView.vue';

type ArgViewProps = {
  parentField: Field;
  arg: GraphQLArgument;
  selection: FieldNode;
  definition: DefinitionNode;
  implementingType?: GraphQLObjectType;
  selections: Selections;
};

const props = defineProps<ArgViewProps>();
const emit = defineEmits<{
  'modify-arguments': [args: ArgumentNode[]];
}>();

const ctx = useExplorerContext();
const editorStore = useEditorStore();
// The value before the last uncheck, restored by the next check. Variables are replaced by their default values,
// because unchecking removes a variable the operation no longer uses.
const previousValue = ref<ValueNode | null>(null);
const argSelection = computed(() => props.selection.arguments?.find(a => a.name.value === props.arg.name) ?? null);
const argValue = computed<ValueNode | null>(() => argSelection.value?.value ?? null);

function getArgSelection(): ArgumentNode | null {
  return props.selection.arguments?.find(arg => arg.name.value === props.arg.name) ?? null;
}

function removeArg() {
  const current = getArgSelection();
  previousValue.value = literalValue(
    current?.value,
    variableDefinitionsFor(props.definition, editorStore.activeParsedQuery),
  );
  emit(
    'modify-arguments',
    (props.selection.arguments || []).filter(arg => arg !== current),
  );
}

function addArg() {
  const { arg, parentField } = props;
  // A previous value is restored, except null: that is what a dropped variable left, and it cannot be expanded.
  const previous = previousValue.value;
  const value =
    previous && previous.kind !== Kind.NULL
      ? previous
      : defaultArgValue(ctx.getDefaultScalarArgValue, parentField, arg, ctx.makeDefaultArg.value);
  if (!value) {
    console.error('Unable to add arg for argType', unwrapInputType(arg.type));
    return;
  }

  const newArg: ArgumentNode = { kind: Kind.ARGUMENT, name: { kind: Kind.NAME, value: arg.name }, value };
  const args = props.selection.arguments || [];
  // Replaces the argument when it is there with a null value.
  emit(
    'modify-arguments',
    args.some(a => a.name.value === arg.name)
      ? args.map(a => (a.name.value === arg.name ? newArg : a))
      : [...args, newArg],
  );
}

function setArgValue(event: Event | ValueNode | VariableDefinitionNode | null) {
  const current = getArgSelection();
  if (!current) {
    console.error('Missing arg selection when setting arg value');
    return;
  }

  const argType = unwrapInputType(props.arg.type);
  const isVariable = event && typeof event === 'object' && 'kind' in event && event.kind === 'VariableDefinition';
  const isLiteral = event && typeof event === 'object' && 'kind' in event && typeof event.kind === 'string';
  const isNull = event == null;

  if (!(isLeafType(argType) || isVariable || isLiteral || isNull)) {
    console.warn('Unsupported type in setArgValue');
    return;
  }

  const text = controlValue(event);
  let value: ValueNode = { kind: Kind.NULL };

  if (isNull) {
    value = { kind: Kind.NULL };
  } else if (text !== null) {
    value = coerceArgValue(argType, text);
  } else if (isVariable) {
    value = (event as VariableDefinitionNode).variable;
  } else if (isLiteral) {
    value = event as ValueNode;
  }

  emit(
    'modify-arguments',
    (props.selection.arguments || []).map(a => (a === current ? { ...a, value } : a)),
  );
}

function setArgFields(fields: ReadonlyArray<ObjectFieldNode>) {
  const current = getArgSelection();
  if (!current) {
    console.error('Missing arg selection when setting arg fields');
    return;
  }

  emit(
    'modify-arguments',
    (props.selection.arguments || []).map(a =>
      a === current ? { ...a, value: inputObjectFieldsValue(props.arg.type, fields) } : a,
    ),
  );
}
</script>

<!-- nuxt/components/gql/explorer/InputArgView.vue -->
<template>
  <AbstractArgView
    :arg-value="argValue"
    :arg="props.arg"
    :parent-field="props.parentField"
    :definition="props.definition"
    :object-value="props.objectValue"
    :selection="props.selection"
    :selections="props.selections"
    @add-arg="addArg"
    @remove-arg="removeArg"
    @set-arg-fields="modifyChildFields"
    @set-arg-value="setArgValue"
  />
</template>

<script setup lang="ts">
import {
  isLeafType,
  Kind,
  type DefinitionNode,
  type FieldNode,
  type GraphQLArgument,
  type GraphQLObjectType,
  type ObjectFieldNode,
  type ObjectValueNode,
  type ValueNode,
  type VariableDefinitionNode,
} from 'graphql';
import { computed } from 'vue-demi';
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

export type InputArgViewProps = {
  arg: GraphQLArgument;
  objectValue: ObjectValueNode;
  selection: FieldNode;
  parentField: Field;
  definition: DefinitionNode;
  selections: Selections;
  implementingType?: GraphQLObjectType;
};

const props = defineProps<InputArgViewProps>();
const emit = defineEmits<{
  'modify-fields': [fields: ObjectFieldNode[]];
}>();

const ctx = useExplorerContext();
const editorStore = useEditorStore();
// The value before the last uncheck, restored by the next check; variables replaced by their default values.
let previousValue: ValueNode | null = null;

const argSelection = computed(
  () => props.objectValue.fields.find(f => f.name.value === props.arg.name) as ObjectFieldNode | undefined,
);

const argValue = computed(() => argSelection.value?.value || null);

function addArg() {
  const { arg, parentField, objectValue } = props;
  // A previous value is restored, except null: that is what a dropped variable left, and it cannot be expanded.
  const previous = previousValue;
  const value =
    previous && previous.kind !== Kind.NULL
      ? previous
      : defaultArgValue(ctx.getDefaultScalarArgValue, parentField, arg, ctx.makeDefaultArg.value);
  if (!value) {
    console.error('Unable to add arg for argType', unwrapInputType(arg.type));
    return;
  }

  const argSel: ObjectFieldNode = { kind: Kind.OBJECT_FIELD, name: { kind: Kind.NAME, value: arg.name }, value };
  const fields = objectValue.fields || [];
  // Replaces the field when it is there with a null value.
  emit(
    'modify-fields',
    fields.some(f => f.name.value === arg.name)
      ? fields.map(f => (f.name.value === arg.name ? argSel : f))
      : [...fields, argSel],
  );
}

function removeArg() {
  const argSel = getArgSelection();
  previousValue = literalValue(argSel?.value, variableDefinitionsFor(props.definition, editorStore.activeParsedQuery));
  emit(
    'modify-fields',
    props.objectValue.fields.filter(f => f !== argSel),
  );
}

function setArgValue(event: Event | ValueNode | VariableDefinitionNode | null) {
  const argSel = getArgSelection();
  if (!argSel) {
    console.error('Missing arg objectValue when setting arg value');
    return;
  }

  const argType = unwrapInputType(props.arg.type);

  const settingToVariable = event && 'kind' in event && event.kind === 'VariableDefinition';
  const settingToLiteralValue = event && 'kind' in event && typeof event.kind === 'string';
  const settingToNull = event == null;
  const handleable = isLeafType(argType) || settingToVariable || settingToNull || settingToLiteralValue;

  if (!handleable) {
    console.warn('Unable to handle non-leaf types in InputArgView.setArgValue', event);
    return;
  }

  const text = controlValue(event);
  let value: ValueNode = { kind: Kind.NULL };

  if (settingToNull) {
    value = { kind: Kind.NULL };
  } else if (settingToVariable) {
    value = (event as VariableDefinitionNode).variable;
  } else if (settingToLiteralValue) {
    value = event as ValueNode;
  } else if (text !== null) {
    value = coerceArgValue(argType, text);
  }

  emit(
    'modify-fields',
    (props.objectValue.fields || []).map(f => (f === argSel ? { ...f, value } : f)),
  );
}

function modifyChildFields(fields: ReadonlyArray<ObjectFieldNode>) {
  emit(
    'modify-fields',
    props.objectValue.fields.map(f =>
      f.name.value === props.arg.name ? { ...f, value: inputObjectFieldsValue(props.arg.type, fields) } : f,
    ),
  );
}

function getArgSelection(): ObjectFieldNode | undefined {
  return props.objectValue.fields.find(f => f.name.value === props.arg.name);
}
</script>

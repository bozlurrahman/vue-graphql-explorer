<!-- nuxt/components/gql/explorer/AbstractArgView.vue -->

<script setup lang="ts">
import {
  astFromValue,
  getNullableType,
  isEnumType,
  isInputObjectType,
  isLeafType,
  isListType,
  isRequiredArgument,
  isScalarType,
  Kind,
  parseType,
  type ConstValueNode,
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
import {
  coerceArgValue,
  controlValue,
  defaultArgValue,
  literalValue,
  variableDefinitionsFor,
  inputObjectValue,
  unwrapInputType,
  type Field,
  type Selections,
} from '../../lib/explorer';
import Checkbox from './Checkbox.vue';
import InputArgView from './InputArgView.vue';
import ScalarInput from './ScalarInput.vue';
import { useEditorStore } from '../../stores/editor';

interface AbstractArgViewProps {
  argValue: ValueNode | null;
  arg: GraphQLArgument;
  parentField: Field;
  definition: DefinitionNode;
  selection: FieldNode;
  selections: Selections;
  implementingType?: GraphQLObjectType;
}

const props = defineProps<AbstractArgViewProps>();
const emit = defineEmits<{
  'add-arg': [];
  'remove-arg': [];
  'set-arg-value': [event: Event | ValueNode | VariableDefinitionNode | null];
  'set-arg-fields': [fields: ReadonlyArray<ObjectFieldNode>];
}>();

const ctx = useExplorerContext();
const editorStore = useEditorStore();
const displayArgActions = ref(false);
const argType = computed(() => unwrapInputType(props.arg.type));
const isLeafList = computed(() => {
  const type = getNullableType(props.arg.type);
  return isListType(type) && isLeafType(getNullableType(type.ofType));
});
// A null value counts as unset: the box is unchecked (the arrow closed), and a click writes a default value.
const isSet = computed(() => !!props.argValue && props.argValue.kind !== Kind.NULL);

const inputComponent = computed(() => {
  const { argValue } = props;
  if (!argValue || !isSet.value) return null;

  if (argValue.kind === 'Variable') {
    return { type: 'variable' as const, value: `$${argValue.name.value}` };
  }

  // A list of scalars or enums (`in: [Int!]`, `distinct: [AyahScalarFieldEnum!]`): one input per value, with add and
  // remove buttons. A single value is a one-element list (GraphQL input coercion).
  if (isLeafList.value) {
    const values = argValue.kind === Kind.LIST ? argValue.values : [argValue];
    return {
      type: 'list' as const,
      enumValues: isEnumType(argType.value) ? argType.value.getValues().map(v => v.name) : null,
      boolean: argType.value.name === 'Boolean',
      items: values.map(node => ({
        node,
        variable: node.kind === Kind.VARIABLE ? `$${node.name.value}` : null,
        text: 'value' in node ? String(node.value) : '',
      })),
    };
  }

  if (isScalarType(argType.value)) {
    if (argType.value.name === 'Boolean') {
      return {
        type: 'boolean' as const,
        value: argValue.kind === Kind.BOOLEAN ? (argValue.value ? 'true' : 'false') : undefined,
      };
    }
    return { type: 'scalar' as const };
  }

  if (isEnumType(argType.value) && argValue.kind === 'EnumValue') {
    return { type: 'enum' as const, values: argType.value.getValues(), current: argValue.value };
  }

  const objectValue = isInputObjectType(argType.value) ? inputObjectValue(argValue) : null;
  if (objectValue) {
    return { type: 'object' as const, fields: argType.value.getFields(), value: objectValue };
  }

  return null;
});

// ── List repeater ───────────────────────────────────────────────────────────────
function listValues(): ValueNode[] {
  const value = props.argValue;
  if (!value || value.kind === Kind.NULL) return [];
  return value.kind === Kind.LIST ? [...value.values] : [value];
}

function emitList(values: ValueNode[]) {
  emit('set-arg-value', { kind: Kind.LIST, values });
}

function setListItem(index: number, event: Event) {
  const text = controlValue(event);
  if (text === null) return;
  const values = listValues();
  values[index] = coerceArgValue(argType.value, text);
  emitList(values);
}

function addListItem() {
  emitList([...listValues(), ctx.getDefaultScalarArgValue(props.parentField, props.arg, argType.value)]);
}

function removeListItem(index: number) {
  emitList(listValues().filter((_, i) => i !== index));
}

function handleArgAction() {
  if (props.argValue?.kind === 'Variable') {
    devariablize();
  } else {
    variablize();
  }
}
// Both directions work at any depth (`take` and `where.text` alike): the value goes up through the arg views
// like any other edit, and Operation.vue adds the new variable definition (ctx.newVariableDefinitions) and drops
// the definitions that are no longer used.

// In a fragment: the definitions of every operation, since one of them spreads the fragment.
function variableDefinitions(): ReadonlyArray<VariableDefinitionNode> {
  return variableDefinitionsFor(props.definition, editorStore.activeParsedQuery);
}

/** `$text`, or `$text1`, `$text2`... when the name is taken. */
function freeVariableName(base: string): string {
  const taken = new Set(variableDefinitions().map(v => v.variable.name.value));
  let name = base;
  for (let n = 1; taken.has(name); n++) name = `${base}${n}`;
  return name;
}

function variablize() {
  const { arg, argValue } = props;
  const name = freeVariableName(arg.name);
  const type = parseType(arg.type.toString());
  // The current value becomes the default value, with nested variables replaced by their own defaults. None when a
  // nested variable has no default (a default must be a constant) or for null.
  const defaultValue = argValue && argValue.kind !== Kind.NULL ? literalValue(argValue, variableDefinitions()) : null;
  const variable: VariableDefinitionNode = {
    kind: Kind.VARIABLE_DEFINITION,
    variable: { kind: Kind.VARIABLE, name: { kind: Kind.NAME, value: name } },
    // A variable with a default value must have a nullable type (`$where: AyahWhereInput = {...}`).
    type: defaultValue && type.kind === Kind.NON_NULL_TYPE ? type.type : type,
    defaultValue: (defaultValue as ConstValueNode | null) ?? undefined,
    directives: [],
  };
  ctx.newVariableDefinitions.push(variable);
  emit('set-arg-value', variable);
}

/** The variable's value in the variables editor as a literal of the argument's type, or null. */
function variableValue(name: string): ValueNode | null {
  const text = editorStore.variableEditor?.getValue() ?? editorStore.activeTab?.variables ?? '';
  try {
    const value = JSON.parse(text || '{}')?.[name];
    return value == null ? null : (astFromValue(value, props.arg.type) ?? null);
  } catch {
    return null;
  }
}

function devariablize() {
  const { argValue } = props;
  if (argValue?.kind !== Kind.VARIABLE) return;
  const name = argValue.name.value;
  // The argument keeps a real value: the variable's value from the variables editor, else its default value, else
  // what checking the argument would write. Null instead left an input object that could not be expanded again.
  const value =
    variableValue(name) ??
    variableDefinitions().find(v => v.variable.name.value === name)?.defaultValue ??
    defaultArgValue(ctx.getDefaultScalarArgValue, props.parentField, props.arg, ctx.makeDefaultArg.value);
  emit('set-arg-value', value);
}

function toggleArg() {
  const shouldAdd = !isSet.value;
  if (shouldAdd) emit('add-arg');
  else emit('remove-arg');
  displayArgActions.value = shouldAdd;
}

// Vue 2.7 templates cannot hold TypeScript casts; casts live here.
const emptyValueNode = {} as ValueNode;
</script>

<template>
  <div
    :data-arg-name="arg.name"
    :data-arg-type="argType.name"
    :class="`abstract-arg-view graphiql-explorer-${arg.name}`"
  >
    <span class="arg-toggler" @click="toggleArg">
      <template v-if="isInputObjectType(argType)">
        <!-- eslint-disable vue/no-v-html -- static SVG arrows from the style config -->
        <span
          style="display: inline"
          v-html="isSet ? ctx.styleConfig.value.arrowOpen : ctx.styleConfig.value.arrowClosed"
        />
        <!-- eslint-enable vue/no-v-html -->
      </template>
      <template v-else>
        <Checkbox :checked="isSet" :style-config="ctx.styleConfig.value" style="margin-right: 4px" />
      </template>

      <span
        :style="{ color: ctx.styleConfig.value.colors.attribute }"
        @mouseenter="isSet && (displayArgActions = true)"
        @mouseleave="displayArgActions = false"
      >
        {{ arg.name }}{{ isRequiredArgument(arg) ? '*' : '' }}:
        <button v-if="displayArgActions" class="toolbar-button" @click.prevent.stop="handleArgAction">
          <span>$</span>
          <span v-if="argValue?.kind === 'Variable'">{{ argValue.name.value }}</span>
        </button>
      </span>
    </span>

    <!-- Boolean Input -->
    <select
      v-if="inputComponent?.type === 'boolean'"
      :value="inputComponent.value"
      :style="{ color: ctx.styleConfig.value.colors.builtin }"
      @change="emit('set-arg-value', $event)"
    >
      <option value="true">true</option>
      <option value="false">false</option>
    </select>

    <select
      v-if="inputComponent?.type === 'enum'"
      :value="inputComponent.current"
      @change="emit('set-arg-value', $event)"
    >
      <option v-for="v in inputComponent.values" :key="v.name" :value="v.name">
        {{ v.name }}
      </option>
    </select>

    <ScalarInput
      v-if="inputComponent?.type === 'scalar'"
      :arg="arg"
      :arg-value="argValue || emptyValueNode"
      @set-arg-value="event => emit('set-arg-value', event)"
    />

    <!-- List of scalars or enums: one input per value -->
    <span v-if="inputComponent?.type === 'list'" class="list-input">
      <span class="list-bracket">[</span>
      <span v-for="(item, index) in inputComponent.items" :key="index" class="list-item">
        <span v-if="item.variable" :style="{ color: ctx.styleConfig.value.colors.variable }">{{ item.variable }}</span>
        <select v-else-if="inputComponent.enumValues" :value="item.text" @change="setListItem(index, $event)">
          <option v-for="name in inputComponent.enumValues" :key="name" :value="name">{{ name }}</option>
        </select>
        <select
          v-else-if="inputComponent.boolean"
          :value="item.text"
          :style="{ color: ctx.styleConfig.value.colors.builtin }"
          @change="setListItem(index, $event)"
        >
          <option value="true">true</option>
          <option value="false">false</option>
        </select>
        <ScalarInput v-else :arg="arg" :arg-value="item.node" @set-arg-value="event => setListItem(index, event)" />
        <button
          type="button"
          class="list-button"
          title="Remove this value"
          aria-label="Remove this value"
          @click.stop="removeListItem(index)"
        >
          ×
        </button>
      </span>
      <button type="button" class="list-button" title="Add a value" aria-label="Add a value" @click.stop="addListItem">
        +
      </button>
      <span class="list-bracket">]</span>
    </span>

    <div v-if="inputComponent?.type === 'object'" style="margin-left: 16px">
      <InputArgView
        v-for="(field, name) in inputComponent.fields"
        :key="name"
        :arg="field"
        :parent-field="parentField"
        :selection="props.selection"
        :selections="props.selections"
        :object-value="inputComponent.value"
        :definition="props.definition"
        @modify-fields="fields => emit('set-arg-fields', fields)"
      />
    </div>
  </div>
</template>

<style scoped>
.abstract-arg-view {
  min-height: 16px;
  user-select: none;
}

.abstract-arg-view :deep(svg) {
  display: inline;
}

/* List repeater: flat, wraps when the values do not fit on one line. */
.list-input {
  align-items: center;
  display: inline-flex;
  flex-wrap: wrap;
  gap: 2px 6px;
  vertical-align: middle;
}

.list-item {
  align-items: center;
  display: inline-flex;
  gap: 2px;
}

/* Compact: the explorer's select rule (Explorer.vue) adds margins sized for a single dropdown. */
.list-input .list-item select {
  margin: 0;
  padding: 0 var(--px-4);
  width: auto;
}

.list-bracket {
  color: hsla(var(--color-neutral), var(--alpha-secondary));
}

.list-button {
  background: none;
  border: none;
  border-radius: var(--border-radius-4);
  color: hsla(var(--color-neutral), var(--alpha-secondary));
  cursor: pointer;
  font: inherit;
  line-height: 1;
  padding: 0 4px;
}

.list-button:hover {
  background: hsla(var(--color-neutral), var(--alpha-background-medium));
  color: hsl(var(--color-neutral));
}
</style>

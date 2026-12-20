<!--
  Body of a REST tab (EXP-18): the body type select, and for form bodies a key / value table, for `binary` a file
  picker. Text bodies (JSON, text, XML) use the query editor below this bar. Files stay in memory only.
-->
<script setup lang="ts">
import { computed } from 'vue-demi';
import { BODY_TYPES, BODY_TYPE_LABELS, isFormBody, type BodyType, type FormField } from '../../lib/http';
import { useEditorStore } from '../../stores/editor';
import UnStyledButton from '../UnStyledButton.vue';

const editorStore = useEditorStore();

const bodyType = computed<BodyType>(() => editorStore.activeTab?.bodyType ?? 'none');
const fields = computed<FormField[]>(() => editorStore.activeTab?.formFields ?? []);
const isForm = computed(() => isFormBody(bodyType.value));
const fileName = computed(() => editorStore.activeTab?.bodyFile?.name ?? editorStore.activeTab?.fileName ?? null);
const fileChosen = computed(() => !!editorStore.activeTab?.bodyFile);

const setBodyType = (event: Event) =>
  editorStore.updateActiveHttp({ bodyType: (event.target as HTMLSelectElement).value as BodyType });

function setFields(next: FormField[]) {
  editorStore.updateActiveHttp({ formFields: next });
}

function change(index: number, patch: Partial<FormField>) {
  setFields(fields.value.map((field, i) => (i === index ? { ...field, ...patch } : field)));
}

function addField() {
  setFields([...fields.value, { key: '', value: '', type: 'text', enabled: true }]);
}

function removeField(index: number) {
  setFields(fields.value.filter((_field, i) => i !== index));
}

const inputValue = (event: Event) => (event.target as HTMLInputElement).value;
const checked = (event: Event) => (event.target as HTMLInputElement).checked;

function setType(index: number, event: Event) {
  const type = (event.target as HTMLSelectElement).value === 'file' ? 'file' : 'text';
  change(index, { type, value: '', file: undefined });
}

function pickedFile(event: Event): File | undefined {
  return (event.target as HTMLInputElement).files?.[0] ?? undefined;
}

function setRowFile(index: number, event: Event) {
  const file = pickedFile(event);
  if (file) change(index, { file, value: file.name });
}

function setBodyFile(event: Event) {
  const file = pickedFile(event);
  if (file) editorStore.updateActiveHttp({ bodyFile: file, fileName: file.name });
}
</script>

<template>
  <div class="graphiql-request-body">
    <div class="graphiql-body-bar">
      <label class="graphiql-body-label">
        Body
        <select class="graphiql-body-type" aria-label="Body type" :value="bodyType" @change="setBodyType">
          <option v-for="type in BODY_TYPES" :key="type" :value="type">{{ BODY_TYPE_LABELS[type] }}</option>
        </select>
      </label>
    </div>

    <p v-if="bodyType === 'none'" class="graphiql-body-note">This request has no body.</p>

    <div v-else-if="bodyType === 'binary'" class="graphiql-body-file">
      <label class="graphiql-file-button">
        Choose file
        <input type="file" class="graphiql-file-input" aria-label="Body file" @change="setBodyFile" />
      </label>
      <span v-if="fileName" class="graphiql-file-name" :class="{ missing: !fileChosen }">
        {{ fileName }}{{ fileChosen ? '' : ' (choose it again)' }}
      </span>
      <span v-else class="graphiql-body-note">No file chosen.</span>
    </div>

    <div v-else-if="isForm" class="graphiql-form-fields">
      <table>
        <thead>
          <tr>
            <th scope="col"><span class="graphiql-sr-only">On</span></th>
            <th scope="col">Key</th>
            <th v-if="bodyType === 'form-data'" scope="col">Type</th>
            <th scope="col">Value</th>
            <th scope="col"><span class="graphiql-sr-only">Remove</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(field, i) in fields" :key="i" :class="{ disabled: !field.enabled }">
            <td>
              <input
                type="checkbox"
                :checked="field.enabled"
                :aria-label="`Send ${field.key || 'field'}`"
                @change="change(i, { enabled: checked($event) })"
              />
            </td>
            <td>
              <input
                class="graphiql-form-input"
                type="text"
                spellcheck="false"
                aria-label="Key"
                placeholder="key"
                :value="field.key"
                @input="change(i, { key: inputValue($event) })"
              />
            </td>
            <td v-if="bodyType === 'form-data'">
              <select
                class="graphiql-form-type"
                aria-label="Field type"
                :value="field.type"
                @change="setType(i, $event)"
              >
                <option value="text">text</option>
                <option value="file">file</option>
              </select>
            </td>
            <td>
              <span v-if="bodyType === 'form-data' && field.type === 'file'" class="graphiql-form-file">
                <label class="graphiql-file-button">
                  Choose file
                  <input
                    type="file"
                    class="graphiql-file-input"
                    :aria-label="`File for ${field.key || 'field'}`"
                    @change="setRowFile(i, $event)"
                  />
                </label>
                <span v-if="field.value" class="graphiql-file-name" :class="{ missing: !field.file }">
                  {{ field.value }}{{ field.file ? '' : ' (choose it again)' }}
                </span>
              </span>
              <input
                v-else
                class="graphiql-form-input"
                type="text"
                spellcheck="false"
                aria-label="Value"
                placeholder="value"
                :value="field.value"
                @input="change(i, { value: inputValue($event) })"
              />
            </td>
            <td>
              <UnStyledButton
                type="button"
                class="graphiql-form-remove"
                :aria-label="`Remove ${field.key || 'field'}`"
                title="Remove"
                @click="removeField(i)"
              >
                ×
              </UnStyledButton>
            </td>
          </tr>
        </tbody>
      </table>
      <UnStyledButton type="button" class="graphiql-form-add" @click="addField">Add field</UnStyledButton>
    </div>
  </div>
</template>

<style scoped>
.graphiql-container .graphiql-request-body {
  display: flex;
  flex-direction: column;
  gap: var(--px-8);
}

.graphiql-container .graphiql-request-body.grow {
  flex: 1;
}

.graphiql-container .graphiql-body-label {
  align-items: center;
  color: hsla(var(--color-neutral), var(--alpha-secondary));
  display: flex;
  font-size: var(--font-size-hint);
  gap: var(--px-8);
}

.graphiql-container select,
.graphiql-container .graphiql-form-input {
  background-color: hsl(var(--color-base));
  border: 1px solid hsla(var(--color-neutral), var(--alpha-background-heavy));
  border-radius: var(--border-radius-4);
  color: hsl(var(--color-neutral));
  font-family: var(--font-family-mono);
  font-size: var(--font-size-hint);
  padding: var(--px-4) var(--px-6);
}

.graphiql-container .graphiql-form-input {
  box-sizing: border-box;
  width: 100%;
}

.graphiql-container .graphiql-body-note {
  color: hsla(var(--color-neutral), var(--alpha-tertiary));
  font-size: var(--font-size-hint);
  margin: 0;
}

.graphiql-container .graphiql-form-fields {
  overflow: auto;
}

.graphiql-container .graphiql-form-fields table {
  border-collapse: collapse;
  width: 100%;
}

.graphiql-container .graphiql-form-fields th {
  color: hsla(var(--color-neutral), var(--alpha-secondary));
  font-size: var(--font-size-hint);
  font-weight: normal;
  padding: var(--px-2) var(--px-4);
  text-align: left;
}

.graphiql-container .graphiql-form-fields td {
  padding: var(--px-2) var(--px-4);
}

.graphiql-container .graphiql-form-fields tr.disabled .graphiql-form-input {
  opacity: 0.5;
}

.graphiql-container .graphiql-body-file,
.graphiql-container .graphiql-form-file {
  align-items: center;
  display: flex;
  gap: var(--px-8);
}

.graphiql-container .graphiql-file-button {
  border: 1px solid hsla(var(--color-neutral), var(--alpha-background-heavy));
  border-radius: var(--border-radius-4);
  color: hsl(var(--color-neutral));
  cursor: pointer;
  font-size: var(--font-size-hint);
  padding: var(--px-4) var(--px-8);
  position: relative;
  white-space: nowrap;
}

.graphiql-container .graphiql-file-input {
  cursor: pointer;
  inset: 0;
  opacity: 0;
  position: absolute;
  width: 100%;
}

.graphiql-container .graphiql-file-name {
  font-family: var(--font-family-mono);
  font-size: var(--font-size-hint);
}

.graphiql-container .graphiql-file-name.missing {
  color: hsl(var(--color-warning, var(--color-error)));
}

.graphiql-container button.graphiql-form-remove {
  color: hsla(var(--color-neutral), var(--alpha-secondary));
  padding: 0 var(--px-6);
}

.graphiql-container button.graphiql-form-add {
  align-self: flex-start;
  color: hsla(var(--color-neutral), var(--alpha-secondary));
  font-size: var(--font-size-hint);
  margin-top: var(--px-4);
  padding: var(--px-4) var(--px-6);
}

.graphiql-container .graphiql-sr-only {
  clip: rect(0 0 0 0);
  height: 1px;
  overflow: hidden;
  position: absolute;
  width: 1px;
}
</style>

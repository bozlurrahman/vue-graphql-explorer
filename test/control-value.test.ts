// @vitest-environment happy-dom
// Arg views read new values from change events of both text inputs and dropdowns (enum and Boolean arguments).
import { GraphQLEnumType } from 'graphql';
import { describe, expect, it } from 'vitest';
import { coerceArgValue, controlValue } from '../src/lib/explorer';

function changeOn(el: HTMLElement) {
  const event = new Event('change');
  el.dispatchEvent(event);
  return event;
}

describe('controlValue', () => {
  it('reads a <select>, so a new enum choice reaches the query', () => {
    const select = document.createElement('select');
    select.innerHTML = '<option value="id">id</option><option value="number">number</option>';
    select.value = 'number';
    const fields = new GraphQLEnumType({ name: 'AyahScalarFieldEnum', values: { id: {}, number: {} } });
    expect(coerceArgValue(fields, controlValue(changeOn(select))!)).toEqual({ kind: 'EnumValue', value: 'number' });
  });

  it('reads an <input>, and nothing else', () => {
    const input = document.createElement('input');
    input.value = '2';
    expect(controlValue(changeOn(input))).toBe('2');
    expect(controlValue(changeOn(document.createElement('div')))).toBeNull();
    expect(controlValue({ kind: 'NullValue' })).toBeNull();
  });
});

// A list-of-input-objects argument such as Prisma's `orderBy` is written with one field per element.
import { buildSchema, print, type ObjectFieldNode, type ValueNode } from 'graphql';
import { describe, expect, it } from 'vitest';
import { defaultArgValue, inputObjectFieldsValue, inputObjectValue, isInputObjectList } from '../src/lib/explorer';

const schema = buildSchema(`
  enum SortOrder { asc desc }
  input OrderBy { id: SortOrder number: SortOrder }
  input Where { id: Int }
  type Ayah { id: Int }
  type Query { ayahs(where: Where, orderBy: [OrderBy!], ids: [Int!]): [Ayah] }
`);
const args = Object.fromEntries(
  schema
    .getQueryType()!
    .getFields()
    .ayahs.args.map(a => [a.name, a.type]),
);
const field = (name: string, value: string): ObjectFieldNode => ({
  kind: 'ObjectField' as ObjectFieldNode['kind'],
  name: { kind: 'Name' as never, value: name },
  value: { kind: 'EnumValue' as never, value },
});

describe('input object lists', () => {
  it('detects only lists of input objects', () => {
    expect(isInputObjectList(args.orderBy)).toBe(true);
    expect(isInputObjectList(args.where)).toBe(false);
    expect(isInputObjectList(args.ids)).toBe(false);
  });

  it('writes one element per field for a list, one object otherwise', () => {
    const fields = [field('id', 'desc'), field('number', 'asc')];
    expect(print(inputObjectFieldsValue(args.orderBy, fields))).toBe('[{id: desc}, {number: asc}]');
    expect(print(inputObjectFieldsValue(args.where, fields))).toBe('{id: desc, number: asc}');
    expect(print(inputObjectFieldsValue(args.orderBy, []))).toBe('[]');
  });

  it('reads a list of objects back as one object for the explorer view', () => {
    const list = inputObjectFieldsValue(args.orderBy, [field('id', 'desc'), field('number', 'asc')]);
    expect(print(inputObjectValue(list)!)).toBe('{id: desc, number: asc}');
    expect(inputObjectValue({ kind: 'IntValue', value: '1' } as ValueNode)).toBeNull();
    expect(inputObjectValue(null)).toBeNull();
  });

  it('gives a dropped variable a value that can be expanded again, not null', () => {
    const ayahs = schema.getQueryType()!.getFields().ayahs;
    const arg = (name: string) => ayahs.args.find(a => a.name === name)!;
    const value = (name: string) =>
      print(defaultArgValue(() => ({ kind: 'NullValue' }) as ValueNode, ayahs as never, arg(name))!);
    expect(value('where')).toBe('{}');
    expect(value('orderBy')).toBe('[]');
    // A list of scalars starts with one value for the explorer's list repeater.
    expect(value('ids')).toBe('[null]');
  });
});

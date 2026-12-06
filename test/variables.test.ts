// Variable definitions follow explorer edits: unchecking an argument drops a variable no longer used, the `$`
// button adds one, and both work through fragments. A later check restores a variable's default value as a literal.
import { parse, print, type FieldNode, type OperationDefinitionNode } from 'graphql';
import { describe, expect, it } from 'vitest';
import { literalValue, syncVariableDefinitions, variableDefinitionsFor } from '../src/lib/explorer';

const doc = (query: string) => parse(query);
const same = (query: string) => print(doc(query));
const operation = (query: string) => doc(query).definitions[0] as OperationDefinitionNode;
const firstArgValue = (op: OperationDefinitionNode) => (op.selectionSet.selections[0] as FieldNode).arguments![0].value;

describe('syncVariableDefinitions', () => {
  it('drops a variable the edit stopped using and keeps one that was unused before', () => {
    const before = doc('query Q($take: Int = 2, $later: Int) { ayahs(take: $take, skip: 10) { number } }');
    const after = doc('query Q($take: Int = 2, $later: Int) { ayahs(skip: 10) { number } }');
    expect(print(syncVariableDefinitions(before, after))).toBe(
      same('query Q($later: Int) { ayahs(skip: 10) { number } }'),
    );
  });

  it('returns the same document when nothing changes', () => {
    const before = doc('query Q($take: Int) { ayahs(take: $take) { number } }');
    expect(syncVariableDefinitions(before, before)).toBe(before);
  });

  it('adds a new variable the operation uses, at any depth', () => {
    const textVar = operation('query Q($text: StringFilter = {in: "sss"}) { a }').variableDefinitions![0];
    const before = doc('query Q { ayahs(where: {text: {in: "sss"}}) { number } }');
    const after = doc('query Q { ayahs(where: {text: $text}) { number } }');
    expect(print(syncVariableDefinitions(before, after, [textVar]))).toBe(
      same('query Q($text: StringFilter = {in: "sss"}) { ayahs(where: {text: $text}) { number } }'),
    );
    expect(syncVariableDefinitions(before, before, [textVar])).toBe(before);
  });

  it('follows fragments: a variable used in a spread fragment is added to and kept by the operation', () => {
    const takeVar = operation('query Q($take: Int = 2) { a }').variableDefinitions![0];
    const before = doc('query Q { ...F } fragment F on Query { ayahs(take: 2) { number } }');
    const after = doc('query Q { ...F } fragment F on Query { ayahs(take: $take) { number } }');
    const synced = syncVariableDefinitions(before, after, [takeVar]);
    expect(print(synced)).toBe(
      same('query Q($take: Int = 2) { ...F } fragment F on Query { ayahs(take: $take) { number } }'),
    );
    // An edit elsewhere in the operation keeps $take, which only the fragment uses.
    const edited = doc(
      'query Q($take: Int = 2) { ...F __typename } fragment F on Query { ayahs(take: $take) { number } }',
    );
    expect(syncVariableDefinitions(synced, edited)).toBe(edited);
    // Unchecking it in the fragment drops it.
    const unchecked = doc('query Q($take: Int = 2) { ...F } fragment F on Query { ayahs { number } }');
    expect(print(syncVariableDefinitions(synced, unchecked))).toBe(
      same('query Q { ...F } fragment F on Query { ayahs { number } }'),
    );
  });
});

describe('literalValue', () => {
  it('replaces variables by their default values', () => {
    const op = operation('query Q($n: Int = 10) { ayahs(where: {number: {equals: $n}}) { number } }');
    expect(print(literalValue(firstArgValue(op), op.variableDefinitions!)!)).toBe('{number: {equals: 10}}');
  });

  it('is null when a variable has no default value', () => {
    const op = operation('query Q($n: Int) { ayahs(take: $n) { number } }');
    expect(literalValue(firstArgValue(op), op.variableDefinitions!)).toBeNull();
  });

  it('finds the default value of a variable used in a fragment', () => {
    const d = doc('query Q($n: Int = 3) { ...F } fragment F on Query { ayahs(take: $n) { number } }');
    const fragment = d.definitions[1];
    expect(variableDefinitionsFor(fragment, d).map(v => v.variable.name.value)).toEqual(['n']);
  });
});

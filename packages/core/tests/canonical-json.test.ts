import { describe, it, expect } from 'vitest';
import { canonicalJsonStringify } from '../src/canonical-json.js';

describe('Canonical JSON Serializer (RFC 8785 / JCS)', () => {
  it('sorts keys lexicographically at all nesting depths', () => {
    const unordered = {
      z: 1,
      a: 'hello',
      nested: {
        b: true,
        a: [3, 2, 1],
        c: {
          y: 'second',
          x: 'first'
        }
      }
    };

    const serialized = canonicalJsonStringify(unordered);
    expect(serialized).toBe('{"a":"hello","nested":{"a":[3,2,1],"b":true,"c":{"x":"first","y":"second"}},"z":1}');
  });

  it('produces identical serialized string regardless of property insertion order', () => {
    const obj1 = { alpha: 100, beta: 200, gamma: { foo: 'bar', baz: 42 } };
    const obj2 = { gamma: { baz: 42, foo: 'bar' }, beta: 200, alpha: 100 };

    expect(canonicalJsonStringify(obj1)).toBe(canonicalJsonStringify(obj2));
  });

  it('handles primitive types and arrays correctly without extraneous whitespace', () => {
    expect(canonicalJsonStringify(null)).toBe('null');
    expect(canonicalJsonStringify(true)).toBe('true');
    expect(canonicalJsonStringify(12345)).toBe('12345');
    expect(canonicalJsonStringify('test string')).toBe('"test string"');
    expect(canonicalJsonStringify([1, 'two', false, null])).toBe('[1,"two",false,null]');
  });

  it('BUG-002: sorts keys with non-ASCII (Emoji, CJK, Surrogate Pairs) per UTF-16 code units', () => {
    // UTF-16 code unit ordering test:
    // "a" (U+0061 = 97), "💰" (U+D83D U+DCB0 = 55357), "安" (U+5B89 = 23433), "z" (U+007A = 122)
    // Order in UTF-16 code units:
    // 1. "a" (0x0061)
    // 2. "z" (0x007A)
    // 3. "安" (0x5B89)
    // 4. "💰" (0xD83D 0xDCB0)
    const obj1 = { '💰': 'money', 'z': 'last-ascii', '安': 'cjk-peace', 'a': 'first-ascii' };
    const obj2 = { 'a': 'first-ascii', '安': 'cjk-peace', '💰': 'money', 'z': 'last-ascii' };

    const serialized1 = canonicalJsonStringify(obj1);
    const serialized2 = canonicalJsonStringify(obj2);

    expect(serialized1).toBe(serialized2);
    expect(serialized1).toBe('{"a":"first-ascii","z":"last-ascii","安":"cjk-peace","💰":"money"}');
  });

  it('BUG-003: stable number formatting conforming to RFC 8785 / ECMAScript', () => {
    expect(canonicalJsonStringify({ amount: 15000 })).toBe('{"amount":15000}');
    expect(canonicalJsonStringify({ floatSum: 0.1 + 0.2 })).toBe('{"floatSum":0.30000000000000004}');
    expect(canonicalJsonStringify({ scientific: 1e21 })).toBe('{"scientific":1e+21}');
    expect(canonicalJsonStringify({ zero: -0 })).toBe('{"zero":0}');
  });

  it('BUG-004: undefined is only valid as omission in objects, throws at root or inside arrays', () => {
    // 1. Omission in object is allowed
    const objWithUndefined = { a: undefined, b: 1, c: 'test' };
    expect(canonicalJsonStringify(objWithUndefined)).toBe('{"b":1,"c":"test"}');

    // 2. undefined at root must throw
    expect(() => canonicalJsonStringify(undefined)).toThrow();

    // 3. undefined inside array must throw
    expect(() => canonicalJsonStringify([1, undefined, 2])).toThrow();
    expect(() => canonicalJsonStringify({ list: [1, undefined] })).toThrow();
  });
});

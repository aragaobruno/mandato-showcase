/**
 * MANDATO CANONICAL JSON SERIALIZER (RFC 8785 / JCS)
 *
 * FROZEN WIRE FORMAT NOTICE:
 * This file implements the strict RFC 8785 JSON Canonicalization Scheme.
 * Any modification to the serialization logic or output representation is a
 * BREAKING CHANGE that invalidates all past hash-chained laudos and digital signatures.
 * DO NOT MODIFY without bumping the core engine major version and providing a migration path.
 */

import canonicalize from 'canonicalize';

function assertNoUndefinedInArrays(val: unknown): void {
  if (Array.isArray(val)) {
    for (const item of val) {
      if (item === undefined) {
        throw new Error('RFC 8785: undefined is not permitted inside arrays');
      }
      if (typeof item === 'object' && item !== null) {
        assertNoUndefinedInArrays(item);
      }
    }
  } else if (typeof val === 'object' && val !== null) {
    for (const k of Object.keys(val as Record<string, unknown>)) {
      const sub = (val as Record<string, unknown>)[k];
      if (sub !== undefined && typeof sub === 'object' && sub !== null) {
        assertNoUndefinedInArrays(sub);
      }
    }
  }
}

/**
 * Serializes data into RFC 8785 (JCS) canonical JSON string.
 *
 * Rules:
 * - Object keys sorted by UTF-16 code units (RFC 8785 Section 3.2.3)
 * - Number formatting strictly conforms to ECMAScript standard
 * - No whitespace between separators ("," and ":")
 * - undefined is only valid as omission of an object property. Root undefined or undefined inside arrays throws Error.
 */
export function canonicalJsonStringify(data: unknown): string {
  if (data === undefined) {
    throw new Error('RFC 8785: undefined is not permitted as root input value');
  }

  if (typeof data === 'object' && data !== null) {
    assertNoUndefinedInArrays(data);
  }

  const result = (canonicalize as unknown as (input: unknown) => string | undefined)(data);
  if (result === undefined) {
    throw new Error('RFC 8785: serialization failed (resulted in undefined)');
  }

  return result;
}

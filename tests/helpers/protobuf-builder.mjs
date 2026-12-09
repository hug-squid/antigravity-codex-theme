/**
 * tests/helpers/protobuf-builder.mjs — Shared Protobuf Wire Encoding Helpers for Tests
 */

export function encodeVarint(num) {
  const bytes = [];
  let n = BigInt(num);
  if (n < 0n) {
    throw new RangeError(`encodeVarint requires non-negative integer, got ${num}`);
  }
  while (n >= 0x80n) {
    bytes.push(Number((n & 0x7fn) | 0x80n));
    n >>= 7n;
  }
  bytes.push(Number(n));
  return Buffer.from(bytes);
}

export function pbVarintField(fn, val) {
  return Buffer.concat([encodeVarint((fn << 3) | 0), encodeVarint(val)]);
}

export function pbBytesField(fn, bufOrStr) {
  const buf = Buffer.isBuffer(bufOrStr) ? bufOrStr : Buffer.from(String(bufOrStr ?? ''), 'utf8');
  return Buffer.concat([encodeVarint((fn << 3) | 2), encodeVarint(buf.length), buf]);
}

export function pbStringField(fn, str) {
  return pbBytesField(fn, Buffer.from(String(str ?? ''), 'utf8'));
}

export function pbMessageField(fn, ...parts) {
  return pbBytesField(fn, Buffer.concat(parts.flat()));
}

export function pbPackedVarints(fn, values) {
  return pbBytesField(fn, Buffer.concat(values.map((v) => encodeVarint(v))));
}

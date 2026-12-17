import { expect, it } from "vitest";
import { hex, MAX_BYTES, unhex } from "../src/vault/format";

it("keeps vault bytes identical with native and portable codecs", () => {
  const bytes = Uint8Array.from({ length: MAX_BYTES + 16 }, (_, i) => i % 256);
  const expected = Buffer.from(bytes).toString("hex");
  const check = () => {
    expect(hex(bytes)).toBe(expected);
    expect(Buffer.from(unhex(expected, bytes.length)).equals(Buffer.from(bytes))).toBe(true);
    for (const bad of ["", "a", "00\n", "00FF", "gg", " 0", expected + "00"]) expect(() => unhex(bad)).toThrow();
    expect(() => unhex("01", 2)).toThrow();
  };
  check();
  const prototype = Object.getOwnPropertyDescriptor(Uint8Array.prototype, "toHex");
  const factory = Object.getOwnPropertyDescriptor(Uint8Array, "fromHex");
  try {
    Object.defineProperty(Uint8Array.prototype, "toHex", { configurable: true, value: undefined });
    Object.defineProperty(Uint8Array, "fromHex", { configurable: true, value: undefined });
    check();
  } finally {
    if (prototype) Object.defineProperty(Uint8Array.prototype, "toHex", prototype);
    else Reflect.deleteProperty(Uint8Array.prototype, "toHex");
    if (factory) Object.defineProperty(Uint8Array, "fromHex", factory);
    else Reflect.deleteProperty(Uint8Array, "fromHex");
  }
});

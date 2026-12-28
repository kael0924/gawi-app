import { describe, expect, it } from "vitest";
import { base64urlToBytes, bytesToBase64url } from "../src/encoding.ts";

describe("base64url", () => {
  it("round-trips every padding length without padding or + and /", () => {
    for (let n = 0; n <= 70; n++) {
      const bytes = new Uint8Array(n).map((_, i) => (i * 97 + n * 13) % 256);
      bytes[0] = 0xfb; // makes + and / show up in plain base64
      const text = bytesToBase64url(bytes.subarray(0, n));
      expect(text).toMatch(/^[A-Za-z0-9_-]*$/);
      expect([...base64urlToBytes(text)]).toEqual([...bytes.subarray(0, n)]);
    }
  });

  it("reads ids as browsers write them", () => {
    expect([...base64urlToBytes("-_8")]).toEqual([0xfb, 0xff]);
    expect(bytesToBase64url(new Uint8Array([0xfb, 0xff]))).toBe("-_8");
  });
});

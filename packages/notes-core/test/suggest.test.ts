import { wordlist } from "@scure/bip39/wordlists/english.js";
import { describe, expect, it } from "vitest";
import { passphraseLongEnough, suggestPassphrase } from "../src/index.ts";

describe("suggestPassphrase", () => {
  it("gives five words from the BIP39 English list by default, long enough to use", () => {
    const words = suggestPassphrase().split(" ");
    expect(words).toHaveLength(5);
    for (const w of words) expect(wordlist).toContain(w);
    expect(passphraseLongEnough(words.join(" "))).toBe(true);
  });

  it("takes a word count and does not repeat itself", () => {
    expect(suggestPassphrase(7).split(" ")).toHaveLength(7);
    const seen = new Set(Array.from({ length: 20 }, () => suggestPassphrase()));
    expect(seen.size).toBe(20);
  });
});

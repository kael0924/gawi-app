import { describe, expect, it } from "vitest";
import { findLinks, isSafeHref } from "../src/index.ts";

describe("isSafeHref", () => {
  it("allows http, https and mailto", () => {
    expect(isSafeHref("https://example.com/a?b=1")).toBe(true);
    expect(isSafeHref("http://example.com")).toBe(true);
    expect(isSafeHref("mailto:ana@example.com")).toBe(true);
  });
  it("refuses other schemes, relative and odd input", () => {
    expect(isSafeHref("javascript:alert(1)")).toBe(false);
    expect(isSafeHref("JavaScript:alert(1)")).toBe(false);
    expect(isSafeHref("data:text/html,hi")).toBe(false);
    expect(isSafeHref("ftp://example.com")).toBe(false);
    expect(isSafeHref("tel:+63123")).toBe(false);
    expect(isSafeHref("example.com")).toBe(false);
    expect(isSafeHref("/notes/1")).toBe(false);
    expect(isSafeHref("")).toBe(false);
    expect(isSafeHref(null)).toBe(false);
    expect(isSafeHref(`https://example.com/${"a".repeat(2000)}`)).toBe(false);
  });
});

describe("findLinks", () => {
  it("finds addresses with their ranges", () => {
    const text = "Read https://example.org/plain later";
    expect(findLinks(text)).toEqual([{ start: 5, end: 30, href: "https://example.org/plain" }]);
    expect(text.slice(5, 30)).toBe("https://example.org/plain");
  });
  it("adds https to bare domains and mailto to emails", () => {
    expect(findLinks("see gawi.app and ana@example.com")).toEqual([
      { start: 4, end: 12, href: "https://gawi.app" },
      { start: 17, end: 32, href: "mailto:ana@example.com" },
    ]);
  });
  it("finds nothing in plain words", () => {
    expect(findLinks("soy sauce and vinegar")).toEqual([]);
    expect(findLinks("")).toEqual([]);
  });
  it("never links a javascript: address", () => {
    expect(findLinks("javascript:alert(1)")).toEqual([]);
  });
});

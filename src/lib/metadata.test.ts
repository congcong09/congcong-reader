import { describe, expect, test } from "vitest";
import {
  formatAuthors,
  formatLanguageMap,
  normalizeContributor,
  normalizeTitle,
} from "./metadata";

describe("formatLanguageMap", () => {
  test("returns plain strings and trims them", () => {
    expect(formatLanguageMap("  三体  ")).toBe("三体");
  });

  test("prefers Chinese then English in language maps", () => {
    expect(formatLanguageMap({ en: "Dune", zh: "沙丘" })).toBe("沙丘");
    expect(formatLanguageMap({ en: "Dune" })).toBe("Dune");
  });

  test("returns null for empty or unsupported values", () => {
    expect(formatLanguageMap("   ")).toBeNull();
    expect(formatLanguageMap(null)).toBeNull();
    expect(formatLanguageMap(42)).toBeNull();
  });
});

describe("normalizeContributor", () => {
  test("handles strings, objects, and arrays", () => {
    expect(normalizeContributor("刘慈欣")).toBe("刘慈欣");
    expect(normalizeContributor({ name: "Frank Herbert" })).toBe("Frank Herbert");
    expect(normalizeContributor([{ name: "A" }, "B"])).toBe("A、B");
    expect(normalizeContributor([])).toBeNull();
  });
});

describe("normalizeTitle", () => {
  test("uses fallback when metadata title is missing", () => {
    expect(normalizeTitle(undefined, "raw")).toBe("raw");
    expect(normalizeTitle("真正的书名", "raw")).toBe("真正的书名");
  });
});

describe("formatAuthors", () => {
  test("falls back to unknown author", () => {
    expect(formatAuthors(null)).toBe("未知作者");
    expect(formatAuthors("  ")).toBe("未知作者");
    expect(formatAuthors("某作者")).toBe("某作者");
  });
});

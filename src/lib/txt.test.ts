import { describe, expect, test } from "vitest";
import {
  chunkText,
  estimateChunkHeight,
  scrollFraction,
  scrollTopForFraction,
} from "./txt";

describe("chunkText", () => {
  test("splits at line boundaries and preserves the original text", () => {
    const text = "第一行\n第二行\n\n第四行\n第五行";
    const chunks = chunkText(text, 12);

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join("\n")).toBe(text);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(12);
    }
  });

  test("keeps a single long line as one chunk", () => {
    const text = "a".repeat(100);
    expect(chunkText(text, 20)).toEqual([text]);
  });

  test("returns an empty list for empty text", () => {
    expect(chunkText("")).toEqual([]);
  });

  test("moves blank lines at chunk boundaries to the next chunk", () => {
    const text = "a\n\nb";
    const chunks = chunkText(text, 2);
    expect(chunks.join("\n")).toBe(text);
    expect(chunks.every((chunk, index) => {
      return index === chunks.length - 1 || !chunk.endsWith("\n");
    })).toBe(true);
  });
});

describe("estimateChunkHeight", () => {
  test("counts wrapped lines and blank lines", () => {
    const height = estimateChunkHeight("abcd\n\nabcdefgh", 4, 10);
    expect(height).toBe(40);
  });
});

describe("scroll progress helpers", () => {
  test("converts scroll positions to fractions and back", () => {
    expect(scrollFraction(500, 2000, 1000)).toBe(0.5);
    expect(scrollTopForFraction(0.5, 2000, 1000)).toBe(500);
  });

  test("clamps out-of-range values and handles no scroll range", () => {
    expect(scrollFraction(-50, 2000, 1000)).toBe(0);
    expect(scrollFraction(5000, 2000, 1000)).toBe(1);
    expect(scrollFraction(100, 500, 500)).toBe(0);
    expect(scrollTopForFraction(2, 500, 500)).toBe(0);
  });
});

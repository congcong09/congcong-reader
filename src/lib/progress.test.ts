import { describe, expect, test } from "vitest";
import {
  clampFraction,
  clampPage,
  clampZoomScale,
  parseProgress,
  progressPercent,
  serializeProgress,
  stepZoomScale,
} from "./progress";

describe("parseProgress", () => {
  test("round-trips an EPUB progress with CFI", () => {
    const raw = serializeProgress({
      kind: "epub",
      cfi: "epubcfi(/6/4!/4/2/1:0)",
      fraction: 0.42,
    });

    expect(parseProgress(raw, "epub")).toEqual({
      kind: "epub",
      cfi: "epubcfi(/6/4!/4/2/1:0)",
      fraction: 0.42,
    });
  });

  test("round-trips a PDF progress with zoom settings", () => {
    const raw = serializeProgress({
      kind: "pdf",
      page: 12,
      zoomMode: "custom",
      zoomScale: 1.5,
    });

    expect(parseProgress(raw, "pdf")).toEqual({
      kind: "pdf",
      page: 12,
      zoomMode: "custom",
      zoomScale: 1.5,
    });
  });

  test("round-trips a TXT progress fraction", () => {
    const raw = serializeProgress({ kind: "txt", fraction: 0.65 });
    expect(parseProgress(raw, "txt")).toEqual({ kind: "txt", fraction: 0.65 });
  });

  test("rejects wrong-format progress for TXT", () => {
    expect(parseProgress('{"kind":"epub","fraction":0.5}', "txt")).toBeNull();
    expect(parseProgress('{"kind":"txt","fraction":"half"}', "txt")).toBeNull();
  });

  test("returns null for missing, invalid, or wrong-format progress", () => {
    expect(parseProgress(null, "epub")).toBeNull();
    expect(parseProgress("not json", "pdf")).toBeNull();
    expect(parseProgress('{"kind":"pdf","page":3}', "epub")).toBeNull();
    expect(parseProgress('{"kind":"epub","fraction":0.5}', "pdf")).toBeNull();
  });

  test("falls back to defaults for unknown PDF zoom mode", () => {
    const raw = JSON.stringify({ kind: "pdf", page: 2, zoomMode: "weird" });

    expect(parseProgress(raw, "pdf")).toEqual({
      kind: "pdf",
      page: 2,
      zoomMode: "fit-width",
      zoomScale: 1,
    });
  });

  test("clamps out-of-range fractions", () => {
    const raw = JSON.stringify({ kind: "epub", fraction: 1.7 });

    expect(parseProgress(raw, "epub")).toEqual({
      kind: "epub",
      fraction: 1,
    });
  });
});

describe("progress math", () => {
  test("clampFraction keeps values between 0 and 1", () => {
    expect(clampFraction(-0.2)).toBe(0);
    expect(clampFraction(0.5)).toBe(0.5);
    expect(clampFraction(2)).toBe(1);
  });

  test("clampPage keeps values within the document", () => {
    expect(clampPage(0, 10)).toBe(1);
    expect(clampPage(4.8, 10)).toBe(4);
    expect(clampPage(99, 10)).toBe(10);
    expect(clampPage(3, 0)).toBe(1);
  });

  test("zoom scale steps by 0.1 within bounds", () => {
    expect(stepZoomScale(1, 1)).toBe(1.1);
    expect(stepZoomScale(0.5, -1)).toBe(0.5);
    expect(stepZoomScale(4, 1)).toBe(4);
    expect(clampZoomScale(0.01)).toBe(0.5);
  });

  test("progressPercent reports EPUB fraction as percentage", () => {
    expect(progressPercent({ kind: "epub", fraction: 0.256 })).toBe(26);
  });

  test("progressPercent reports TXT fraction as percentage", () => {
    expect(progressPercent({ kind: "txt", fraction: 0.256 })).toBe(26);
  });

  test("progressPercent reports PDF page over total pages", () => {
    expect(progressPercent({ kind: "pdf", page: 5, zoomMode: "fit-width", zoomScale: 1 }, 20)).toBe(25);
    expect(progressPercent({ kind: "pdf", page: 5, zoomMode: "fit-width", zoomScale: 1 }, 0)).toBe(0);
  });
});

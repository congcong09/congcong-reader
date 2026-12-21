import { describe, expect, test } from "vitest";
import {
  describeImportSummary,
  isSupportedBookFile,
  rejectionMessage,
  summarizeImport,
  upsertBook,
} from "./library";
import type { Book } from "./types";

function book(id: string, title = id): Book {
  return {
    id,
    format: "epub",
    title,
    author: null,
    coverDataUrl: null,
    importedAt: 1,
    lastReadAt: null,
    progress: null,
    filePath: `/data/${id}.epub`,
  };
}

describe("isSupportedBookFile", () => {
  test("accepts EPUB and PDF regardless of case", () => {
    expect(isSupportedBookFile("novel.epub")).toBe(true);
    expect(isSupportedBookFile("PAPER.PDF")).toBe(true);
    expect(isSupportedBookFile("book.Epub")).toBe(true);
  });

  test("rejects other extensions and names without extension", () => {
    expect(isSupportedBookFile("notes.txt")).toBe(false);
    expect(isSupportedBookFile("mobi.azw3")).toBe(false);
    expect(isSupportedBookFile("epub")).toBe(false);
  });
});

describe("summarizeImport", () => {
  test("groups imported, duplicate, and rejected outcomes", () => {
    const summary = summarizeImport([
      { kind: "imported", book: book("a") },
      { kind: "duplicate", book: book("a") },
      {
        kind: "rejected",
        fileName: "bad.pdf",
        reason: "invalidPdf",
        message: "PDF 文件已损坏或格式不正确",
      },
    ]);

    expect(summary.imported.map((item) => item.id)).toEqual(["a"]);
    expect(summary.duplicates.map((item) => item.id)).toEqual(["a"]);
    expect(summary.rejected).toEqual([
      { fileName: "bad.pdf", message: "PDF 文件已损坏或格式不正确" },
    ]);
  });

  test("describes the summary for the user", () => {
    const message = describeImportSummary({
      imported: [book("a")],
      duplicates: [book("b")],
      rejected: [{ fileName: "bad.pdf", message: "坏了" }],
    });

    expect(message).toBe(
      "已导入 1 本，跳过 1 本重复的书，1 个文件未导入（bad.pdf：坏了）",
    );
  });

  test("returns null for an empty summary", () => {
    expect(describeImportSummary({ imported: [], duplicates: [], rejected: [] })).toBeNull();
  });
});

describe("rejectionMessage", () => {
  test("maps known reasons and falls back for unknown ones", () => {
    expect(rejectionMessage("drmProtected")).toBe("不支持带 DRM 加密的 EPUB");
    expect(rejectionMessage("mystery")).toBe("导入失败");
  });
});

describe("upsertBook", () => {
  test("replaces an existing book in place", () => {
    const books = [book("a"), book("b")];

    const updated = upsertBook(books, { ...book("b"), title: "新书名" });

    expect(updated.map((item) => item.id)).toEqual(["a", "b"]);
    expect(updated[1].title).toBe("新书名");
  });

  test("prepends a new book", () => {
    expect(upsertBook([book("a")], book("b")).map((item) => item.id)).toEqual(["b", "a"]);
  });
});

import { makeBook } from "../vendor/foliate-js/view.js";
import { readBookBytes, updateBookMetadata } from "./api";
import { ebookFileFromBytes } from "./bytes";
import { normalizeContributor, normalizeTitle } from "./metadata";
import { pdfjsLib } from "./pdf";
import type { Book } from "./types";

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("读取封面失败"));
    reader.readAsDataURL(blob);
  });
}

async function hydrateEpub(book: Book, bytes: Uint8Array) {
  const file = ebookFileFromBytes(bytes, book.title);
  const parsed = await makeBook(file);
  const title = normalizeTitle(parsed.metadata?.title, book.title);
  const author = normalizeContributor(parsed.metadata?.author);
  let coverDataUrl: string | null = null;
  const cover = await parsed.getCover?.();
  if (cover && cover.type.startsWith("image/")) {
    coverDataUrl = await blobToDataUrl(cover);
  }
  return { title, author, coverDataUrl };
}

async function renderPdfCover(
  pdf: pdfjsLib.PDFDocumentProxy,
): Promise<string | null> {
  const page = await pdf.getPage(1);
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = 360 / baseViewport.width;
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const context = canvas.getContext("2d");
  if (!context) return null;
  await page.render({ canvas: null, canvasContext: context, viewport }).promise;
  return canvas.toDataURL("image/jpeg", 0.82);
}

async function hydratePdf(book: Book, bytes: Uint8Array) {
  const loadingTask = pdfjsLib.getDocument({ data: bytes });
  const pdf = await loadingTask.promise;
  try {
    const { info } = await pdf.getMetadata();
    const record = info as Record<string, unknown>;
    const title =
      typeof record.Title === "string" && record.Title.trim().length > 0
        ? record.Title.trim()
        : book.title;
    const author =
      typeof record.Author === "string" && record.Author.trim().length > 0
        ? record.Author.trim()
        : null;
    let coverDataUrl: string | null = null;
    try {
      coverDataUrl = await renderPdfCover(pdf);
    } catch (error) {
      console.warn("PDF cover rendering failed", error);
    }
    return { title, author, coverDataUrl };
  } finally {
    await loadingTask.destroy();
  }
}

export async function hydrateBookMetadata(book: Book): Promise<Book> {
  if (book.format === "txt") return book;
  try {
    const bytes = await readBookBytes(book);
    const metadata =
      book.format === "epub"
        ? await hydrateEpub(book, bytes)
        : await hydratePdf(book, bytes);
    try {
      return await updateBookMetadata(book.id, metadata);
    } catch (error) {
      console.warn("保存元数据失败，尝试不带封面重试", error);
      if (!metadata.coverDataUrl) throw error;
      return await updateBookMetadata(book.id, { ...metadata, coverDataUrl: null });
    }
  } catch (error) {
    console.warn(`Failed to hydrate metadata for ${book.title}`, error);
    return book;
  }
}

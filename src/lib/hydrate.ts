import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { makeBook } from "../vendor/foliate-js/view.js";
import { readBookBytes, updateBookMetadata } from "./api";
import { normalizeContributor, normalizeTitle } from "./metadata";
import type { Book } from "./types";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("读取封面失败"));
    reader.readAsDataURL(blob);
  });
}

async function hydrateEpub(book: Book, bytes: Uint8Array) {
  const file = new File([bytes.slice().buffer as ArrayBuffer], `${book.title}.epub`, {
    type: "application/epub+zip",
  });
  const parsed = await makeBook(file);
  const title = normalizeTitle(parsed.metadata?.title, book.title);
  const author = normalizeContributor(parsed.metadata?.author);
  let coverDataUrl: string | null = null;
  const cover = await parsed.getCover?.();
  if (cover) coverDataUrl = await blobToDataUrl(cover);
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
  try {
    const bytes = await readBookBytes(book);
    const metadata =
      book.format === "epub"
        ? await hydrateEpub(book, bytes)
        : await hydratePdf(book, bytes);
    return await updateBookMetadata(book.id, metadata);
  } catch (error) {
    console.warn(`Failed to hydrate metadata for ${book.title}`, error);
    return book;
  }
}

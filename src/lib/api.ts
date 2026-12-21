import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type { Book, ImportOutcome } from "./types";

export async function listBooks(): Promise<Book[]> {
  return invoke<Book[]>("list_books");
}

export async function importBooks(paths: string[]): Promise<ImportOutcome[]> {
  return invoke<ImportOutcome[]>("import_books", { paths });
}

export async function removeBook(id: string): Promise<void> {
  await invoke("remove_book", { id });
}

export async function saveProgress(
  id: string,
  progress: string,
): Promise<void> {
  await invoke("save_progress", { id, progress });
}

export interface BookMetadataUpdate {
  title?: string | null;
  author?: string | null;
  coverDataUrl?: string | null;
}

export async function updateBookMetadata(
  id: string,
  metadata: BookMetadataUpdate,
): Promise<Book> {
  return invoke<Book>("update_book_metadata", {
    id,
    title: metadata.title ?? null,
    author: metadata.author ?? null,
    coverDataUrl: metadata.coverDataUrl ?? null,
  });
}

export async function pickBookFiles(): Promise<string[]> {
  const selected = await open({
    multiple: true,
    filters: [{ name: "电子书", extensions: ["epub", "pdf", "txt"] }],
  });
  if (!selected) return [];
  return Array.isArray(selected) ? selected : [selected];
}

function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export async function readBookText(id: string): Promise<string> {
  return invoke<string>("read_book_text", { id });
}

export async function readBookBytes(book: Book): Promise<Uint8Array> {
  try {
    const response = await fetch(convertFileSrc(book.filePath));
    if (!response.ok) {
      throw new Error(`资源协议读取失败：${response.status}`);
    }
    return new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    console.warn("Asset protocol read failed, falling back to IPC", error);
    const base64 = await invoke<string>("read_book_file", { id: book.id });
    return decodeBase64(base64);
  }
}

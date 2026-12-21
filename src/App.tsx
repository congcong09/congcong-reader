import { getCurrentWebview } from "@tauri-apps/api/webview";
import { ask } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useState } from "react";
import { EpubReader } from "./components/EpubReader";
import { LibraryView } from "./components/LibraryView";
import { PdfReader } from "./components/PdfReader";
import { TxtReader } from "./components/TxtReader";
import {
  importBooks,
  listBooks,
  pickBookFiles,
  removeBook,
} from "./lib/api";
import { hydrateBookMetadata } from "./lib/hydrate";
import {
  describeImportSummary,
  summarizeImport,
  upsertBook,
} from "./lib/library";
import type { Book } from "./lib/types";

export default function App() {
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [openingBook, setOpeningBook] = useState<Book | null>(null);

  const refreshBooks = useCallback(async () => {
    try {
      const list = await listBooks();
      setBooks(list);
    } catch (error) {
      console.error("读取书库失败", error);
      setNotice(`读取书库失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshBooks();
  }, [refreshBooks]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const runImport = useCallback(async (paths: string[]) => {
    if (paths.length === 0) return;
    setImporting(true);
    try {
      const outcomes = await importBooks(paths);
      const summary = summarizeImport(outcomes);
      const message = describeImportSummary(summary);
      if (message) setNotice(message);

      if (summary.imported.length > 0) {
        setBooks((previous) => {
          let next = previous;
          for (const book of summary.imported) next = upsertBook(next, book);
          return next;
        });
        for (const book of summary.imported) {
          const hydrated = await hydrateBookMetadata(book);
          setBooks((previous) => upsertBook(previous, hydrated));
        }
      }
      await refreshBooks();
    } catch (error) {
      console.error("导入失败", error);
      setNotice(`导入失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setImporting(false);
    }
  }, [refreshBooks]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        const payload = event.payload;
        if (payload.type === "enter" || payload.type === "over") {
          setDragging(true);
        } else if (payload.type === "leave") {
          setDragging(false);
        } else if (payload.type === "drop") {
          setDragging(false);
          void runImport(payload.paths);
        }
      })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch((error) => {
        console.warn("注册拖拽事件失败", error);
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [runImport]);

  const handleImportClick = useCallback(async () => {
    try {
      const paths = await pickBookFiles();
      await runImport(paths);
    } catch (error) {
      console.error("选择文件失败", error);
      setNotice(`选择文件失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }, [runImport]);

  const handleRemove = useCallback(async (book: Book) => {
    try {
      const confirmed = await ask(
        `确定要从书库移除《${book.title}》吗？\n\n只会删除应用书库里的副本和阅读进度，原文件不受影响。`,
        {
          title: "移除书籍",
          kind: "warning",
          okLabel: "移除",
          cancelLabel: "取消",
        },
      );
      if (!confirmed) return;
      await removeBook(book.id);
      setBooks((previous) => previous.filter((item) => item.id !== book.id));
      setNotice(`已移除《${book.title}》`);
    } catch (error) {
      console.error("移除书籍失败", error);
      setNotice(`移除失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }, []);

  const handleBackFromReader = useCallback(() => {
    setOpeningBook(null);
    void refreshBooks();
  }, [refreshBooks]);

  return (
    <div className="h-full w-full">
      {openingBook ? (
        openingBook.format === "epub" ? (
          <EpubReader book={openingBook} onBack={handleBackFromReader} />
        ) : openingBook.format === "pdf" ? (
          <PdfReader book={openingBook} onBack={handleBackFromReader} />
        ) : (
          <TxtReader book={openingBook} onBack={handleBackFromReader} />
        )
      ) : (
        <LibraryView
          books={books}
          loading={loading}
          importing={importing}
          onImport={() => void handleImportClick()}
          onOpen={setOpeningBook}
          onRemove={(book) => void handleRemove(book)}
        />
      )}

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center border-4 border-dashed border-indigo-500 bg-indigo-500/10">
          <p className="rounded-lg bg-white px-5 py-3 text-sm font-medium text-indigo-700 shadow-lg dark:bg-stone-900 dark:text-indigo-300 dark:ring-1 dark:ring-stone-700">
            松开鼠标导入书籍
          </p>
        </div>
      )}

      {notice && (
        <div className="fixed bottom-5 left-1/2 z-50 flex max-w-[80vw] -translate-x-1/2 items-start gap-3 rounded-lg bg-stone-900 px-4 py-3 text-sm text-white shadow-xl dark:bg-stone-800 dark:text-stone-100 dark:ring-1 dark:ring-stone-700">
          <span className="break-words">{notice}</span>
          <button
            type="button"
            aria-label="关闭提示"
            onClick={() => setNotice(null)}
            className="shrink-0 text-stone-400 hover:text-white dark:text-stone-400 dark:hover:text-stone-100"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}

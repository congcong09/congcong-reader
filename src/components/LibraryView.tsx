import type { Book } from "../lib/types";
import { BookCard } from "./BookCard";
import { ThemeToggle } from "./ThemeToggle";

interface LibraryViewProps {
  books: Book[];
  loading: boolean;
  importing: boolean;
  onImport: () => void;
  onOpen: (book: Book) => void;
  onRemove: (book: Book) => void;
}

export function LibraryView({
  books,
  loading,
  importing,
  onImport,
  onOpen,
  onRemove,
}: LibraryViewProps) {
  return (
    <div className="flex h-full flex-col bg-stone-50 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      <header className="flex shrink-0 items-end justify-between gap-4 border-b border-stone-200 bg-white px-8 py-5 dark:border-stone-800 dark:bg-stone-900">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Congcong Reader</h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            {books.length > 0 ? `书库 · ${books.length} 本` : "本地书库"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <button
            type="button"
            onClick={onImport}
            disabled={importing}
            className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
          >
            {importing ? "正在导入…" : "导入书籍"}
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-8 py-7">
        {loading ? (
          <p className="text-sm text-stone-400 dark:text-stone-500">正在读取书库…</p>
        ) : books.length === 0 ? (
          <div className="flex h-full min-h-[320px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-stone-300 bg-white/60 px-6 text-center dark:border-stone-700 dark:bg-stone-900/60">
            <p className="text-base font-medium text-stone-700 dark:text-stone-200">书库还是空的</p>
            <p className="mt-2 max-w-sm text-sm text-stone-500 dark:text-stone-400">
              点击右上角「导入书籍」，或把 EPUB、PDF、TXT 文件拖到这个窗口里。
            </p>
            <button
              type="button"
              onClick={onImport}
              disabled={importing}
              className="mt-5 rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-60 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
            >
              选择文件
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(152px,1fr))] gap-x-6 gap-y-8">
            {books.map((book) => (
              <BookCard
                key={book.id}
                book={book}
                onOpen={onOpen}
                onRemove={onRemove}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

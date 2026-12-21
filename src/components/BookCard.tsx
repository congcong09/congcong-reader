import { formatAuthors } from "../lib/metadata";
import type { Book } from "../lib/types";

interface BookCardProps {
  book: Book;
  onOpen: (book: Book) => void;
  onRemove: (book: Book) => void;
}

export function BookCard({ book, onOpen, onRemove }: BookCardProps) {
  return (
    <div className="group relative">
      <button
        type="button"
        onClick={() => onOpen(book)}
        className="block w-full text-left focus:outline-none"
      >
        <div className="relative aspect-[2/3] w-full overflow-hidden rounded-lg bg-stone-200 shadow-sm ring-1 ring-stone-200/80 transition group-hover:-translate-y-0.5 group-hover:shadow-md dark:bg-stone-800 dark:ring-stone-700/70">
          {book.coverDataUrl ? (
            <img
              src={book.coverDataUrl}
              alt={`${book.title} 的封面`}
              className="h-full w-full object-cover"
              draggable={false}
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-stone-300 to-stone-400 p-4 text-center dark:from-stone-700 dark:to-stone-800">
              <span className="text-3xl font-semibold text-white/85">
                {book.title.slice(0, 1) || "书"}
              </span>
              <span className="text-[11px] font-medium uppercase tracking-wide text-white/70">
                {book.format}
              </span>
            </div>
          )}
          <span className="absolute left-2 top-2 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white">
            {book.format}
          </span>
        </div>
        <div className="mt-2.5">
          <h3
            className="line-clamp-2 text-sm font-medium leading-snug text-stone-900 dark:text-stone-100"
            title={book.title}
          >
            {book.title}
          </h3>
          <p className="mt-1 line-clamp-1 text-xs text-stone-500 dark:text-stone-400">
            {formatAuthors(book.author)}
          </p>
        </div>
      </button>
      <button
        type="button"
        aria-label={`从书库移除 ${book.title}`}
        title="从书库移除"
        onClick={(event) => {
          event.stopPropagation();
          onRemove(book);
        }}
        className="absolute -right-1.5 -top-1.5 hidden h-6 w-6 items-center justify-center rounded-full bg-white text-sm text-stone-500 shadow ring-1 ring-stone-200 hover:bg-red-50 hover:text-red-600 group-hover:flex dark:bg-stone-800 dark:text-stone-400 dark:ring-stone-700 dark:hover:bg-red-950 dark:hover:text-red-400"
      >
        ×
      </button>
    </div>
  );
}

import type { ReactNode } from "react";
import { ThemeToggle } from "./ThemeToggle";
import { TocSidebar, type TocEntry } from "./TocSidebar";

interface ReaderLayoutProps {
  title: string;
  onBack: () => void;
  tocOpen: boolean;
  onToggleToc: () => void;
  tocEntries: TocEntry[];
  onSelectToc: (entry: TocEntry) => void;
  percent: number;
  controls?: ReactNode;
  children: ReactNode;
  showToc?: boolean;
}

export function ReaderLayout({
  title,
  onBack,
  tocOpen,
  onToggleToc,
  tocEntries,
  onSelectToc,
  percent,
  controls,
  children,
  showToc = true,
}: ReaderLayoutProps) {
  return (
    <div className="flex h-full flex-col bg-stone-100 text-stone-900 dark:bg-stone-900 dark:text-stone-100">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-stone-200 bg-white px-3 dark:border-stone-800 dark:bg-stone-950">
        <button
          type="button"
          onClick={onBack}
          className="rounded-md px-2.5 py-1.5 text-sm font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-stone-100"
        >
          ← 书库
        </button>
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold" title={title}>
          {title}
        </h1>
        <div className="flex items-center gap-1.5">{controls}</div>
        <span className="w-12 text-right text-xs tabular-nums text-stone-500 dark:text-stone-400">
          {percent}%
        </span>
        <ThemeToggle />
        {showToc && (
          <button
            type="button"
            onClick={onToggleToc}
            className={`rounded-md px-2.5 py-1.5 text-sm font-medium ${
              tocOpen
                ? "bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900"
                : "text-stone-600 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-stone-100"
            }`}
          >
            目录
          </button>
        )}
      </header>
      <div className="flex min-h-0 flex-1">
        {tocOpen && (
          <TocSidebar entries={tocEntries} onSelect={onSelectToc} />
        )}
        <main className="relative min-h-0 min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}

interface ReaderStatusOverlayProps {
  status: "loading" | "error";
  error?: string | null;
  onBack: () => void;
}

export function ReaderStatusOverlay({
  status,
  error,
  onBack,
}: ReaderStatusOverlayProps) {
  if (status === "loading") {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-stone-100 text-sm text-stone-500 dark:bg-stone-900 dark:text-stone-400">
        正在打开…
      </div>
    );
  }
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-stone-100 px-6 text-center dark:bg-stone-900">
      <p className="text-base font-medium text-stone-800 dark:text-stone-200">无法打开这本书</p>
      <p className="max-w-md text-sm text-stone-500 dark:text-stone-400">{error}</p>
      <button
        type="button"
        onClick={onBack}
        className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
      >
        返回书库
      </button>
    </div>
  );
}

interface PageNavButtonsProps {
  onPrev: () => void;
  onNext: () => void;
}

export function PageNavButtons({ onPrev, onNext }: PageNavButtonsProps) {
  return (
    <>
      <button
        type="button"
        aria-label="上一页"
        onClick={onPrev}
        className="absolute left-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-white/80 px-3 py-2 text-lg text-stone-500 shadow-sm ring-1 ring-stone-200 transition hover:bg-white hover:text-stone-900 dark:bg-stone-800/80 dark:text-stone-300 dark:ring-stone-700 dark:hover:bg-stone-700 dark:hover:text-stone-100"
      >
        ‹
      </button>
      <button
        type="button"
        aria-label="下一页"
        onClick={onNext}
        className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-white/80 px-3 py-2 text-lg text-stone-500 shadow-sm ring-1 ring-stone-200 transition hover:bg-white hover:text-stone-900 dark:bg-stone-800/80 dark:text-stone-300 dark:ring-stone-700 dark:hover:bg-stone-700 dark:hover:text-stone-100"
      >
        ›
      </button>
    </>
  );
}

import type { ReactNode } from "react";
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
}: ReaderLayoutProps) {
  return (
    <div className="flex h-full flex-col bg-stone-100 text-stone-900">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-stone-200 bg-white px-3">
        <button
          type="button"
          onClick={onBack}
          className="rounded-md px-2.5 py-1.5 text-sm font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900"
        >
          ← 书架
        </button>
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold" title={title}>
          {title}
        </h1>
        <div className="flex items-center gap-1.5">{controls}</div>
        <span className="w-12 text-right text-xs tabular-nums text-stone-500">
          {percent}%
        </span>
        <button
          type="button"
          onClick={onToggleToc}
          className={`rounded-md px-2.5 py-1.5 text-sm font-medium ${
            tocOpen
              ? "bg-stone-900 text-white"
              : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
          }`}
        >
          目录
        </button>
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
        className="absolute left-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-white/80 px-3 py-2 text-lg text-stone-500 shadow-sm ring-1 ring-stone-200 transition hover:bg-white hover:text-stone-900"
      >
        ‹
      </button>
      <button
        type="button"
        aria-label="下一页"
        onClick={onNext}
        className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-white/80 px-3 py-2 text-lg text-stone-500 shadow-sm ring-1 ring-stone-200 transition hover:bg-white hover:text-stone-900"
      >
        ›
      </button>
    </>
  );
}

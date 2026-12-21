import { useCallback, useEffect, useRef, useState } from "react";
import { readBookBytes, saveProgress } from "../lib/api";
import {
  clampFraction,
  parseProgress,
  serializeProgress,
} from "../lib/progress";
import type { Book } from "../lib/types";
import { PageNavButtons, ReaderLayout } from "./ReaderLayout";
import type { TocEntry } from "./TocSidebar";

interface FoliateLocation {
  cfi?: string;
  fraction?: number;
  tocItem?: { href?: string };
}

interface FoliateTocItem {
  label?: string;
  href?: string;
  subitems?: FoliateTocItem[];
}

interface FoliateViewElement extends HTMLElement {
  open(book: File): Promise<void>;
  init(options: {
    lastLocation?: string | { fraction: number };
    showTextStart?: boolean;
  }): Promise<void>;
  goTo(target: string | { fraction: number }): Promise<unknown>;
  goLeft(): Promise<void>;
  goRight(): Promise<void>;
  next(): Promise<void>;
  prev(): Promise<void>;
  close(): void;
  book?: { toc?: FoliateTocItem[] };
  renderer?: { setStyles?(styles: string): void };
}

const MIN_FONT = 80;
const MAX_FONT = 180;
const FONT_STEP = 10;

function epubStyles(fontSize: number): string {
  return `
    @namespace epub "http://www.idpf.org/2007/ops";
    html { font-size: ${fontSize}% !important; }
    body { line-height: 1.7; }
    p, li, blockquote, dd { line-height: 1.7; }
    pre { white-space: pre-wrap !important; }
  `;
}

function normalizeFoliateToc(items: FoliateTocItem[]): TocEntry[] {
  return items.map((item) => ({
    label: (item.label ?? "").trim() || "未命名章节",
    target: item.href ?? null,
    children: normalizeFoliateToc(item.subitems ?? []),
  }));
}

interface EpubReaderProps {
  book: Book;
  onBack: () => void;
}

export function EpubReader({ book, onBack }: EpubReaderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<FoliateViewElement | null>(null);
  const fontSizeRef = useRef(100);
  const [fontSize, setFontSize] = useState(100);
  const [toc, setToc] = useState<TocEntry[]>([]);
  const [tocOpen, setTocOpen] = useState(false);
  const [percent, setPercent] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let saveTimer: number | undefined;
    let view: FoliateViewElement | null = null;
    let keyHandler: ((event: KeyboardEvent) => void) | null = null;

    const handleKey = (event: KeyboardEvent) => {
      if (!view || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        void view.goLeft();
      } else if (event.key === "ArrowRight" || event.key === " ") {
        event.preventDefault();
        void view.goRight();
      }
    };

    async function start() {
      setError(null);
      setLoading(true);
      setToc([]);
      try {
        const bytes = await readBookBytes(book);
        if (cancelled) return;
        const file = new File([bytes.slice().buffer as ArrayBuffer], `${book.title}.epub`, {
          type: "application/epub+zip",
        });
        const element = document.createElement(
          "foliate-view",
        ) as FoliateViewElement;
        element.style.display = "block";
        element.style.width = "100%";
        element.style.height = "100%";
        containerRef.current?.appendChild(element);
        view = element;
        viewRef.current = element;

        await element.open(file);
        if (cancelled) return;
        element.renderer?.setStyles?.(epubStyles(fontSizeRef.current));
        setToc(normalizeFoliateToc(element.book?.toc ?? []));

        element.addEventListener("relocate", (event) => {
          const detail = (event as CustomEvent<FoliateLocation>).detail;
          const fraction = clampFraction(
            typeof detail?.fraction === "number" ? detail.fraction : 0,
          );
          setPercent(Math.round(fraction * 100));
          const progress = serializeProgress({
            kind: "epub",
            cfi: detail?.cfi || undefined,
            fraction,
          });
          if (saveTimer) window.clearTimeout(saveTimer);
          saveTimer = window.setTimeout(() => {
            void saveProgress(book.id, progress).catch((saveError) => {
              console.warn("保存阅读进度失败", saveError);
            });
          }, 400);
        });

        element.addEventListener("load", (event) => {
          const doc = (event as CustomEvent<{ doc: Document }>).detail?.doc;
          if (doc) doc.addEventListener("keydown", handleKey);
        });

        const saved = parseProgress(book.progress, "epub");
        if (saved && saved.kind === "epub") {
          try {
            await element.init({
              lastLocation: saved.cfi ?? { fraction: saved.fraction },
            });
          } catch (initialError) {
            console.warn("按 CFI 恢复进度失败，改用百分比", initialError);
            await element.init({ lastLocation: { fraction: saved.fraction } });
          }
        } else {
          await element.init({});
        }
        if (cancelled) return;
        keyHandler = handleKey;
        window.addEventListener("keydown", handleKey);
        setLoading(false);
      } catch (openError) {
        if (cancelled) return;
        console.error("打开 EPUB 失败", openError);
        setError(
          openError instanceof Error
            ? openError.message
            : "打开 EPUB 失败，文件可能已损坏",
        );
        setLoading(false);
      }
    }

    void start();

    return () => {
      cancelled = true;
      if (saveTimer) window.clearTimeout(saveTimer);
      if (keyHandler) window.removeEventListener("keydown", keyHandler);
      view?.close();
      view?.remove();
      viewRef.current = null;
    };
  }, [book.id]);

  const applyFontSize = useCallback((next: number) => {
    const clamped = Math.min(MAX_FONT, Math.max(MIN_FONT, next));
    fontSizeRef.current = clamped;
    setFontSize(clamped);
    viewRef.current?.renderer?.setStyles?.(epubStyles(clamped));
  }, []);

  const handleSelectToc = useCallback((entry: TocEntry) => {
    if (typeof entry.target === "string") {
      void viewRef.current?.goTo(entry.target);
    }
    setTocOpen(false);
  }, []);

  const controls = (
    <>
      <button
        type="button"
        aria-label="减小字号"
        onClick={() => applyFontSize(fontSize - FONT_STEP)}
        disabled={fontSize <= MIN_FONT}
        className="rounded-md border border-stone-200 px-2 py-1 text-sm text-stone-600 hover:bg-stone-100 disabled:opacity-40"
      >
        A−
      </button>
      <span className="w-10 text-center text-xs tabular-nums text-stone-500">
        {fontSize}%
      </span>
      <button
        type="button"
        aria-label="增大字号"
        onClick={() => applyFontSize(fontSize + FONT_STEP)}
        disabled={fontSize >= MAX_FONT}
        className="rounded-md border border-stone-200 px-2 py-1 text-sm text-stone-600 hover:bg-stone-100 disabled:opacity-40"
      >
        A+
      </button>
    </>
  );

  return (
    <ReaderLayout
      title={book.title}
      onBack={onBack}
      tocOpen={tocOpen}
      onToggleToc={() => setTocOpen((open) => !open)}
      tocEntries={toc}
      onSelectToc={handleSelectToc}
      percent={percent}
      controls={loading || error ? undefined : controls}
    >
      <div className="h-full w-full bg-stone-100">
        <div ref={containerRef} className="h-full w-full" />
      </div>

      {!loading && !error && (
        <PageNavButtons
          onPrev={() => void viewRef.current?.goLeft()}
          onNext={() => void viewRef.current?.goRight()}
        />
      )}

      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-stone-100 text-sm text-stone-500">
          正在打开…
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-stone-100 px-6 text-center">
          <p className="text-base font-medium text-stone-800">无法打开这本书</p>
          <p className="max-w-md text-sm text-stone-500">{error}</p>
          <button
            type="button"
            onClick={onBack}
            className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700"
          >
            返回书架
          </button>
        </div>
      )}
    </ReaderLayout>
  );
}

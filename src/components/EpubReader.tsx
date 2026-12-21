import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readBookBytes } from "../lib/api";
import { ebookFileFromBytes } from "../lib/bytes";
import { normalizeHardWrappedParagraphs } from "../lib/reflow";
import {
  clampFraction,
  parseProgress,
  progressPercent,
  serializeProgress,
  type ReadingProgress,
} from "../lib/progress";
import type { Book } from "../lib/types";
import { usePersistProgress } from "../lib/usePersistProgress";
import { clampFontSize, FontSizeControls } from "./FontSizeControls";
import { useTheme } from "./ThemeProvider";
import {
  PageNavButtons,
  ReaderLayout,
  ReaderStatusOverlay,
} from "./ReaderLayout";
import type { TocEntry } from "./TocSidebar";

interface FoliateLocation {
  cfi?: string;
  fraction?: number;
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
  resolveNavigation?(target: string): { index: number } | undefined;
  goLeft(): Promise<void>;
  goRight(): Promise<void>;
  close(): void;
  book?: { toc?: FoliateTocItem[]; transformTarget?: EventTarget };
  renderer?: HTMLElement & { setStyles?(styles: string): void };
}

function epubStyles(fontSize: number, dark: boolean): string {
  const base = `
    @namespace epub "http://www.idpf.org/2007/ops";
    html {
      font-size: ${fontSize}% !important;
      line-break: strict;
      word-break: normal;
    }
    body { line-height: 1.7; }
    p, li, blockquote, dd {
      line-height: 1.7;
      text-align: justify !important;
      word-break: normal !important;
      line-break: strict !important;
    }
    pre { white-space: pre-wrap !important; }
  `;
  if (!dark) return base;
  return `${base}
    html {
      background-color: #1c1917 !important;
      color: #e7e5e4 !important;
    }
    body {
      background-color: #1c1917 !important;
      color: #e7e5e4 !important;
    }
    body *:not(img):not(svg):not(svg *):not(video):not(canvas):not(image) {
      color: #e7e5e4 !important;
      background-color: transparent !important;
    }
    body a, body a * { color: #93c5fd !important; }
    body mark {
      background-color: #713f12 !important;
      color: #fef3c7 !important;
    }
    hr { border-color: #44403c !important; }
    ::selection { background-color: #57534e; color: #fafaf9; }
  `;
}

function configurePaginator(view: FoliateViewElement) {
  const renderer = view.renderer;
  if (!renderer?.style) return;
  // Set the custom properties on the paginator host itself. Setting the
  // `max-column-count` attribute only updates `--_max-column-count` on the
  // inner element, while `--_max-column-count-spread` / `--_max-width` are
  // derived from the host's values, so attributes alone leave the default
  // 720px / 2-column limit in place.
  renderer.style.setProperty("--_max-column-count", "1");
  renderer.style.setProperty("--_max-inline-size", "4000px");
  renderer.style.setProperty("--_max-block-size", "4000px");
  renderer.style.setProperty("--_gap", "2%");
  renderer.style.setProperty("--_margin", "24px");
}

function attachReflow(view: FoliateViewElement): () => void {
  const target = view.book?.transformTarget;
  if (!target) return () => {};
  const onData = (event: Event) => {
    const detail = (
      event as CustomEvent<{ data: unknown; type?: string }>
    ).detail;
    if (!detail || !/xhtml|html/i.test(detail.type ?? "")) return;
    detail.data = Promise.resolve(detail.data).then((data) =>
      typeof data === "string" ? normalizeHardWrappedParagraphs(data) : data,
    );
  };
  target.addEventListener("data", onData);
  return () => target.removeEventListener("data", onData);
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
  const { resolvedTheme } = useTheme();
  const darkRef = useRef(resolvedTheme === "dark");
  const [fontSize, setFontSize] = useState(100);
  const [toc, setToc] = useState<TocEntry[]>([]);
  const [tocOpen, setTocOpen] = useState(false);
  const [progress, setProgress] = useState<ReadingProgress | null>(() =>
    parseProgress(book.progress, "epub"),
  );
  const [serializedProgress, setSerializedProgress] = useState<string | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  usePersistProgress(book.id, serializedProgress);

  useEffect(() => {
    darkRef.current = resolvedTheme === "dark";
    viewRef.current?.renderer?.setStyles?.(
      epubStyles(fontSizeRef.current, darkRef.current),
    );
  }, [resolvedTheme]);

  useEffect(() => {
    let cancelled = false;
    let view: FoliateViewElement | null = null;
    let keyHandler: ((event: KeyboardEvent) => void) | null = null;
    let detachReflow: (() => void) | null = null;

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
        const file = ebookFileFromBytes(bytes, book.title);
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
        configurePaginator(element);
        detachReflow = attachReflow(element);
        element.renderer?.setStyles?.(
          epubStyles(fontSizeRef.current, darkRef.current),
        );
        setToc(normalizeFoliateToc(element.book?.toc ?? []));

        element.addEventListener("relocate", (event) => {
          const detail = (event as CustomEvent<FoliateLocation>).detail;
          const fraction = clampFraction(
            typeof detail?.fraction === "number" ? detail.fraction : 0,
          );
          const nextProgress: ReadingProgress = {
            kind: "epub",
            cfi: detail?.cfi || undefined,
            fraction,
          };
          setProgress(nextProgress);
          setSerializedProgress(serializeProgress(nextProgress));
        });

        element.addEventListener("load", (event) => {
          const doc = (event as CustomEvent<{ doc: Document }>).detail?.doc;
          if (doc) doc.addEventListener("keydown", handleKey);
        });

        const saved = parseProgress(book.progress, "epub");
        if (saved && saved.kind === "epub") {
          const cfiUsable =
            saved.cfi !== undefined &&
            element.resolveNavigation?.(saved.cfi) !== undefined;
          await element.init({
            lastLocation: cfiUsable ? saved.cfi : { fraction: saved.fraction },
          });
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
      if (keyHandler) window.removeEventListener("keydown", keyHandler);
      detachReflow?.();
      view?.close();
      view?.remove();
      viewRef.current = null;
    };
  }, [book.id]);

  const applyFontSize = useCallback((next: number) => {
    const clamped = clampFontSize(next);
    fontSizeRef.current = clamped;
    setFontSize(clamped);
    viewRef.current?.renderer?.setStyles?.(
      epubStyles(clamped, darkRef.current),
    );
  }, []);

  const handleSelectToc = useCallback((entry: TocEntry) => {
    if (typeof entry.target === "string") {
      void viewRef.current?.goTo(entry.target);
    }
    setTocOpen(false);
  }, []);

  const percent = useMemo(
    () => progressPercent(progress),
    [progress],
  );

  const controls = (
    <FontSizeControls fontSize={fontSize} onChange={applyFontSize} />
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
      <div className="h-full w-full bg-stone-100 dark:bg-stone-900">
        <div ref={containerRef} className="h-full w-full" />
      </div>

      {!loading && !error && (
        <PageNavButtons
          onPrev={() => void viewRef.current?.goLeft()}
          onNext={() => void viewRef.current?.goRight()}
        />
      )}

      {(loading || error) && (
        <ReaderStatusOverlay
          status={error ? "error" : "loading"}
          error={error}
          onBack={onBack}
        />
      )}
    </ReaderLayout>
  );
}

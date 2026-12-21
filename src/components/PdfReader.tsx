import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  RenderTask,
} from "pdfjs-dist";
import { useCallback, useEffect, useRef, useState } from "react";
import { readBookBytes, saveProgress } from "../lib/api";
import {
  clampPage,
  parseProgress,
  progressPercent,
  serializeProgress,
  stepZoomScale,
  type ZoomMode,
} from "../lib/progress";
import type { Book } from "../lib/types";
import { PageNavButtons, ReaderLayout } from "./ReaderLayout";
import type { TocEntry } from "./TocSidebar";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfOutlineItem {
  title: string;
  dest: string | unknown[] | null;
  items?: PdfOutlineItem[] | null;
}

async function resolvePdfOutline(
  pdf: PDFDocumentProxy,
  items: PdfOutlineItem[] | null | undefined,
): Promise<TocEntry[]> {
  if (!items || items.length === 0) return [];
  const entries: TocEntry[] = [];
  for (const item of items) {
    let pageNumber: number | null = null;
    try {
      let destination = item.dest;
      if (typeof destination === "string") {
        destination = await pdf.getDestination(destination);
      }
      if (Array.isArray(destination) && destination.length > 0) {
        const first = destination[0];
        if (typeof first === "number" && Number.isFinite(first)) {
          pageNumber = first + 1;
        } else if (first && typeof first === "object" && "num" in first) {
          pageNumber = (await pdf.getPageIndex(first as { num: number; gen: number })) + 1;
        }
      }
    } catch (error) {
      console.warn("解析 PDF 目录项失败", error);
    }
    entries.push({
      label: item.title?.trim() || "未命名章节",
      target: pageNumber,
      children: await resolvePdfOutline(pdf, item.items),
    });
  }
  return entries;
}

interface PdfReaderProps {
  book: Book;
  onBack: () => void;
}

export function PdfReader({ book, onBack }: PdfReaderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(1);
  const [zoomMode, setZoomMode] = useState<ZoomMode>("fit-width");
  const [zoomScale, setZoomScale] = useState(1);
  const [toc, setToc] = useState<TocEntry[]>([]);
  const [tocOpen, setTocOpen] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: PDFDocumentLoadingTask | null = null;

    async function start() {
      setError(null);
      setLoading(true);
      setToc([]);
      try {
        const bytes = await readBookBytes(book);
        if (cancelled) return;
        loadingTask = pdfjsLib.getDocument({ data: bytes });
        const document = await loadingTask.promise;
        if (cancelled) {
          void loadingTask.destroy();
          return;
        }
        const saved = parseProgress(book.progress, "pdf");
        if (saved && saved.kind === "pdf") {
          setPage(clampPage(saved.page, document.numPages));
          setZoomMode(saved.zoomMode);
          setZoomScale(saved.zoomScale);
        }
        setNumPages(document.numPages);
        setPdf(document);
        setLoading(false);
        const outline = (await document.getOutline()) as PdfOutlineItem[] | null;
        if (!cancelled) setToc(await resolvePdfOutline(document, outline));
      } catch (openError) {
        if (cancelled) return;
        console.error("打开 PDF 失败", openError);
        setError(
          openError instanceof Error
            ? openError.message
            : "打开 PDF 失败，文件可能已损坏",
        );
        setLoading(false);
      }
    }

    void start();

    return () => {
      cancelled = true;
      void loadingTask?.destroy();
      setPdf(null);
    };
  }, [book.id]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const update = () => {
      const rect = element.getBoundingClientRect();
      setSize({ width: rect.width, height: rect.height });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!pdf || size.width === 0 || size.height === 0) return;
    let cancelled = false;
    let renderTask: RenderTask | null = null;

    (async () => {
      const pdfPage = await pdf.getPage(page);
      if (cancelled) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const base = pdfPage.getViewport({ scale: 1 });
      const availableWidth = Math.max(80, size.width - 48);
      const availableHeight = Math.max(80, size.height - 48);
      const fitWidth = availableWidth / base.width;
      const fitPage = Math.min(fitWidth, availableHeight / base.height);
      const scale =
        zoomMode === "fit-width"
          ? fitWidth
          : zoomMode === "fit-page"
            ? fitPage
            : fitWidth * zoomScale;
      const dpr = window.devicePixelRatio || 1;
      const viewport = pdfPage.getViewport({ scale: scale * dpr });
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      canvas.style.width = `${Math.max(1, Math.floor(viewport.width / dpr))}px`;
      canvas.style.height = `${Math.max(1, Math.floor(viewport.height / dpr))}px`;
      const context = canvas.getContext("2d");
      if (!context) return;
      renderTask = pdfPage.render({
        canvas: null,
        canvasContext: context,
        viewport,
      });
      await renderTask.promise;
    })().catch((renderError) => {
      if (
        cancelled ||
        (renderError instanceof Error &&
          renderError.name === "RenderingCancelledException")
      ) {
        return;
      }
      console.error("渲染 PDF 页面失败", renderError);
      setError("渲染这一页失败，请尝试重新打开");
    });

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdf, page, zoomMode, zoomScale, size.width, size.height]);

  useEffect(() => {
    if (!pdf) return;
    const progress = serializeProgress({
      kind: "pdf",
      page,
      zoomMode,
      zoomScale,
    });
    const timer = window.setTimeout(() => {
      void saveProgress(book.id, progress).catch((saveError) => {
        console.warn("保存阅读进度失败", saveError);
      });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [pdf, book.id, page, zoomMode, zoomScale]);

  useEffect(() => {
    if (!pdf) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "PageDown" || event.key === "ArrowRight" || event.key === " ") {
        event.preventDefault();
        setPage((current) => clampPage(current + 1, numPages));
      } else if (event.key === "PageUp" || event.key === "ArrowLeft") {
        event.preventDefault();
        setPage((current) => clampPage(current - 1, numPages));
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [pdf, numPages]);

  const handleSelectToc = useCallback(
    (entry: TocEntry) => {
      if (typeof entry.target === "number") {
        setPage(clampPage(entry.target, numPages));
      }
      setTocOpen(false);
    },
    [numPages],
  );

  const zoomIn = () => {
    if (zoomMode === "custom") setZoomScale(stepZoomScale(zoomScale, 1));
    else {
      setZoomMode("custom");
      setZoomScale(1.1);
    }
  };

  const zoomOut = () => {
    if (zoomMode === "custom") setZoomScale(stepZoomScale(zoomScale, -1));
    else {
      setZoomMode("custom");
      setZoomScale(0.9);
    }
  };

  const percent = progressPercent(
    { kind: "pdf", page, zoomMode, zoomScale },
    numPages,
  );

  const modeButton = (mode: ZoomMode, label: string) => (
    <button
      type="button"
      onClick={() => setZoomMode(mode)}
      className={`rounded-md px-2 py-1 text-xs font-medium ${
        zoomMode === mode
          ? "bg-stone-900 text-white"
          : "border border-stone-200 text-stone-600 hover:bg-stone-100"
      }`}
    >
      {label}
    </button>
  );

  const controls = (
    <>
      {modeButton("fit-width", "适宽")}
      {modeButton("fit-page", "适页")}
      <button
        type="button"
        aria-label="缩小"
        onClick={zoomOut}
        className="rounded-md border border-stone-200 px-2 py-1 text-xs text-stone-600 hover:bg-stone-100"
      >
        −
      </button>
      <span className="w-12 text-center text-xs tabular-nums text-stone-500">
        {zoomMode === "custom" ? `${Math.round(zoomScale * 100)}%` : zoomMode === "fit-width" ? "适宽" : "适页"}
      </span>
      <button
        type="button"
        aria-label="放大"
        onClick={zoomIn}
        className="rounded-md border border-stone-200 px-2 py-1 text-xs text-stone-600 hover:bg-stone-100"
      >
        +
      </button>
      <span className="ml-2 text-xs tabular-nums text-stone-500">
        {page} / {numPages}
      </span>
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
      <div
        ref={containerRef}
        className="h-full w-full overflow-auto bg-stone-200/70 p-6"
      >
        <div className="flex min-h-full min-w-full items-center justify-center">
          <canvas
            ref={canvasRef}
            className="block rounded-sm bg-white shadow-md"
          />
        </div>
      </div>

      {!loading && !error && numPages > 0 && (
        <PageNavButtons
          onPrev={() => setPage((current) => clampPage(current - 1, numPages))}
          onNext={() => setPage((current) => clampPage(current + 1, numPages))}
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

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { readBookText } from "../lib/api";
import {
  parseProgress,
  progressPercent,
  serializeProgress,
  type TxtProgress,
} from "../lib/progress";
import type { Book } from "../lib/types";
import {
  chunkText,
  estimateChunkHeight,
  scrollFraction,
  scrollTopForFraction,
} from "../lib/txt";
import { usePersistProgress } from "../lib/usePersistProgress";
import { FontSizeControls } from "./FontSizeControls";
import {
  PageNavButtons,
  ReaderLayout,
  ReaderStatusOverlay,
} from "./ReaderLayout";

const CHUNK_SIZE = 6000;
const BASE_FONT_PX = 16;
const LINE_HEIGHT = 1.7;

interface TxtReaderProps {
  book: Book;
  onBack: () => void;
}

export function TxtReader({ book, onBack }: TxtReaderProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fontSize, setFontSize] = useState(100);
  const [progress, setProgress] = useState<TxtProgress | null>(() => {
    const saved = parseProgress(book.progress, "txt");
    return saved && saved.kind === "txt" ? saved : null;
  });
  const [serializedProgress, setSerializedProgress] = useState<string | null>(
    null,
  );
  const [containerWidth, setContainerWidth] = useState(0);
  const lastFractionRef = useRef(progress?.fraction ?? 0);

  usePersistProgress(book.id, serializedProgress);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const content = await readBookText(book.id);
        if (cancelled) return;
        setText(content);
        setLoading(false);
      } catch (loadError) {
        if (cancelled) return;
        console.error("打开 TXT 失败", loadError);
        setError(
          loadError instanceof Error
            ? loadError.message
            : "打开 TXT 失败，文件可能已损坏",
        );
        setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [book.id]);

  useEffect(() => {
    const element = scrollerRef.current;
    if (!element) return;
    const update = () => setContainerWidth(element.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const element = scrollerRef.current;
    if (!element || text === null) return;
    const apply = () => {
      element.scrollTop = scrollTopForFraction(
        lastFractionRef.current,
        element.scrollHeight,
        element.clientHeight,
      );
    };
    apply();
    const frame = window.requestAnimationFrame(apply);
    return () => window.cancelAnimationFrame(frame);
  }, [text, fontSize, containerWidth]);

  const handleScroll = useCallback(() => {
    const element = scrollerRef.current;
    if (!element) return;
    const fraction = scrollFraction(
      element.scrollTop,
      element.scrollHeight,
      element.clientHeight,
    );
    lastFractionRef.current = fraction;
    const next: TxtProgress = { kind: "txt", fraction };
    setProgress(next);
    setSerializedProgress(serializeProgress(next));
  }, []);

  const scrollByPage = useCallback((direction: 1 | -1) => {
    const element = scrollerRef.current;
    if (!element) return;
    const delta = Math.max(80, element.clientHeight * 0.9) * direction;
    element.scrollBy({ top: delta, behavior: "smooth" });
  }, []);

  useEffect(() => {
    if (loading || error || text === null) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("button, input, textarea, select, a")) return;
      if (
        event.key === "PageDown" ||
        event.key === "ArrowRight" ||
        event.key === "ArrowDown" ||
        event.key === " "
      ) {
        event.preventDefault();
        scrollByPage(1);
      } else if (
        event.key === "PageUp" ||
        event.key === "ArrowLeft" ||
        event.key === "ArrowUp"
      ) {
        event.preventDefault();
        scrollByPage(-1);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [loading, error, text, scrollByPage]);

  const chunks = useMemo(
    () => (text !== null ? chunkText(text, CHUNK_SIZE) : []),
    [text],
  );
  const fontSizePx = (BASE_FONT_PX * fontSize) / 100;
  const lineHeightPx = fontSizePx * LINE_HEIGHT;
  const charsPerLine = Math.max(
    1,
    ((containerWidth || 800) * 0.96) / fontSizePx,
  );

  const content = useMemo(
    () =>
      chunks.map((chunk, index) => {
        const style: CSSProperties = {
          whiteSpace: "pre-wrap",
          overflowWrap: "break-word",
          textAlign: "justify",
          fontSize: `${fontSizePx}px`,
          lineHeight: LINE_HEIGHT,
          contentVisibility: "auto",
          containIntrinsicSize: `auto ${estimateChunkHeight(
            chunk,
            charsPerLine,
            lineHeightPx,
          )}px`,
        };
        return (
          <div key={index} style={style}>
            {chunk}
          </div>
        );
      }),
    [chunks, charsPerLine, fontSizePx, lineHeightPx],
  );

  const percent = progressPercent(progress);

  const controls = (
    <FontSizeControls fontSize={fontSize} onChange={setFontSize} />
  );

  return (
    <ReaderLayout
      title={book.title}
      onBack={onBack}
      tocOpen={false}
      onToggleToc={() => {}}
      tocEntries={[]}
      onSelectToc={() => {}}
      percent={percent}
      controls={loading || error ? undefined : controls}
      showToc={false}
    >
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="h-full w-full overflow-y-auto bg-stone-100 text-stone-900 dark:bg-stone-900 dark:text-stone-200"
      >
        {text !== null && (
          <div className="px-[2%] py-6">{content}</div>
        )}
      </div>

      {!loading && !error && text !== null && (
        <PageNavButtons
          onPrev={() => scrollByPage(-1)}
          onNext={() => scrollByPage(1)}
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

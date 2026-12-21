import { useCallback, useEffect, useRef } from "react";
import { saveProgress } from "./api";

function persist(bookId: string, serializedProgress: string) {
  void saveProgress(bookId, serializedProgress).catch((error) => {
    console.warn("保存阅读进度失败", error);
  });
}

export function usePersistProgress(
  bookId: string,
  serializedProgress: string | null,
  delayMs = 400,
) {
  const pendingRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const cancelTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const flush = useCallback(() => {
    cancelTimer();
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (pending) persist(bookId, pending);
  }, [bookId, cancelTimer]);

  useEffect(() => {
    if (!serializedProgress) return;
    pendingRef.current = serializedProgress;
    cancelTimer();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      flush();
    }, delayMs);
  }, [bookId, serializedProgress, delayMs, cancelTimer, flush]);

  // Persist the latest pending progress when the reader unmounts or switches
  // books so a quick back navigation doesn't drop the last update.
  useEffect(() => () => flush(), [bookId, flush]);
}

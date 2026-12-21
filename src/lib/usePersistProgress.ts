import { useEffect, useRef } from "react";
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

  useEffect(() => {
    if (!serializedProgress) return;
    pendingRef.current = serializedProgress;
    const timer = window.setTimeout(() => {
      pendingRef.current = null;
      persist(bookId, serializedProgress);
    }, delayMs);
    return () => {
      window.clearTimeout(timer);
      if (pendingRef.current) {
        const pending = pendingRef.current;
        pendingRef.current = null;
        persist(bookId, pending);
      }
    };
  }, [bookId, serializedProgress, delayMs]);
}

import type { BookFormat } from "./types";

export type ZoomMode = "fit-width" | "fit-page" | "custom";

export interface EpubProgress {
  kind: "epub";
  cfi?: string;
  fraction: number;
}

export interface PdfProgress {
  kind: "pdf";
  page: number;
  zoomMode: ZoomMode;
  zoomScale: number;
}

export interface TxtProgress {
  kind: "txt";
  fraction: number;
}

export type ReadingProgress = EpubProgress | PdfProgress | TxtProgress;

export const ZOOM_MODES: ZoomMode[] = ["fit-width", "fit-page", "custom"];
export const MIN_ZOOM_SCALE = 0.5;
export const MAX_ZOOM_SCALE = 4;

export function serializeProgress(progress: ReadingProgress): string {
  return JSON.stringify(progress);
}

export function parseProgress(
  raw: string | null | undefined,
  format: BookFormat,
): ReadingProgress | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;

  if (format === "epub") {
    if (record.kind !== "epub") return null;
    if (typeof record.fraction !== "number" || !Number.isFinite(record.fraction)) {
      return null;
    }
    const fraction = clampFraction(record.fraction);
    const cfi =
      typeof record.cfi === "string" && record.cfi.length > 0
        ? record.cfi
        : undefined;
    return cfi
      ? { kind: "epub", cfi, fraction }
      : { kind: "epub", fraction };
  }

  if (format === "txt") {
    if (record.kind !== "txt") return null;
    if (typeof record.fraction !== "number" || !Number.isFinite(record.fraction)) {
      return null;
    }
    return { kind: "txt", fraction: clampFraction(record.fraction) };
  }

  if (record.kind !== "pdf") return null;
  if (typeof record.page !== "number" || !Number.isFinite(record.page)) {
    return null;
  }
  const page = Math.max(1, Math.floor(record.page));
  const zoomMode = ZOOM_MODES.includes(record.zoomMode as ZoomMode)
    ? (record.zoomMode as ZoomMode)
    : "fit-width";
  const zoomScale =
    typeof record.zoomScale === "number" && Number.isFinite(record.zoomScale)
      ? clampZoomScale(record.zoomScale)
      : 1;
  return { kind: "pdf", page, zoomMode, zoomScale };
}

export function clampFraction(fraction: number): number {
  return Math.min(1, Math.max(0, fraction));
}

export function clampPage(page: number, numPages: number): number {
  if (!Number.isFinite(numPages) || numPages < 1) return 1;
  return Math.min(numPages, Math.max(1, Math.floor(page)));
}

export function clampZoomScale(scale: number): number {
  const clamped = Math.min(MAX_ZOOM_SCALE, Math.max(MIN_ZOOM_SCALE, scale));
  return Math.round(clamped * 100) / 100;
}

export function stepZoomScale(scale: number, direction: 1 | -1): number {
  return clampZoomScale(scale + direction * 0.1);
}

export function progressPercent(
  progress: ReadingProgress | null,
  totalPages = 0,
): number {
  if (!progress) return 0;
  if (progress.kind === "epub" || progress.kind === "txt") {
    return Math.round(clampFraction(progress.fraction) * 100);
  }
  if (totalPages < 1) return 0;
  return Math.round((clampPage(progress.page, totalPages) / totalPages) * 100);
}

export interface FoliateBook {
  metadata?: Record<string, unknown>;
  toc?: unknown[];
  getCover?: () => Promise<Blob | null | undefined>;
}

export function makeBook(file: File | string): Promise<FoliateBook>;
export class UnsupportedTypeError extends Error {}
export class NotFoundError extends Error {}
export class ResponseError extends Error {}

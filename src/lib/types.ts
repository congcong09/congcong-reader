export type BookFormat = "epub" | "pdf" | "txt";

export type RejectionReason =
  | "unsupportedFormat"
  | "invalidEpub"
  | "drmProtected"
  | "invalidPdf"
  | "encryptedPdf"
  | "invalidTxt"
  | "readFailed";

export interface Book {
  id: string;
  format: BookFormat;
  title: string;
  author: string | null;
  coverDataUrl: string | null;
  importedAt: number;
  lastReadAt: number | null;
  progress: string | null;
  filePath: string;
}

export type ImportOutcome =
  | { kind: "imported"; book: Book }
  | { kind: "duplicate"; book: Book }
  | {
      kind: "rejected";
      fileName: string;
      reason: RejectionReason;
      detail: string | null;
    };

import type { Book, ImportOutcome, RejectionReason } from "./types";

const SUPPORTED_EXTENSIONS = ["epub", "pdf"];

export function isSupportedBookFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return SUPPORTED_EXTENSIONS.some((extension) => lower.endsWith(`.${extension}`));
}

const REJECTION_MESSAGES: Record<RejectionReason, string> = {
  unsupportedFormat: "只支持 EPUB 和 PDF 文件",
  invalidEpub: "EPUB 文件已损坏或格式不正确",
  drmProtected: "不支持带 DRM 加密的 EPUB",
  invalidPdf: "PDF 文件已损坏或格式不正确",
  readFailed: "读取文件失败",
};

export function rejectionMessage(reason: string): string {
  return REJECTION_MESSAGES[reason as RejectionReason] ?? "导入失败";
}

export interface RejectedFile {
  fileName: string;
  message: string;
}

export interface ImportSummary {
  imported: Book[];
  duplicates: Book[];
  rejected: RejectedFile[];
}

export function summarizeImport(outcomes: ImportOutcome[]): ImportSummary {
  const imported: Book[] = [];
  const duplicates: Book[] = [];
  const rejected: RejectedFile[] = [];
  for (const outcome of outcomes) {
    if (outcome.kind === "imported") imported.push(outcome.book);
    else if (outcome.kind === "duplicate") duplicates.push(outcome.book);
    else
      rejected.push({
        fileName: outcome.fileName,
        message: outcome.message || rejectionMessage(outcome.reason),
      });
  }
  return { imported, duplicates, rejected };
}

export function upsertBook(books: Book[], updated: Book): Book[] {
  const index = books.findIndex((book) => book.id === updated.id);
  if (index === -1) return [updated, ...books];
  const next = books.slice();
  next[index] = updated;
  return next;
}

export function describeImportSummary(summary: ImportSummary): string | null {
  const parts: string[] = [];
  if (summary.imported.length > 0) {
    parts.push(`已导入 ${summary.imported.length} 本`);
  }
  if (summary.duplicates.length > 0) {
    parts.push(`跳过 ${summary.duplicates.length} 本重复的书`);
  }
  if (summary.rejected.length > 0) {
    const details = summary.rejected
      .map((item) => `${item.fileName}：${item.message}`)
      .join("；");
    parts.push(`${summary.rejected.length} 个文件未导入（${details}）`);
  }
  return parts.length > 0 ? parts.join("，") : null;
}

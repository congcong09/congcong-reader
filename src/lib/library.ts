import type { Book, ImportOutcome, RejectionReason } from "./types";

const REJECTION_MESSAGES: Record<RejectionReason, string> = {
  unsupportedFormat: "只支持 EPUB、PDF 和 TXT 文件",
  invalidEpub: "EPUB 文件已损坏或格式不正确",
  drmProtected: "不支持带 DRM 加密的 EPUB",
  invalidPdf: "PDF 文件已损坏或格式不正确",
  encryptedPdf: "不支持加密的 PDF",
  invalidTxt: "TXT 文件为空或不是有效的文本文件",
  readFailed: "读取文件失败",
};

export function rejectionMessage(reason: string, detail?: string | null): string {
  if (reason === "readFailed" && detail) return `读取文件失败：${detail}`;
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
        message: rejectionMessage(outcome.reason, outcome.detail),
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
    parts.push(`跳过 ${summary.duplicates.length} 本已存在的书`);
  }
  if (summary.rejected.length > 0) {
    const details = summary.rejected
      .map((item) => `${item.fileName}：${item.message}`)
      .join("；");
    parts.push(`${summary.rejected.length} 个文件未导入（${details}）`);
  }
  return parts.length > 0 ? parts.join("，") : null;
}

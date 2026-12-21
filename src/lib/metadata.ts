export function formatLanguageMap(value: unknown): string | null {
  if (typeof value === "string") return value.trim() || null;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const preferred =
      record.zh ??
      record["zh-CN"] ??
      record.zh_cn ??
      record["zh-Hans"] ??
      record.en ??
      Object.values(record)[0];
    return typeof preferred === "string" ? preferred.trim() || null : null;
  }
  return null;
}

export function normalizeContributor(value: unknown): string | null {
  if (Array.isArray(value)) {
    const names = value
      .map(normalizeContributor)
      .filter((name): name is string => name !== null);
    return names.length > 0 ? names.join("、") : null;
  }
  if (typeof value === "string") return value.trim() || null;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if ("name" in record) return normalizeContributor(record.name);
    return formatLanguageMap(record);
  }
  return null;
}

export function normalizeTitle(value: unknown, fallback: string): string {
  return formatLanguageMap(value) ?? fallback;
}

export function formatAuthors(author: string | null): string {
  return author && author.trim().length > 0 ? author : "未知作者";
}

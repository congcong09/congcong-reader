import { clampFraction } from "./progress";

/**
 * Split raw text into blocks at line boundaries so very large files can be
 * rendered lazily with `content-visibility: auto`. `chunks.join("\n")`
 * reconstructs the original text.
 */
export function chunkText(text: string, maxChars = 6000): string[] {
  if (!text) return [];
  const lines = text.split("\n");
  const chunks: string[] = [];
  let current: string[] = [];
  let size = 0;

  const flush = () => {
    if (current.length > 0) {
      chunks.push(current.join("\n"));
      current = [];
      size = 0;
    }
  };

  for (const line of lines) {
    const added = current.length > 0 ? line.length + 1 : line.length;
    if (current.length > 0 && size + added > maxChars) {
      flush();
      current = [line];
      size = line.length;
    } else {
      current.push(line);
      size += added;
    }
  }
  flush();
  // Keep blank lines at the start of the following chunk so the block
  // boundary between chunks accounts for exactly one newline in the source.
  for (let index = 0; index < chunks.length - 1; index += 1) {
    while (chunks[index].endsWith("\n")) {
      chunks[index] = chunks[index].slice(0, -1);
      chunks[index + 1] = `\n${chunks[index + 1]}`;
    }
  }
  return chunks;
}

export function estimateChunkHeight(
  chunk: string,
  charsPerLine: number,
  lineHeightPx: number,
): number {
  const perLine = Math.max(1, Math.floor(charsPerLine));
  return chunk.split("\n").reduce((total, line) => {
    const length = Math.max(1, [...line].length);
    return total + Math.ceil(length / perLine) * lineHeightPx;
  }, 0);
}

export function scrollFraction(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number,
): number {
  const maxScroll = scrollHeight - clientHeight;
  if (!Number.isFinite(maxScroll) || maxScroll <= 0) return 0;
  return clampFraction(scrollTop / maxScroll);
}

export function scrollTopForFraction(
  fraction: number,
  scrollHeight: number,
  clientHeight: number,
): number {
  const maxScroll = Math.max(0, scrollHeight - clientHeight);
  return clampFraction(fraction) * maxScroll;
}

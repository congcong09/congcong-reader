export const MIN_FONT_SIZE = 80;
export const MAX_FONT_SIZE = 180;
export const FONT_SIZE_STEP = 10;

export function clampFontSize(size: number): number {
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(size)));
}

interface FontSizeControlsProps {
  fontSize: number;
  onChange: (next: number) => void;
}

export function FontSizeControls({
  fontSize,
  onChange,
}: FontSizeControlsProps) {
  return (
    <>
      <button
        type="button"
        aria-label="减小字号"
        onClick={() => onChange(clampFontSize(fontSize - FONT_SIZE_STEP))}
        disabled={fontSize <= MIN_FONT_SIZE}
        className="rounded-md border border-stone-200 px-2 py-1 text-sm text-stone-600 hover:bg-stone-100 disabled:opacity-40 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
      >
        A−
      </button>
      <span className="w-10 text-center text-xs tabular-nums text-stone-500 dark:text-stone-400">
        {fontSize}%
      </span>
      <button
        type="button"
        aria-label="增大字号"
        onClick={() => onChange(clampFontSize(fontSize + FONT_SIZE_STEP))}
        disabled={fontSize >= MAX_FONT_SIZE}
        className="rounded-md border border-stone-200 px-2 py-1 text-sm text-stone-600 hover:bg-stone-100 disabled:opacity-40 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
      >
        A+
      </button>
    </>
  );
}

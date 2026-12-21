export interface TocEntry {
  label: string;
  target: string | number | null;
  children: TocEntry[];
}

interface TocSidebarProps {
  entries: TocEntry[];
  onSelect: (entry: TocEntry) => void;
}

function TocList({
  entries,
  depth,
  onSelect,
}: {
  entries: TocEntry[];
  depth: number;
  onSelect: (entry: TocEntry) => void;
}) {
  return (
    <ul className="space-y-0.5">
      {entries.map((entry, index) => (
        <li key={`${depth}-${index}-${entry.label}`}>
          <button
            type="button"
            disabled={entry.target === null}
            onClick={() => onSelect(entry)}
            className="w-full rounded px-2 py-1.5 text-left text-sm text-stone-700 hover:bg-stone-200 disabled:cursor-default disabled:text-stone-400 disabled:hover:bg-transparent dark:text-stone-300 dark:hover:bg-stone-800 dark:disabled:text-stone-600 dark:disabled:hover:bg-transparent"
            style={{ paddingLeft: `${8 + depth * 14}px` }}
          >
            {entry.label}
          </button>
          {entry.children.length > 0 && (
            <TocList
              entries={entry.children}
              depth={depth + 1}
              onSelect={onSelect}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

export function TocSidebar({ entries, onSelect }: TocSidebarProps) {
  return (
    <aside className="flex w-72 shrink-0 flex-col border-r border-stone-200 bg-stone-50 dark:border-stone-800 dark:bg-stone-950">
      <div className="border-b border-stone-200 px-4 py-3 text-sm font-semibold text-stone-600 dark:border-stone-800 dark:text-stone-300">
        目录
      </div>
      <div className="flex-1 overflow-y-auto px-2 py-3">
        {entries.length === 0 ? (
          <p className="px-2 text-sm text-stone-400 dark:text-stone-500">这本书没有目录</p>
        ) : (
          <TocList entries={entries} depth={0} onSelect={onSelect} />
        )}
      </div>
    </aside>
  );
}

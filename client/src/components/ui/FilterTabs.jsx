// Category tabs with real counts. They scroll sideways on a phone instead of wrapping
// into three rows, and every tab keeps the same height so the card does not jump.
export default function FilterTabs({ tabs, value, onChange, label = 'Categories', className = '' }) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={`no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto rounded-[12px] border border-line bg-paper-2 p-1 ${className}`}
    >
      {tabs.map((tab) => {
        const active = tab.key === value;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.key)}
            className={`focus-ring group flex shrink-0 items-center gap-2 rounded-[9px] px-3 py-2 text-xs font-semibold transition-colors duration-200 ${
              active
                ? 'bg-brand-600 text-white'
                : 'text-ink-soft hover:bg-white hover:text-ink'
            }`}
          >
            {tab.dot ? (
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-white/90' : tab.dot}`}
              />
            ) : null}
            {tab.label}
            {tab.count !== undefined && tab.count !== null ? (
              <span
                className={`tabular rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                  active ? 'bg-white/20 text-white' : 'bg-white text-muted ring-1 ring-line'
                }`}
              >
                {tab.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

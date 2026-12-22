import { Loader2, Search, X } from 'lucide-react';

// Live search on every list. Typing is still debounced by the page; this component
// only owns the look, the clear button, and the small spinner while an answer is on
// its way.
export default function SearchInput({
  value = '',
  onChange,
  placeholder = 'Search',
  loading = false,
  label,
  className = '',
  id = 'page-search',
  ...rest
}) {
  const handleChange = (event) => onChange?.(event);

  return (
    <div className={`relative ${className}`}>
      <label className="sr-only" htmlFor={id}>
        {label || placeholder}
      </label>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      <input
        id={id}
        type="search"
        value={value}
        onChange={handleChange}
        placeholder={placeholder}
        aria-label={label || placeholder}
        className="focus-ring h-11 w-full rounded-[12px] border border-line-strong bg-white pl-10 pr-10 text-sm text-ink transition placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
        {...rest}
      />
      <span className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center">
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-label="Searching" />
        ) : value ? (
          <button
            type="button"
            onClick={() => onChange?.({ target: { value: '' } })}
            aria-label="Clear search"
            className="focus-ring rounded-lg p-1 text-muted transition-colors hover:bg-paper hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </span>
    </div>
  );
}

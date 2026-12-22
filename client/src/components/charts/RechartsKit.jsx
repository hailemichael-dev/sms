import { C } from './palette';

export function ChartTooltip({ active, payload, label, labelFormatter, formatValue = (v) => v, hideZero = false }) {
  if (!active || !payload?.length) return null;
  const rows = payload.filter((item) => !hideZero || Number(item.value) !== 0);
  if (!rows.length) return null;
  const heading = labelFormatter ? labelFormatter(label, payload) : label;

  return (
    <div className="min-w-[150px] rounded-[14px] border border-line bg-white px-3.5 py-3 text-xs shadow-[0_18px_40px_-20px_rgba(37,99,235,0.4)]">
      {heading !== undefined && heading !== null && heading !== '' ? (
        <p className="mb-2 font-semibold text-ink">{heading}</p>
      ) : null}
      <div className="space-y-1.5">
        {rows.map((item, index) => (
          <div key={`${item.dataKey ?? item.name ?? index}`} className="flex items-center justify-between gap-5">
            <span className="flex items-center gap-2 text-ink-soft">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: item.color || item.payload?.fill || item.fill || C.cobalt }}
              />
              {item.name}
            </span>
            <span className="tabular font-mono text-[11.5px] font-semibold text-ink">
              {formatValue(item.value, item)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

import { BarChart3 } from 'lucide-react';
import Card, { CardBody, CardHeader } from '../ui/Card';
import { Skeleton } from '../ui/Skeleton';

export function ChartCard({ title, subtitle, kicker, icon, action, tone, className = '', bodyClassName = '', children, footer }) {
  return (
    <Card className={`flex flex-col overflow-hidden ${className}`}>
      <CardHeader title={title} subtitle={subtitle} kicker={kicker} icon={icon} action={action} tone={tone} />
      <CardBody className={`flex-1 ${bodyClassName}`}>{children}</CardBody>
      {footer ? <div className="border-t border-line/80 px-5 py-3 text-xs text-muted sm:px-6">{footer}</div> : null}
    </Card>
  );
}

export function ChartEmpty({ message = 'No data recorded yet.', height = 240 }) {
  return (
    <div
      className="flex flex-col items-center justify-center rounded-[16px] border border-dashed border-line-strong bg-paper-2/70 px-6 text-center"
      style={{ height }}
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-500">
        <BarChart3 className="h-5 w-5" />
      </span>
      <p className="mt-3 text-[13px] font-semibold text-ink-soft">Nothing to chart yet</p>
      <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted">{message}</p>
    </div>
  );
}

export function ChartSkeleton({ height = 240 }) {
  return (
    <div className="flex flex-col justify-end gap-3" style={{ height }}>
      <div className="flex flex-1 items-end gap-2">
        {[42, 68, 55, 80, 62, 90, 74].map((h, i) => (
          <Skeleton key={i} className="flex-1 rounded-[6px]" style={{ height: `${h}%` }} />
        ))}
      </div>
      <Skeleton className="h-3 w-32" />
    </div>
  );
}

export function Legend({ items = [], className = '' }) {
  return (
    <ul className={`flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-soft ${className}`}>
      {items.map((item) => (
        <li key={item.key ?? item.label} className="flex min-w-0 items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
          <span className="truncate">{item.label}</span>
          {item.value !== undefined ? (
            <span className="tabular font-mono text-[11px] font-semibold text-ink">{item.value}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

// Compact legend with values for donut / fan cards.
export function LegendRows({ items = [], className = '', formatValue = (v) => v, columns = 1 }) {
  return (
    <ul className={`grid gap-x-5 gap-y-2.5 ${columns === 2 ? 'grid-cols-2' : 'grid-cols-1'} ${className}`}>
      {items.map((item) => (
        <li key={item.key ?? item.label} className="flex min-w-0 items-center gap-2.5 text-xs">
          <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: item.color }} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-ink-soft">{item.label}</span>
          <span className="tabular font-mono text-[11.5px] font-semibold text-ink">{formatValue(item.value)}</span>
          {item.share !== undefined ? (
            <span className="tabular w-9 text-right font-mono text-[11px] text-muted">{item.share}%</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

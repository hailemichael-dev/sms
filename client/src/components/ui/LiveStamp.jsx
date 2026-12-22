import { Radio } from 'lucide-react';
import { useLiveTimestamp } from '../../lib/useNow';

export default function LiveStamp({ updatedAt, label = 'Live', className = '' }) {
  const ago = useLiveTimestamp(updatedAt);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-line bg-paper-2 px-2.5 py-1 text-[11px] font-semibold text-ink-soft ${className}`}
      title={updatedAt ? `Last updated ${new Date(updatedAt).toLocaleString()}` : 'Waiting for the first update'}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-teal" aria-hidden="true" />
      <Radio className="h-3 w-3 text-muted" />
      {label}
      {ago ? <span className="font-normal text-muted">· {ago}</span> : null}
    </span>
  );
}

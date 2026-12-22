import { CircleCheck } from 'lucide-react';
import { meterState } from '../../lib/validation';

const BAR = ['bg-coral', 'bg-coral', 'bg-gold-500', 'bg-teal', 'bg-brand-600'];
const TEXT = ['text-coral', 'text-coral', 'text-gold-600', 'text-teal', 'text-brand-600'];

// Live on every keystroke. Keying each row on its own state means the tick
// re-mounts and pops the moment a rule is satisfied.
export default function PasswordMeter({ value = '', className = '' }) {
  const { rules, score, max, label, valid } = meterState(value);

  return (
    <div className={className}>
      <div className="flex gap-1.5" aria-hidden="true">
        {Array.from({ length: max }, (_, i) => (
          <span
            key={i}
            className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${i < score ? BAR[score] : 'bg-line'}`}
          />
        ))}
      </div>

      <div className="mt-2 flex items-center justify-between gap-3">
        <span className={`text-xs font-semibold ${value ? TEXT[score] : 'text-muted'}`}>
          {value ? label : 'Password strength'}
        </span>
        <span className="text-xs text-muted">{value && valid ? 'Ready to use' : 'Not ready yet'}</span>
      </div>

      <ul className="mt-2.5 grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
        {rules.map((rule) => (
          <li
            key={`${rule.id}-${rule.ok}`}
            className={`flex items-center gap-1.5 text-xs transition-colors ${rule.ok ? 'text-teal' : 'text-muted'}`}
          >
            {rule.ok ? (
              <CircleCheck className="animate-pop h-4 w-4 shrink-0" />
            ) : (
              <span className="h-4 w-4 shrink-0 rounded-full border border-dashed border-line-strong" />
            )}
            <span>{rule.label}</span>
            {rule.required ? null : (
              <span className="text-[10px] font-medium text-muted">optional</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

import { forwardRef, useId, useState } from 'react';
import { CircleAlert, CircleCheck, Eye, EyeOff } from 'lucide-react';

const Field = forwardRef(function Field(
  { label, error, hint, icon: Icon, prefix, status, type = 'text', className = '', children, autoComplete, ...rest },
  ref,
) {
  const id = useId();
  const [show, setShow] = useState(false);
  const isPassword = type === 'password';
  const inputType = isPassword && show ? 'text' : type;

  const border = error
    ? 'border-coral/60'
    : status === 'ok'
      ? 'border-teal/50'
      : status === 'error'
        ? 'border-coral/50'
        : 'border-line-strong';

  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold text-ink-soft">
        {label}
      </label>

      <div className="relative">
        {Icon ? <Icon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" /> : null}
        {prefix ? (
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-muted">
            {prefix}
          </span>
        ) : null}

        <input
          id={id}
          ref={ref}
          type={inputType}
          autoComplete={autoComplete}
          aria-invalid={error ? 'true' : 'false'}
          className={`focus-ring h-12 w-full rounded-[12px] border bg-white text-sm text-ink transition-colors placeholder:text-muted/70 hover:border-ink/25 focus:border-brand-500 ${
            Icon ? 'pl-10' : prefix ? 'pl-16' : 'pl-3.5'
          } ${isPassword || status ? 'pr-11' : 'pr-3.5'} ${border}`}
          {...rest}
        />

        {isPassword ? (
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            aria-label={show ? 'Hide password' : 'Show password'}
            className="focus-ring absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-muted transition-colors hover:text-ink"
          >
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        ) : status ? (
          status === 'ok' ? (
            <CircleCheck className="animate-pop absolute right-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-teal" />
          ) : (
            <CircleAlert className="absolute right-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-coral" />
          )
        ) : null}
      </div>

      {children}

      {error ? (
        <p className="animate-rise mt-1.5 text-xs font-medium text-coral">{error}</p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
});

export default Field;

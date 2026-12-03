import { useId, type InputHTMLAttributes } from 'react';
import { cn, FOCUS_RING } from './cn.js';
import { Icon } from './icons.js';

export type TextFieldKind = 'text' | 'email' | 'url' | 'code' | 'password' | 'name';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'dir'> {
  readonly label: string;
  readonly hint?: string;
  readonly error?: string;
  readonly kind?: TextFieldKind;
}

const TYPE: Readonly<Record<TextFieldKind, string>> = { text: 'text', email: 'email', url: 'url', code: 'text', password: 'password', name: 'text' };
// T108 §5: email/URL/code fields are always LTR; a name follows its content; plain text inherits the page.
const DIR: Readonly<Record<TextFieldKind, 'ltr' | 'auto' | undefined>> = { text: undefined, email: 'ltr', url: 'ltr', code: 'ltr', password: 'ltr', name: 'auto' };

/** CMP-03 (T108 §6.2): persistent label above (never placeholder-only), hint and error bound to the field, strong border. */
export function TextField({ label, hint, error, kind = 'text', id, className, 'aria-describedby': describedBy, ...rest }: TextFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  return (
    <div className={cn('flex flex-col gap-2xs', className)}>
      <label htmlFor={inputId} className="text-label font-medium text-text-primary">
        {label}
      </label>
      <input
        {...rest}
        id={inputId}
        type={TYPE[kind]}
        dir={DIR[kind]}
        aria-invalid={error ? true : undefined}
        aria-describedby={cn(describedBy, hint && hintId, error && errorId) || undefined}
        className={cn(
          'min-h-(--size-target-min) w-full rounded-sm border border-(--field-border) bg-(--field-background) px-sm text-body-md text-text-primary',
          'aria-invalid:border-2 aria-invalid:border-(--field-border-error)',
          FOCUS_RING,
        )}
      />
      {hint && (
        <p id={hintId} className="text-body-sm text-text-secondary">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="inline-flex items-center gap-xs text-body-sm text-status-danger">
          <Icon name="danger" size={16} />
          {error}
        </p>
      )}
    </div>
  );
}

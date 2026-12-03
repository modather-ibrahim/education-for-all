import { useId, type ButtonHTMLAttributes, type MouseEvent } from 'react';
import { cn, FOCUS_RING } from './cn.js';

export type ButtonVariant = 'primary' | 'secondary' | 'quiet';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'disabled'> {
  readonly variant?: ButtonVariant;
  /** Work in progress: the button keeps its width, announces `loadingLabel` and ignores activation. */
  readonly loading?: boolean;
  readonly loadingLabel?: string;
  /**
   * DS-07 / CMP-01: there is no bare `disabled`. A temporarily unavailable action stays focusable,
   * is `aria-disabled`, and shows this reason visibly (bound with aria-describedby).
   * An action the user may never take is not rendered at all.
   */
  readonly unavailableReason?: string;
  readonly disabled?: never;
}

const VARIANT: Readonly<Record<ButtonVariant, string>> = {
  primary: 'bg-(--button-primary-background) text-(--button-primary-text) hover:bg-(--button-primary-background-hover)',
  secondary: 'border border-(--button-secondary-border) bg-bg-surface text-action-primary hover:bg-bg-sunken',
  quiet: 'bg-transparent text-action-primary underline-offset-4 hover:bg-bg-sunken hover:underline',
};

/** CMP-01 (T108 §6.2): primary (the one action colour), secondary (outline), quiet (text). Short verb labels. */
export function Button({
  variant = 'primary',
  loading = false,
  loadingLabel,
  unavailableReason,
  type = 'button',
  className,
  children,
  onClick,
  'aria-describedby': describedBy,
  ...rest
}: ButtonProps) {
  const reasonId = useId();
  const inert = loading || unavailableReason !== undefined;
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (inert) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };
  const hideLabel = loading && loadingLabel !== undefined;
  const button = (
    <button
      {...rest}
      type={type}
      onClick={handleClick}
      aria-disabled={unavailableReason !== undefined ? true : undefined}
      aria-busy={loading ? true : undefined}
      aria-describedby={cn(describedBy, unavailableReason !== undefined && reasonId) || undefined}
      className={cn(
        'relative inline-flex min-h-(--size-target-min) items-center justify-center gap-xs rounded-sm px-md text-label font-medium transition-colors',
        FOCUS_RING,
        unavailableReason !== undefined
          ? 'cursor-not-allowed border border-dashed border-border-strong bg-bg-sunken text-text-muted'
          : VARIANT[variant],
        loading && 'cursor-progress',
        className,
      )}
    >
      <span className={cn('inline-flex items-center gap-xs', hideLabel && 'invisible')}>{children}</span>
      {loading && (
        <span className={cn('inline-flex items-center gap-xs', hideLabel && 'absolute inset-0 justify-center')}>
          <span aria-hidden="true" className="size-4 rounded-full border-2 border-current border-t-transparent motion-safe:animate-spin" />
          {loadingLabel !== undefined && <span className="sr-only">{loadingLabel}</span>}
        </span>
      )}
    </button>
  );
  if (unavailableReason === undefined) return button;
  return (
    <span className="inline-flex flex-col items-start gap-2xs">
      {button}
      <span id={reasonId} className="text-body-sm text-text-secondary">
        {unavailableReason}
      </span>
    </span>
  );
}

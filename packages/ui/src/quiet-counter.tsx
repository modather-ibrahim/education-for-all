import { cn } from './cn.js';
import { Icon } from './icons.js';

export interface QuietCounterProps {
  readonly value: number;
  readonly label: string;
  /** Only urgent counts get the alarm colour — and then with words and a symbol (WCAG 1.4.1). */
  readonly urgent?: boolean;
  readonly urgentLabel?: string;
  readonly className?: string;
}

/** CMP-17 (T108 §6.2, DS-06): a calm number, bidi-isolated and tabular. */
export function QuietCounter({ value, label, urgent = false, urgentLabel, className }: QuietCounterProps) {
  return (
    <span data-urgent={urgent ? 'true' : undefined} className={cn('inline-flex flex-wrap items-baseline gap-xs text-body-md text-text-secondary', className)}>
      <span>{label}</span>
      <bdi className="tabular-nums text-numeric font-medium text-text-primary">{value}</bdi>
      {urgent && urgentLabel && (
        <span className="inline-flex items-center gap-2xs self-center text-label font-medium text-status-danger">
          <Icon name="warning" size={16} />
          {urgentLabel}
        </span>
      )}
    </span>
  );
}

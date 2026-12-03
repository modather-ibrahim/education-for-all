import type { ReactNode } from 'react';
import { cn, FOCUS_RING } from './cn.js';
import { Icon } from './icons.js';

export type StatusTone = 'info' | 'success' | 'warning' | 'danger';

export interface StatusMessageProps {
  readonly tone: StatusTone;
  /** The tone in words (DS-05: colour + symbol + text), e.g. «خطأ» / "Error". */
  readonly toneLabel: string;
  readonly children: ReactNode;
  readonly onDismiss?: () => void;
  readonly dismissLabel?: string;
  readonly className?: string;
}

const TONE: Readonly<Record<StatusTone, { box: string; glyph: string }>> = {
  info: { box: 'border-status-info bg-bg-surface', glyph: 'text-status-info' },
  success: { box: 'border-status-success bg-bg-surface', glyph: 'text-status-success' },
  warning: { box: 'border-status-warning bg-status-warning-bg', glyph: 'text-status-warning' },
  danger: { box: 'border-status-danger bg-status-danger-bg', glyph: 'text-status-danger' },
};

/**
 * CMP-14 (T108 §6.2, WCAG 4.1.3): announced without moving focus — `alert` for errors (which stay until
 * dismissed), `status` otherwise.
 */
export function StatusMessage({ tone, toneLabel, children, onDismiss, dismissLabel, className }: StatusMessageProps) {
  const t = TONE[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('flex items-start gap-sm rounded-md border border-s-4 p-md text-body-md text-text-primary', t.box, className)}
    >
      <Icon name={tone} className={cn('mt-2xs', t.glyph)} />
      <p className="flex-1">
        <strong className="font-semibold">{toneLabel}</strong> <span>{children}</span>
      </p>
      {onDismiss && (
        <button
          type="button"
          aria-label={dismissLabel}
          onClick={onDismiss}
          className={cn('-m-xs inline-flex size-(--size-target-min) items-center justify-center rounded-sm text-text-secondary hover:bg-bg-sunken', FOCUS_RING)}
        >
          <Icon name="close" />
        </button>
      )}
    </div>
  );
}

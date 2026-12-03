import { cn, FOCUS_RING } from './cn.js';
import { Icon } from './icons.js';
import { Tooltip } from './tooltip.js';

export interface WhoSeesThisProps {
  /** Accessible name of the control, e.g. «من يرى هذا؟». */
  readonly label: string;
  /** Who can see the item, in words. */
  readonly audience: string;
}

/** CMP-19 (T108 §6.2): a small eye control; the audience appears on hover and focus. */
export function WhoSeesThis({ label, audience }: WhoSeesThisProps) {
  return (
    <Tooltip content={audience}>
      <button
        type="button"
        aria-label={label}
        className={cn('inline-flex size-(--size-target-min) items-center justify-center rounded-sm text-text-secondary hover:bg-bg-sunken hover:text-text-primary', FOCUS_RING)}
      >
        <Icon name="eye" />
      </button>
    </Tooltip>
  );
}

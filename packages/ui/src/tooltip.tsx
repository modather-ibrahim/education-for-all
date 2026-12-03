import * as RadixTooltip from '@radix-ui/react-tooltip';
import type { ReactElement } from 'react';

export interface TooltipProps {
  readonly content: string;
  /** A single focusable element (usually a button). */
  readonly children: ReactElement;
}

/** CMP-16 (T108 §6.2, WCAG 1.4.13): shown on hover and keyboard focus, hoverable, dismissed with Escape. */
export function Tooltip({ content, children }: TooltipProps) {
  return (
    <RadixTooltip.Provider delayDuration={300} skipDelayDuration={100}>
      <RadixTooltip.Root>
        <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
        <RadixTooltip.Portal>
          <RadixTooltip.Content
            sideOffset={6}
            collisionPadding={8}
            className="z-50 max-w-[20rem] rounded-sm bg-text-primary px-sm py-xs text-body-sm text-bg-canvas [box-shadow:var(--elevation-2)]"
          >
            {content}
            <RadixTooltip.Arrow className="fill-text-primary" />
          </RadixTooltip.Content>
        </RadixTooltip.Portal>
      </RadixTooltip.Root>
    </RadixTooltip.Provider>
  );
}

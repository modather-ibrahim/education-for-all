import type { ReactNode } from 'react';
import { cn } from './cn.js';

export interface CalmStateProps {
  readonly title: string;
  readonly body: string;
  readonly action?: ReactNode;
  readonly headingLevel?: 2 | 3;
  readonly className?: string;
}

/** Decorative eight-point star lattice (T108 §4: geometric, very low opacity, never behind text). */
function StarLattice() {
  const star = 'M24 8l4.7 6.3 7.8-1.1-1.1 7.8L41.7 25l-6.3 4.7 1.1 7.8-7.8-1.1L24 42.7l-4.7-6.3-7.8 1.1 1.1-7.8L6.3 25l6.3-4.7-1.1-7.8 7.8 1.1z';
  return (
    <svg aria-hidden="true" focusable="false" width="96" height="96" viewBox="0 0 48 50" fill="none" className="text-action-primary">
      <path d={star} stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" opacity="0.55" />
      <circle cx="24" cy="25" r="5" stroke="currentColor" strokeWidth="1.25" opacity="0.35" />
    </svg>
  );
}

/** CMP-12 (T108 §6.2, §8.4): a light drawing, one honest sentence, and the first action when there is one. */
export function CalmState({ title, body, action, headingLevel = 2, className }: CalmStateProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <div className={cn('flex flex-col items-center gap-md px-lg py-xl text-center', className)}>
      <StarLattice />
      <Heading className="text-title-md text-text-primary">{title}</Heading>
      <p className="max-w-prose text-body-md text-text-secondary">{body}</p>
      {action}
    </div>
  );
}

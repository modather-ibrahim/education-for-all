import { cn } from './cn.js';

export interface SkeletonProps {
  readonly label: string;
  readonly lines?: number;
  readonly className?: string;
}

/** CMP-13 (T108 §6.2): content-sized grey shapes; the pulse is motion-safe only (WCAG 2.3.3). */
export function Skeleton({ label, lines = 3, className }: SkeletonProps) {
  return (
    <div role="status" aria-busy="true" className={cn('flex flex-col gap-sm', className)}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="flex flex-col gap-sm">
        {Array.from({ length: lines }, (_, i) => (
          <div key={i} className={cn('h-4 rounded-sm bg-bg-sunken motion-safe:animate-pulse', i === lines - 1 && lines > 1 ? 'w-2/3' : 'w-full')} />
        ))}
      </div>
    </div>
  );
}

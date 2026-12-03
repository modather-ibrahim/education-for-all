/** Joins class names, skipping falsy values. */
export function cn(...parts: ReadonlyArray<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

/** Visible focus ring (T108 §2.2 `color.focus.ring`: 2px + 2px offset; WCAG 2.4.7 / 2.4.11). */
export const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring-color)';

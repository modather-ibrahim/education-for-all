import type { SVGProps } from 'react';

/**
 * Original line icons (T108 §4): fixed stroke, currentColor, always hidden from assistive technology —
 * the meaning is carried by adjacent text (DS-05). `mirror` flips icons that express direction in RTL;
 * check, eye, clock and the like are never mirrored.
 */
type IconName = 'check' | 'eye' | 'info' | 'success' | 'warning' | 'danger' | 'close' | 'chevron-next' | 'chevron-previous' | 'globe';

const PATHS: Readonly<Record<IconName, readonly string[]>> = {
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  eye: ['M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z', 'M12 9.25a2.75 2.75 0 1 0 0 5.5 2.75 2.75 0 0 0 0-5.5z'],
  info: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 11v6', 'M12 7.5v.5'],
  success: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M8 12.5l3 3 5-6'],
  warning: ['M12 3.5L2.75 19.5h18.5L12 3.5z', 'M12 10v4.5', 'M12 17v.5'],
  danger: ['M8.25 3h7.5L21 8.25v7.5L15.75 21h-7.5L3 15.75v-7.5L8.25 3z', 'M9 9l6 6', 'M15 9l-6 6'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  'chevron-next': ['M9.5 5.5L16 12l-6.5 6.5'],
  'chevron-previous': ['M14.5 5.5L8 12l6.5 6.5'],
  globe: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M3 12h18', 'M12 3c2.5 2.5 3.75 5.5 3.75 9S14.5 18.5 12 21c-2.5-2.5-3.75-5.5-3.75-9S9.5 5.5 12 3z'],
};

const MIRRORED: ReadonlySet<IconName> = new Set(['chevron-next', 'chevron-previous']);

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  readonly name: IconName;
  readonly size?: number;
}

export function Icon({ name, size = 20, className = '', ...rest }: IconProps) {
  return (
    <svg
      {...rest}
      data-icon={name}
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${MIRRORED.has(name) ? 'rtl:-scale-x-100' : ''} ${className}`.trim()}
    >
      {PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

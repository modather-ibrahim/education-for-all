import { useDirection } from '@radix-ui/react-direction';
import { useId, useRef, type KeyboardEvent } from 'react';
import { cn, FOCUS_RING } from './cn.js';
import { Icon } from './icons.js';

export interface ChipOption {
  readonly value: string;
  readonly label: string;
}

export interface ChipGroupProps {
  readonly label: string;
  readonly mode: 'single' | 'multiple';
  readonly options: readonly ChipOption[];
  readonly value: readonly string[];
  readonly onChange: (value: string[]) => void;
  readonly className?: string;
}

const CHIP = 'inline-flex min-h-(--size-target-min) items-center gap-xs rounded-sm border px-sm text-label font-medium transition-colors';
const chipState = (selected: boolean) =>
  selected
    ? 'border-transparent bg-(--chip-selected-background) text-(--chip-selected-text)'
    : 'border-border-strong bg-bg-surface text-text-primary hover:bg-bg-sunken';

/**
 * CMP-02 (T108 §6.2): single choice is a radiogroup (roving tabindex, arrows follow the reading direction);
 * multiple choice is a group of toggle buttons. Selection shows a check glyph, never colour alone (DS-05).
 */
export function ChipGroup({ label, mode, options, value, onChange, className }: ChipGroupProps) {
  const labelId = useId();
  const dir = useDirection();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const selected = new Set(value);

  if (mode === 'multiple') {
    return (
      <div role="group" aria-labelledby={labelId} className={cn('flex flex-col gap-xs', className)}>
        <span id={labelId} className="text-body-sm text-text-secondary">{label}</span>
        <div className="flex flex-wrap gap-xs">
          {options.map((o) => {
            const on = selected.has(o.value);
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
                className={cn(CHIP, FOCUS_RING, chipState(on))}
              >
                {on && <Icon name="check" size={16} />}
                {o.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const checkedIndex = options.findIndex((o) => selected.has(o.value));
  const tabStop = checkedIndex >= 0 ? checkedIndex : 0;
  const move = (from: number, delta: number) => {
    const next = (from + delta + options.length) % options.length;
    const option = options[next];
    if (!option) return;
    onChange([option.value]);
    refs.current[next]?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const forward = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const backward = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    let delta: number | null = null;
    if (event.key === forward || event.key === 'ArrowDown') delta = 1;
    else if (event.key === backward || event.key === 'ArrowUp') delta = -1;
    else if (event.key === 'Home') delta = -index;
    else if (event.key === 'End') delta = options.length - 1 - index;
    if (delta === null) return;
    event.preventDefault();
    move(index, delta);
  };

  return (
    <div role="radiogroup" aria-labelledby={labelId} className={cn('flex flex-col gap-xs', className)}>
      <span id={labelId} className="text-body-sm text-text-secondary">{label}</span>
      <div className="flex flex-wrap gap-xs">
        {options.map((o, i) => {
          const on = selected.has(o.value);
          return (
            <button
              key={o.value}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={i === tabStop ? 0 : -1}
              onClick={() => onChange([o.value])}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={cn(CHIP, FOCUS_RING, chipState(on))}
            >
              {on && <Icon name="check" size={16} />}
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

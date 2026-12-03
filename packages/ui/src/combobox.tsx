import { useEffect, useId, useMemo, useState, type KeyboardEvent } from 'react';
import { cn, FOCUS_RING } from './cn.js';
import { arNormalize } from './text.js';

export interface ComboboxOption {
  readonly value: string;
  readonly label: string;
}

export interface ComboboxProps {
  readonly label: string;
  readonly options: readonly ComboboxOption[];
  readonly value: string | null;
  readonly onChange: (value: string) => void;
  readonly emptyText: string;
  readonly className?: string;
}

/**
 * CMP-04 (T108 §6.2): searchable picker, ARIA 1.2 combobox with an `aria-activedescendant` listbox.
 * Matching uses `arNormalize` on both sides (the same folding as SQL `app.ar_normalize`), so «احمد» finds «أَحمد».
 */
export function Combobox({ label, options, value, onChange, emptyText, className }: ComboboxProps) {
  const inputId = useId();
  const listId = `${inputId}-list`;
  const optionId = (i: number) => `${inputId}-opt-${i}`;
  const selectedLabel = options.find((o) => o.value === value)?.label ?? '';
  // The label of the last committed choice: the selected option's label, or what the user just chose.
  const [committed, setCommitted] = useState(selectedLabel);
  const [query, setQuery] = useState(selectedLabel);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  // A new value or relabelled options (e.g. a language switch) re-point the text to the selected label.
  useEffect(() => {
    setCommitted(selectedLabel);
    setQuery(selectedLabel);
  }, [selectedLabel]);

  const matches = useMemo(() => {
    const q = arNormalize(query);
    return q === '' || q === arNormalize(committed) ? options : options.filter((o) => arNormalize(o.label).includes(q));
  }, [options, query, committed]);

  const expanded = open && matches.length > 0;
  const choose = (option: ComboboxOption) => {
    setCommitted(option.label);
    setQuery(option.label);
    setOpen(false);
    setActive(-1);
    onChange(option.value);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault();
        if (matches.length === 0) return setOpen(true);
        const step = event.key === 'ArrowDown' ? 1 : -1;
        if (!open) {
          setOpen(true);
          setActive(step === 1 ? 0 : matches.length - 1);
        } else {
          setActive((a) => (a + step + matches.length) % matches.length);
        }
        return;
      }
      case 'Enter': {
        const option = expanded ? matches[active] : undefined;
        if (option) {
          event.preventDefault();
          choose(option);
        }
        return;
      }
      case 'Escape':
        if (open) {
          event.preventDefault();
          setOpen(false);
          setActive(-1);
        }
        return;
      default:
    }
  };

  return (
    <div className={cn('relative flex flex-col gap-2xs', className)}>
      <label htmlFor={inputId} className="text-label font-medium text-text-primary">
        {label}
      </label>
      <input
        id={inputId}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          // Leaving without a new choice never keeps unmatched text (e.g. «xyz»): back to the committed label.
          setQuery(committed);
          setOpen(false);
          setActive(-1);
        }}
        className={cn(
          'min-h-(--size-target-min) w-full rounded-sm border border-(--field-border) bg-(--field-background) px-sm text-body-md text-text-primary',
          FOCUS_RING,
        )}
      />
      {expanded && (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          className="absolute start-0 end-0 top-full z-20 mt-2xs max-h-64 overflow-auto rounded-sm border border-border-strong bg-bg-raised py-2xs [box-shadow:var(--elevation-2)]"
        >
          {matches.map((o, i) => (
            <li
              key={o.value}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(o)}
              className={cn(
                'flex min-h-(--size-target-min) cursor-pointer items-center px-sm text-body-md text-text-primary',
                i === active && 'bg-bg-sunken outline-2 -outline-offset-2 outline-(--focus-ring-color)',
              )}
            >
              <bdi>{o.label}</bdi>
            </li>
          ))}
        </ul>
      )}
      {open && matches.length === 0 && (
        <p role="status" className="text-body-sm text-text-secondary">
          {emptyText}
        </p>
      )}
    </div>
  );
}

import * as RadixTabs from '@radix-ui/react-tabs';
import { useState, type ReactNode } from 'react';
import { cn, FOCUS_RING } from './cn.js';

export interface TabItem {
  readonly id: string;
  readonly label: string;
  readonly content: ReactNode;
}

export interface TabsProps {
  readonly label: string;
  /** Only the tabs the user may see (DS-07): there is no disabled tab — absent items are not passed. */
  readonly items: readonly TabItem[];
  readonly defaultValue?: string;
  readonly className?: string;
}

/** CMP-07 (T108 §6.2): Radix tabs; arrow keys follow the reading direction via `AppDirection`. */
export function Tabs({ label, items, defaultValue, className }: TabsProps) {
  const [value, setValue] = useState(defaultValue ?? items[0]?.id ?? '');
  return (
    <RadixTabs.Root value={value} onValueChange={setValue} className={cn('flex flex-col gap-md', className)}>
      <RadixTabs.List aria-label={label} className="flex flex-wrap gap-xs border-b border-border-subtle">
        {items.map((item) => (
          <RadixTabs.Trigger
            key={item.id}
            value={item.id}
            className={cn(
              '-mb-px inline-flex min-h-(--size-target-min) items-center border-b-2 border-transparent px-md text-label font-medium text-text-secondary hover:text-text-primary',
              'data-[state=active]:border-action-primary data-[state=active]:text-action-primary',
              FOCUS_RING,
            )}
          >
            {item.label}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
      {items.map((item) => (
        <RadixTabs.Content key={item.id} value={item.id} forceMount hidden={item.id !== value} className={cn('rounded-sm', FOCUS_RING)}>
          {item.content}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}

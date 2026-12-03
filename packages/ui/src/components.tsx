import type { ReactNode } from 'react';

/** A surface for grouped content (elevation 1 in light, lighter surface in dark — T108 §2.5). */
export function Card({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="rounded-md border border-border-subtle bg-bg-surface p-lg [box-shadow:var(--elevation-1)]">
      <h2 className="mb-md border-s-4 border-action-primary ps-sm text-title-md text-text-primary">{title}</h2>
      {children}
    </section>
  );
}

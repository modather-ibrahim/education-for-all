import type { ButtonHTMLAttributes, ReactNode } from 'react';

/** Logical properties only (ps-/pe-/ms-/me-/start-/end-): the same markup works in RTL and LTR. */
export function Button({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className={`rounded-md bg-brand px-4 py-2 text-white font-bold hover:opacity-90 disabled:opacity-50 ${className}`} />;
}

export function Card({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="rounded-[var(--radius-card)] border border-brand-soft bg-white p-6 shadow-sm">
      <h2 className="mb-4 border-s-4 border-brand ps-3 text-xl font-bold text-ink">{title}</h2>
      {children}
    </section>
  );
}

// CMP-15 ConfirmDialog — dangerous confirmation only; focus trapped and restored (WCAG 2.4.3).
import { screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '../src/index.js';
import { LOCALES, expectNoAxeViolations, renderIn, type Locale } from './helpers.js';

const COPY = {
  ar: { trigger: 'حذف المسودة', title: 'حذف المسودة التجريبية؟', description: 'لا يمكن التراجع عن الحذف.', confirm: 'حذف', cancel: 'إلغاء' },
  en: { trigger: 'Delete draft', title: 'Delete the test draft?', description: 'Deleting cannot be undone.', confirm: 'Delete', cancel: 'Cancel' },
} as const;

function setup(locale: Locale) {
  const onConfirm = vi.fn();
  const c = COPY[locale];
  renderIn(
    locale,
    <ConfirmDialog
      trigger={<button type="button">{c.trigger}</button>}
      title={c.title}
      description={c.description}
      confirmLabel={c.confirm}
      cancelLabel={c.cancel}
      onConfirm={onConfirm}
    />,
  );
  return { onConfirm, c, trigger: screen.getByRole('button', { name: c.trigger }) };
}

describe.each(LOCALES)('ConfirmDialog (%s)', (locale) => {
  it('opens an alertdialog named by its title and described by its description, focus on cancel', async () => {
    const user = userEvent.setup();
    const { c, trigger } = setup(locale);
    await user.click(trigger);
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveAccessibleName(c.title);
    expect(dialog).toHaveAccessibleDescription(c.description);
    expect(screen.getByRole('button', { name: c.cancel })).toHaveFocus();
    await expectNoAxeViolations();
  });

  it('traps Tab and Shift+Tab inside the dialog', async () => {
    const user = userEvent.setup();
    const { trigger } = setup(locale);
    await user.click(trigger);
    const dialog = await screen.findByRole('alertdialog');
    for (let i = 0; i < 5; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    for (let i = 0; i < 5; i++) {
      await user.tab({ shift: true });
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });

  it('Escape closes and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    const { onConfirm, trigger } = setup(locale);
    await user.click(trigger);
    await screen.findByRole('alertdialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(trigger).toHaveFocus();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('cancel closes without confirming and restores focus', async () => {
    const user = userEvent.setup();
    const { onConfirm, c, trigger } = setup(locale);
    await user.click(trigger);
    await user.click(await screen.findByRole('button', { name: c.cancel }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(onConfirm).not.toHaveBeenCalled();
    expect(trigger).toHaveFocus();
  });

  it('confirm calls onConfirm once and closes', async () => {
    const user = userEvent.setup();
    const { onConfirm, c, trigger } = setup(locale);
    await user.click(trigger);
    await user.click(await screen.findByRole('button', { name: c.confirm }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('opens from the keyboard (Enter on the trigger)', async () => {
    const user = userEvent.setup();
    const { trigger } = setup(locale);
    await user.tab();
    expect(trigger).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  });
});

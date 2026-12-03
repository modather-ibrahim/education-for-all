import * as AlertDialog from '@radix-ui/react-alert-dialog';
import type { ReactElement } from 'react';
import { Button } from './button.js';

export interface ConfirmDialogProps {
  /** The control that opens the dialog; focus returns to it on close. */
  readonly trigger: ReactElement;
  readonly title: string;
  readonly description: string;
  /** A specific verb («حذف»، "Delete"), never "OK". */
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly onConfirm: () => void;
}

/**
 * CMP-15 (T108 §6.2, WCAG 2.4.3): for dangerous confirmation only. Focus starts on the safe choice (cancel),
 * is trapped inside, and returns to the trigger.
 */
export function ConfirmDialog({ trigger, title, description, confirmLabel, cancelLabel, onConfirm }: ConfirmDialogProps) {
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-40 bg-bg-canvas/80" />
        <AlertDialog.Content className="fixed inset-0 z-50 m-auto flex h-fit w-[min(28rem,calc(100%-2rem))] flex-col gap-md rounded-lg border border-border-subtle bg-(--dialog-surface-background) p-lg [box-shadow:var(--elevation-3)]">
          <AlertDialog.Title className="text-title-md text-text-primary">{title}</AlertDialog.Title>
          <AlertDialog.Description className="text-body-md text-text-secondary">{description}</AlertDialog.Description>
          <div className="flex flex-wrap justify-end gap-sm">
            <AlertDialog.Cancel asChild>
              <Button variant="secondary">{cancelLabel}</Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button onClick={onConfirm}>{confirmLabel}</Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

import type { TenantId } from './ids.js';

export interface Notification {
  readonly tenantId: TenantId;
  readonly channel: 'email' | 'sms' | 'push' | 'in_app';
  readonly recipient: string;
  readonly templateKey: string;
  readonly locale: 'ar' | 'en';
  readonly variables: Readonly<Record<string, string>>;
}

/** Notification port. MS-00 ships an in-process recorder; real channels arrive with their adapters. */
export interface NotificationPort {
  send(notification: Notification): Promise<void>;
}

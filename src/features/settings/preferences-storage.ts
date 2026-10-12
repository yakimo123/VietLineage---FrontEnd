import { z } from 'zod';
import { readDemo, writeDemo } from '@/shared/lib/demo-storage';
import type { NotificationPreferences } from '@/features/notifications/types';

const privacySchema = z.object({
  contentVisibility: z.enum(['members', 'code', 'public']),
  eventVisibility: z.enum(['members', 'public']),
  hideLivingDetails: z.boolean(),
  notifyEvents: z.boolean(),
  notifyContent: z.boolean(),
  updatedAt: z
    .string()
    .refine((value) => Number.isFinite(Date.parse(value)))
    .nullable(),
});
const notificationSchema = z.object({
  inApp: z.boolean(),
  email: z.boolean(),
  events: z.boolean(),
  approvals: z.boolean(),
  contributions: z.boolean(),
});
const accountSchema = z.object({ privacy: privacySchema, notifications: notificationSchema });
export type PrivacyPreferences = z.infer<typeof privacySchema>;
type AccountPreferences = z.infer<typeof accountSchema>;

export const defaultPrivacyPreferences: PrivacyPreferences = {
  contentVisibility: 'members',
  eventVisibility: 'members',
  hideLivingDetails: true,
  notifyEvents: true,
  notifyContent: true,
  updatedAt: null,
};
export const defaultNotificationPreferences: NotificationPreferences = {
  inApp: true,
  email: false,
  events: true,
  approvals: true,
  contributions: true,
};
const accountKey = (id: string) => `account:${id}:preferences`;

/** Migrate by reading only. A validated notification-page choice wins a legacy conflict. */
function readAccountPreferences(accountId: string): AccountPreferences {
  const snapshot = readDemo<AccountPreferences | null>(
    accountKey(accountId),
    null,
    (value): value is AccountPreferences => accountSchema.safeParse(value).success,
  );
  if (snapshot) return snapshot;
  const privacy = readDemo(
    `privacy-preferences:${accountId}`,
    { ...defaultPrivacyPreferences },
    (value): value is PrivacyPreferences => privacySchema.safeParse(value).success,
  );
  const notificationLegacy = readDemo<NotificationPreferences | null>(
    `account:${accountId}:notifications.preferences`,
    null,
    (value): value is NotificationPreferences => notificationSchema.safeParse(value).success,
  );
  const notifications = notificationLegacy ?? {
    ...defaultNotificationPreferences,
    events: privacy.notifyEvents,
    contributions: privacy.notifyContent,
  };
  return {
    privacy: {
      ...privacy,
      notifyEvents: notifications.events,
      notifyContent: notifications.contributions,
    },
    notifications,
  };
}

export function readPrivacyPreferences(accountId: string): PrivacyPreferences {
  return readAccountPreferences(accountId).privacy;
}
export function readNotificationPreferences(accountId: string): NotificationPreferences {
  return readAccountPreferences(accountId).notifications;
}
export function savePrivacyPreferences(accountId: string, value: PrivacyPreferences): boolean {
  if (!accountId || !privacySchema.safeParse(value).success) return false;
  const current = readAccountPreferences(accountId);
  // One write keeps the two screens consistent even if browser storage is full.
  return writeDemo(accountKey(accountId), {
    privacy: value,
    notifications: {
      ...current.notifications,
      events: value.notifyEvents,
      contributions: value.notifyContent,
    },
  });
}
export function saveNotificationPreferences(
  accountId: string,
  value: NotificationPreferences,
): boolean {
  if (!accountId || !notificationSchema.safeParse(value).success) return false;
  const current = readAccountPreferences(accountId);
  return writeDemo(accountKey(accountId), {
    privacy: {
      ...current.privacy,
      notifyEvents: value.events,
      notifyContent: value.contributions,
    },
    notifications: value,
  });
}

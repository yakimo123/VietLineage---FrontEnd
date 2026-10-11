export type NotificationCategory = 'genealogy' | 'event' | 'contribution' | 'system';
export type NotificationFilter = 'all' | 'unread' | 'action' | NotificationCategory;
export interface ClanNotification {
  id: string;
  title: string;
  description: string;
  category: NotificationCategory;
  familyId: 'nguyen-dinh' | 'system';
  createdAt: string;
  read: boolean;
  needsAction: boolean;
  target: string;
  actionLabel: string;
}
export interface NotificationPreferences {
  inApp: boolean;
  email: boolean;
  events: boolean;
  approvals: boolean;
  contributions: boolean;
}
export interface NotificationRepository {
  list(): Promise<ClanNotification[]>;
  markRead(ids: string[], read: boolean): Promise<void>;
  preferences(): Promise<NotificationPreferences>;
  savePreferences(value: NotificationPreferences): Promise<void>;
}

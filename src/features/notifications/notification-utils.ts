import type { ClanNotification, NotificationFilter } from './types';
export const categoryLabels = {
  genealogy: 'Gia phả',
  event: 'Sự kiện',
  contribution: 'Đóng góp',
  system: 'Hệ thống',
};
export function filterNotifications(
  items: ClanNotification[],
  filter: NotificationFilter,
  family: string,
  query: string,
  oldest = false,
) {
  const normalize = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLocaleLowerCase('vi-VN')
      .trim();
  const normalized = normalize(query);
  return items
    .filter(
      (item) =>
        (family === 'all' || item.familyId === family) &&
        (filter === 'all' ||
          (filter === 'unread'
            ? !item.read
            : filter === 'action'
              ? item.needsAction
              : item.category === filter)) &&
        normalize(`${item.title} ${item.description}`).includes(normalized),
    )
    .sort((a, b) => (oldest ? 1 : -1) * (Date.parse(a.createdAt) - Date.parse(b.createdAt)));
}
export function notificationGroup(date: string, now = new Date()) {
  const value = new Date(date);
  if (value.toDateString() === now.toDateString()) return 'Hôm nay';
  const previous = new Date(now);
  previous.setDate(previous.getDate() - 1);
  return value.toDateString() === previous.toDateString() ? 'Hôm qua' : 'Trước đó';
}

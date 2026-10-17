import { describe, expect, it, vi } from 'vitest';
import { createLocalNotificationRepository, localNotificationRepository } from './api/mock-adapter';
import { filterNotifications, notificationGroup } from './notification-utils';
import type { ClanNotification } from './types';

const example: ClanNotification[] = [
  {
    id: '1',
    title: 'Sự kiện dòng họ',
    description: 'Lễ giỗ Tổ',
    category: 'event',
    familyId: 'nguyen-dinh',
    createdAt: '2026-10-10T03:00:00Z',
    read: false,
    needsAction: true,
    target: '/events',
    actionLabel: 'Xem',
  },
  {
    id: '2',
    title: 'Cập nhật hệ thống',
    description: 'Cài đặt',
    category: 'system',
    familyId: 'system',
    createdAt: '2026-10-09T03:00:00Z',
    read: true,
    needsAction: false,
    target: '/settings/privacy',
    actionLabel: 'Xem',
  },
];
describe('trung tâm thông báo', () => {
  it('lọc đọc, cần xử lý, dòng họ và nội dung', () => {
    expect(filterNotifications(example, 'unread', 'all', '')).toHaveLength(1);
    expect(filterNotifications(example, 'action', 'all', '')).toHaveLength(1);
    expect(filterNotifications(example, 'all', 'system', '')[0]?.id).toBe('2');
    expect(filterNotifications(example, 'event', 'all', 'GIỖ')[0]?.id).toBe('1');
    expect(filterNotifications(example, 'event', 'all', 'su kien dong ho')[0]?.id).toBe('1');
    expect(filterNotifications(example, 'event', 'all', 'le gio to')[0]?.id).toBe('1');
  });
  it('sắp xếp mà không thay đổi dữ liệu đầu vào', () => {
    expect(filterNotifications(example, 'all', 'all', '', true)[0]?.id).toBe('2');
    expect(example[0]?.id).toBe('1');
  });
  it('sắp xếp theo thời điểm thực khi ngày giờ có múi giờ khác nhau', () => {
    const items = [
      { ...example[0], id: 'later', createdAt: '2026-10-10T02:00:00Z' },
      { ...example[1], id: 'earlier', createdAt: '2026-10-10T08:00:00+07:00' },
    ];
    expect(filterNotifications(items, 'all', 'all', '').map((item) => item.id)).toEqual([
      'later',
      'earlier',
    ]);
    expect(filterNotifications(items, 'all', 'all', '', true).map((item) => item.id)).toEqual([
      'earlier',
      'later',
    ]);
  });
  it('nhóm theo ngày địa phương', () => {
    const now = new Date(2026, 9, 10, 12);
    expect(notificationGroup(new Date(2026, 9, 10).toISOString(), now)).toBe('Hôm nay');
    expect(notificationGroup(new Date(2026, 9, 9).toISOString(), now)).toBe('Hôm qua');
    expect(notificationGroup(new Date(2026, 8, 10).toISOString(), now)).toBe('Trước đó');
  });
  it('lưu trạng thái đọc và tùy chọn tách riêng trong local adapter', async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
    });
    try {
      const repository = createLocalNotificationRepository({
        id: 'local',
        fullName: 'Local',
        email: 'local@example.test',
        role: 'clan-admin',
        clanId: 'nguyen-dinh',
        memberId: 'an',
      });
      const items = await repository.list();
      await repository.markRead(
        items.map((item) => item.id),
        true,
      );
      expect((await repository.list()).every((item) => item.read)).toBe(true);
      const preferences = await repository.preferences();
      await repository.savePreferences({ ...preferences, email: true });
      expect((await repository.preferences()).email).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('không trộn trạng thái đọc, cài đặt hoặc việc quản trị giữa hai tài khoản', async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    try {
      const identity = {
        fullName: 'Tài khoản thử',
        email: 'local@example.test',
        clanId: 'nguyen-dinh',
      };
      const admin = createLocalNotificationRepository({
        ...identity,
        id: 'admin',
        role: 'clan-admin',
        memberId: 'an',
      });
      const member = createLocalNotificationRepository({
        ...identity,
        id: 'member',
        role: 'member',
        memberId: 'ha',
      });
      await admin.markRead(
        (await admin.list()).map((item) => item.id),
        true,
      );
      await admin.savePreferences({ ...(await admin.preferences()), email: true });
      expect((await member.list()).some((item) => !item.read)).toBe(true);
      expect((await member.preferences()).email).toBe(false);
      expect((await member.list()).some((item) => item.target.startsWith('/administration'))).toBe(
        false,
      );
      expect((await member.list()).find((item) => item.id === 'public-profile-qr')?.target).toBe(
        '/members/ha/qr',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('không gửi yêu cầu duyệt gia phả cho người quản lý nội dung', async () => {
    const manager = createLocalNotificationRepository({
      id: 'manager',
      fullName: 'Người quản lý nội dung',
      email: 'manager@example.test',
      clanId: 'nguyen-dinh',
      memberId: 'linh',
      role: 'manager',
    });
    const items = await manager.list();
    expect(items.some((item) => item.target.startsWith('/administration'))).toBe(false);
    expect(items.some((item) => item.category === 'event')).toBe(true);
  });
  it('không trả thông báo riêng hoặc nhận cập nhật khi không có danh tính', async () => {
    expect(await localNotificationRepository.list()).toEqual([]);
    await expect(localNotificationRepository.markRead(['proposal-an'], true)).rejects.toThrow(
      'đăng nhập',
    );
    await expect(
      localNotificationRepository.savePreferences(await localNotificationRepository.preferences()),
    ).rejects.toThrow('Không lưu');
  });
});

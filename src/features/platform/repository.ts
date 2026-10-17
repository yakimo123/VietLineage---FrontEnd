import { z } from 'zod';
import { isMockMode } from '@/shared/config/env';
import { getActiveLocalUser } from '@/features/auth/api/offline-accounts';
import { canManagePlatform } from '@/features/auth/access';
import type { AuthUser } from '@/features/auth/schemas';

const workspaceSchema = z.object({
  id: z
    .string()
    .min(1)
    .refine((value) => value.trim().length > 0),
  name: z.string(),
  region: z.string(),
  administrator: z.string(),
  status: z.enum(['active', 'pending', 'suspended']),
  createdAt: z.iso.date(),
  version: z.number().int().nonnegative(),
});
const activitySchema = z.object({
  id: z.string(),
  actorId: z.string(),
  actorName: z.string(),
  target: z.string(),
  action: z.string(),
  reason: z.string(),
  at: z.iso.datetime(),
});
const stateSchema = z
  .object({
    workspaces: z.array(workspaceSchema),
    services: z.object({ registration: z.boolean(), restoration: z.boolean() }),
    serviceVersion: z.number().int().nonnegative(),
    activity: z.array(activitySchema),
  })
  .refine(
    (state) =>
      new Set(state.workspaces.map((workspace) => workspace.id)).size === state.workspaces.length,
    { message: 'Workspace IDs must be unique.', path: ['workspaces'] },
  );
export type PlatformState = z.infer<typeof stateSchema>;
export type PlatformWorkspace = z.infer<typeof workspaceSchema>;
export const workspaceStatusLabels: Record<PlatformWorkspace['status'], string> = {
  active: 'Đang hoạt động',
  pending: 'Chờ khởi tạo',
  suspended: 'Tạm ngưng',
};
export const platformFixture: PlatformState = {
  workspaces: [
    {
      id: 'nguyen-dinh',
      name: 'Dòng họ Nguyễn Đình',
      region: 'Quảng Nam',
      administrator: 'Nguyễn Đình An',
      status: 'active',
      createdAt: '2026-08-16',
      version: 0,
    },
    {
      id: 'tran-phuoc',
      name: 'Dòng họ Trần Phước',
      region: 'Huế',
      administrator: 'Trần Ngọc Trâm',
      status: 'pending',
      createdAt: '2026-10-12',
      version: 0,
    },
    {
      id: 'le-van',
      name: 'Dòng họ Lê Văn',
      region: 'Nam Định',
      administrator: 'Lê Văn Thành',
      status: 'suspended',
      createdAt: '2026-09-04',
      version: 0,
    },
  ],
  services: { registration: true, restoration: false },
  serviceVersion: 0,
  activity: [],
};
type Port = { load: () => unknown; save: (state: PlatformState) => boolean };
export const PLATFORM_STORAGE_KEY = 'vietlineage.demo.v1.platform.console';

export function createPlatformStoragePort(
  storage: () => Pick<Storage, 'getItem' | 'setItem'> = () => localStorage,
): Port {
  return {
    load() {
      let raw: string | null;
      try {
        raw = storage().getItem(PLATFORM_STORAGE_KEY);
      } catch {
        throw new Error('Không đọc được bản lưu quản trị. Dữ liệu chưa bị ghi đè.');
      }
      if (raw === null) return null;
      try {
        const parsed: unknown = JSON.parse(raw);
        if (parsed === null) throw new Error('Invalid stored state');
        return parsed;
      } catch {
        throw new Error('Bản lưu quản trị không hợp lệ. Dữ liệu chưa bị ghi đè.');
      }
    },
    save(state) {
      try {
        storage().setItem(PLATFORM_STORAGE_KEY, JSON.stringify(state));
        return true;
      } catch {
        return false;
      }
    },
  };
}

export function createPlatformRepository(
  port: Port,
  actor: () => AuthUser | null,
  mock = true,
  now = () => new Date().toISOString(),
) {
  function authorize() {
    if (!mock)
      throw new Error(
        'Quản trị nền tảng cần adapter BE; dữ liệu mẫu không được dùng trong API mode.',
      );
    const user = actor();
    if (!user || !canManagePlatform(user))
      throw new Error('Chỉ quản trị nền tảng được thực hiện thao tác này.');
    return user;
  }
  function read() {
    authorize();
    const stored = port.load();
    if (stored == null) return structuredClone(platformFixture);
    const parsed = stateSchema.safeParse(stored);
    if (!parsed.success) throw new Error('Bản lưu quản trị không hợp lệ. Dữ liệu chưa bị ghi đè.');
    return parsed.data;
  }
  function save(state: PlatformState) {
    if (!port.save(stateSchema.parse(state)))
      throw new Error('Không lưu được thay đổi. Hãy thử lại; bản lưu trước vẫn được giữ.');
    return state;
  }
  function note(reason: string) {
    return z.string().trim().min(10, 'Nêu lý do ít nhất 10 ký tự.').max(500).parse(reason);
  }
  function log(user: AuthUser, target: string, action: string, reason: string) {
    return {
      id: crypto.randomUUID(),
      actorId: user.id,
      actorName: user.fullName,
      target,
      action,
      reason,
      at: now(),
    };
  }
  return {
    read,
    changeWorkspace(
      id: string,
      status: PlatformWorkspace['status'],
      reason: string,
      version: number,
    ) {
      const user = authorize();
      const text = note(reason);
      workspaceSchema.shape.status.parse(status);
      const state = read();
      const workspace = state.workspaces.find((item) => item.id === id);
      if (!workspace) throw new Error('Không tìm thấy không gian dòng họ.');
      if (workspace.version !== version)
        throw new Error('Trạng thái đã thay đổi. Tải lại để đối chiếu trước khi xác nhận.');
      if (workspace.status === status) throw new Error('Không có thay đổi trạng thái để lưu.');
      const action = `${workspaceStatusLabels[workspace.status]} → ${workspaceStatusLabels[status]}`;
      return save({
        ...state,
        workspaces: state.workspaces.map((item) =>
          item.id === id ? { ...item, status, version: item.version + 1 } : item,
        ),
        activity: [log(user, workspace.name, action, text), ...state.activity],
      });
    },
    updateService(
      key: 'registration' | 'restoration',
      enabled: boolean,
      reason: string,
      version: number,
    ) {
      const user = authorize();
      const text = note(reason);
      z.enum(['registration', 'restoration']).parse(key);
      z.boolean().parse(enabled);
      const state = read();
      if (version !== state.serviceVersion)
        throw new Error('Cấu hình đã thay đổi. Tải lại trước khi lưu.');
      if (state.services[key] === enabled) throw new Error('Cấu hình không thay đổi.');
      const title = key === 'registration' ? 'Đăng ký tài khoản' : 'Phục hồi ảnh AI';
      return save({
        ...state,
        services: { ...state.services, [key]: enabled },
        serviceVersion: version + 1,
        activity: [
          log(user, title, enabled ? 'Bật cờ mô phỏng' : 'Tắt cờ mô phỏng', text),
          ...state.activity,
        ],
      });
    },
  };
}
export const platformRepository = createPlatformRepository(
  createPlatformStoragePort(),
  getActiveLocalUser,
  isMockMode,
);

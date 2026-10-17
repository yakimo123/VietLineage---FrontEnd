import { describe, expect, it } from 'vitest';
import {
  createPlatformRepository,
  createPlatformStoragePort,
  PLATFORM_STORAGE_KEY,
  platformFixture,
  type PlatformState,
} from './repository';
import type { AuthUser } from '@/features/auth/schemas';

const platform: AuthUser = {
  id: 'platform',
  fullName: 'Quản trị thử',
  email: 'platform@example.test',
  role: 'platform-admin',
};
function setup() {
  let state: PlatformState | null = null;
  let actor: AuthUser | null = platform;
  let writable = true;
  const port = {
    load: () => structuredClone(state),
    save: (next: PlatformState) => {
      if (!writable) return false;
      state = structuredClone(next);
      return true;
    },
  };
  return {
    repository: createPlatformRepository(port, () => actor),
    setActor: (next: AuthUser | null) => {
      actor = next;
    },
    fail: () => {
      writable = false;
    },
    saved: () => state,
    port,
  };
}
describe('platform FE adapter', () => {
  it.each(['', '   ', platformFixture.workspaces[0].id])(
    'rejects empty or ambiguous workspace IDs without overwriting them: %s',
    (id) => {
      const state = structuredClone(platformFixture);
      state.workspaces[1].id = id;
      const raw = JSON.stringify(state);
      let stored = raw;
      const repository = createPlatformRepository(
        createPlatformStoragePort(() => ({
          getItem: () => stored,
          setItem: (_key, value) => {
            stored = value;
          },
        })),
        () => platform,
      );
      expect(() => repository.read()).toThrow('không hợp lệ');
      expect(() =>
        repository.changeWorkspace(
          state.workspaces[0].id,
          'suspended',
          'Lý do kiểm tra bản lưu.',
          0,
        ),
      ).toThrow('không hợp lệ');
      expect(stored).toBe(raw);
    },
  );
  it.each(['{broken', 'null', 'false', '[]', '{}'])(
    'preserves an invalid persisted value instead of reseeding it: %s',
    (raw) => {
      let stored = raw;
      const repository = createPlatformRepository(
        createPlatformStoragePort(() => ({
          getItem: () => stored,
          setItem: (_key, value) => {
            stored = value;
          },
        })),
        () => platform,
      );
      expect(() => repository.read()).toThrow('không hợp lệ');
      expect(() =>
        repository.changeWorkspace('tran-phuoc', 'active', 'Xác nhận khởi tạo dòng họ.', 0),
      ).toThrow('không hợp lệ');
      expect(stored).toBe(raw);
    },
  );
  it('does not interpret blocked storage as a new installation', () => {
    let writes = 0;
    const repository = createPlatformRepository(
      createPlatformStoragePort(() => ({
        getItem: () => {
          throw new Error('Storage unavailable');
        },
        setItem: () => {
          writes += 1;
        },
      })),
      () => platform,
    );
    expect(() => repository.read()).toThrow('Không đọc được');
    expect(() =>
      repository.updateService('registration', false, 'Kiểm tra cấu hình đăng ký.', 0),
    ).toThrow('Không đọc được');
    expect(writes).toBe(0);
  });
  it('only seeds absent storage and round-trips a successful atomic change', () => {
    const values = new Map<string, string>();
    const repository = createPlatformRepository(
      createPlatformStoragePort(() => ({
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => {
          values.set(key, value);
        },
      })),
      () => platform,
    );
    expect(repository.read()).toEqual(platformFixture);
    expect(values.size).toBe(0);
    const saved = repository.changeWorkspace(
      'tran-phuoc',
      'active',
      'Đã đối chiếu yêu cầu khởi tạo.',
      0,
    );
    expect(JSON.parse(values.get(PLATFORM_STORAGE_KEY)!)).toEqual(saved);
    expect(repository.read()).toEqual(saved);
  });
  it('keeps platform metadata separate from private genealogy and clones fixtures', () => {
    const { repository } = setup();
    const state = repository.read();
    state.workspaces[0].name = 'Changed';
    expect(repository.read().workspaces[0].name).toBe(platformFixture.workspaces[0].name);
    expect(JSON.stringify(state)).not.toContain('birthDate');
  });
  it('commits a workspace state and actor audit together, rejecting stale repeat', () => {
    const { repository } = setup();
    const state = repository.changeWorkspace(
      'tran-phuoc',
      'active',
      'Đã kiểm tra yêu cầu khởi tạo mẫu.',
      0,
    );
    expect(state.workspaces.find((item) => item.id === 'tran-phuoc')?.version).toBe(1);
    expect(state.activity[0]).toMatchObject({ actorId: 'platform', target: 'Dòng họ Trần Phước' });
    expect(() =>
      repository.changeWorkspace('tran-phuoc', 'suspended', 'Đổi từ bản cũ không được phép.', 0),
    ).toThrow('đã thay đổi');
    expect(repository.read().activity).toHaveLength(1);
  });
  it('requires actor again at mutation time and never grants a clan admin platform powers', () => {
    const { repository, setActor, saved } = setup();
    repository.read();
    setActor({ ...platform, role: 'clan-admin', clanId: 'nguyen-dinh' });
    expect(() =>
      repository.changeWorkspace('tran-phuoc', 'active', 'Lý do thao tác mẫu hợp lệ.', 0),
    ).toThrow('quản trị nền tảng');
    expect(saved()).toBeNull();
    setActor(null);
    expect(() => repository.read()).toThrow('quản trị nền tảng');
  });
  it('requires a reason, preserves state on failure and rejects invalid API adapter use', () => {
    const { repository, fail, saved, port } = setup();
    expect(() => repository.changeWorkspace('tran-phuoc', 'active', '', 0)).toThrow();
    fail();
    expect(() =>
      repository.changeWorkspace('tran-phuoc', 'active', 'Xác nhận khởi tạo mẫu hợp lệ.', 0),
    ).toThrow('Không lưu');
    expect(saved()).toBeNull();
    expect(() => createPlatformRepository(port, () => platform, false).read()).toThrow(
      'adapter BE',
    );
  });
  it('versions service changes without claiming to start an actual provider', () => {
    const { repository } = setup();
    const state = repository.updateService(
      'restoration',
      true,
      'Kiểm tra trạng thái cấu hình mẫu.',
      0,
    );
    expect(state.services.restoration).toBe(true);
    expect(state.activity[0].action).toBe('Bật cờ mô phỏng');
    expect(() =>
      repository.updateService('registration', false, 'Bản cũ cần được tải lại trước.', 0),
    ).toThrow('đã thay đổi');
  });
});

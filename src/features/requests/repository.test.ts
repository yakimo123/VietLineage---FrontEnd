import { describe, expect, it } from 'vitest';
import type { AuthUser } from '@/features/auth/schemas';
import { createCorrectionRepository, correctionStorageKey } from './repository';

const member: AuthUser = {
  id: 'member',
  fullName: 'Nguyễn Đình Hùng',
  email: 'member@example.test',
  role: 'member',
  clanId: 'nguyen-dinh',
  memberId: 'hung',
};
const admin: AuthUser = {
  ...member,
  id: 'admin',
  role: 'clan-admin',
  fullName: 'Quản trị dòng họ',
};
const scope = { accountId: member.id, clanId: member.clanId! };
const input = {
  memberId: 'minh',
  reason: 'Cần đối chiếu lại năm sinh với phả ký gia đình.',
  proposedText: 'Năm sinh ghi trong phả ký là 1938.',
  evidenceReference: 'Phả ký gia đình, trang 12',
};
function setup(subjects?: () => Promise<Array<{ id: string; fullName: string }>>) {
  let actor: AuthUser | null = member;
  let fail = false;
  let id = 0;
  const data = new Map<string, string>();
  const repository = createCorrectionRepository({
    storage: () => ({
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => {
        if (fail) throw new Error('Quota');
        data.set(key, value);
      },
    }),
    actor: () => actor,
    subjects: subjects ?? (async () => [{ id: 'minh', fullName: 'Nguyễn Đình Minh' }]),
    now: () => '2026-10-17T10:00:00.000Z',
    id: () => String(++id),
  });
  return {
    repository,
    data,
    actor: (value: AuthUser | null) => {
      actor = value;
    },
    fail: (value: boolean) => {
      fail = value;
    },
  };
}
describe('account-owned correction reports', () => {
  it('creates a report about another member and atomically appends history without editing genealogy', async () => {
    const test = setup();
    const report = await test.repository.create(scope, input);
    const state = test.repository.list(scope);
    expect(report).toMatchObject({
      memberId: 'minh',
      submittedBy: { id: 'member' },
      status: 'pending',
      version: 1,
    });
    expect(state.reports).toHaveLength(1);
    expect(state.history).toHaveLength(1);
    expect(state.history[0].note).toContain('chưa thay đổi');
    expect([...test.data.keys()]).toEqual([correctionStorageKey(scope.clanId)]);
  });
  it('validates reason and subject and prevents a duplicate own pending report', async () => {
    const test = setup();
    await expect(test.repository.create(scope, { ...input, reason: 'ngắn' })).rejects.toThrow(
      '10 ký tự',
    );
    await expect(test.repository.create(scope, { ...input, memberId: 'unknown' })).rejects.toThrow(
      'không còn thuộc',
    );
    await test.repository.create(scope, input);
    await expect(test.repository.create(scope, input)).rejects.toThrow('đã có phản ánh');
  });
  it('filters own reports and audit events while denying ordinary access to the review queue', async () => {
    const test = setup();
    await test.repository.create(scope, input);
    test.actor({ ...member, id: 'someone-else' });
    expect(test.repository.list({ ...scope, accountId: 'someone-else' }).reports).toEqual([]);
    expect(test.repository.list({ ...scope, accountId: 'someone-else' }).history).toEqual([]);
    expect(() => test.repository.list({ ...scope, accountId: 'someone-else' }, 'queue')).toThrow(
      'Chỉ Quản trị',
    );
  });
  it('allows only the owner to withdraw pending reports with a version check and retained history', async () => {
    const test = setup();
    const report = await test.repository.create(scope, input);
    test.actor(admin);
    expect(() =>
      test.repository.resolve(
        { ...scope, accountId: admin.id },
        { id: report.id, version: 1, action: 'cancelled', note: '' },
      ),
    ).toThrow('chỉ được rút');
    test.actor(member);
    expect(() =>
      test.repository.resolve(scope, { id: report.id, version: 9, action: 'cancelled', note: '' }),
    ).toThrow('đã thay đổi');
    expect(
      test.repository.resolve(scope, { id: report.id, version: 1, action: 'cancelled', note: '' })
        .status,
    ).toBe('cancelled');
    expect(test.repository.list(scope).history).toHaveLength(2);
    expect(() =>
      test.repository.resolve(scope, { id: report.id, version: 1, action: 'cancelled', note: '' }),
    ).toThrow('đã thay đổi');
  });
  it('requires an independent exact clan administrator and a substantive review note', async () => {
    const test = setup();
    test.actor(admin);
    const adminScope = { ...scope, accountId: admin.id };
    const own = await test.repository.create(adminScope, input);
    expect(() =>
      test.repository.resolve(adminScope, {
        id: own.id,
        version: 1,
        action: 'accepted',
        note: 'Đã đối chiếu tư liệu.',
      }),
    ).toThrow('Không thể tự');
    for (const role of ['member', 'manager', 'contributor', 'platform-admin'] as const) {
      test.actor({ ...admin, role });
      expect(() =>
        test.repository.resolve(adminScope, {
          id: own.id,
          version: 1,
          action: 'rejected',
          note: 'Cần thêm nguồn tư liệu.',
        }),
      ).toThrow();
    }
  });
  it('records acceptance or rejection as an outcome rather than modifying member records', async () => {
    const test = setup();
    const report = await test.repository.create(scope, input);
    test.actor(admin);
    const adminScope = { ...scope, accountId: admin.id };
    expect(() =>
      test.repository.resolve(adminScope, {
        id: report.id,
        version: 1,
        action: 'accepted',
        note: 'OK',
      }),
    ).toThrow('10 đến');
    const resolved = test.repository.resolve(adminScope, {
      id: report.id,
      version: 1,
      action: 'accepted',
      note: 'Đã tiếp nhận, cần lập đề xuất chỉnh sửa có cấu trúc.',
    });
    expect(resolved).toMatchObject({
      status: 'accepted',
      reviewedBy: { id: admin.id },
      version: 2,
    });
    test.actor(member);
    expect(test.repository.list(scope).reports[0].reviewNote).toContain('đề xuất chỉnh sửa');
    expect([...test.data.keys()]).toEqual([correctionStorageKey(scope.clanId)]);
  });
  it('rechecks the session after async subject lookup so a switched account cannot submit', async () => {
    let release: (value: Array<{ id: string; fullName: string }>) => void;
    const test = setup(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const pending = test.repository.create(scope, input);
    test.actor(admin);
    release!([{ id: 'minh', fullName: 'Nguyễn Đình Minh' }]);
    await expect(pending).rejects.toThrow('Phiên tài khoản');
    expect(test.data.size).toBe(0);
  });
  it('preserves data and audit history on failed persistence and supports retry', async () => {
    const test = setup();
    const report = await test.repository.create(scope, input);
    const before = test.data.get(correctionStorageKey(scope.clanId));
    test.actor(admin);
    test.fail(true);
    const decision = {
      id: report.id,
      version: 1,
      action: 'rejected' as const,
      note: 'Nguồn tư liệu chưa đủ rõ ràng.',
    };
    expect(() => test.repository.resolve({ ...scope, accountId: admin.id }, decision)).toThrow(
      'Không lưu được',
    );
    expect(test.data.get(correctionStorageKey(scope.clanId))).toBe(before);
    test.fail(false);
    expect(test.repository.resolve({ ...scope, accountId: admin.id }, decision).status).toBe(
      'rejected',
    );
  });
  it('rejects stale clan scope or malformed records without replacing existing data', () => {
    const test = setup();
    expect(() => test.repository.list({ ...scope, clanId: 'other' })).toThrow('Phiên tài khoản');
    test.data.set(correctionStorageKey(scope.clanId), '{broken');
    expect(() => test.repository.list(scope)).toThrow('không hợp lệ');
    expect(test.data.get(correctionStorageKey(scope.clanId))).toBe('{broken');
  });
});

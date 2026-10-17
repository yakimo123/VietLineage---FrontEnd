import { describe, expect, it } from 'vitest';
import type { AuthUser } from '@/features/auth/schemas';
import {
  canReviewDonations,
  createDonationRepository,
  DONATIONS_STORAGE_PREFIX,
} from './repository';
import { donationInputSchema, type DonationInput } from './schema';

const member: AuthUser = {
  id: 'local-member',
  fullName: 'Nguyễn Đình Hùng',
  email: 'member@example.test',
  role: 'member',
  clanId: 'nguyen-dinh',
};
const admin: AuthUser = {
  ...member,
  id: 'local-admin',
  fullName: 'Nguyễn Đình An',
  role: 'clan-admin',
};
const input = (patch: Partial<DonationInput> = {}): DonationInput => ({
  campaignId: 'heritage-2026',
  amount: 100_000,
  privacy: 'named',
  note: '',
  reference: '',
  submission: 'pledge',
  acknowledged: true,
  ...patch,
});

function harness() {
  let user: AuthUser | null = { ...member };
  let failWrite = false;
  let mock = true;
  let sequence = 0;
  const data = new Map<string, string>();
  const repository = createDonationRepository({
    activeUser: () => user,
    mockEnabled: () => mock,
    now: () => '2026-10-17T09:00:00.000Z',
    newId: () => `test-${++sequence}`,
    storage: () => ({
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => {
        if (failWrite) throw new Error('quota');
        data.set(key, value);
      },
    }),
  });
  return {
    repository,
    data,
    setUser: (next: AuthUser | null) => {
      user = next;
    },
    setFailWrite: (value: boolean) => {
      failWrite = value;
    },
    setMock: (value: boolean) => {
      mock = value;
    },
  };
}

describe('FE-only donation workflow', () => {
  it('shows only own ledger to ordinary members, with anonymous clan totals', () => {
    const { repository, data } = harness();
    const snapshot = repository.snapshot(member.id);
    expect(snapshot.records).toHaveLength(1);
    expect(snapshot.records[0]?.ownerId).toBe(member.id);
    expect(snapshot.campaigns[0]?.confirmedAmount).toBe(17_000_000);
    expect(snapshot.campaigns[0]?.confirmedCount).toBe(2);
    expect(snapshot.canReview).toBe(false);
    expect(data.size).toBe(0); // Read-only seed rendering does not mutate storage.
  });

  it('separates platform administration from clan donation management', () => {
    const context = harness();
    context.setUser({ ...admin, role: 'platform-admin' });
    expect(canReviewDonations({ ...admin, role: 'platform-admin' })).toBe(false);
    expect(() => context.repository.snapshot()).toThrow(/Quản trị nền tảng/);
    expect(() => context.repository.create(admin.id, input(), 'request')).toThrow();
    expect(context.data.size).toBe(0);
  });

  it('does not use mock repositories when the API mode is selected', () => {
    const context = harness();
    context.setMock(false);
    expect(() => context.repository.snapshot()).toThrow(/API/);
    expect(() => context.repository.create(member.id, input(), 'request')).toThrow(/API/);
    expect(context.data.size).toBe(0);
  });

  it('prevents expired, changed and unjoined identities from writes', () => {
    const context = harness();
    expect(() => context.repository.create('old-account', input(), 'request')).toThrow(
      /Phiên tài khoản/,
    );
    context.setUser(null);
    expect(() => context.repository.create(member.id, input(), 'request')).toThrow();
    context.setUser({ ...member, clanId: undefined });
    expect(() => context.repository.create(member.id, input(), 'request')).toThrow();
    expect(context.data.size).toBe(0);
  });

  it('does not leak or write a different clan campaign or ledger', () => {
    const context = harness();
    context.setUser({ ...member, clanId: 'tran' });
    expect(context.repository.snapshot().records).toEqual([]);
    expect(context.repository.snapshot().campaigns).toEqual([]);
    expect(() => context.repository.create(member.id, input(), 'request')).toThrow(/dòng họ/);
    expect(context.data.size).toBe(0);
  });

  it('creates a pledge without increasing confirmed totals and keeps a stable author ID', () => {
    const { repository } = harness();
    const record = repository.create(member.id, input({ privacy: 'anonymous' }), 'request');
    expect(record.status).toBe('pledged');
    expect(record.ownerId).toBe(member.id);
    expect(record.donorName).toBe(member.fullName);
    expect(record.audit).toHaveLength(1);
    expect(record.audit[0]?.nextStatus).toBe('pledged');
    expect(repository.snapshot().campaigns[0]?.confirmedAmount).toBe(17_000_000);
  });

  it('is idempotent for one submission request and does not duplicate its audit', () => {
    const { repository } = harness();
    const first = repository.create(member.id, input(), 'same-request');
    const again = repository.create(member.id, input(), 'same-request');
    expect(again.id).toBe(first.id);
    expect(
      repository.snapshot().records.filter((record) => record.submissionId === 'same-request'),
    ).toHaveLength(1);
    expect(again.audit).toHaveLength(1);
    expect(() => repository.create(member.id, input({ amount: 200_000 }), 'same-request')).toThrow(
      /nội dung khác/,
    );
  });

  it('requires valid finite integer amount, consent and reference for a report', () => {
    for (const amount of [
      0,
      -100,
      9999,
      100_000_001,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      10_000.5,
    ])
      expect(donationInputSchema.safeParse(input({ amount })).success).toBe(false);
    expect(donationInputSchema.safeParse({ ...input(), acknowledged: false }).success).toBe(false);
    expect(
      donationInputSchema.safeParse(input({ submission: 'report', reference: '' })).success,
    ).toBe(false);
    expect(donationInputSchema.safeParse(input({ amount: 10_000 })).success).toBe(true);
    expect(donationInputSchema.safeParse(input({ amount: 100_000_000 })).success).toBe(true);
  });

  it('requires a valid campaign and submission ID before writing', () => {
    const context = harness();
    expect(() =>
      context.repository.create(member.id, input({ campaignId: 'missing' }), 'request'),
    ).toThrow();
    expect(() => context.repository.create(member.id, input(), '')).toThrow();
    expect(context.data.size).toBe(0);
  });

  it('lets an owner report a pledge but not move it to a different campaign', () => {
    const { repository } = harness();
    const pledge = repository.create(member.id, input(), 'request');
    expect(() =>
      repository.report(
        member.id,
        pledge.id,
        1,
        input({ campaignId: 'education-2026', reference: 'TEST-001' }),
      ),
    ).toThrow(/mục đích/);
    const report = repository.report(member.id, pledge.id, 1, input({ reference: 'TEST-001' }));
    expect(report.status).toBe('reported');
    expect(report.revision).toBe(2);
    expect(report.audit[1]?.action).toBe('reported');
    expect(repository.snapshot().campaigns[0]?.confirmedAmount).toBe(17_000_000);
    expect(() =>
      repository.report(member.id, report.id, report.revision, input({ reference: 'AGAIN' })),
    ).toThrow(/Chỉ bản đăng ký/);
  });

  it('denies managers and ordinary members review authority', () => {
    const context = harness();
    for (const role of ['member', 'manager', 'contributor'] as const) {
      context.setUser({ ...member, role });
      expect(() =>
        context.repository.review(member.id, 'sample-005', 1, 'confirm', 'Kiểm tra minh họa'),
      ).toThrow(/quản trị/);
    }
  });

  it('rejects self-confirmation even for a clan administrator', () => {
    const context = harness();
    context.setUser(admin);
    const record = context.repository.create(
      admin.id,
      input({ submission: 'report', reference: 'TEST-001' }),
      'request',
    );
    expect(() =>
      context.repository.review(admin.id, record.id, 1, 'confirm', 'Tự kiểm tra minh họa'),
    ).toThrow(/chính mình/);
    expect(
      context.repository.snapshot().records.find((item) => item.id === record.id)?.status,
    ).toBe('reported');
  });

  it('includes only confirmed records in campaign totals and keeps a review audit', () => {
    const context = harness();
    context.setUser(admin);
    const record = context.repository.review(
      admin.id,
      'sample-005',
      1,
      'confirm',
      'Đã kiểm tra dữ liệu minh họa.',
    );
    expect(record.status).toBe('confirmed');
    expect(record.audit.at(-1)?.actorId).toBe(admin.id);
    expect(context.repository.snapshot().campaigns[0]?.confirmedAmount).toBe(17_500_000);
    expect(() =>
      context.repository.review(admin.id, record.id, 2, 'confirm', 'Lặp thao tác'),
    ).toThrow(/Trạng thái/);
  });

  it('requires a reason for review and rejects a stale revision', () => {
    const context = harness();
    context.setUser(admin);
    expect(() => context.repository.review(admin.id, 'sample-005', 1, 'reject', ' ')).toThrow(
      /ghi chú/,
    );
    context.repository.review(admin.id, 'sample-005', 1, 'reject', 'Sai mã tham chiếu minh họa.');
    expect(() =>
      context.repository.review(admin.id, 'sample-005', 1, 'confirm', 'Đối chiếu từ form cũ'),
    ).toThrow(/vừa được thay đổi/);
  });

  it('returns a rejected report to its owner for amendment and resubmission', () => {
    const context = harness();
    context.setUser(admin);
    const rejected = context.repository.review(
      admin.id,
      'sample-005',
      1,
      'reject',
      'Mã tham chiếu chưa khớp.',
    );
    context.setUser(member);
    const result = context.repository.report(
      member.id,
      rejected.id,
      rejected.revision,
      input({ amount: 600_000, reference: 'FIXED-001' }),
    );
    expect(result.status).toBe('reported');
    expect(result.amount).toBe(600_000);
    expect(result.audit.at(-1)?.action).toBe('resubmitted');
    expect(result.audit.some((entry) => entry.reason === 'Mã tham chiếu chưa khớp.')).toBe(true);
  });

  it('does not let a different account edit or cancel the owner record', () => {
    const context = harness();
    const record = context.repository.create(member.id, input(), 'request');
    context.setUser(admin);
    expect(() =>
      context.repository.report(
        admin.id,
        record.id,
        record.revision,
        input({ reference: 'OTHER-001' }),
      ),
    ).toThrow(/chính mình|mình tạo/);
    expect(() =>
      context.repository.cancel(admin.id, record.id, record.revision, 'Hủy thay người gửi'),
    ).toThrow(/người tạo/);
  });

  it('reopens confirmed records without deleting evidence or counting them twice', () => {
    const context = harness();
    context.setUser(admin);
    const reopened = context.repository.review(
      admin.id,
      'sample-001',
      2,
      'reopen',
      'Kiểm tra lại mã đối chiếu minh họa.',
    );
    expect(reopened.status).toBe('reported');
    expect(reopened.amount).toBe(12_000_000);
    expect(reopened.audit.at(-1)?.action).toBe('reopened');
    expect(context.repository.snapshot().campaigns[0]?.confirmedAmount).toBe(5_000_000);
    context.repository.review(
      admin.id,
      reopened.id,
      reopened.revision,
      'confirm',
      'Đã đối chiếu lại minh họa.',
    );
    expect(context.repository.snapshot().campaigns[0]?.confirmedAmount).toBe(17_000_000);
  });

  it('cancels only an own unconfirmed record and preserves its history', () => {
    const context = harness();
    const cancelled = context.repository.cancel(
      member.id,
      'sample-005',
      1,
      'Không tiếp tục đăng ký minh họa.',
    );
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.audit.at(-1)?.action).toBe('cancelled');
    expect(() =>
      context.repository.report(
        member.id,
        cancelled.id,
        cancelled.revision,
        input({ reference: 'NEW-001' }),
      ),
    ).toThrow();
    expect(() =>
      context.repository.cancel(member.id, cancelled.id, cancelled.revision, 'Hủy lần nữa'),
    ).toThrow();
  });

  it('does not show success or overwrite the existing ledger when storage fails', () => {
    const context = harness();
    context.repository.create(member.id, input(), 'existing');
    const before = context.data.get(`${DONATIONS_STORAGE_PREFIX}nguyen-dinh`);
    context.setFailWrite(true);
    expect(() => context.repository.create(member.id, input(), 'failing')).toThrow(/Không thể lưu/);
    expect(context.data.get(`${DONATIONS_STORAGE_PREFIX}nguyen-dinh`)).toBe(before);
    context.setFailWrite(false);
    context.repository.create(member.id, input(), 'failing');
    expect(
      context.repository.snapshot().records.filter((record) => record.submissionId === 'failing'),
    ).toHaveLength(1);
  });

  it('preserves corrupt and cross-clan storage rather than silently resetting it', () => {
    const context = harness();
    const key = `${DONATIONS_STORAGE_PREFIX}nguyen-dinh`;
    context.data.set(key, '{bad json');
    expect(() => context.repository.snapshot()).toThrow(/không hợp lệ/);
    expect(() => context.repository.create(member.id, input(), 'request')).toThrow(/không hợp lệ/);
    expect(context.data.get(key)).toBe('{bad json');
    context.data.set(key, JSON.stringify({ version: 1, clanId: 'tran', records: [] }));
    expect(() => context.repository.snapshot()).toThrow(/không hợp lệ/);
  });

  it('rechecks the active role and clan immediately before persisting a change', () => {
    let calls = 0;
    let writes = 0;
    const repository = createDonationRepository({
      activeUser: () => (++calls === 1 ? member : { ...member, role: 'manager' }),
      mockEnabled: () => true,
      newId: () => crypto.randomUUID(),
      storage: () => ({
        getItem: () => null,
        setItem: () => {
          writes += 1;
        },
      }),
    });
    expect(() => repository.create(member.id, input(), 'request')).toThrow(/quyền/);
    expect(writes).toBe(0);
  });
});

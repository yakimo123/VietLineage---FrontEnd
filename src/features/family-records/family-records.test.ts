import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@/features/auth/schemas';
import { initialFamilyRecords, unknownDate } from './data';
import {
  applyFamilyChange,
  canProposeFamilyChange,
  canViewFamilyTree,
  familyTreeContexts,
  formatRecordedDate,
  validateFamilySnapshot,
  type FamilyChange,
} from './model';
import { familyRecordsRepository } from './repository';

const active = vi.hoisted(() => ({ actor: null as AuthUser | null }));
vi.mock('@/features/auth/api/offline-accounts', () => ({ getActiveLocalUser: () => active.actor }));
const member: AuthUser = {
  id: 'local-member',
  fullName: 'Thành viên',
  email: 'member@example.test',
  role: 'member',
  clanId: 'nguyen-dinh',
  memberId: 'hung',
};
const admin: AuthUser = { ...member, id: 'local-admin', role: 'clan-admin', memberId: 'an' };
const event: FamilyChange = {
  kind: 'event',
  event: {
    id: 'new-event',
    personId: 'minh',
    kind: 'memory',
    title: 'Ký ức gia đình',
    date: { precision: 'year', value: '2000' },
    place: 'Hội An',
    description: 'Nội dung ghi lại theo lời kể gia đình.',
    source: 'Sổ tay gia đình giả định',
  },
};
function storage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}
beforeEach(() => {
  active.actor = member;
  vi.stubGlobal('localStorage', storage());
});
afterEach(() => vi.unstubAllGlobals());

describe('extended family records model', () => {
  it('validates multiple unions and keeps each child mapped to exact parents', () => {
    const record = validateFamilySnapshot(initialFamilyRecords()[0]);
    expect(record.unions.filter((union) => union.partners.includes('minh'))).toHaveLength(2);
    expect(record.parentage.find((item) => item.childId === 'extended-bao')?.motherId).toBe(
      'extended-huong',
    );
    expect(record.parentage.find((item) => item.childId === 'hung')?.motherId).toBe('lan');
  });
  it('does not fabricate a day or month from a year-only or unknown record', () => {
    expect(formatRecordedDate({ precision: 'year', value: '1960' })).toBe('Năm 1960');
    expect(formatRecordedDate(unknownDate)).toBe('Chưa rõ thời điểm');
    expect(formatRecordedDate({ precision: 'exact', value: '2021-09-18' })).toBe('18/09/2021');
  });
  it('rejects a child assigned to a parent outside the selected union', () => {
    const record = initialFamilyRecords()[0];
    record.parentage[0].motherId = 'lan';
    expect(() => validateFamilySnapshot(record)).toThrow('Cha, mẹ và con');
  });
  it('rejects duplicate parentage, a self union, and birth/death contradictions', () => {
    const record = initialFamilyRecords()[0];
    record.parentage.push(record.parentage[0]);
    expect(() => validateFamilySnapshot(record)).toThrow('một ánh xạ');
    const other = initialFamilyRecords()[0];
    other.unions[0].partners = ['minh', 'minh'];
    expect(() => validateFamilySnapshot(other)).toThrow('hai hồ sơ');
    const correction: FamilyChange = {
      kind: 'correction',
      personId: 'minh',
      birth: { precision: 'year', value: '2022' },
      death: { precision: 'year', value: '2021' },
      deceased: true,
      note: 'Nội dung hiệu chỉnh có đối chiếu.',
    };
    expect(() => applyFamilyChange(initialFamilyRecords()[0], correction)).toThrow('mất không thể');
  });
  it('preserves source snapshot when applying a new event', () => {
    const record = initialFamilyRecords()[0];
    const updated = applyFamilyChange(record, event);
    expect(updated.version).toBe(2);
    expect(updated.events).toHaveLength(record.events.length + 1);
    expect(record.version).toBe(1);
  });
  it('rejects a duplicate union and an ongoing union for a deceased person', () => {
    const record = initialFamilyRecords()[0];
    record.unions.push({ ...record.unions[0], id: 'duplicate' });
    expect(() => validateFamilySnapshot(record)).toThrow('cùng người và cùng thời điểm');
    const other = initialFamilyRecords()[0];
    other.unions[0] = { ...other.unions[0], status: 'ongoing', end: unknownDate };
    expect(() => validateFamilySnapshot(other)).toThrow('đang tiếp diễn');
  });
  it('does not infer access to another tree from clan administrator or platform role', () => {
    expect(canViewFamilyTree(admin, 'maternal-private')).toBe(false);
    expect(canViewFamilyTree(member, 'maternal-private')).toBe(true);
    expect(canViewFamilyTree({ ...admin, role: 'platform-admin' }, 'nguyen-main')).toBe(false);
    expect(canProposeFamilyChange(member, 'tran-public')).toBe(false);
    expect(canViewFamilyTree(null, 'tran-public')).toBe(true);
    expect(familyTreeContexts(admin).find((item) => item.id === 'maternal-private')?.title).toBe(
      'Một cây được chia sẻ riêng',
    );
  });
  it('rejects future, invalid and out-of-lifetime event dates', () => {
    const future = {
      ...event,
      event: { ...event.event, date: { precision: 'year' as const, value: '2999' } },
    };
    expect(() => applyFamilyChange(initialFamilyRecords()[0], future)).toThrow('năm hiện tại');
    const invalid = {
      ...event,
      event: { ...event.event, date: { precision: 'exact' as const, value: '2000-02-31' } },
    };
    expect(() => applyFamilyChange(initialFamilyRecords()[0], invalid)).toThrow();
    const early = {
      ...event,
      event: { ...event.event, date: { precision: 'year' as const, value: '1900' } },
    };
    expect(() => applyFamilyChange(initialFamilyRecords()[0], early)).toThrow('khoảng đời');
  });
});

describe('extended family records development adapter', () => {
  const submit = () =>
    familyRecordsRepository.submit({
      treeId: 'nguyen-main',
      baseVersion: 1,
      change: event,
      reason: 'Đối chiếu thêm lời kể gia đình.',
    });
  it('queues a proposal without updating published data; another actor approves with snapshots', () => {
    const proposal = submit();
    expect(familyRecordsRepository.read('nguyen-main').snapshot.version).toBe(1);
    active.actor = admin;
    familyRecordsRepository.review({
      id: proposal.id,
      decision: 'approved',
      note: 'Đã đối chiếu sổ ghi chép.',
    });
    const result = familyRecordsRepository.read('nguyen-main');
    expect(result.snapshot.version).toBe(2);
    expect(result.proposals[0].before.version).toBe(1);
    expect(result.proposals[0].after?.version).toBe(2);
    expect(result.proposals[0].reviewer?.id).toBe(admin.id);
  });
  it('blocks self-approval even for a clan administrator', () => {
    active.actor = admin;
    const proposal = submit();
    expect(() =>
      familyRecordsRepository.review({
        id: proposal.id,
        decision: 'approved',
        note: 'Tự đối chiếu sổ ghi.',
      }),
    ).toThrow('Không thể tự duyệt');
  });
  it('enforces approver role and tenant on write paths', () => {
    const proposal = submit();
    active.actor = { ...admin, role: 'manager' };
    expect(() =>
      familyRecordsRepository.review({
        id: proposal.id,
        decision: 'approved',
        note: 'Đã đối chiếu.',
      }),
    ).toThrow('không có quyền');
    active.actor = { ...admin, clanId: 'another-clan' };
    expect(submit).toThrow('chưa có quyền');
    expect(() => familyRecordsRepository.read('nguyen-main')).toThrow('chưa được cấp quyền');
  });
  it('requires rejection reason and leaves published record unchanged', () => {
    const proposal = submit();
    active.actor = admin;
    expect(() =>
      familyRecordsRepository.review({ id: proposal.id, decision: 'rejected', note: '' }),
    ).toThrow();
    familyRecordsRepository.review({
      id: proposal.id,
      decision: 'rejected',
      note: 'Chưa đủ nguồn, cần bổ sung.',
    });
    expect(familyRecordsRepository.read('nguyen-main').snapshot.version).toBe(1);
    expect(familyRecordsRepository.read('nguyen-main').proposals[0].status).toBe('rejected');
  });
  it('prevents stale overwrite and prevents processing a completed proposal twice', () => {
    const first = submit();
    const second = submit();
    active.actor = admin;
    familyRecordsRepository.review({
      id: first.id,
      decision: 'approved',
      note: 'Đã kiểm tra nguồn.',
    });
    expect(() =>
      familyRecordsRepository.review({
        id: second.id,
        decision: 'approved',
        note: 'Đã kiểm tra nguồn.',
      }),
    ).toThrow('Phiên bản đã thay đổi');
    expect(() =>
      familyRecordsRepository.review({
        id: first.id,
        decision: 'rejected',
        note: 'Kiểm tra lại nguồn.',
      }),
    ).toThrow('không còn');
  });
  it('isolates submitted proposals between accounts and refreshes identity for every operation', () => {
    submit();
    active.actor = { ...member, id: 'another-member' };
    expect(familyRecordsRepository.read('nguyen-main').proposals).toHaveLength(0);
    active.actor = null;
    expect(submit).toThrow('đăng nhập');
    expect(familyRecordsRepository.read('tran-public').snapshot.people).toHaveLength(1);
    expect(() => familyRecordsRepository.read('maternal-private')).toThrow('chưa được cấp quyền');
  });
  it('fails before success when browser storage is unavailable', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    });
    expect(submit).toThrow('Không thể lưu');
  });
});

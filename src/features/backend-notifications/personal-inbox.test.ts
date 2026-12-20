import { describe, expect, it } from 'vitest';
import { inboxQuery, groupNotices } from './PersonalNotificationsPage';
import { nomineeChoice } from './SuccessionNoticeDialog';
import { inboxSchema, type PersonalNotice } from './repository';
const plan = {
  id: 10,
  version: 3,
  revision: 2,
  clanId: 3,
  holderUserId: 1,
  primaryUserId: 2,
  backupUserId: 4,
  primaryAccepted: false,
  backupAccepted: false,
  revoked: false,
  requiredConfirmations: 2,
  objectionDays: 7,
};
describe('personal inbox', () => {
  it('preserves global filters and bounded pagination without accepting recipient input', () => {
    expect(
      Object.fromEntries(
        inboxQuery(
          new URLSearchParams(
            'page=2&category=SUCCESSION&status=UNREAD&clanId=8&q=hello&sort=oldest&userId=999',
          ),
        ),
      ),
    ).toEqual({
      page: '2',
      size: '20',
      category: 'SUCCESSION',
      status: 'UNREAD',
      clanId: '8',
      q: 'hello',
      sort: 'oldest',
    });
  });
  it('groups only succession updates on this page for the same clan and record, keeping all IDs', () => {
    const notice: PersonalNotice = {
      id: 1,
      sourceId: 1,
      clanId: 7,
      clanName: 'A',
      referenceType: 'PLAN',
      referenceId: 2,
      kind: 'SUCCESSION_UPDATE',
      title: 'Kế nhiệm',
      status: 'SENT',
      createdAt: '2026-01-01',
      category: 'SUCCESSION',
    };
    const event: PersonalNotice = { ...notice, category: 'EVENT', id: 5 };
    expect(
      groupNotices([
        notice,
        { ...notice, id: 2, clanId: 8 },
        { ...notice, id: 3, referenceType: 'REQUEST' },
        { ...notice, id: 4, status: 'READ' },
        event,
        { ...event, id: 6 },
      ]).map((g) => g.map((n) => n.id)),
    ).toEqual([[1, 4], [2], [3], [5], [6]]);
  });
  it('bounds forged query values before requesting the inbox', () => {
    const query = inboxQuery(
      new URLSearchParams(
        'page=999999999999&clanId=-1&category=INVALID&status=FAILED&sort=anything',
      ),
    );
    expect(query.get('page')).toBe('0');
    expect(query.get('clanId')).toBeNull();
    expect(query.get('category')).toBe('ALL');
    expect(query.get('status')).toBe('ALL');
    expect(query.get('sort')).toBe('newest');
  });
  it('limits designation actions to the current nominee and ignores role names', () => {
    expect(nomineeChoice(plan, '2')).toBe('PRIMARY');
    expect(nomineeChoice(plan, '4')).toBe('BACKUP');
    expect(nomineeChoice(plan, '1')).toBeNull();
    expect(nomineeChoice(plan, '999')).toBeNull();
    expect(nomineeChoice({ ...plan, revoked: true }, '2')).toBeNull();
    expect(nomineeChoice({ ...plan, primaryUserId: 999 }, '2')).toBeNull();
  });
  it('requires the unified server contract instead of accepting an old event page', () => {
    expect(
      inboxSchema.safeParse({
        content: [],
        pageNumber: 0,
        pageSize: 20,
        totalElements: 0,
        totalPages: 0,
        last: true,
      }).success,
    ).toBe(false);
  });
});

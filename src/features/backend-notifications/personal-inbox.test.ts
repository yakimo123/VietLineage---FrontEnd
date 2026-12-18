import { describe, expect, it } from 'vitest';
import { inboxQuery } from './PersonalNotificationsPage';
import { nomineeChoice } from './SuccessionNoticeDialog';
import { inboxSchema } from './repository';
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

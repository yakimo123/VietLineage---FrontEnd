import { beforeEach, describe, expect, it, vi } from 'vitest';
const apiDataRequest = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/client', async (original) => ({
  ...(await original<typeof import('@/shared/api/client')>()),
  apiDataRequest,
}));
import { ApiError } from '@/shared/api/client';
import { planTermsProblem, platformRepository as repository } from './repository';
import { label, pages, planRevisionSchema, statusLabels, vnd, wallDateTime } from './model';

const user = {
  id: 2,
  email: 'ngoc@example.test',
  fullName: 'Lê Thị Ngọc',
  status: 'BANNED',
  platformRole: 'USER',
  emailVerified: true,
};
const path = () => String(apiDataRequest.mock.calls.at(-1)![0]);

describe('Quản trị hệ thống adapter', () => {
  beforeEach(() => apiDataRequest.mockReset());

  it('treats only a confirmed answer as an administrator and keeps real failures visible', async () => {
    apiDataRequest.mockResolvedValueOnce(1);
    await expect(repository.me()).resolves.toBe(1);
    for (const status of [403, 404]) {
      apiDataRequest.mockRejectedValueOnce(new ApiError('no', status, 'ACCESS_DENIED'));
      await expect(repository.me()).resolves.toBeNull();
    }
    apiDataRequest.mockRejectedValueOnce(new ApiError('down', 500));
    await expect(repository.me()).rejects.toMatchObject({ status: 500 });
    apiDataRequest.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(repository.me()).rejects.toThrow('Failed to fetch');
  });

  it('asks for one page of accounts with known filters only', async () => {
    apiDataRequest.mockResolvedValue({ content: [] });
    await repository.users(1, { status: 'BANNED', role: 'USER', email: '  ngoc@ ' });
    expect(path()).toBe('/admin/users?page=1&size=20&status=BANNED&role=USER&email=ngoc%40');
    await repository.users(0, {});
    expect(path()).toBe('/admin/users?page=0&size=20');
    expect(() => repository.users(0, { role: 'CLAN_OWNER' })).toThrow();
    expect(() => repository.users(-1, {})).toThrow();
  });

  it('sends the status with a recorded reason and refuses an answer about another account', async () => {
    apiDataRequest.mockResolvedValueOnce(user);
    await expect(repository.changeStatus(2, 'BANNED', 'POLICY_VIOLATION')).resolves.toMatchObject({
      status: 'BANNED',
    });
    const [address, , init] = apiDataRequest.mock.calls[0]!;
    expect(address).toBe('/admin/users/2/status');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ status: 'BANNED', reasonCode: 'POLICY_VIOLATION' });
    apiDataRequest.mockResolvedValueOnce({ ...user, id: 3 });
    await expect(repository.changeStatus(2, 'ACTIVE', 'REVIEW_COMPLETED')).rejects.toThrow(
      'không đúng tài khoản',
    );
    await expect(repository.changeStatus(2, 'BANNED', 'BECAUSE' as never)).rejects.toThrow();
    expect(apiDataRequest).toHaveBeenCalledTimes(2);
  });

  it('turns a day filter of the log into the whole Vietnam day and refuses free text codes', async () => {
    apiDataRequest.mockResolvedValue({ content: [] });
    await repository.audit(0, {
      action: ' USER_STATUS_CHANGE ',
      from: '2026-10-01',
      to: '2026-10-31',
    });
    expect(path()).toBe(
      '/admin/audit-logs?page=0&size=20&action=USER_STATUS_CHANGE&from=2026-10-01T00%3A00%3A00&to=2026-10-31T23%3A59%3A59',
    );
    expect(() => repository.audit(0, { from: '01/10/2026' })).toThrow('Ngày không hợp lệ.');
    expect(() => repository.audit(0, { action: 'drop table' })).toThrow('Mã lọc không hợp lệ.');
  });

  it('words codes, server wall-clock times and money plainly', () => {
    expect(label(statusLabels, 'BANNED')).toBe('Đã khóa');
    expect(label(statusLabels, 'SOMETHING_NEW')).toBe('Khác');
    expect(label(statusLabels, null)).toBe('Chưa rõ');
    expect(wallDateTime('2026-10-30T09:15:42.123')).toBe('30/10/2026 16:15');
    expect(wallDateTime('2026-12-14T17:30:00')).toBe('15/12/2026 00:30');
    expect(wallDateTime('2026-10-30')).toBe('30/10/2026');
    expect(wallDateTime('not a date')).toBe('');
    expect(vnd(200000)).toBe('200.000 đ');
    expect(vnd(null)).toBe('Chưa rõ');
  });

  it('sends every settings term with the version on screen, the reason and consent only when asked', async () => {
    const terms = {
      freeMaxTrees: 20,
      freeMaxMembers: 1000,
      newOrdersEnabled: true,
      renewalsEnabled: false,
      checkoutTtlMinutes: 15,
      retroRequestsEnabled: true,
    };
    apiDataRequest.mockResolvedValue({ version: 4, terms });
    await repository.updateSettings(3, terms, { reasonCode: 'POLICY_UPDATE', note: '  ' }, true);
    const [address, , init] = apiDataRequest.mock.calls.at(-1)!;
    expect([address, init.method]).toEqual(['/admin/subscription-settings', 'PATCH']);
    expect(JSON.parse(init.body)).toEqual({
      version: 3,
      ...terms,
      acknowledgeReduction: true,
      reasonCode: 'POLICY_UPDATE',
    });
    expect(() =>
      repository.previewSettings(
        3,
        { ...terms, checkoutTtlMinutes: 30 },
        { reasonCode: 'POLICY_UPDATE' },
      ),
    ).toThrow();
    expect(() =>
      repository.previewSettings(3, terms, { reasonCode: 'ANYTHING' as never }),
    ).toThrow();
  });

  it('checks a plan the way the server does before sending it', async () => {
    const terms = {
      name: 'Gói năm',
      description: null,
      price: 300000,
      currency: 'VND',
      durationDays: 365,
      maxTrees: 5,
      maxMembers: 2000,
      maxRetroRestorations: 20,
      saleEnabled: true,
    };
    expect(planTermsProblem(terms)).toBeNull();
    expect(planTermsProblem({ ...terms, price: 3000 })).toContain('5 000');
    expect(planTermsProblem({ ...terms, price: 1000.5 })).toContain('nguyên');
    expect(planTermsProblem({ ...terms, durationDays: 0 })).toContain('1 đến 3 650');
    expect(planTermsProblem({ ...terms, maxTrees: -1 })).toContain('Hạn mức');
    await expect(
      repository.createPlan('free', terms, { reasonCode: 'SERVICE_LAUNCH' }),
    ).rejects.toThrow();
    await expect(
      repository.createPlan('FREE', terms, { reasonCode: 'SERVICE_LAUNCH' }),
    ).rejects.toThrow('gói miễn phí');
    apiDataRequest.mockResolvedValueOnce({
      id: 9,
      code: 'GOI_NAM',
      version: 0,
      terms,
      validationErrors: [],
    });
    await repository.createPlan('GOI_NAM', terms, { reasonCode: 'SERVICE_LAUNCH' });
    expect(JSON.parse(apiDataRequest.mock.calls.at(-1)![2].body)).toEqual({
      code: 'GOI_NAM',
      name: 'Gói năm',
      description: null,
      price: 300000,
      currency: 'VND',
      durationDays: 365,
      maxTrees: 5,
      maxMembers: 2000,
      maxRetroRestorations: 20,
      saleEnabled: true,
      reasonCode: 'SERVICE_LAUNCH',
    });
    apiDataRequest.mockResolvedValueOnce({
      id: 8,
      code: 'GOI_NAM',
      version: 1,
      terms,
      validationErrors: [],
    });
    await expect(
      repository.updatePlan({ id: 9, version: 0 }, terms, {
        reasonCode: 'ROLLBACK',
        sourceRevisionId: 41,
      }),
    ).rejects.toThrow('không đúng gói');
  });

  it('preserves valid catalogue rows when the server withholds invalid plan terms', () => {
    const terms = {
      name: 'Gói năm',
      description: null,
      price: 300000,
      currency: 'VND',
      durationDays: 365,
      maxTrees: 5,
      maxMembers: 2000,
      maxRetroRestorations: 20,
      saleEnabled: true,
    };
    const result = pages.plans.parse({
      content: [
        { id: 1, code: 'VALID', version: 2, terms, validationErrors: [] },
        {
          id: 2,
          code: 'INVALID_NULL',
          version: 4,
          terms: null,
          validationErrors: ['INVALID_PLAN_TERMS'],
        },
        { id: 3, code: 'INVALID_OMITTED', version: 1, validationErrors: ['INVALID_PLAN_TERMS'] },
      ],
      pageNumber: 0,
      pageSize: 20,
      totalElements: 3,
      totalPages: 1,
      last: true,
    });
    expect(result.content[0]!.terms).toEqual(terms);
    expect(result.content[1]!.terms).toBeNull();
    expect(result.content[2]!.terms).toBeUndefined();
    expect(result.content[1]!.validationErrors).toEqual(['INVALID_PLAN_TERMS']);
    // History must still supply actual recorded terms; it must not invent a restorable snapshot.
    expect(planRevisionSchema.safeParse({ id: 1, version: 2, terms: null }).success).toBe(false);
  });
});

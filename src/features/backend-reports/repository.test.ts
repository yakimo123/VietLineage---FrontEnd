import { beforeEach, describe, expect, it, vi } from 'vitest';
const apiDataRequest = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/client', () => ({ apiDataRequest }));
import { backendReportsRepository as repository } from './repository';
import { concludeSchema, createReportSchema, detailSchema, reportTarget } from './model';
const create = {
  requestId: 'a12cb0f0-5068-44da-a533-b14193b8c4a4',
  target: { type: 'FAMILY_MEMBER' as const, treeId: 11, memberId: 22 },
  reasonCode: 'PROFILE_INACCURACY',
  description: 'Năm sinh chưa đúng với tư liệu.',
  concernsOwner: false,
};
describe('native moderation report integration', () => {
  beforeEach(() => apiDataRequest.mockReset().mockResolvedValue({ id: 10 }));
  it('uses UUID request id and exact target/reason, no fake moderation outcome', async () => {
    await repository.create(2, create);
    expect(apiDataRequest.mock.calls[0][0]).toBe('/clans/2/reports');
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual(create);
  });
  it('keeps own reports global but owner queue clan-scoped', async () => {
    await repository.mine(1, 'PENDING');
    await repository.queue(2, 0, 'REVIEWING');
    expect(apiDataRequest.mock.calls[0][0]).toBe('/reports/me?page=1&size=12&status=PENDING');
    expect(apiDataRequest.mock.calls[1][0]).toBe(
      '/clans/2/reports?page=0&size=12&status=REVIEWING',
    );
  });
  it('uses distinct own/detail routes and refuses different receipt ID', async () => {
    await repository.detail(10);
    await repository.detail(10, 2);
    expect(apiDataRequest.mock.calls[0][0]).toBe('/reports/me/10');
    expect(apiDataRequest.mock.calls[1][0]).toBe('/clans/2/reports/10');
    apiDataRequest.mockResolvedValueOnce({ id: 11 });
    await expect(repository.detail(10)).rejects.toThrow('không khớp');
  });
  it('uses expected report AND current target version to start review', async () => {
    await repository.start(2, 10, 3, 7);
    expect(apiDataRequest.mock.calls[0][0]).toBe('/clans/2/reports/10/start-review');
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual({
      expectedVersion: 3,
      expectedTargetVersion: 7,
    });
  });
  it('rejection omits actionReference entirely and resolution requires explicit BE action', () => {
    const reject = {
      expectedVersion: 3,
      expectedTargetVersion: 7,
      decision: 'REJECTED',
      outcomeCode: 'INSUFFICIENT_INFORMATION',
      note: 'Chưa có tư liệu đối chiếu đầy đủ.',
    };
    expect(concludeSchema.safeParse(reject).success).toBe(true);
    expect(concludeSchema.safeParse({ ...reject, actionReference: null }).success).toBe(false);
    expect(
      concludeSchema.safeParse({ ...reject, decision: 'RESOLVED', outcomeCode: 'ACTION_VERIFIED' })
        .success,
    ).toBe(false);
    expect(
      concludeSchema.safeParse({
        ...reject,
        decision: 'RESOLVED',
        outcomeCode: 'ACTION_VERIFIED',
        actionReference: { type: 'BE_APPROVED_ACTION', id: 50 },
      }).success,
    ).toBe(true);
  });
  it('reads unwrapped receipt and unavailable content without reconstructing private text', () => {
    const detail = detailSchema.parse({
      id: 10,
      version: 1,
      status: 'PENDING',
      submittedAt: '2027-01-01T00:00:00Z',
      updatedAt: '2027-01-01T00:00:00Z',
      reviewAvailability: 'INDEPENDENT_REVIEW_REQUIRED',
    });
    expect(detail.submittedContent).toBeUndefined();
    expect(detail.reviewAvailability).toBe('INDEPENDENT_REVIEW_REQUIRED');
  });
  it('rejects smuggled target fields and cross-target reason codes', () => {
    expect(reportTarget.safeParse({ type: 'CLAN_WEBSITE', treeId: 1 }).success).toBe(false);
    expect(reportTarget.safeParse({ type: 'POST', postSlug: 'bad slug' }).success).toBe(false);
    expect(
      createReportSchema.safeParse({ ...create, reasonCode: 'INAPPROPRIATE_CONTENT' }).success,
    ).toBe(false);
    expect(createReportSchema.safeParse({ ...create, requestId: 'fixture-key' }).success).toBe(
      false,
    );
  });
  it('propagates fail-closed policy error without fake receipt fallback', async () => {
    const policy = new Error('REPORT_INTAKE_UNAVAILABLE');
    apiDataRequest.mockRejectedValueOnce(policy);
    await expect(repository.create(2, create)).rejects.toBe(policy);
    expect(apiDataRequest).toHaveBeenCalledTimes(1);
  });
  it('rejects unsafe IDs/versions before a write', async () => {
    await expect(repository.start(2, 10, Number.MAX_SAFE_INTEGER + 1, 7)).rejects.toThrow();
    expect(apiDataRequest).not.toHaveBeenCalled();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beginTokenSession, endTokenSession } from '@/shared/api/token-session';
import {
  canExecuteSuccessionWindow,
  checkSuccessionEvidenceFile,
  formatSuccessionWindowStatus,
  SUCCESSION_EVIDENCE_MAX_BYTES,
} from './model';
import { successionRepository } from './repository';
import { successionNoticeSearch } from './SuccessionNoticesCard';

describe('succession policy & validation helpers', () => {
  it('accepts only JPEG, PNG, or PDF between 1 byte and 10 MiB', () => {
    expect(checkSuccessionEvidenceFile({ type: 'application/pdf', size: 1 })).toBeNull();
    expect(
      checkSuccessionEvidenceFile({ type: 'image/jpeg', size: SUCCESSION_EVIDENCE_MAX_BYTES }),
    ).toBeNull();
    expect(checkSuccessionEvidenceFile({ type: 'image/png', size: 4096 })).toBeNull();

    expect(checkSuccessionEvidenceFile({ type: 'text/html', size: 100 })).toMatch(
      /JPEG, PNG hoặc PDF/,
    );
    expect(checkSuccessionEvidenceFile({ type: 'application/pdf', size: 0 })).toMatch(/1 byte/);
    expect(
      checkSuccessionEvidenceFile({
        type: 'application/pdf',
        size: SUCCESSION_EVIDENCE_MAX_BYTES + 1,
      }),
    ).toMatch(/10 MiB/);
  });

  it('unlocks final candidate execution only after the full 14 × 24h UTC objection window', () => {
    const startMs = Date.parse('2026-12-09T05:00:00Z');
    const windowEndsAt = '2026-12-23T05:00:00Z';

    expect(
      canExecuteSuccessionWindow(
        { status: 'OBJECTION_WINDOW', windowEndsAt, authorityCurrent: true },
        Date.parse('2026-12-23T04:59:59Z'),
      ),
    ).toBe(false);

    expect(
      canExecuteSuccessionWindow(
        { status: 'OBJECTION_WINDOW', windowEndsAt, authorityCurrent: true },
        Date.parse('2026-12-23T05:00:00Z'),
      ),
    ).toBe(true);

    expect(
      canExecuteSuccessionWindow(
        { status: 'OBJECTION_WINDOW', windowEndsAt, authorityCurrent: false },
        Date.parse('2026-12-24T05:00:00Z'),
      ),
    ).toBe(false);

    expect(
      canExecuteSuccessionWindow(
        { status: 'DISPUTED', windowEndsAt, authorityCurrent: true },
        Date.parse('2026-12-24T05:00:00Z'),
      ),
    ).toBe(false);

    const pendingStatus = formatSuccessionWindowStatus(windowEndsAt, startMs);
    expect(pendingStatus.ready).toBe(false);
    expect(pendingStatus.deadlineText).toBe('23/12/2026 · 12:00');
    expect(pendingStatus.remainingText).toContain('14 ngày');
  });

  it('builds deep-link query params for succession notifications', () => {
    expect(
      successionNoticeSearch(3, {
        id: 9,
        clanId: 3,
        referenceType: 'REQUEST',
        referenceId: 42,
        title: 'Cập nhật chuyển giao quyền',
        status: 'SENT',
        createdAt: '2026-12-09T05:00:00',
      }),
    ).toBe('clanId=3&tab=requests&requestId=42');

    expect(
      successionNoticeSearch(3, {
        id: 10,
        clanId: 3,
        referenceType: 'PLAN',
        referenceId: 7,
        title: 'Cập nhật chuyển giao quyền',
        status: 'SENT',
        createdAt: '2026-12-09T05:00:00',
      }),
    ).toBe('clanId=3&tab=designation');
  });
});

describe('successionRepository strict BE allowlist contracts', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_BASE_URL', '/api/v1');
  });

  afterEach(() => {
    endTokenSession();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('sends allowlisted integer JSON payloads for designation, confirmation, and branch head appointment', async () => {
    beginTokenSession({
      accessToken: 'test-jwt',
      refreshToken: 'test-refresh',
      tokenType: 'Bearer',
      expiresIn: 3600,
    });

    const calls: { url: string; method: string; body: unknown }[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
      calls.push({ url, method, body });

      if (url.endsWith('/designation') && method === 'PUT') {
        return new Response(
          JSON.stringify({
            status: 200,
            data: {
              id: 11,
              version: 0,
              revision: 1,
              clanId: 3,
              branchId: null,
              holderUserId: 1,
              primaryUserId: 2,
              backupUserId: 5,
              primaryAccepted: false,
              backupAccepted: false,
              revoked: false,
              requiredConfirmations: 2,
              objectionDays: 14,
            },
          }),
          { status: 200 },
        );
      }

      if (url.endsWith('/requests/77/confirm') && method === 'POST') {
        return new Response(
          JSON.stringify({
            status: 200,
            data: {
              id: 77,
              version: 4,
              revision: 1,
              clanId: 3,
              branchId: null,
              holderUserId: 1,
              candidateUserId: 5,
              requesterUserId: 6,
              planId: 11,
              backupCandidate: true,
              status: 'OBJECTION_WINDOW',
              triggerType: 'UNREACHABLE',
              description: 'Chủ dòng họ mất liên lạc dài ngày',
              candidateAccepted: true,
              validConfirmations: 2,
              requiredConfirmations: 2,
              objectionDays: 14,
              windowEndsAt: '2026-12-23T05:00:00Z',
              completedAt: null,
              authorityCurrent: true,
              evidence: [],
              statements: [],
            },
          }),
          { status: 200 },
        );
      }

      if (url.endsWith('/branch-heads/14') && method === 'PUT') {
        return new Response(null, { status: 204 });
      }

      throw new Error(`Unexpected fetch ${method} ${url}`);
    });

    await expect(
      successionRepository.configureDesignation(3, {
        expectedVersion: 0,
        primaryUserId: 2,
        backupUserId: 2,
      }),
    ).rejects.toThrow(/khác nhau/);

    const plan = await successionRepository.configureDesignation(3, {
      expectedVersion: 0,
      branchId: null,
      primaryUserId: 2,
      backupUserId: 5,
    });
    expect(plan.id).toBe(11);
    expect(calls[0]?.body).toEqual({
      expectedVersion: 0,
      primaryUserId: 2,
      backupUserId: 5,
    });

    const confirmed = await successionRepository.confirmRequest(3, 77, {
      expectedVersion: 3,
      decision: 'CONFIRM',
      evidenceVerified: true,
      backupVerified: true,
    });
    expect(confirmed.status).toBe('OBJECTION_WINDOW');
    expect(calls[1]?.body).toEqual({
      expectedVersion: 3,
      decision: 'CONFIRM',
      evidenceVerified: true,
      backupVerified: true,
    });

    await successionRepository.appointBranchHead(3, 14, 2, 8);
    expect(calls[2]?.body).toEqual({
      expectedVersion: 2,
      candidateUserId: 8,
    });
  });

  it('rejects out-of-range page sizes and cross-clan payloads', async () => {
    await expect(successionRepository.listRequests(3, 0, 101)).rejects.toThrow(/1 đến 100/);
    await expect(successionRepository.notices(3, 0, 0)).rejects.toThrow(/1 đến 100/);

    beginTokenSession({
      accessToken: 'test-jwt',
      refreshToken: 'test-refresh',
      tokenType: 'Bearer',
      expiresIn: 3600,
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: 200,
          data: {
            id: 1,
            version: 0,
            revision: 1,
            clanId: 999,
            branchId: null,
            holderUserId: 1,
            primaryUserId: 2,
            backupUserId: null,
            primaryAccepted: false,
            backupAccepted: false,
            revoked: false,
            requiredConfirmations: 2,
            objectionDays: 14,
          },
        }),
        { status: 200 },
      ),
    );

    await expect(successionRepository.designation(3, null)).rejects.toThrow(
      /không thuộc dòng họ đang chọn/,
    );
  });
});

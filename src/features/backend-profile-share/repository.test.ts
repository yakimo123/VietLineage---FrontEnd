import { beforeEach, describe, expect, it, vi } from 'vitest';
const { apiDataRequest } = vi.hoisted(() => ({ apiDataRequest: vi.fn() }));
vi.mock('@/shared/api/client', () => ({ apiDataRequest }));
import {
  profileShareRepository as repo,
  publicProfileSchema,
  shareStateSchema,
  shareUrl,
} from './repository';
const member = { kind: 'MEMBER' as const, treeId: 3, memberId: 9, version: 4 };
const input = {
  fields: ['fullName' as const],
  expiresAt: null,
  expectedVersion: null,
  consentConfirmed: true,
};
describe('profile sharing', () => {
  beforeEach(() => apiDataRequest.mockReset().mockResolvedValue({}));
  it('sends exact member scope and reviewed version without account IDs', async () => {
    await repo.create(member, input);
    expect(apiDataRequest.mock.calls[0][0]).toBe('/family-trees/3/members/9/profile-share');
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual({
      ...input,
      expectedMemberVersion: 4,
    });
  });
  it('self sharing always uses me, even without a clan', async () => {
    await repo.create({ kind: 'USER' }, input);
    expect(apiDataRequest.mock.calls[0][0]).toBe('/users/me/profile-share');
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).not.toHaveProperty('userId');
  });
  it('rejects unsupported self fields and invalid IDs before sending', () => {
    expect(() => repo.create({ kind: 'USER' }, { ...input, fields: ['biography'] })).toThrow();
    expect(() => repo.settings({ ...member, treeId: -1 })).toThrow();
    expect(apiDataRequest).not.toHaveBeenCalled();
  });
  it('public lookup explicitly omits authentication and caching', async () => {
    await repo.publicProfile('A'.repeat(43));
    expect(apiDataRequest.mock.calls[0][2]).toMatchObject({
      auth: 'none',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
    expect(() => repo.publicProfile('../users/me')).toThrow();
  });
  it('revoke sends the last known version and never a raw capability', async () => {
    await repo.revoke(member, 2);
    expect(apiDataRequest.mock.calls[0][0]).toMatch(/\/profile-share\/revoke$/);
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual({ expectedVersion: 2 });
  });
  it('rejects public responses exposing unexpected identity fields', () => {
    expect(
      publicProfileSchema.safeParse({
        kind: 'MEMBER',
        fields: { fullName: 'Test', email: 'private@example.test' },
      }).success,
    ).toBe(false);
    expect(publicProfileSchema.safeParse({ kind: 'MEMBER', memberId: 9, fields: {} }).success).toBe(
      false,
    );
  });
  it('accepts empty selected values and rich lunar dates without source notes', () => {
    expect(publicProfileSchema.parse({ kind: 'MEMBER', fields: {} }).fields).toEqual({});
    const value = publicProfileSchema.parse({
      kind: 'MEMBER',
      fields: {
        birthDate: {
          calendar: 'LUNAR',
          precision: 'YEAR',
          qualifier: 'APPROXIMATE',
          year: 1900,
          rawText: 'private note',
        },
      },
    });
    expect(value.fields.birthDate).not.toHaveProperty('rawText');
    expect(value.fields.birthDate?.qualifier).toBe('APPROXIMATE');
  });
  it('accepts unissued settings and rejects untrusted share links', () => {
    expect(
      shareStateSchema.parse({
        version: null,
        active: false,
        fields: [],
        expiresAt: null,
        sharePath: null,
      }).version,
    ).toBeNull();
    expect(shareUrl('/shared/profiles/' + 'B'.repeat(43), 'https://example.test')).toBe(
      'https://example.test/shared/profiles/' + 'B'.repeat(43),
    );
    expect(() => shareUrl('//evil.test', 'https://example.test')).toThrow();
    expect(() => shareUrl('/shared/profiles/' + 'B'.repeat(43), 'javascript:alert(1)')).toThrow();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
const { apiDataRequest, apiVoidRequest } = vi.hoisted(() => ({
  apiDataRequest: vi.fn(),
  apiVoidRequest: vi.fn(),
}));
vi.mock('@/shared/api/client', () => ({
  apiDataRequest,
  apiVoidRequest,
  ApiError: class extends Error {},
}));
import { genealogyRepository as repository } from './repository';
const member = { id: 21, familyTreeId: 9, version: 4 };
const input = {
  familyTreeId: 9,
  fullName: 'Nguyễn Khải',
  gender: 'UNKNOWN' as const,
  lifeStatus: 'UNKNOWN' as const,
  visibility: 'MEMBERS_ONLY' as const,
  unknownName: false,
  names: [],
  birthDate: {
    calendar: 'SOLAR' as const,
    precision: 'YEAR' as const,
    qualifier: 'EXACT' as const,
    year: 1940,
  },
};
describe('native genealogy API adapter', () => {
  beforeEach(() => {
    apiDataRequest.mockReset().mockResolvedValue(member);
    apiVoidRequest.mockReset().mockResolvedValue(undefined);
  });
  it('binds a consanguinity lookup to the requested tree and pair, with cancellation', async () => {
    const signal = new AbortController().signal;
    const result = {
      treeId: 9,
      fromMemberId: 21,
      toMemberId: 22,
      graphVersion: 4,
      status: 'UNDETERMINED',
      commonAncestorId: null,
      fromPath: [21],
      toPath: [22],
      limitReached: false,
    };
    apiDataRequest.mockResolvedValueOnce(result);
    expect(await repository.consanguinity(9, 21, 22, signal)).toEqual(result);
    expect(apiDataRequest.mock.calls[0][0]).toBe(
      '/family-trees/9/consanguinity?fromMemberId=21&toMemberId=22',
    );
    expect(apiDataRequest.mock.calls[0][2]).toEqual({ signal });
    apiDataRequest.mockResolvedValueOnce({ ...result, toMemberId: 23 });
    await expect(repository.consanguinity(9, 21, 22)).rejects.toThrow('không khớp');
    await expect(repository.consanguinity(9, 21, 21)).rejects.toThrow('hai người khác nhau');
    expect(apiDataRequest).toHaveBeenCalledTimes(2);
  });
  it('uses the canonical member route, retained precision and no role argument', async () => {
    await repository.createMember(input);
    expect(apiDataRequest.mock.calls[0][0]).toBe('/family-members');
    const body = JSON.parse(apiDataRequest.mock.calls[0][2].body);
    expect(body.birthDate).toEqual(input.birthDate);
    expect(body).not.toHaveProperty('role');
  });
  it('patches version and only requested fields, preserving explicit null', async () => {
    await repository.patchMember(9, 21, { expectedVersion: 4, deathDate: null });
    expect(apiDataRequest.mock.calls[0][0]).toBe('/family-members/21');
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual({
      expectedVersion: 4,
      deathDate: null,
    });
    expect(apiDataRequest.mock.calls[0][2].method).toBe('PATCH');
  });
  it('fails closed for a member from another tree or wrong ID', async () => {
    apiDataRequest.mockResolvedValueOnce({ ...member, familyTreeId: 99 });
    await expect(repository.member(9, 21)).rejects.toThrow('không thuộc cây gia phả');
    apiDataRequest.mockResolvedValueOnce({ ...member, id: 22 });
    await expect(repository.member(9, 21)).rejects.toThrow('không khớp');
  });
  it('validates every list item scope, not only the selected item', async () => {
    apiDataRequest.mockResolvedValueOnce({
      content: [member, { ...member, id: 22, familyTreeId: 99 }],
    });
    await expect(repository.members(9, 0)).rejects.toThrow('không thuộc cây gia phả');
  });
  it('propagates actual server denial with no mock fallback', async () => {
    const denied = new Error('403 owner only');
    apiDataRequest.mockRejectedValueOnce(denied);
    await expect(repository.lifecycle(9, 21, 4, 'archive')).rejects.toBe(denied);
    expect(apiDataRequest).toHaveBeenCalledTimes(1);
  });
  it('deletes one member by its own id and refuses a made-up id before sending', async () => {
    await repository.deleteMember(21);
    expect(apiVoidRequest).toHaveBeenCalledWith('/family-members/21', { method: 'DELETE' });
    expect(() => repository.deleteMember(0)).toThrow();
    expect(() => repository.deleteMember(1.5)).toThrow();
    expect(apiVoidRequest).toHaveBeenCalledTimes(1);
  });
  it('sends archive/restore exact versions and uses recoverable lifecycle commands', async () => {
    await repository.lifecycle(9, 21, 4, 'archive');
    await repository.lifecycle(9, 21, 5, 'restore');
    expect(apiDataRequest.mock.calls.map((c) => c[0])).toEqual([
      '/family-trees/9/members/21/archive',
      '/family-trees/9/members/21/restore',
    ]);
    expect(JSON.parse(apiDataRequest.mock.calls[1][2].body)).toEqual({ expectedVersion: 5 });
  });
  it('searches safe encoded text in the active tree and propagates cancellation', async () => {
    const signal = new AbortController().signal;
    await repository.search(9, 'Nguyễn & Trần', 2, true, signal);
    expect(apiDataRequest.mock.calls[0][0]).toBe(
      '/family-trees/9/members/search?q=Nguy%E1%BB%85n+%26+Tr%E1%BA%A7n&page=2&size=20&includeArchived=true',
    );
    expect(apiDataRequest.mock.calls[0][2]).toEqual({ signal });
  });
  it('submits a genuine proposal instead of applying a member mutation locally', async () => {
    await repository.propose(9, {
      action: 'PATCH_MEMBER',
      targetId: 21,
      title: 'Đối chiếu năm sinh',
      payload: { birthDate: input.birthDate, expectedVersion: 4 },
    });
    expect(apiDataRequest.mock.calls[0][0]).toBe('/family-trees/9/proposals');
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toMatchObject({
      action: 'PATCH_MEMBER',
      targetId: 21,
      payload: { expectedVersion: 4 },
    });
  });
  it('reviews using proposal version and a human comment', async () => {
    await repository.review(9, 7, 2, 'APPROVED', 'Đã đối chiếu sổ');
    expect(apiDataRequest.mock.calls[0][0]).toBe('/family-trees/9/proposals/7/review');
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual({
      expectedVersion: 2,
      decision: 'APPROVED',
      comment: 'Đã đối chiếu sổ',
    });
  });
  it('uses target-user confirmation contract without impersonation fields', async () => {
    await repository.linkCommand(9, 3, 2, 'confirm');
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual({ expectedVersion: 2 });
  });
  it('requires both privacy request and member versions plus explicit attestation', async () => {
    await repository.processPrivacy(9, 2, 1, 4, true, 'REMOVE_DIRECT_IDENTIFIERS');
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual({
      expectedVersion: 1,
      expectedMemberVersion: 4,
      externalCopiesHandled: true,
      confirmation: 'REMOVE_DIRECT_IDENTIFIERS',
    });
  });
  it('deletes a sibling assertion with version in query, not request body', async () => {
    await repository.deleteSibling(9, 3, 4);
    expect(apiVoidRequest).toHaveBeenCalledWith(
      '/family-trees/9/sibling-orders/3?expectedVersion=4',
      { method: 'DELETE' },
    );
  });
  it('does not auto-merge when deciding duplicates and carries the exact server snapshot', async () => {
    const preview = {
      treeId: 9,
      treeVersion: 7,
      memberAId: 21,
      aVersion: 4,
      memberBId: 22,
      bVersion: 2,
      detectionMethod: 'method',
      snapshotKey: 'a'.repeat(64),
      allowedActions: ['DISMISS' as const],
      review: null,
    };
    await repository.decideDuplicate(9, preview, 'DISMISS');
    expect(apiDataRequest.mock.calls[0][0]).toBe('/family-trees/9/duplicate-reviews');
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toMatchObject({
      expectedTreeVersion: 7,
      expectedAVersion: 4,
      expectedBVersion: 2,
      expectedReviewVersion: -1,
      snapshotKey: preview.snapshotKey,
    });
    expect(() => repository.decideDuplicate(9, preview, 'CONFIRM')).toThrow('không nằm');
  });
  it('uses versioned evidence upload and does not send provider credentials', async () => {
    await repository.evidenceUpload(
      9,
      8,
      4,
      new File(['x'], 'source.pdf', { type: 'application/pdf' }),
    );
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual({
      expectedVersion: 4,
      contentType: 'application/pdf',
      fileSize: 1,
    });
  });
  it('does not swallow a conflict or retry a mutation itself', async () => {
    apiDataRequest.mockRejectedValueOnce(new Error('VERSION_CONFLICT'));
    await expect(
      repository.patchMember(9, 21, { expectedVersion: 4, hometown: 'Huế' }),
    ).rejects.toThrow('VERSION_CONFLICT');
    expect(apiDataRequest).toHaveBeenCalledTimes(1);
  });
  it.each([false, true])(
    'marks a capped off-tree relationship read incomplete (matching link: %s)',
    async (hasMatch) => {
      const signal = new AbortController().signal;
      const removed = {
        id: 1,
        familyTreeId: 9,
        fromMemberId: 21,
        toMemberId: 22,
        status: 'REJECTED',
      };
      apiDataRequest.mockImplementation(async (address: string) => {
        const page = Number(new URL(address, 'https://example.test').searchParams.get('page'));
        return {
          content: Array.from({ length: 100 }, (_, index) =>
            hasMatch && page === 0 && index === 0
              ? removed
              : {
                  id: page * 100 + index + 1,
                  familyTreeId: 9,
                  fromMemberId: 23,
                  toMemberId: 24,
                  status: 'ACCEPTED',
                },
          ),
          pageNumber: page,
          pageSize: 100,
          totalElements: 2001,
          totalPages: 21,
          last: false,
        };
      });
      await expect(repository.offTreeRelationships(9, 21, signal)).resolves.toEqual({
        links: hasMatch ? [removed] : [],
        complete: false,
      });
      expect(apiDataRequest).toHaveBeenCalledTimes(20);
      expect(apiDataRequest.mock.calls.at(-1)?.[0]).toBe(
        '/family-trees/9/relationships?page=19&size=100',
      );
      expect(apiDataRequest.mock.calls.every((call) => call[2].signal === signal)).toBe(true);
    },
  );
});

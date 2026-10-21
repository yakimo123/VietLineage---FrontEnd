import { beforeEach, describe, expect, it, vi } from 'vitest';
const apiDataRequest = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/client', () => ({ apiDataRequest }));
import { backendWorkspaceRepository as repository } from './repository';

describe('read-only backend workspace repository', () => {
  beforeEach(() => apiDataRequest.mockReset().mockResolvedValue({ content: [] }));
  it('reads paginated catalogue and passes cancellation signal', async () => {
    const signal = new AbortController().signal;
    apiDataRequest.mockResolvedValueOnce({ content: [] });
    await repository.clans(2, signal);
    expect(apiDataRequest).toHaveBeenCalledWith('/clans?page=2&size=12', expect.anything(), {
      signal,
    });
  });
  it('requests tree access for the actual numeric clan without a client role', async () => {
    await repository.trees(15, 1);
    expect(apiDataRequest).toHaveBeenCalledWith(
      '/family-trees?clanId=15&page=1&size=20',
      expect.anything(),
      { signal: undefined },
    );
  });
  it('bounds graph query and never requests archived/owner data by default', async () => {
    const signal = new AbortController().signal;
    await repository.graph(9, { direction: 'ANCESTORS', depth: 4, focusMemberId: 45 }, signal);
    const path = String(apiDataRequest.mock.calls[0][0]);
    expect(path).toBe(
      '/family-trees/9/graph?direction=ANCESTORS&depth=4&maxNodes=100&maxEdges=400&focusMemberId=45',
    );
    expect(path).not.toContain('includeArchived');
    expect(apiDataRequest.mock.calls[0][2]).toEqual({ signal });
  });
  it('reads native member detail rather than legacy /members contract', async () => {
    await repository.member(22);
    expect(apiDataRequest.mock.calls[0][0]).toBe('/family-members/22');
  });
  it('queries exact server kinship from/to/mode/asOf and supported limits', async () => {
    await repository.kinship(9, {
      fromMemberId: 21,
      toMemberId: 22,
      mode: 'FAMILY',
      asOf: '2001-05-06',
    });
    expect(apiDataRequest.mock.calls[0][0]).toBe(
      '/family-trees/9/kinship?fromMemberId=21&toMemberId=22&mode=FAMILY&maxDepth=20&maxPaths=5&asOf=2001-05-06',
    );
  });
  it('omits blank optional asOf and focus instead of sending invalid parameters', async () => {
    await repository.kinship(9, { fromMemberId: 21, toMemberId: 22, mode: 'BLOOD', asOf: '' });
    await repository.graph(9, { direction: 'FAMILY', depth: 3 });
    expect(apiDataRequest.mock.calls[0][0]).not.toContain('asOf');
    expect(apiDataRequest.mock.calls[1][0]).not.toContain('focusMemberId');
  });
  it('fails closed on backend denial and never falls back to local fixtures', async () => {
    const denied = new Error('Not authorized');
    apiDataRequest.mockRejectedValueOnce(denied);
    await expect(repository.trees(15, 0)).rejects.toBe(denied);
    expect(apiDataRequest).toHaveBeenCalledTimes(1);
  });
  it('refuses a tree catalogue returned under the wrong clan context', async () => {
    apiDataRequest.mockResolvedValueOnce({ content: [{ id: 9, clanId: 99 }] });
    await expect(repository.trees(15, 0)).rejects.toThrow('không thuộc dòng họ');
  });
  it('rejects unsafe resource IDs before issuing a request', () => {
    expect(() => repository.member(Number.MAX_SAFE_INTEGER + 1)).toThrow('Đường dẫn không đúng');
    expect(apiDataRequest).not.toHaveBeenCalled();
  });
});

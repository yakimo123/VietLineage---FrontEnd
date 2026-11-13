import { beforeEach, describe, expect, it, vi } from 'vitest';
const apiDataRequest = vi.hoisted(() => vi.fn());
const apiVoidRequest = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/client', () => ({ apiDataRequest, apiVoidRequest }));
import { treeNavigationApi } from './tree-navigation';

describe('tree navigation contract', () => {
  beforeEach(() => {
    apiDataRequest.mockReset();
    apiVoidRequest.mockReset();
  });
  it('loads links only for visible members and rejects a foreign source', async () => {
    apiDataRequest.mockResolvedValueOnce([{ id: 1, sourceMemberId: 99, status: 'ACTIVE' }]);
    await expect(treeNavigationApi.links(7, [11, 12])).rejects.toThrow('không thuộc cây');
    expect(apiDataRequest.mock.calls[0][0]).toBe(
      '/family-trees/7/navigation-links?memberIds=11%2C12',
    );
  });
  it('opens only the server-approved graph and checks its tree scope', async () => {
    apiDataRequest.mockResolvedValueOnce({
      linkId: 4,
      targetTreeId: 9,
      graph: { treeId: 10, focusMemberId: 25 },
    });
    await expect(treeNavigationApi.graph(4)).rejects.toThrow('không đúng phạm vi');
    expect(apiDataRequest.mock.calls[0][0]).toBe(
      '/tree-navigation-links/4/graph?direction=FAMILY&depth=20&maxNodes=500&maxEdges=1500',
    );
  });
  it('keeps the invitation code in the request body and rejects malformed codes', async () => {
    expect(() => treeNavigationApi.accept(1, 'bad', 2, 3)).toThrow('Mã mời');
    expect(apiDataRequest).not.toHaveBeenCalled();
    const code = `TNL-${'A'.repeat(32)}`;
    apiDataRequest.mockResolvedValueOnce({});
    await treeNavigationApi.accept(1, code, 2, 3);
    expect(apiDataRequest.mock.calls[0][0]).toBe(
      '/clans/1/tree-navigation-links/invitations/accept',
    );
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual({
      code,
      targetTreeId: 2,
      targetFocusMemberId: 3,
    });
  });
});

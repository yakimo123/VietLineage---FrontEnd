import { describe, expect, it } from 'vitest';
import { membersFixture } from '@/features/members/data';
import type { Member } from '@/features/members/types';
import { buildFamilyForest, fitTreeZoom, type FamilyNode } from './family-tree';

const allIds = (nodes: FamilyNode[]): string[] =>
  nodes.flatMap((node) => [
    node.member.id,
    ...(node.spouse ? [node.spouse.id] : []),
    ...allIds(node.children),
  ]);
describe('family forest and canvas sizing', () => {
  it('renders each record once including maternal descendants and spouses', () => {
    const ids = allIds(buildFamilyForest(membersFixture));
    expect([...ids].sort()).toEqual(membersFixture.map((member) => member.id).sort());
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('does not loop or omit records in cyclic or disconnected imports', () => {
    const first: Member = { ...membersFixture[0], id: 'a', fatherId: 'b', spouseId: undefined };
    const second: Member = { ...membersFixture[1], id: 'b', fatherId: 'a', spouseId: undefined };
    expect(allIds(buildFamilyForest([first, second])).sort()).toEqual(['a', 'b']);
  });
  it('fits actual tree dimensions instead of assuming 80 percent zoom', () => {
    expect(fitTreeZoom(1000, 600, 2000, 800)).toBeCloseTo(0.484);
    expect(fitTreeZoom(390, 480, 1800, 700)).toBeLessThan(0.5);
    expect(fitTreeZoom(0, 480, 100, 100)).toBe(1);
    expect(fitTreeZoom(1000, 1000, 100, 100)).toBe(1.5);
  });
});

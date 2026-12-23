import { describe, expect, it } from 'vitest';
import { buildImportGraph } from './preview-graph';
import type { ImportPreview, ImportRequest } from './repository';

describe('import preview household layout', () => {
  it('draws a reused person once and attaches source children to the receiving family', () => {
    const item = {
      manifest: {
        targetPeople: [
          { id: 11, fullName: 'Phạm Thị Hương' },
          { id: 12, fullName: 'Bạn đời' },
        ],
        targetEdges: [{ id: 1, fromMemberId: 11, toMemberId: 12, type: 'SPOUSE' }],
      },
    } as unknown as ImportRequest;
    const preview = {
      projection: {
        members: [
          { targetId: 11, sourceId: 3, profile: { fullName: 'Phạm Thị Hương' } },
          { targetId: -1, sourceId: 4, profile: { fullName: 'Con' } },
        ],
        relationships: [{ from: 11, to: -1, type: 'PARENT_CHILD' }],
      },
    } as unknown as ImportPreview;
    const result = buildImportGraph(preview, item);
    expect(result.layout.people.filter((person) => person.node.id === 11)).toHaveLength(1);
    expect(
      result.layout.families.some(
        (family) => family.parentIds.includes(11) && family.childIds.includes(-1),
      ),
    ).toBe(true);
    expect(result.layout.partners).toHaveLength(1);
  });

  it('omits undisclosed target relationships and duplicate projected edges', () => {
    const item = {
      manifest: {
        targetPeople: [
          { id: 11, fullName: 'Đã chia sẻ' },
          { id: 12, unavailable: true },
        ],
        targetEdges: [{ id: 1, fromMemberId: 11, toMemberId: 12, type: 'SPOUSE' }],
      },
    } as unknown as ImportRequest;
    const preview = {
      projection: {
        members: [{ targetId: -1, sourceId: 4, profile: { fullName: 'Con' } }],
        relationships: [
          { from: 11, to: -1, type: 'PARENT_CHILD' },
          { from: 11, to: -1, type: 'PARENT_CHILD' },
        ],
      },
    } as unknown as ImportPreview;
    const result = buildImportGraph(preview, item);
    expect(result.layout.people.map((person) => person.node.id)).not.toContain(12);
    expect(result.layout.families).toHaveLength(1);
    expect(result.layout.families[0]?.drops).toHaveLength(1);
  });
});

import { describe, it, expect } from 'vitest';
import { diagramSide, importDiagram } from './import-diagram';
import type { ImportRequest } from './repository';

describe('import diagram', () => {
  it('keeps parentage inside each tree and aligns only the connection endpoints', () => {
    const item = {
      manifest: {
        sourcePeople: [
          { id: 1, fullName: 'Parent' },
          { id: 2, fullName: 'Child' },
        ],
        targetPeople: [{ id: 7, fullName: 'Target' }],
        sourceEdges: [{ id: 1, fromMemberId: 1, toMemberId: 2, type: 'PARENT_CHILD' }],
        targetEdges: [],
      },
      plan: { connection: { sourceId: 2, targetId: 7, type: 'PARENT_CHILD' } },
    } as unknown as ImportRequest;
    const result = importDiagram(item);
    expect(result.source.nodes.find((p) => p.node.id === 2)!.y).toBeGreaterThan(
      result.source.nodes.find((p) => p.node.id === 1)!.y,
    );
    expect(result.connection!.x2).toBeGreaterThan(result.target.width);
    expect(result.targetY).toBeGreaterThan(0);
    expect(result.source.edges).toHaveLength(1);
    expect(result.target.edges).toHaveLength(0);
  });
  it('never draws relationships to undisclosed or unavailable profiles', () => {
    const side = diagramSide(
      [
        { id: 1, fullName: 'Visible' },
        { id: 2, unavailable: true },
      ],
      [
        { id: 1, fromMemberId: 1, toMemberId: 2, type: 'PARENT_CHILD' },
        { id: 2, fromMemberId: 1, toMemberId: 3, type: 'PARENT_CHILD' },
      ],
    );
    expect(side.nodes).toHaveLength(1);
    expect(side.edges).toEqual([]);
  });
  it('handles empty shared scope without inventing a connection', () => {
    const result = importDiagram({
      manifest: { sourcePeople: [], targetPeople: [] },
    } as unknown as ImportRequest);
    expect(result.connection).toBeNull();
    expect(Number.isFinite(result.width)).toBe(true);
  });
  it('moves the draft connection when another shared person is selected', () => {
    const item = {
      manifest: {
        sourcePeople: [
          { id: 1, fullName: 'A' },
          { id: 2, fullName: 'B' },
        ],
        targetPeople: [{ id: 7, fullName: 'C' }],
      },
    } as unknown as ImportRequest;
    const first = importDiagram(item, { sourceId: 1, targetId: 7 });
    const second = importDiagram(item, { sourceId: 2, targetId: 7 });
    expect(first.connection).not.toBeNull();
    expect(second.connection).not.toBeNull();
    expect(first.connection?.x2).not.toBe(second.connection?.x2);
  });
});

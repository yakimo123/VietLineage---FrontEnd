import { describe, expect, it } from 'vitest';
import type { BackendEdge, BackendNode } from '@/features/backend-workspace/model';
import { generationGap, pastOnlyByDeath, readableKinship } from './kinship-text';

describe('specific kinship labels', () => {
  it.each([
    ['cậu họ (em họ của mẹ)', 'cậu'],
    ['bác họ hoặc cậu họ (người nam cùng thế hệ (chưa rõ thứ bậc) họ của mẹ)', 'bác hoặc cậu'],
    ['ông bác họ hoặc ông chú họ (anh họ của ông nội)', 'ông bác hoặc ông chú'],
    ['dì họ (chị họ của mẹ)', 'dì'],
    ['cháu họ', 'cháu'],
    ['anh họ của chồng', 'anh chồng'],
    ['họ hàng cùng thế hệ (chưa rõ thứ bậc)', 'họ hàng cùng thế hệ (chưa rõ thứ bậc)'],
    ['cậu họ (em họ của mẹ) (quan hệ lịch sử)', 'cậu (theo quan hệ trước đây)'],
    [
      'bác (anh của cha) (tuyến gia đình được ghi nhận: nuôi)',
      'bác (tuyến gia đình được ghi nhận: nuôi)',
    ],
  ])(
    'shortens the address %s without changing its alternatives or family context',
    (input, expected) => {
      expect(readableKinship(input)).toBe(expected);
    },
  );

  it('preserves the server grandchild and longer in-law descriptions', () => {
    expect(readableKinship('cháu dâu')).toBe('cháu dâu');
    expect(readableKinship('ông ngoại của chồng')).toBe('ông ngoại của chồng');
    expect(readableKinship('vợ của anh của chồng')).toBe('vợ của anh của chồng');
  });

  it.each([
    ['vợ của anh', 'chị dâu'],
    ['vợ của em', 'em dâu'],
    ['chồng của chị', 'anh rể'],
    ['chồng của em', 'em rể'],
    ['anh của chồng', 'anh chồng'],
    ['chị của chồng', 'chị chồng'],
    ['em của chồng', 'em chồng'],
    ['anh của vợ', 'anh vợ'],
    ['chị của vợ', 'chị vợ'],
    ['em của vợ', 'em vợ'],
    ['vợ của anh (quan hệ lịch sử)', 'chị dâu (theo quan hệ trước đây)'],
  ])('calls the sibling-in-law described as %s by the word families use', (input, expected) => {
    expect(readableKinship(input)).toBe(expected);
  });

  it('does not invent a gender when an intermediate spouse is unknown', () => {
    expect(readableKinship('con của phối ngẫu (chưa rõ giới tính)')).toBe(
      'con của phối ngẫu (chưa rõ giới tính)',
    );
    expect(readableKinship('phối ngẫu (chưa rõ giới tính) của cháu')).toBe(
      'người kết hôn (chưa rõ giới tính) của cháu',
    );
  });
});

describe('relations the server calls past', () => {
  const person = (id: number, lifeStatus: BackendNode['lifeStatus'] = 'ALIVE') =>
    ({ id, lifeStatus }) as BackendNode;
  const link = (id: number, type: BackendEdge['type'], from: number, to: number, extra = {}) =>
    ({ id, type, fromMemberId: from, toMemberId: to, ...extra }) as BackendEdge;
  // Minh (1), his father (2), grandfather (3, died), uncle Chu (4, died) married to Thìn (5).
  const family = {
    nodes: [person(1), person(2), person(3, 'DECEASED'), person(4, 'DECEASED'), person(5)],
    edges: [
      link(10, 'PARENT_CHILD', 2, 1),
      link(11, 'PARENT_CHILD', 3, 2),
      link(12, 'PARENT_CHILD', 3, 4),
      link(13, 'SPOUSE', 4, 5, { partnershipState: 'ACTIVE' }),
    ],
  };
  const relation = (edgeIds: number[], temporalState = 'HISTORICAL') => ({
    temporalState,
    paths: [{ edgeIds, temporalState }],
  });
  const ended = (state: BackendEdge['partnershipState']) => ({
    ...family,
    edges: family.edges.map((edge) =>
      edge.id === 13 ? { ...edge, partnershipState: state } : edge,
    ),
  });

  it('still calls the widow of a late uncle thím', () => {
    expect(pastOnlyByDeath(relation([10, 11, 12, 13]), family)).toBe(true);
    expect(pastOnlyByDeath(relation([10, 11, 12, 13]), ended('WIDOWED'))).toBe(true);
    expect(
      readableKinship('thím (phối ngẫu của em của cha) (quan hệ lịch sử)', person(5), {
        pastOnlyByDeath: true,
      }),
    ).toBe('thím');
    expect(readableKinship('cháu (quan hệ lịch sử)', person(1), { pastOnlyByDeath: true })).toBe(
      'cháu',
    );
  });

  it('keeps the past wording after a divorce, an annulment or an ended union', () => {
    for (const state of ['DIVORCED', 'ANNULLED', 'ENDED'] as const)
      expect(pastOnlyByDeath(relation([10, 11, 12, 13]), ended(state))).toBe(false);
    expect(readableKinship('thím (quan hệ lịch sử)', person(5))).toBe(
      'thím (theo quan hệ trước đây)',
    );
  });

  it('keeps the server wording when nobody on the way died or a link is not loaded', () => {
    const living = {
      ...family,
      nodes: family.nodes.map((node) => ({ ...node, lifeStatus: 'ALIVE' as const })),
    };
    expect(pastOnlyByDeath(relation([10, 11, 12, 13]), living)).toBe(false);
    expect(pastOnlyByDeath(relation([10, 99]), family)).toBe(false);
    expect(pastOnlyByDeath(relation([10, 11, 12, 13], 'DEFINITELY_ACTIVE'), family)).toBe(false);
  });
});

describe('generation gap between the two people', () => {
  it('says which way the second person is from the first', () => {
    expect(generationGap(3, 4)).toBe('Đời 3 → Đời 4 (xuống 1 đời)');
    expect(generationGap(5, 3)).toBe('Đời 5 → Đời 3 (lên 2 đời)');
    expect(generationGap(2, 2)).toBe('Cùng Đời 2');
  });
});

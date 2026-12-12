import { describe, expect, it } from 'vitest';
import type { BackendNode } from '@/features/backend-workspace/model';
import { lifeYears } from './lineage';
import { cardCaption, referenceWhere, statusDotClass } from './tree-text';

const person = (
  lifeStatus: BackendNode['lifeStatus'],
  extra: Partial<BackendNode> = {},
): BackendNode => ({
  id: 1,
  fullName: 'Lê Thị Nhị',
  gender: 'FEMALE',
  lifeStatus,
  archived: false,
  ...extra,
});

describe('tree card wording', () => {
  it('shows the generation, spelling out only a status the dot cannot carry', () => {
    expect(cardCaption(person('ALIVE'), 3)).toBe('Đời thứ 3');
    expect(cardCaption(person('DECEASED'), 1)).toBe('Đời thứ 1');
    expect(cardCaption(person('MISSING'), 4)).toBe('Đời thứ 4 · Mất tích');
    expect(cardCaption(person('UNKNOWN'), 2)).toBe('Đời thứ 2 · Chưa rõ');
  });

  it('falls back to the life status for people outside the numbered line', () => {
    expect(cardCaption(person('ALIVE'), undefined)).toBe('Đang sống');
    expect(cardCaption(person('DECEASED'), undefined)).toBe('Đã mất');
    expect(cardCaption(person('ALIVE', { archived: true }), 2)).toBe('Đời thứ 2 · Lưu trữ');
  });

  it('draws “Đã lưu trữ” and no status dot for redacted archived connector nodes (lifeStatus=null)', () => {
    const connector = person(null, {
      fullName: 'Hồ sơ đã lưu trữ',
      gender: null,
      birthYear: null,
      archived: true,
    });
    expect(cardCaption(connector, 2)).toBe('Đời thứ 2 · Đã lưu trữ');
    expect(cardCaption(connector, undefined)).toBe('Đã lưu trữ');
    expect(statusDotClass(connector.lifeStatus)).toBeNull();
    expect(lifeYears(connector)).toBe('Đã lưu trữ');
  });

  it('marks living and deceased with a dot, and leaves an unclear status to the words', () => {
    expect(statusDotClass('ALIVE')).toBe('');
    expect(statusDotClass('DECEASED')).toBe('tree-status-deceased');
    expect(statusDotClass('MISSING')).toBeNull();
    expect(statusDotClass('UNKNOWN')).toBeNull();
  });

  it('names where the full card of a reference is', () => {
    const husband = person('ALIVE', { id: 2, fullName: 'Phạm Văn Rể', gender: 'MALE' });
    const wife = person('ALIVE');
    expect(referenceWhere({ node: wife, via: husband, relation: 'spouse' })).toBe(
      'Vợ của Phạm Văn Rể',
    );
    expect(referenceWhere({ node: husband, via: wife, relation: 'spouse' })).toBe(
      'Chồng của Lê Thị Nhị',
    );
    expect(
      referenceWhere({
        node: person('ALIVE', { gender: 'UNKNOWN' }),
        via: husband,
        relation: 'spouse',
      }),
    ).toBe('Bạn đời của Phạm Văn Rể');
    expect(referenceWhere({ node: wife, via: husband, relation: 'parent' })).toBe(
      'Con của Phạm Văn Rể',
    );
    expect(referenceWhere({ node: wife, via: husband, relation: 'coparent' })).toBe(
      'Ở cạnh Phạm Văn Rể',
    );
    expect(referenceWhere({ node: wife, via: null, relation: 'other' })).toBe(
      'Thẻ đầy đủ ở nhánh khác',
    );
  });
});

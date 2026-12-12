import { describe, expect, it } from 'vitest';
import {
  memberShortcut,
  shortcutMemberId,
  treeMemberActions,
  treeMenuPosition,
} from './tree-member-actions';

const person = { id: 42, fullName: 'Nguyễn Minh An', gender: 'MALE', archived: false };

describe('tree member action authority', () => {
  it('gives a reader proposal and reading paths, never direct family-write or archive shortcuts', () => {
    const actions = treeMemberActions({ member: person, treeId: 7, owner: false });
    expect(actions.map((item) => item.id)).toEqual([
      'profile',
      'story',
      'family',
      'descendants',
      'ancestors',
      'relationship',
      'edit',
    ]);
    expect(actions.find((item) => item.id === 'edit')).toMatchObject({
      label: 'Đề xuất chỉnh sửa',
      href: '/members/42/edit?from=tree',
    });
  });

  it('pins child creation to the chosen parent role and tree without guessing the other parent', () => {
    const actions = treeMemberActions({
      member: { ...person, gender: 'FEMALE' },
      treeId: 7,
      owner: true,
    });
    const child = actions.find((item) => item.id === 'child-mother')!;
    expect(child.href).toBe('/members/new?parent=42&role=MOTHER&tree=7&from=tree');
    expect(child.href).not.toContain('spouse');
    expect(actions.find((item) => item.id === 'parents')?.href).toBe(
      '/members/42/edit?section=relations&from=tree',
    );
  });

  it('requires an explicit father or mother action for an unknown gender', () => {
    const children = treeMemberActions({
      member: { ...person, gender: 'UNKNOWN' },
      treeId: 7,
      owner: true,
    }).filter((item) => item.icon === 'child');
    expect(children.map((item) => item.label)).toEqual(['Thêm con (vai cha)', 'Thêm con (vai mẹ)']);
    expect(
      children.map((item) => new URL(item.href!, 'https://example.test').searchParams.get('role')),
    ).toEqual(['FATHER', 'MOTHER']);
  });

  it('opens adding a child or a spouse in the box over the tree, with the same parent role', () => {
    const owner = treeMemberActions({ member: person, treeId: 7, owner: true });
    expect(owner.filter((item) => item.quick).map((item) => [item.id, item.quick])).toEqual([
      ['child-father', { kind: 'child', role: 'FATHER' }],
      ['spouse', { kind: 'spouse' }],
    ]);
    // Linking people already in the tree as parents stays on the profile form.
    expect(owner.find((item) => item.id === 'parents')?.quick).toBeUndefined();
    expect(
      treeMemberActions({ member: person, treeId: 7, owner: false }).some((item) => item.quick),
    ).toBe(false);
  });

  it('puts adding a spouse first for a person with no partner on the tree, and says why', () => {
    const family = (partners?: number) =>
      treeMemberActions({ member: person, treeId: 7, owner: true, partners })
        .filter((item) => item.group === 'Bổ sung gia đình')
        .map((item) => [item.id, item.hint ?? null]);
    expect(family(0)).toEqual([
      ['spouse', null],
      ['child-father', 'Con ruột cần cha mẹ là vợ chồng trên cây'],
      ['parents', null],
    ]);
    // With a partner, or while the whole tree is not read yet, nothing is claimed or reordered.
    for (const partners of [1, 2, undefined])
      expect(family(partners)).toEqual([
        ['child-father', null],
        ['spouse', null],
        ['parents', null],
      ]);
    const unknownGender = treeMemberActions({
      member: { ...person, gender: 'UNKNOWN' },
      treeId: 7,
      owner: true,
      partners: 0,
    }).filter((item) => item.group === 'Bổ sung gia đình');
    expect(unknownGender.map((item) => item.id)).toEqual([
      'spouse',
      'child-father',
      'child-mother',
      'parents',
    ]);
  });

  it('uses the existing lifecycle confirmation and does not offer edits for archived profiles', () => {
    const owner = treeMemberActions({
      member: { ...person, archived: true },
      treeId: 7,
      owner: true,
    });
    expect(
      owner.some(
        (item) => ['edit', 'spouse', 'parents'].includes(item.id) || item.icon === 'child',
      ),
    ).toBe(false);
    expect(owner.find((item) => item.id === 'lifecycle')).toMatchObject({
      label: 'Quản lý khôi phục hồ sơ…',
      href: '/members/42?tab=overview#member-management',
    });
    expect(owner.some((item) => item.id === 'create-branch')).toBe(false);
    const activeOwner = treeMemberActions({ member: person, treeId: 7, owner: true });
    expect(activeOwner.find((item) => item.id === 'create-branch')).toMatchObject({
      label: 'Tạo chi tại người này',
      group: 'Quản lý',
      createBranchFor: 42,
    });
    const reader = treeMemberActions({
      member: { ...person, archived: true },
      treeId: 7,
      owner: false,
    });
    expect(reader).toEqual([]);
    expect(reader.some((item) => item.group === 'Quản lý')).toBe(false);
  });

  it('never creates links for unsafe IDs', () => {
    expect(treeMemberActions({ member: { ...person, id: NaN }, treeId: 7, owner: true })).toEqual(
      [],
    );
    expect(
      treeMemberActions({ member: person, treeId: Number.MAX_SAFE_INTEGER + 1, owner: true }),
    ).toEqual([]);
  });
});

describe('tree menu geometry', () => {
  it('flips beside a right-edge card and clamps above the bottom of the viewport', () => {
    expect(
      treeMenuPosition(
        { left: 970, right: 1100, top: 600 },
        { width: 294, height: 520 },
        { width: 1120, height: 640 },
      ),
    ).toEqual({ left: 668, top: 112 });
  });
  it('keeps menu coordinates inside a narrow or partially offscreen viewport', () => {
    expect(
      treeMenuPosition(
        { left: -50, right: 120, top: -80 },
        { width: 294, height: 520 },
        { width: 310, height: 540 },
      ),
    ).toEqual({ left: 8, top: 8 });
  });
});

describe('member shortcut hints', () => {
  it('rejects numeric coercion, overflow and URL-like IDs before querying', () => {
    for (const value of [
      '0',
      '-1',
      '1.2',
      '1e2',
      ' 42',
      '042',
      'Infinity',
      '9007199254740992',
      'https://example.test',
    ])
      expect(shortcutMemberId(value)).toBeNull();
    expect(shortcutMemberId('42')).toBe(42);
  });
  it('rejects cross-tree, ambiguous or invalid parent roles', () => {
    for (const query of [
      'parent=42&tree=8',
      'parent=42&spouse=9&tree=7',
      'parent=42&role=OTHER',
      'spouse=NaN',
      'parent=42&tree=oops',
    ])
      expect(memberShortcut(new URLSearchParams(query), 7)).toBeNull();
  });
  it('preserves an explicit parent role and supports valid legacy parent hints without guessing a role', () => {
    expect(memberShortcut(new URLSearchParams('parent=42&role=MOTHER&tree=7'), 7)).toEqual({
      kind: 'parent',
      memberId: 42,
      role: 'MOTHER',
    });
    expect(memberShortcut(new URLSearchParams('parent=42'), 7)).toEqual({
      kind: 'parent',
      memberId: 42,
      role: null,
    });
    expect(memberShortcut(new URLSearchParams('spouse=42&tree=7'), 7)).toEqual({
      kind: 'spouse',
      memberId: 42,
    });
  });
});

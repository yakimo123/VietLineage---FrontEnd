import { describe, expect, it } from 'vitest';
import { apiNavigation } from './ApiAppLayout';

const groupsInOrder = (owner: boolean) => [
  ...new Set(apiNavigation(owner).flatMap((item) => (item.group ? [item.group] : []))),
];
const inGroup = (owner: boolean, group: string) =>
  apiNavigation(owner)
    .filter((item) => item.group === group)
    .map((item) => [item.label, item.to]);

describe('server-connected sidebar', () => {
  it('gives the clan website its own group right after the tree (leader, 14/11)', () => {
    expect(groupsInOrder(true).slice(0, 3)).toEqual([
      'Gia phả',
      'Website dòng họ',
      'Hoạt động dòng họ',
    ]);
    expect(groupsInOrder(false).slice(0, 3)).toEqual([
      'Gia phả',
      'Website dòng họ',
      'Hoạt động dòng họ',
    ]);
  });

  it('shows the page to every member and the editor to the owner only', () => {
    expect(inGroup(true, 'Website dòng họ')).toEqual([
      ['Trang dòng họ', '/website'],
      ['Tùy chỉnh trang', '/website/edit'],
    ]);
    expect(inGroup(false, 'Website dòng họ')).toEqual([['Trang dòng họ', '/website']]);
  });

  it('shows AI photo restoration to owners and members', () => {
    expect(inGroup(true, 'Hoạt động dòng họ')).toContainEqual(['Phục hồi ảnh AI', '/restoration']);
    expect(inGroup(false, 'Hoạt động dòng họ')).toContainEqual(['Phục hồi ảnh AI', '/restoration']);
  });

  it('exposes clan succession only to the owner', () => {
    expect(inGroup(true, 'Quản lý')).toContainEqual(['Kế nhiệm dòng họ', '/succession']);
    expect(apiNavigation(false).some((item) => item.to === '/succession')).toBe(false);
  });

  it('places branch management in the genealogy sidebar group right after family trees', () => {
    expect(inGroup(true, 'Gia phả').slice(0, 2)).toEqual([
      ['Cây gia phả', '/trees'],
      ['Quản lý chi', '/branches'],
    ]);
    expect(
      apiNavigation(false, false, false, true).find((item) => item.to === '/branches')?.label,
    ).toBe('Chi được giao');
  });

  it('shows cross-clan tree and branch import after branch management for owners', () => {
    expect(inGroup(true, 'Gia phả').slice(0, 3)).toEqual([
      ['Cây gia phả', '/trees'],
      ['Quản lý chi', '/branches'],
      ['Nhập cây hoặc chi', '/genealogy-imports'],
    ]);
    expect(apiNavigation(false).some((item) => item.to === '/genealogy-imports')).toBe(false);
  });

  it('no longer files the website under administration or its old address', () => {
    for (const owner of [true, false]) {
      const items = apiNavigation(owner);
      expect(items.some((item) => item.to === '/administration/public-page')).toBe(false);
      expect(inGroup(owner, 'Quản lý').some(([, to]) => to?.startsWith('/website'))).toBe(false);
    }
  });
});

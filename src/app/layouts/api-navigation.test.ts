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

  it('shows AI photo restoration as its own sidebar tab for the owner only', () => {
    expect(inGroup(true, 'Hoạt động dòng họ')).toContainEqual(['Phục hồi ảnh AI', '/restoration']);
    expect(inGroup(false, 'Hoạt động dòng họ')).not.toContainEqual([
      'Phục hồi ảnh AI',
      '/restoration',
    ]);
  });

  it('no longer files the website under administration or its old address', () => {
    for (const owner of [true, false]) {
      const items = apiNavigation(owner);
      expect(items.some((item) => item.to === '/administration/public-page')).toBe(false);
      expect(inGroup(owner, 'Quản lý').some(([, to]) => to?.startsWith('/website'))).toBe(false);
    }
  });
});

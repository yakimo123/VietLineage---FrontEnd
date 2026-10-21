import { describe, expect, it } from 'vitest';
import { paragraphs, postSlug, slugProblem, slugify, summaryOf } from './website-text';

describe('website text helpers', () => {
  it('turns Vietnamese titles into addresses', () => {
    expect(slugify('Dòng họ Lê Đình — chi Đông Ngạc')).toBe('dong-ho-le-dinh-chi-dong-ngac');
    expect(slugify('  Lễ giỗ Tổ năm 2026!  ')).toBe('le-gio-to-nam-2026');
    expect(slugify('a'.repeat(80), 63)).toHaveLength(63);
  });

  it('explains unusable addresses in plain words', () => {
    expect(slugProblem('ab')).toMatch(/ít nhất 3/);
    expect(slugProblem('Dong Ho')).toMatch(/chữ thường/);
    expect(slugProblem('admin')).toMatch(/dành riêng/);
    expect(slugProblem('dong-ho-le-dinh')).toBeNull();
  });

  it('builds post addresses that stay valid', () => {
    expect(postSlug('Lễ giỗ Tổ')).toBe('le-gio-to');
    expect(postSlug('Ơ')).toBe('o-bai-viet');
    expect(postSlug('!!!')).toBe('bai-viet');
    expect(postSlug('Lễ giỗ Tổ', 'k3x9')).toBe('le-gio-to-k3x9');
    for (const slug of [postSlug('Ơ'), postSlug('!!!'), postSlug('Lễ giỗ Tổ', 'k3x9')])
      expect(slugProblem(slug, 100)).toBeNull();
  });

  it('splits paragraphs and summarises', () => {
    expect(paragraphs('Một.\n\nHai.\n   \nBa.')).toEqual(['Một.', 'Hai.', 'Ba.']);
    expect(summaryOf('  Tóm tắt  ', 'Nội dung')).toBe('Tóm tắt');
    expect(summaryOf(null, 'Đoạn đầu.\n\nĐoạn sau.')).toBe('Đoạn đầu.');
  });
});

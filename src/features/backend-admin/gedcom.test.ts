import { describe, expect, it } from 'vitest';
import type { BackendEdge, BackendNode } from '@/features/backend-workspace/model';
import { buildGedcom, gedcomToday } from './gedcom';

const person = (
  id: number,
  fullName: string,
  gender: BackendNode['gender'],
  extra: Partial<BackendNode> = {},
): BackendNode => ({
  id,
  fullName,
  gender,
  lifeStatus: 'ALIVE',
  archived: false,
  ...extra,
});
const edge = (
  id: number,
  from: number,
  to: number,
  type: BackendEdge['type'],
  extra: Partial<BackendEdge> = {},
): BackendEdge => ({
  id,
  version: 0,
  fromMemberId: from,
  toMemberId: to,
  type,
  ...extra,
});

describe('GEDCOM export', () => {
  const graph = {
    nodes: [
      person(1, 'Lê Đình Thuận', 'MALE', {
        lifeStatus: 'DECEASED',
        birthYear: 1918,
        earliestDeath: '1989-03-12',
        latestDeath: '1989-03-12',
      }),
      person(2, 'Phạm Thị Hiền', 'FEMALE', { birthYear: 1922 }),
      person(3, 'Lê Đình Hòa', 'MALE', { earliestBirth: '1945-01-01', latestBirth: '1945-12-31' }),
      person(4, 'Hồ sơ lưu trữ', 'MALE', { archived: true }),
      person(5, 'Con nuôi', 'FEMALE'),
    ],
    edges: [
      edge(10, 1, 2, 'SPOUSE', { partnershipState: 'ACTIVE' }),
      edge(11, 1, 3, 'PARENT_CHILD', { role: 'FATHER', kind: 'BIOLOGICAL' }),
      edge(12, 2, 3, 'PARENT_CHILD', { role: 'MOTHER', kind: 'BIOLOGICAL' }),
      edge(13, 1, 4, 'PARENT_CHILD', { role: 'FATHER' }),
      edge(14, 1, 5, 'PARENT_CHILD', { role: 'FATHER', kind: 'ADOPTIVE' }),
    ],
  };
  const { text, people, families } = buildGedcom(graph, 'Dòng họ Lê Đình', '21 OCT 2026');
  it('writes a valid envelope with UTF-8 Vietnamese names split surname/given', () => {
    expect(text.startsWith('0 HEAD')).toBe(true);
    expect(text.endsWith('0 TRLR')).toBe(true);
    expect(text).toContain('1 CHAR UTF-8');
    expect(text).toContain('1 NAME Đình Thuận /Lê/');
    expect(text).toContain('2 SURN Lê');
  });
  it('keeps recorded precision for dates and leaves archived profiles out', () => {
    expect(text).toContain('2 DATE 12 MAR 1989');
    expect(text).toContain('2 DATE 1945');
    expect(text).not.toContain('Hồ sơ lưu trữ');
    expect(people).toBe(4);
  });
  it('joins the child to the recorded couple and marks adoption', () => {
    expect(families).toBe(2);
    expect(text).toMatch(/0 @F1@ FAM\r\n1 HUSB @I1@\r\n1 WIFE @I2@\r\n1 MARR Y\r\n1 CHIL @I3@/);
    expect(text).toContain('2 PEDI adopted');
  });
  it('formats the export day for the header', () => {
    expect(gedcomToday('2026-10-21T09:00:00')).toBe('21 OCT 2026');
  });
});

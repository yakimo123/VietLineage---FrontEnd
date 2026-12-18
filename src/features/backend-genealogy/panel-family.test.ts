import { describe, expect, it } from 'vitest';
import { graphSchema } from '@/features/backend-workspace/model';
import { completeFamilySource, panelFamily } from './panel-family';

const person = (id: number) => ({ id, fullName: `Member ${id}`, gender: 'MALE', archived: false });
const whole = graphSchema.parse({
  treeId: 3,
  version: 2,
  direction: 'FAMILY',
  depth: 20,
  nodes: [person(1), person(2)],
  edges: [{ id: 1, version: 0, type: 'PARENT_CHILD', fromMemberId: 1, toMemberId: 2 }],
  limitReached: false,
  hasMore: false,
  completeness: 'SCOPE_COMPLETE',
});
const scoped = { ...whole, depth: 1, focusMemberId: 1, hasMore: true };
const pending = { data: undefined, isError: false, isPaused: false };

describe('family panel source', () => {
  it('uses a complete whole graph only when it contains the selected member', () => {
    expect(completeFamilySource(whole, 1)).toBe(whole);
    expect(completeFamilySource(whole, 3)).toBeUndefined();
    expect(completeFamilySource(scoped, 1)).toBeUndefined();
    expect(completeFamilySource({ ...whole, limitReached: true }, 1)).toBeUndefined();
    expect(panelFamily(1, whole, pending)).toMatchObject({
      status: 'ready',
      family: { children: [{ node: { id: 2 } }] },
    });
  });

  it('distinguishes waiting, failed, paused offline and mismatched responses', () => {
    expect(panelFamily(1, undefined, pending)).toEqual({ status: 'loading' });
    expect(panelFamily(1, undefined, { ...pending, isError: true })).toEqual({ status: 'error' });
    expect(panelFamily(1, undefined, { ...pending, isPaused: true })).toEqual({ status: 'error' });
    expect(panelFamily(2, undefined, { ...pending, data: scoped })).toEqual({ status: 'error' });
  });

  it('treats hasMore differently from limitReached for the focused read', () => {
    expect(panelFamily(1, undefined, { ...pending, data: scoped }).status).toBe('ready');
    expect(
      panelFamily(1, undefined, { ...pending, data: { ...scoped, limitReached: true } }),
    ).toMatchObject({ status: 'limited', family: { children: [{ node: { id: 2 } }] } });
  });
});

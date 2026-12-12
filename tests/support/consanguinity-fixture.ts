import { expect } from '@playwright/test';
import { envelope, type Handler } from './stitch-replay';

/** Synthetic lookup response for kinship-rendering tests; not recorded legal evidence. */
export const consanguinityRead: Handler = (route, call) => {
  const from = Number(call.query.get('fromMemberId'));
  const to = Number(call.query.get('toMemberId'));
  expect([9, 18]).toContain(from);
  expect([9, 18]).toContain(to);
  expect(from).not.toBe(to);
  return route.fulfill({
    json: envelope(200, {
      treeId: 3,
      graphVersion: 1,
      fromMemberId: from,
      toMemberId: to,
      status: 'UNDETERMINED',
      commonAncestorId: null,
      fromPath: [from],
      toPath: [to],
      limitReached: false,
    }),
  });
};

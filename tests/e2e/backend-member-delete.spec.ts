import { expect, test } from '@playwright/test';
import {
  envelope,
  expectPlainWords,
  go,
  recording,
  serve,
  signIn,
  watchConsole,
} from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'API-mode member deletion contracts with recorded reads; not live backend evidence.',
);
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

const graphKey = '/family-trees/3/graph?maxNodes=500&maxEdges=1500&direction=FAMILY&depth=20';

function isolatedGraph(rec: ReturnType<typeof recording>, memberId: number) {
  const graph = structuredClone(
    rec.reads[graphKey]!.body as {
      data: { edges: Array<{ fromMemberId: number; toMemberId: number }> };
    },
  );
  graph.data.edges = graph.data.edges.filter(
    (edge) => edge.fromMemberId !== memberId && edge.toMemberId !== memberId,
  );
  return graph;
}

test('a profile with family links blocks hard delete up front', async ({ page }) => {
  const errors = watchConsole(page);
  const rec = recording('owner');
  const traffic = await serve(page, rec, {
    'DELETE /family-members/9': (route) =>
      route.fulfill({ status: 409, json: envelope(409, null, 'MEMBER_IN_USE') }),
  });
  await signIn(page, rec);
  await go(page, '/members/9');
  await page.getByRole('tab', { name: 'Hồ sơ', exact: true }).click();
  // N6: member 9 has recorded family links on the tree, so hard delete is disabled up front.
  await expect(page.getByRole('button', { name: 'Xóa hẳn hồ sơ' })).toBeDisabled();
  await expect(page.locator('#member-management')).toContainText(
    'không xóa hẳn được — hãy dùng “Lưu trữ hồ sơ”.',
  );
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('server MEMBER_IN_USE still points an isolated profile to archiving after name confirmation', async ({
  page,
}) => {
  const errors = watchConsole(page);
  const rec = recording('owner');
  const isolated = isolatedGraph(rec, 9);
  const traffic = await serve(page, rec, {
    'GET /family-trees/3/graph': (route) => route.fulfill({ status: 200, json: isolated }),
    'DELETE /family-members/9': (route) =>
      route.fulfill({ status: 409, json: envelope(409, null, 'MEMBER_IN_USE') }),
  });
  await signIn(page, rec);
  await go(page, '/members/9');
  await page.getByRole('tab', { name: 'Hồ sơ', exact: true }).click();
  await page.getByRole('button', { name: 'Xóa hẳn hồ sơ' }).click();
  const confirm = page.getByRole('dialog', { name: 'Xóa hẳn hồ sơ này?' });
  await expect(confirm).toContainText('không khôi phục được');
  await expect(confirm.getByRole('button', { name: 'Xóa hẳn' })).toBeDisabled();
  await confirm.getByRole('textbox').fill('Lê Đình Hòa');
  await confirm.getByRole('button', { name: 'Xóa hẳn' }).click();
  await expect(confirm).toContainText('không xóa hẳn được. Hãy dùng “Lưu trữ hồ sơ” để ẩn hồ sơ.');
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'DELETE /family-members/9',
  ]);
  await expectPlainWords(page, 'member delete refused');
  expect(errors).toEqual([]);
});

test('a profile created by mistake is deleted after typing their full name, and does not come back', async ({
  page,
}) => {
  const errors = watchConsole(page);
  const rec = recording('owner');
  const profile = rec.reads['/family-members/9']!;
  const isolated = isolatedGraph(rec, 9);
  let deleted = false;
  const traffic = await serve(page, rec, {
    'GET /family-trees/3/graph': (route) => route.fulfill({ status: 200, json: isolated }),
    'DELETE /family-members/9': (route) => {
      deleted = true;
      return route.fulfill({ status: 204 });
    },
    'GET /family-members/9': (route) =>
      deleted
        ? route.fulfill({ status: 404, json: envelope(404, null, 'MEMBER_NOT_FOUND') })
        : route.fulfill({ status: profile.status, json: profile.body }),
  });
  await signIn(page, rec);
  await go(page, '/members/9');
  await page.getByRole('tab', { name: 'Hồ sơ', exact: true }).click();
  await page.getByRole('button', { name: 'Xóa hẳn hồ sơ' }).click();
  const confirm = page.getByRole('dialog', { name: 'Xóa hẳn hồ sơ này?' });
  await expect(confirm.getByRole('button', { name: 'Xóa hẳn' })).toBeDisabled();
  await confirm.getByRole('textbox').fill('Lê Đình Hòa');
  await confirm.getByRole('button', { name: 'Xóa hẳn' }).click();
  await expect(page).toHaveURL(/\/members$/);
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã xóa hẳn hồ sơ Lê Đình Hòa.' }),
  ).toBeVisible();
  const reads = traffic.calls.length;
  // An old link must ask again and say the profile is gone, not show the copy kept from before.
  await go(page, '/members/9');
  await expect(page.getByText('Hồ sơ có thể đã bị xóa')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Lê Đình Hòa' })).toHaveCount(0);
  expect(
    traffic.calls
      .slice(reads)
      .some((call) => call.method === 'GET' && call.path === '/family-members/9'),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test('members do not see the delete action', async ({ page }) => {
  const rec = recording('member');
  await serve(page, rec);
  await signIn(page, rec);
  await go(page, '/members/9');
  await page.getByRole('tab', { name: 'Hồ sơ', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Thông tin gia phả' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xóa hẳn hồ sơ' })).toHaveCount(0);
});

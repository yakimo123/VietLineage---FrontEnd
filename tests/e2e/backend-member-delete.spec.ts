import { expect, test } from '@playwright/test';
import {
  answer,
  envelope,
  expectPlainWords,
  go,
  recording,
  serve,
  signIn,
  watchConsole,
  type Handler,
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

type TreeGraph = {
  data: {
    nodes: Array<{ id: number; fullName: string; archived: boolean }>;
    edges: Array<{ fromMemberId: number; toMemberId: number }>;
  };
};

/**
 * Profile 9 once archived, like the server: the tree everyone reads leaves archived people and their
 * links out; the owner gets them back by asking for archived people.
 */
function archivedReads(
  rec: ReturnType<typeof recording>,
  full: TreeGraph,
  archivedIds: number[],
): Record<string, Handler> {
  const profile = structuredClone(
    rec.reads['/family-members/9']!.body as { data: { archived: boolean } },
  );
  profile.data.archived = true;
  for (const node of full.data.nodes) node.archived = archivedIds.includes(node.id);
  const plain = structuredClone(full);
  plain.data.nodes = plain.data.nodes.filter((node) => !node.archived);
  plain.data.edges = plain.data.edges.filter(
    (edge) => !archivedIds.includes(edge.fromMemberId) && !archivedIds.includes(edge.toMemberId),
  );
  return {
    'GET /family-members/9': answer(200, profile.data),
    'GET /family-trees/3/graph': (route, call) =>
      route.fulfill({
        status: 200,
        json: call.query.get('includeArchived') === 'true' ? full : plain,
      }),
  };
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

test('an archived profile still shows the family recorded for it, so hard delete stays blocked', async ({
  page,
}) => {
  const errors = watchConsole(page);
  const rec = recording('owner');
  const full = structuredClone(rec.reads[graphKey]!.body as TreeGraph);
  const wife = full.data.nodes.find((node) => node.fullName === 'Nguyễn Thị Mai')!;
  const traffic = await serve(page, rec, archivedReads(rec, full, [9, wife.id]));
  await signIn(page, rec);
  await go(page, '/members/9');
  const family = page
    .locator('section.card')
    .filter({ has: page.getByRole('heading', { name: 'Gia đình gần gũi', exact: true }) });
  // The links are kept while the profile is hidden; saying there are none is wrong.
  await expect(family.getByRole('link')).toHaveCount(5);
  await expect(family).not.toContainText('Chưa ghi nhận');
  await expect(family.getByRole('link', { name: /Nguyễn Thị Mai/ })).toContainText('Đã lưu trữ');
  await expect(family.getByRole('link', { name: /Lê Đình Thuận/ })).not.toContainText('Đã lưu trữ');
  const tools = page.locator('#member-management');
  await expect(tools.getByRole('button', { name: 'Xóa hẳn hồ sơ' })).toBeDisabled();
  await expect(tools).toContainText(
    'Còn 2 cha/mẹ, 1 vợ/chồng, 2 con đã ghi nên không xóa hẳn được.',
  );
  // Archived already: nothing here tells the owner to archive it.
  await expect(tools).not.toContainText('hãy dùng “Lưu trữ hồ sơ”');
  await expect(tools.getByRole('button', { name: 'Khôi phục hồ sơ' })).toBeEnabled();
  // Off the tree, the person cannot be shown there: the link would open somebody else.
  await expect(page.getByRole('link', { name: 'Xem trên cây' })).toHaveCount(0);
  await expectPlainWords(page, 'archived profile');
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('deleting an archived profile made by mistake never advises archiving it again', async ({
  page,
}) => {
  const errors = watchConsole(page);
  const rec = recording('owner');
  const alone = structuredClone(rec.reads[graphKey]!.body as TreeGraph);
  alone.data.edges = alone.data.edges.filter(
    (edge) => edge.fromMemberId !== 9 && edge.toMemberId !== 9,
  );
  await serve(page, rec, {
    ...archivedReads(rec, alone, [9]),
    'DELETE /family-members/9': answer(409, null, 'MEMBER_IN_USE'),
  });
  await signIn(page, rec);
  await go(page, '/members/9');
  await expect(page.getByText('Chưa ghi nhận cha mẹ, vợ chồng hoặc con')).toBeVisible();
  await page.getByRole('button', { name: 'Xóa hẳn hồ sơ' }).click();
  const confirm = page.getByRole('dialog', { name: 'Xóa hẳn hồ sơ này?' });
  await expect(confirm).toContainText('không khôi phục được');
  await expect(confirm).not.toContainText('Lưu trữ hồ sơ');
  await confirm.getByRole('textbox').fill('Lê Đình Hòa');
  await confirm.getByRole('button', { name: 'Xóa hẳn' }).click();
  await expect(confirm).toContainText(
    'không xóa hẳn được. Hồ sơ đang lưu trữ nên vẫn ẩn với thành viên.',
  );
  await expect(confirm).not.toContainText('Lưu trữ hồ sơ');
  await expectPlainWords(page, 'archived member delete refused');
  expect(errors).toEqual([]);
});

test('family links that could not be read are not shown as “none recorded”', async ({ page }) => {
  const errors = watchConsole(page);
  const rec = recording('owner');
  let down = true;
  await serve(page, rec, {
    'GET /family-trees/3/graph': (route) =>
      down
        ? route.fulfill({ status: 500, json: envelope(500, null, 'INTERNAL_ERROR') })
        : route.fulfill({ status: 200, json: rec.reads[graphKey]!.body }),
  });
  await signIn(page, rec);
  await go(page, '/members/9');
  const family = page
    .locator('section.card')
    .filter({ has: page.getByRole('heading', { name: 'Gia đình gần gũi', exact: true }) });
  await expect(family.getByRole('alert')).toContainText('Chưa tải được quan hệ gia đình');
  await expect(family).not.toContainText('Chưa ghi nhận');
  down = false;
  await family.getByRole('button', { name: 'Thử lại' }).click();
  await expect(family.getByRole('link', { name: /Lê Đình Thuận/ })).toBeVisible();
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

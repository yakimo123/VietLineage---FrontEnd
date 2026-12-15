import { expect, test, type Page } from '@playwright/test';
import { answer, envelope, go, paged, recording, serve, signIn } from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Intercepted API contracts only.');
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

const person = (id: number, gender: 'FEMALE' | 'MALE' = 'MALE') => ({
  id,
  fullName: `Người nhà ${id}`,
  gender,
  lifeStatus: 'ALIVE',
  archived: false,
  mergedIntoId: null,
});
const father = person(1);
const mother = person(2, 'FEMALE');
const focus = person(9);
const spouse = person(10, 'FEMALE');
const first = person(13);
const second = person(14);
const edge = (fromMemberId: number, toMemberId: number, role: 'FATHER' | 'MOTHER' | null) => ({
  id: fromMemberId * 100 + toMemberId,
  version: 0,
  fromMemberId,
  toMemberId,
  type: role ? 'PARENT_CHILD' : 'SPOUSE',
  kind: role ? 'BIOLOGICAL' : null,
  role,
  partnershipState: role ? null : 'ACTIVE',
});
const nodes = [father, mother, focus, spouse, first, second];
const edges = [
  edge(1, 9, 'FATHER'),
  edge(2, 9, 'MOTHER'),
  edge(9, 10, null),
  edge(9, 13, 'FATHER'),
  edge(9, 14, 'FATHER'),
];
const graph = {
  treeId: 3,
  version: 41,
  depth: 20,
  direction: 'FAMILY',
  focusMemberId: null,
  nodes,
  edges,
  limitReached: false,
  hasMore: false,
  completeness: 'SCOPE_COMPLETE',
};
const branch = {
  id: 20,
  treeId: 3,
  name: 'Chi cả',
  rootMemberId: 9,
  parentBranchId: null,
  status: 'ACTIVE',
  version: 0,
  leadershipVersion: 0,
};

async function setup(page: Page, mode: 'branch' | 'whole' | 'partial') {
  const rec = recording('owner');
  const newSpouse = { ...person(77, 'FEMALE'), fullName: 'Bùi Thị An' };
  const savedRelationship = { ...edge(77, 9, null), id: 500, partnershipState: 'DIVORCED' };
  const profile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  const familyCalls: number[] = [];
  let fail = false;
  let limited = false;
  let spouseSaved = false;
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /family-trees/3/branches': answer(200, paged(mode === 'branch' ? [branch] : [])),
    'GET /family-trees/3/branch-graph': answer(200, {
      branchId: null,
      branchVersion: null,
      graph: { ...graph, nodes: nodes.slice(0, 4), edges: edges.slice(0, 3), hasMore: true },
      branches: [{ ...branch, branchId: branch.id, collapsed: true, expandable: true }],
    }),
    'POST /family-members': answer(201, {
      ...profile,
      ...newSpouse,
      version: 0,
      familyTreeId: 3,
      birthDate: null,
      deathDate: null,
    }),
    'POST /family-trees/3/relationships': (route, call) => {
      spouseSaved = true;
      return route.fulfill({
        status: 201,
        json: envelope(201, {
          ...(call.body as object),
          id: savedRelationship.id,
          familyTreeId: 3,
          version: 0,
          warnings: [],
        }),
      });
    },
    'GET /family-trees/3/graph': async (route, { query }) => {
      const direction = query.get('direction');
      const id = Number(query.get('focusMemberId')) || null;
      const depth = Number(query.get('depth'));
      const result = { ...graph, focusMemberId: id, direction, depth };
      if (id && direction === 'FAMILY' && depth === 1) {
        familyCalls.push(id);
        if (fail) return route.fulfill({ status: 503, json: envelope(503, null) });
        return route.fulfill({
          status: 200,
          json: envelope(200, {
            ...result,
            hasMore: true,
            limitReached: limited,
            nodes:
              id !== 9
                ? [father, focus]
                : limited
                  ? nodes.slice(0, 5)
                  : spouseSaved
                    ? [...nodes, newSpouse]
                    : nodes,
            edges:
              id !== 9
                ? [edges[0]]
                : limited
                  ? edges.slice(0, 4)
                  : spouseSaved
                    ? [...edges, savedRelationship]
                    : edges,
          }),
        });
      }
      if (id && direction === 'DESCENDANTS') {
        result.nodes = [focus, first, second];
        result.edges = edges.slice(3);
      }
      if (id && direction === 'ANCESTORS') {
        result.nodes = [father, mother, focus];
        result.edges = edges.slice(0, 2);
      }
      if (!id && mode === 'partial') {
        result.nodes = [father, focus];
        result.edges = edges.slice(0, 1);
        result.limitReached = true;
      }
      return route.fulfill({ status: 200, json: envelope(200, result) });
    },
  });
  await signIn(page, rec);
  const callsBeforeTree = traffic.calls.length;
  await go(page, '/tree');
  return {
    traffic,
    callsBeforeTree,
    familyCalls,
    failFamily: () => (fail = true),
    recoverLimited: () => {
      fail = false;
      limited = true;
    },
  };
}

const row = (page: Page, label: string) =>
  page.locator('.genealogy-panel-facts dl > div', {
    has: page.getByText(label, { exact: true }),
  });
const card = (page: Page, id: number) => page.locator(`#api-tree-member-${id}`);

test('branch view reads children outside the slice, links to their profiles and follows selection', async ({
  page,
}) => {
  const { familyCalls, traffic, callsBeforeTree } = await setup(page, 'branch');
  expect(familyCalls).toEqual([]);
  await card(page, 9).click();
  await expect(row(page, 'Con').getByRole('link', { name: first.fullName })).toHaveAttribute(
    'href',
    '/members/13',
  );
  await expect(row(page, 'Con')).toContainText(second.fullName);
  await expect(row(page, 'Cha').getByRole('button', { name: father.fullName })).toBeVisible();
  await row(page, 'Cha').getByRole('button', { name: father.fullName }).click();
  await expect(card(page, 1)).toHaveAttribute('aria-pressed', 'true');
  await expect(row(page, 'Con')).toContainText(focus.fullName);
  await expect(row(page, 'Con')).not.toContainText(first.fullName);
  expect(
    traffic.calls
      .slice(callsBeforeTree)
      .filter((call) => call.path === '/family-trees/3/graph' && !call.query.has('focusMemberId')),
  ).toEqual([]);
});

for (const mode of ['whole', 'partial'] as const) {
  test(`family stays complete through all legacy views with a ${mode} tree`, async ({ page }) => {
    const { familyCalls } = await setup(page, mode);
    await card(page, 9).click();
    const scope = page.getByRole('combobox', { name: 'Phạm vi hiển thị' });
    for (const value of ['DESCENDANTS', 'ANCESTORS', 'FAMILY', 'all']) {
      await scope.selectOption(value);
      if (value === 'DESCENDANTS') await expect(card(page, 1)).toHaveCount(0);
      if (value === 'ANCESTORS') await expect(card(page, 13)).toHaveCount(0);
      await expect(row(page, 'Cha')).toContainText(father.fullName);
      await expect(row(page, 'Mẹ')).toContainText(mother.fullName);
      await expect(row(page, 'Vợ / chồng')).toContainText(spouse.fullName);
      await expect(row(page, 'Con')).toContainText(first.fullName);
      await expect(row(page, 'Con')).toContainText(second.fullName);
    }
    if (mode === 'whole') expect(familyCalls).toEqual([]);
    else expect(familyCalls).toContain(9);
  });
}

test('a failed family read can be retried and a limited answer is clearly marked', async ({
  page,
}) => {
  const { failFamily, recoverLimited } = await setup(page, 'branch');
  failFamily();
  await card(page, 9).click();
  const selectedPanel = page.locator('.genealogy-member-panel', {
    has: page.getByRole('heading', { name: focus.fullName, exact: true }),
  });
  const children = selectedPanel.locator('dl > div', {
    has: page.getByText('Con', { exact: true }),
  });
  await expect(children).toContainText('Chưa tải được');
  const retry = selectedPanel
    .locator('.genealogy-panel-facts')
    .getByRole('button', { name: 'Thử lại' });
  await expect(retry).toHaveCount(1);
  recoverLimited();
  await retry.click();
  await expect(row(page, 'Con')).toContainText(first.fullName);
  await expect(row(page, 'Con')).toContainText('và có thể còn nữa');
  await expect(row(page, 'Con')).not.toContainText(second.fullName);
});

test('opening the family panel offline offers a retry and recovers on reconnect', async ({
  page,
  context,
}) => {
  await setup(page, 'branch');
  await context.setOffline(true);
  try {
    await card(page, 9).click();
    await expect(row(page, 'Con')).toContainText('Chưa tải được');
    await expect(
      page.locator('.genealogy-panel-facts').getByRole('button', { name: 'Thử lại' }),
    ).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
  await expect(row(page, 'Con')).toContainText(second.fullName);
});

test('saving a new spouse refreshes the focused family even when the branch does not draw it', async ({
  page,
}) => {
  const { familyCalls, traffic } = await setup(page, 'branch');
  await card(page, 9).click();
  await expect(row(page, 'Vợ / chồng')).toContainText(spouse.fullName);
  const priorReads = familyCalls.filter((id) => id === 9).length;
  await page
    .getByRole('group', { name: 'Bổ sung gia đình' })
    .getByRole('button', { name: 'Thêm vợ/chồng' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Thêm vợ / chồng' });
  await dialog.getByLabel('Họ và tên *').fill('Bùi Thị An');
  await dialog.getByLabel('Tình trạng hôn nhân').selectOption('DIVORCED');
  await dialog.getByRole('button', { name: 'Thêm vào gia phả' }).click();
  await expect(dialog).toHaveCount(0);
  // The saved URL highlights the new profile if the canvas has loaded it. Return to the
  // original member card to check the family read, independent of the branch response.
  await card(page, 9).click();
  await expect(row(page, 'Vợ / chồng')).toContainText('Bùi Thị An');
  await expect(row(page, 'Vợ / chồng')).toContainText(/ly hôn/i);
  expect(familyCalls.filter((id) => id === 9).length).toBeGreaterThan(priorReads);
  expect(traffic.writes.map((call) => call.path)).toEqual([
    '/family-members',
    '/family-trees/3/relationships',
  ]);
});

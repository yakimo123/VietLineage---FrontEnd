import { expect, test, type Page } from '@playwright/test';
import {
  answer,
  expectNoSideScroll,
  expectPlainWords,
  go,
  paged,
  recording,
  serve,
  signIn,
} from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Intercepted API contracts only.');
test.use({ viewport: { width: 1280, height: 720 } });

// A fictional Trần family: the founder, three sons who each root a branch, and their children.
// Opening a branch loads four more generations under its root, so the drawing changes shape.
type Person = ReturnType<typeof person>;
const person = (id: number, fullName: string, birthYear: number, gender = 'MALE') => ({
  id,
  fullName,
  gender,
  lifeStatus: birthYear < 1945 ? 'DECEASED' : 'ALIVE',
  birthYear,
  earliestBirth: `${birthYear}-01-01`,
  latestBirth: `${birthYear}-12-31`,
  earliestDeath: null,
  latestDeath: null,
  archived: false,
  mergedIntoId: null,
  avatarUrl: null,
});
let link = 9000;
const childOf = (parent: Person, child: Person) => ({
  id: link++,
  version: 0,
  fromMemberId: parent.id,
  toMemberId: child.id,
  type: 'PARENT_CHILD',
  kind: 'BIOLOGICAL',
  role: 'FATHER',
  partnershipState: null,
  episode: null,
  assertedGenerations: null,
  validFrom: null,
  validUntil: null,
});
const founder = person(1, 'Trần Văn Tổ', 1880);
const sons = [
  person(2, 'Trần Văn Giáp', 1905),
  person(3, 'Trần Văn Ất', 1908),
  person(4, 'Trần Văn Bính', 1911),
];
const grandsons = sons.flatMap((_, index) => [
  person(10 + index * 2, `Trần Văn Cháu ${index * 2 + 1}`, 1932 + index),
  person(11 + index * 2, `Trần Văn Cháu ${index * 2 + 2}`, 1935 + index),
]);
const branchNames = ['Chi Giáp', 'Chi Ất', 'Chi Bính'];
const graph = (nodes: Person[], edges: ReturnType<typeof childOf>[], depth: number) => ({
  treeId: 3,
  version: 25,
  focusMemberId: null,
  direction: 'DESCENDANTS',
  depth,
  nodes,
  edges,
  limitReached: false,
  hasMore: true,
  completeness: 'SCOPE_COMPLETE',
});
const marker = (index: number, open: boolean) => ({
  branchId: 20 + index,
  version: 1,
  name: branchNames[index]!,
  rootMemberId: sons[index]!.id,
  parentBranchId: null,
  collapsed: !open,
  expandable: !open,
});
/** Chi Giáp opened: its root, two sons, and three more generations of two children each. */
function giapSlice() {
  const root = sons[0]!;
  const nodes: Person[] = [root];
  const edges: ReturnType<typeof childOf>[] = [];
  let id = 100;
  let row: Person[] = [root];
  for (let generation = 3; generation <= 6; generation += 1) {
    const next: Person[] = [];
    for (const parent of row)
      for (let k = 0; k < 2; k += 1) {
        const child = person(id, `Trần Văn Đời ${generation} số ${id}`, 1880 + generation * 25);
        id += 1;
        nodes.push(child);
        edges.push(childOf(parent, child));
        next.push(child);
      }
    row = next;
  }
  return { nodes, edges };
}

async function openBranchView(page: Page, viewport?: { width: number; height: number }) {
  const rec = recording('owner');
  const overview = graph(
    [founder, ...sons, ...grandsons],
    [
      ...sons.map((son) => childOf(founder, son)),
      ...grandsons.map((grandson, index) => childOf(sons[Math.floor(index / 2)]!, grandson)),
    ],
    2,
  );
  const slice = giapSlice();
  await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /family-trees/3/branches': answer(
      200,
      paged(
        sons.map((son, index) => ({
          id: 20 + index,
          treeId: 3,
          version: 1,
          name: branchNames[index],
          description: null,
          rootMemberId: son.id,
          parentBranchId: null,
          status: 'ACTIVE',
          headUserId: null,
          leadershipVersion: 0,
        })),
      ),
    ),
    'GET /family-trees/3/branch-graph': answer(200, {
      branchId: null,
      branchVersion: null,
      graph: overview,
      branches: sons.map((_, index) => marker(index, false)),
    }),
    'GET /family-trees/3/branches/20/graph': answer(200, {
      branchId: 20,
      branchVersion: 1,
      graph: { ...graph(slice.nodes, slice.edges, 4), focusMemberId: sons[0]!.id },
      branches: [marker(0, true)],
    }),
  });
  await signIn(page, rec);
  if (viewport) await page.setViewportSize(viewport);
  await go(page, '/tree');
  await expect(page.getByRole('region', { name: 'Phạm vi xem theo chi' })).toBeVisible();
  await expect(page.locator('.api-tree-person')).toHaveCount(4);
}

async function drawingBox(page: Page) {
  const box = (await page.locator('.genealogy-scroll').boundingBox())!;
  return { top: box.y, bottom: Math.min(box.y + box.height, 720) };
}

for (const [width, height, top] of [
  [1280, 720, 250],
  [1366, 768, 250],
  [1093, 614, 300],
  [1024, 768, 345],
  [390, 844, 560],
] as const) {
  test(`the branch controls leave room for the drawing at ${width}px`, async ({ page }, info) => {
    await openBranchView(page, { width, height });
    const canvas = page.locator('.genealogy-scroll');
    const initialY = (await canvas.boundingBox())!.y;
    expect(initialY).toBeLessThanOrEqual(top);
    for (const name of ['Tùy chọn hiển thị', 'Chú thích']) {
      const control = page.getByRole('button', { name, exact: true });
      await control.focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('.api-tree-popover:popover-open')).toBeVisible();
      expect((await canvas.boundingBox())!.y).toBe(initialY);
      await page.keyboard.press('Tab');
      await page.keyboard.press('Escape');
      await expect(control).toBeFocused();
    }
    await expectNoSideScroll(page);
    await page.screenshot({ path: info.outputPath(`tree-branch-${width}x${height}.png`) });
  });
}

test('the branch view leaves the drawing room to read at 1280×720', async ({ page }) => {
  await openBranchView(page);
  const { top, bottom } = await drawingBox(page);
  expect(bottom - top).toBeGreaterThanOrEqual(300);
  await expectNoSideScroll(page);
  await expectPlainWords(page, 'branch view');
  // The depth lists are one link away; the summary line already says the depth.
  const depth = page.getByRole('button', { name: 'Tùy chọn hiển thị' });
  await expect(page.getByLabel('Độ sâu tổng quan theo chi')).toBeHidden();
  await depth.click();
  await expect(page.getByLabel('Độ sâu tổng quan theo chi')).toHaveValue('2');
  await expect(page.getByLabel('Độ sâu mỗi lần mở chi')).toHaveValue('2');
  await depth.click();
  await expect(page.getByLabel('Độ sâu tổng quan theo chi')).toBeHidden();
});

test('opening a branch from its marker brings the branch root into sight once the cards settle', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openBranchView(page);
  await page.getByRole('button', { name: 'Mở Chi Giáp' }).click();
  await expect(page.getByRole('button', { name: 'Thu gọn Chi Giáp' })).toBeVisible();
  const root = page.locator(`#api-tree-member-${sons[0]!.id}`);
  // The cards glide for a moment; the root has to end inside the drawing, not below it.
  await expect
    .poll(
      async () => {
        const card = (await root.boundingBox())!;
        const area = await drawingBox(page);
        return card.y >= area.top - 1 && card.y + card.height <= area.bottom + 1;
      },
      { timeout: 4000 },
    )
    .toBe(true);
  await page.waitForTimeout(800);
  const card = (await root.boundingBox())!;
  const area = await drawingBox(page);
  expect(card.y).toBeGreaterThanOrEqual(area.top - 1);
  expect(card.y + card.height).toBeLessThanOrEqual(area.bottom + 1);
});

test('the branch bar stays two rows high and folds every branch back with one action', async ({
  page,
}) => {
  await openBranchView(page);
  await page.getByRole('button', { name: 'Mở Chi Giáp' }).click();
  await expect(page.getByRole('button', { name: 'Thu gọn Chi Giáp' })).toBeVisible();
  await expect(page.locator('.api-tree-person')).toHaveCount(36);
  const bar = page.getByRole('region', { name: 'Phạm vi xem theo chi' });
  await expect(bar).toContainText('1 chi đang mở');
  // Two rows: the summary, then the shortcuts with the moves between branches.
  const rows = await bar.evaluate((element) => element.getBoundingClientRect().height);
  expect(rows).toBeLessThanOrEqual(96);
  await bar.getByRole('button', { name: 'Tùy chọn hiển thị' }).click();
  await bar.getByRole('button', { name: 'Thu gọn tất cả chi' }).click();
  await expect(page.locator('.api-tree-person')).toHaveCount(4);
  await expect(bar).not.toContainText('chi đang mở');
});

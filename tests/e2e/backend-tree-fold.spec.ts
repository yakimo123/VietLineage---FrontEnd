import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  answer,
  expectNoSideScroll,
  go,
  paged,
  recording,
  serve,
  signIn,
} from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Fictional API responses only.');
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

const given = [
  'An',
  'Bình',
  'Cường',
  'Dũng',
  'Đức',
  'Giang',
  'Hải',
  'Hiếu',
  'Hòa',
  'Hùng',
  'Khang',
  'Khoa',
  'Lâm',
  'Long',
  'Minh',
  'Nam',
  'Nghĩa',
  'Phong',
  'Phúc',
  'Quang',
  'Sơn',
  'Tâm',
  'Thành',
  'Thắng',
  'Thịnh',
  'Trung',
  'Tuấn',
  'Việt',
  'Vinh',
  'Vũ',
];
const daughters = ['Lan', 'Mai', 'Hương', 'Hạnh', 'Thảo', 'Yến', 'Nga', 'Ngọc', 'Phương', 'Trang'];
const wives = ['Nguyễn', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đỗ', 'Bùi', 'Đặng'];

function family() {
  let id = 5000;
  let edgeId = 9000;
  let son = 0;
  let girl = 0;
  const nodes: { id: number; fullName: string; generation: number }[] = [];
  const edges: Record<string, unknown>[] = [];
  const person = (
    fullName: string,
    gender: 'MALE' | 'FEMALE',
    year: number,
    generation: number,
  ) => {
    const node = {
      id: id++,
      fullName,
      gender,
      lifeStatus: year < 1945 ? 'DECEASED' : 'ALIVE',
      birthYear: year,
      generation,
      earliestBirth: `${year}-01-01`,
      latestBirth: `${year}-12-31`,
      earliestDeath: null,
      latestDeath: null,
      archived: false,
      mergedIntoId: null,
    };
    nodes.push(node);
    return node;
  };
  const base = {
    version: 0,
    kind: null,
    role: null,
    partnershipState: null,
    episode: null,
    assertedGenerations: null,
    validFrom: null,
    validUntil: null,
  };
  const marry = (husband: { id: number }, wife: { id: number }) =>
    edges.push({
      ...base,
      id: edgeId++,
      fromMemberId: husband.id,
      toMemberId: wife.id,
      type: 'SPOUSE',
      partnershipState: 'ACTIVE',
      episode: `ep-${husband.id}`,
      parent: false,
      partnership: true,
    });
  const childOf = (father: { id: number }, mother: { id: number }, child: { id: number }) => {
    for (const [p, role] of [
      [father, 'FATHER'],
      [mother, 'MOTHER'],
    ] as const)
      edges.push({
        ...base,
        id: edgeId++,
        fromMemberId: p.id,
        toMemberId: child.id,
        type: 'PARENT_CHILD',
        kind: 'BIOLOGICAL',
        role,
        parent: true,
        partnership: false,
      });
  };
  // Sons per couple and daughters per couple, by the children's generation.
  const plan: Record<number, [number, number]> = {
    2: [2, 1],
    3: [2, 1],
    4: [2, 1],
    5: [1, 1],
    6: [1, 0],
  };
  const grow = (father: { id: number }, generation: number, year: number) => {
    const wife = person(
      `${wives[generation % wives.length]} Thị ${daughters[(generation + son) % daughters.length]}`,
      'FEMALE',
      year + 3,
      generation,
    );
    marry(father, wife);
    const next = generation + 1;
    const kids = plan[next];
    if (!kids) return;
    for (let s = 0; s < kids[0]; s++) {
      const child = person(
        `Trần Văn ${given[son++ % given.length]}`,
        'MALE',
        year + 25 + s * 3,
        next,
      );
      childOf(father, wife, child);
      grow(child, next, year + 25 + s * 3);
    }
    for (let d = 0; d < kids[1]; d++) {
      const child = person(
        `Trần Thị ${daughters[girl++ % daughters.length]}`,
        'FEMALE',
        year + 27 + d * 3,
        next,
      );
      childOf(father, wife, child);
    }
  };
  const founder = person('Trần Văn Tổ', 'MALE', 1880, 1);
  grow(founder, 1, 1880);
  return {
    treeId: 3,
    version: 41,
    focusMemberId: null,
    direction: 'FAMILY',
    depth: 20,
    nodes,
    edges,
    limitReached: false,
    hasMore: false,
    completeness: 'SCOPE_COMPLETE',
  };
}

async function openFamily(page: Page, multipleTrees = false) {
  const rec = recording('owner');
  const graph = family();
  const treePage = (
    rec.reads['/family-trees?clanId=3&page=0&size=50']!.body as {
      data: { content: Record<string, unknown>[] };
    }
  ).data;
  const firstTree = treePage.content[0]!;
  const traffic = await serve(page, rec, {
    'GET /family-trees?clanId=3&page=0&size=50': answer(
      200,
      paged(
        multipleTrees
          ? [firstTree, { ...firstTree, id: 4, name: 'Gia phả họ Lê Đình — chi thứ hai' }]
          : [firstTree],
        50,
      ),
    ),
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /family-trees/3/sibling-orders': answer(200, paged([], 100)),
    'GET /family-trees/3/graph': answer(200, graph),
  });
  await signIn(page, rec);
  await go(page, '/tree');
  await expect(page.locator('.api-tree-person')).toHaveCount(graph.nodes.length);
  await page.getByRole('button', { name: 'Thu gọn về 3 đời đầu', exact: true }).click();
  await expect(page.locator('.api-tree-person')).toHaveCount(17);
  await expect(page.locator('.api-tree-fold-note')).toContainText('Đang hiện 3 đời đầu');
  return { graph, traffic };
}

async function expectStablePosition(button: Locator, before: { x: number; y: number }) {
  await expect(button).toBeInViewport({ ratio: 1 });
  await expect
    .poll(async () => {
      const after = (await button.boundingBox())!;
      return Math.max(Math.abs(after.x - before.x), Math.abs(after.y - before.y));
    })
    .toBeLessThanOrEqual(4);
}

test('opening and folding a branch keeps its control in the same place', async ({ page }, info) => {
  const { traffic } = await openFamily(page);
  const open = page.getByRole('button', { name: /^Mở nhánh của Trần Văn Hòa:/ });
  const close = page.getByRole('button', { name: /^Thu gọn nhánh của Trần Văn Hòa / });
  await open.scrollIntoViewIfNeeded();
  const before = (await open.boundingBox())!;
  await open.click();
  await expect(page.locator('.api-tree-person')).toHaveCount(32);
  await expectStablePosition(close, before);
  await expect(close).toBeFocused();
  await page.screenshot({ path: info.outputPath('l5-open-branch.png') });
  await page.keyboard.press('Enter');
  await expect(page.locator('.api-tree-person')).toHaveCount(17);
  await expectStablePosition(open, before);
  await expect(open).toBeFocused();
  expect(traffic.writes).toEqual([]);
});

test('folding an animated branch moves selection to its head and keeps the head in view', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const { graph, traffic } = await openFamily(page);
  const head = graph.nodes.find((node) => node.fullName === 'Trần Văn Hòa')!;
  const child = graph.edges.find((edge) => edge.parent && edge.fromMemberId === head.id)!;
  const headCard = page.locator(`#api-tree-member-${head.id}`);
  const childCard = page.locator(`#api-tree-member-${child.toMemberId}`);
  const open = page.getByRole('button', { name: /^Mở nhánh của Trần Văn Hòa:/ });
  const close = page.getByRole('button', { name: /^Thu gọn nhánh của Trần Văn Hòa / });
  await open.click();
  await childCard.click();
  await expect(childCard).toHaveAttribute('aria-pressed', 'true');
  await close.scrollIntoViewIfNeeded();
  const before = (await close.boundingBox())!;
  await close.click();
  await expect(childCard).toHaveCount(0);
  await expect(headCard).toHaveAttribute('aria-pressed', 'true');
  // Scrolled down to the opened branch, the drawing gets shorter than the view needs, so the
  // browser can only keep the head lower on screen: never off to the side or out of view.
  await expect(headCard).toBeInViewport();
  await expect(open).toBeInViewport({ ratio: 1 });
  const after = (await open.boundingBox())!;
  expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(4);
  expect(after.y).toBeGreaterThanOrEqual(before.y - 4);
  expect(traffic.writes).toEqual([]);
});

test('choosing a generation shows all people and spouses through that generation', async ({
  page,
}) => {
  const { graph, traffic } = await openFamily(page);
  await page.getByRole('button', { name: 'Chú thích', exact: true }).click();
  const cap = page.getByRole('combobox', { name: 'Giới hạn số đời' });
  const note = page.locator('.api-tree-fold-note');
  for (const generation of [4, 5, 6]) {
    await cap.selectOption(String(generation));
    await expect(page.locator('.api-tree-person')).toHaveCount(
      graph.nodes.filter((person) => person.generation <= generation).length,
    );
    await expect(note).toContainText('Đang hiện đủ ' + generation + ' đời');
  }
  await page.getByRole('button', { name: 'Xóa lọc' }).click();
  await expect(page.locator('.api-tree-person')).toHaveCount(graph.nodes.length);
  await page.getByRole('button', { name: 'Thu gọn về 3 đời đầu', exact: true }).click();
  await expect(note).toContainText('Đang hiện 3 đời đầu');
  await expect(page.locator('.api-tree-person')).toHaveCount(17);
  await page.getByRole('button', { name: 'Chú thích', exact: true }).click();
  await cap.selectOption('4');
  await cap.selectOption('');
  await expect(page.locator('.api-tree-person')).toHaveCount(graph.nodes.length);
  expect(traffic.writes).toEqual([]);
});

test('the desktop header keeps actions and the long tree picker on one row', async ({
  page,
}, info) => {
  await openFamily(page, true);
  const header = page.locator('main header.genealogy-page-heading');
  const actions = header.locator('button:visible, select:visible');
  const picker = header.getByRole('combobox', { name: 'Chọn cây gia phả' });
  await expect(picker).toHaveAttribute('title', 'Gia phả họ Lê Đình — chi trưởng');
  await header.getByRole('button', { name: 'Quản lý', exact: true }).click();
  await expect(header.getByRole('link', { name: /Hạn mức gói/ })).toBeVisible();
  await header.getByRole('button', { name: 'Quản lý', exact: true }).click();
  await expect
    .poll(() =>
      actions.evaluateAll((elements) => {
        const midpoints = elements.map((element) => {
          const { top, height } = element.getBoundingClientRect();
          return top + height / 2;
        });
        return Math.max(...midpoints) - Math.min(...midpoints);
      }),
    )
    .toBeLessThanOrEqual(3);
  await expectNoSideScroll(page);
  await header.screenshot({ path: info.outputPath('l5-tree-picker.png') });
});

test('at minimum zoom the large-tree notice uses one line when the fold action is already present', async ({
  page,
}, info) => {
  const { graph } = await openFamily(page);
  await page.getByRole('button', { name: 'Mở tất cả', exact: true }).click();
  await expect(page.locator('.api-tree-person')).toHaveCount(graph.nodes.length);
  await page.getByRole('button', { name: 'Vừa màn hình', exact: true }).click();
  await expect(page.locator('.genealogy-zoom > span')).toHaveText('30%');
  await expect(page.getByRole('button', { name: 'Thu gọn về 3 đời đầu' })).toBeVisible();
  const hint = page.locator('.api-tree-fit-note');
  await expect(hint).toBeVisible();
  expect((await hint.boundingBox())!.height).toBeLessThanOrEqual(30);
  await page
    .locator('.genealogy-workspace')
    .screenshot({ path: info.outputPath('l5-fit-1280.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoSideScroll(page);
  await expect(hint).toBeVisible();
  await hint.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('l5-fit-390.png') });
});

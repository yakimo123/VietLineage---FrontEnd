import { expect, test, type Page } from '@playwright/test';
import {
  answer,
  envelope,
  go,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
} from '../support/stitch-replay';
import { findOnTree } from '../support/tree-tools';

/** Real canvas geometry over fictional API responses; no backend writes or ACL shortcuts. */
test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Intercepted API contracts only.');
const capture = process.env.PHASE4_CAPTURE === 'true';
test.use({ video: capture ? { mode: 'on', size: { width: 1440, height: 900 } } : 'off' });
const longName = 'Nguyễn Phúc Minh Anh Trường Sơn Huyền Châu';
const node = (id: number, fullName: string, gender = 'MALE', birthYear = 1980) => ({
  id,
  fullName,
  gender,
  lifeStatus: 'ALIVE',
  birthYear,
  earliestBirth: `${birthYear}-01-01`,
  latestBirth: `${birthYear}-12-31`,
  archived: false,
});
const edge = (id: number, fromMemberId: number, toMemberId: number, type: string, extra = {}) => ({
  id,
  version: 0,
  fromMemberId,
  toMemberId,
  type,
  ...extra,
});
const parent = (id: number, from: number, to: number, role: 'FATHER' | 'MOTHER', extra = {}) =>
  edge(id, from, to, 'PARENT_CHILD', { role, kind: 'BIOLOGICAL', ...extra });
const family = {
  treeId: 3,
  version: 22,
  direction: 'FAMILY',
  depth: 20,
  limitReached: false,
  hasMore: false,
  completeness: 'SCOPE_COMPLETE',
  nodes: [
    node(1001, 'Trần Văn Khánh', 'MALE', 1960),
    node(1002, 'Phạm Thị Dung', 'FEMALE', 1962),
    node(1003, longName, 'FEMALE', 1965),
    node(1004, 'Trần Minh Quân', 'MALE', 1985),
    node(1005, 'Trần Bảo Ngọc', 'FEMALE', 1995),
    node(1006, 'Nguyễn Văn Lộc', 'MALE', 1940),
    node(1007, 'Lê Thị Hoa', 'FEMALE', 1942),
    node(1010, 'Trần Văn An', 'MALE', 1935),
    node(1011, 'Đỗ Thị Bình', 'FEMALE', 1938),
  ],
  edges: [
    edge(1, 1001, 1002, 'SPOUSE', { partnershipState: 'DIVORCED', episode: 'Hôn phối trước' }),
    edge(2, 1001, 1003, 'SPOUSE', { partnershipState: 'ACTIVE', episode: 'Hôn phối hiện tại' }),
    edge(3, 1006, 1007, 'SPOUSE', { partnershipState: 'ACTIVE' }),
    edge(4, 1010, 1011, 'SPOUSE', { partnershipState: 'ACTIVE' }),
    parent(5, 1001, 1004, 'FATHER'),
    parent(6, 1002, 1004, 'MOTHER'),
    parent(7, 1001, 1005, 'FATHER', { kind: 'ADOPTIVE' }),
    parent(8, 1003, 1005, 'MOTHER', { kind: 'ADOPTIVE' }),
    parent(9, 1006, 1003, 'FATHER'),
    parent(10, 1007, 1003, 'MOTHER'),
    parent(11, 1010, 1001, 'FATHER'),
    parent(12, 1011, 1001, 'MOTHER'),
  ],
};
type FixtureGraph = { nodes: ReturnType<typeof node>[]; edges: ReturnType<typeof edge>[] };

async function open(
  page: Page,
  graph: FixtureGraph,
  extra: Record<string, unknown> = {},
  /** Exercise manual folding before restoring the full tree. */
  { unfold = false } = {},
) {
  const rec = recording('owner');
  const errors = watchConsole(page);
  const baseProfile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /family-trees/3/graph': async (route, call) => {
      const scoped = call.query.has('focusMemberId');
      const nodes = graph.nodes.length > 220 && scoped ? graph.nodes.slice(0, -1) : graph.nodes;
      const ids = new Set(nodes.map((person) => person.id));
      return route.fulfill({
        json: envelope(200, {
          ...family,
          ...graph,
          ...extra,
          nodes,
          edges: graph.edges.filter(
            (relation) => ids.has(relation.fromMemberId) && ids.has(relation.toMemberId),
          ),
        }),
      });
    },
    'GET /family-trees/3/sibling-orders': answer(200, paged([], 100)),
    ...Object.fromEntries(
      graph.nodes.map((person) => [
        `GET /family-members/${person.id}`,
        answer(200, {
          ...baseProfile,
          ...person,
          familyTreeId: 3,
          version: 0,
        }),
      ]),
    ),
  });
  await signIn(page, rec);
  await go(page, '/tree');
  if (unfold) {
    await page.getByRole('button', { name: 'Thu gọn về 3 đời đầu', exact: true }).click();
    await page.getByRole('button', { name: 'Mở tất cả', exact: true }).click();
  }
  await expect(page.locator('.api-tree-person')).toHaveCount(graph.nodes.length);
  await expect(page.locator('.api-tree-canvas.is-growing')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  // Only the drawing of everyone must stay still: the folded view shown before it may glide.
  if (unfold)
    await page.evaluate(() =>
      (window as unknown as { __largeTreeMotion?: string[] }).__largeTreeMotion?.splice(0),
    );
  return { traffic, errors };
}

async function expectNoCardOverlap(page: Page) {
  const collisions = await page
    .locator('.api-tree-person, .api-tree-reference')
    .evaluateAll((cards) => {
      const boxes = cards.map((card) => ({
        key: (card as HTMLElement).dataset.motionKey,
        box: card.getBoundingClientRect(),
      }));
      const hits: string[] = [];
      for (let left = 0; left < boxes.length; left++)
        for (let right = left + 1; right < boxes.length; right++) {
          const a = boxes[left]!,
            b = boxes[right]!;
          if (
            Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) > 1 &&
            Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) > 1
          )
            hits.push(`${a.key}/${b.key}`);
        }
      return hits;
    });
  expect(collisions).toEqual([]);
}

for (const width of [1366, 1440, 1920]) {
  test(`two unions keep each child's exact parents, aligned endpoints and a navigable reference at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const { errors, traffic } = await open(page, family);
    await expectNoCardOverlap(page);
    await expect(page.locator('.tree-marriage-line.is-ended')).toHaveCount(1);
    for (const [child, parents] of [
      [1004, [1001, 1002]],
      [1005, [1001, 1003]],
    ] as const) {
      const drop = page.locator(`.tree-lineage [data-tree-child="${child}"]`);
      await expect(drop).toHaveCount(1);
      const parentIds = (await drop.locator('..').getAttribute('data-tree-parents'))!
        .split(',')
        .map(Number)
        .sort();
      expect(parentIds).toEqual([...parents].sort());
      const distance = await drop.evaluate((path) => {
        const curve = path as SVGPathElement;
        const point = curve.getPointAtLength(curve.getTotalLength());
        const at = new DOMPoint(point.x, point.y).matrixTransform(curve.getScreenCTM()!);
        const card = document
          .querySelector(`#api-tree-member-${curve.dataset.treeChild}`)!
          .getBoundingClientRect();
        return Math.hypot(at.x - (card.left + card.width / 2), at.y - card.top);
      });
      expect(distance).toBeLessThan(1.5);
    }
    await expect(page.locator('[data-tree-child="1005"].tree-lineage--adoptive')).toHaveCount(1);
    const reference = page.locator('.api-tree-reference').filter({ hasText: longName });
    await expect(reference).toHaveCount(1);
    await reference.focus();
    await reference.press('Enter');
    await expect(page.locator('.genealogy-member-panel h2')).toHaveText(longName);
    await expect(page.locator('#api-tree-member-1003')).toHaveAttribute('aria-pressed', 'true');
    const fullCardVisible = await page.locator('#api-tree-member-1003').evaluate((card) => {
      const target = card.getBoundingClientRect();
      const viewport = document.querySelector('.genealogy-scroll')!.getBoundingClientRect();
      return (
        target.left >= viewport.left - 1 &&
        target.right <= viewport.right + 1 &&
        target.top >= viewport.top - 1 &&
        target.bottom <= viewport.bottom + 1
      );
    });
    expect(fullCardVisible).toBe(true);
    await findOnTree(page, 'Trần Minh Quân');
    const facts = page.locator('.genealogy-panel-facts');
    await expect(
      facts.locator('dl > div').filter({ has: page.locator('dt', { hasText: /^Mẹ$/ }) }),
    ).toContainText('Phạm Thị Dung');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    expect(traffic.writes).toEqual([]);
    expect(traffic.misses).toEqual([]);
    expect(errors).toEqual([]);
    if (capture && width === 1440) {
      await page.getByRole('button', { name: /Vừa màn hình/ }).click();
      await page.screenshot({ path: info.outputPath('complex-unions-1440.png'), fullPage: true });
    }
  });
}

test('a 230-person tree stays static during a large rearrange and remains searchable and pannable', async ({
  page,
}, info) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.addInitScript(() => {
    const started: string[] = [];
    (window as unknown as { __largeTreeMotion: string[] }).__largeTreeMotion = started;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      if (this.matches('[data-motion-key], .tree-connectors, .api-tree-heart, .api-tree-ring'))
        started.push(this.className.toString());
      return animate.call(this, frames, options);
    };
  });
  const nodes = Array.from({ length: 230 }, (_, index) =>
    node(
      2000 + index,
      index === 228
        ? 'Nguyễn Hoàng Minh Châu Trường Sơn — nhánh ở xa'
        : `Thành viên thử ${index + 1}`,
      index % 2 ? 'FEMALE' : 'MALE',
      1800 + Math.floor(Math.log2(index + 1)) * 25,
    ),
  );
  const edges = nodes
    .slice(1)
    .map((person, index) =>
      parent(3000 + index, nodes[Math.floor(index / 2)]!.id, person.id, 'FATHER'),
    );
  const { errors, traffic } = await open(page, { nodes, edges }, {}, { unfold: true });
  await expectNoCardOverlap(page);
  expect(
    await page.evaluate(
      () => (window as unknown as { __largeTreeMotion: string[] }).__largeTreeMotion,
    ),
  ).toEqual([]);
  await findOnTree(page, nodes[228]!.fullName);
  await expect(page.locator('.genealogy-member-panel h2')).toHaveText(nodes[228]!.fullName);
  const view = page.getByRole('region', { name: 'Sơ đồ gia phả', exact: true });
  await view.focus();
  const before = await view.evaluate((element) => element.scrollLeft);
  await view.press('ArrowLeft');
  await expect.poll(() => view.evaluate((element) => element.scrollLeft)).toBeLessThan(before);
  await page
    .getByRole('combobox', { name: 'Phạm vi hiển thị', exact: true })
    .selectOption('FAMILY');
  await expect(page.locator('.api-tree-person')).toHaveCount(229);
  await expect(page.locator('.genealogy-scroll')).not.toHaveAttribute('aria-busy', 'true');
  expect(
    await page.evaluate(
      () => (window as unknown as { __largeTreeMotion: string[] }).__largeTreeMotion,
    ),
  ).toEqual([]);
  await expectNoCardOverlap(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(errors).toEqual([]);
  if (capture) {
    await page.getByRole('button', { name: /Vừa màn hình/ }).click();
    await page.screenshot({ path: info.outputPath('large-tree-230.png'), fullPage: true });
  }
});

test('capture tree exploration with the same fictional family', async ({ page }, info) => {
  test.skip(!capture, 'Opt-in before/after capture, not a separate functional acceptance.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page, family);
  await findOnTree(page, 'Trần Văn Khánh');
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath('tree-selected-parent.png'), fullPage: true });
  for (let count = 0; count < 3; count++)
    await page.getByRole('button', { name: 'Thu nhỏ cây', exact: true }).click();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: /Vừa màn hình/ }).click();
  await page.waitForTimeout(700);
  await findOnTree(page, 'Trần Bảo Ngọc');
  await page.waitForTimeout(700);
  await page.screenshot({ path: info.outputPath('tree-adopted-child.png'), fullPage: true });
});

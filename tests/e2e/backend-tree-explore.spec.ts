import { expect, test, type Page, type Route } from '@playwright/test';
import {
  answer,
  envelope,
  go,
  paged,
  recording,
  serve,
  signIn,
  type Call,
  type Handler,
  type Recording,
} from '../support/stitch-replay';
import { findOnTree } from '../support/tree-tools';
import { consanguinityRead } from '../support/consanguinity-fixture';

/**
 * Exploring the family (đợt 6): resting on a person lights their parents, partner and children
 * with gold ink while the rest steps back; finding someone flies there and rings them once; the
 * relationship path is drawn step by step with how the first person calls each one. Replayed over
 * the recorded clan (Họ Lê Đình, 15 people over four generations).
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Isolated API-mode contract tests replayed from recorded fixtures, not live backend evidence.',
);
test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });

const card = (page: Page, name: string) =>
  page.locator('.api-tree-person').filter({ hasText: name });
const lit = async (page: Page) =>
  (await page.locator('.api-tree-person.is-kin .tree-person-copy strong').allInnerTexts()).sort();
const sorted = (names: string[]) => [...names].sort();

/**
 * The profile panel reads the chosen person's profile; the recording holds Lê Đình Hòa's, so the
 * others a test chooses are answered in the same shape.
 */
const profiles =
  (people: Record<number, [string, 'MALE' | 'FEMALE']>) =>
  (rec: Recording): Record<string, Handler> => {
    const base = (rec.reads['/family-members/9']!.body as { data: Record<string, unknown> }).data;
    return Object.fromEntries(
      Object.entries(people).map(([id, [fullName, gender]]) => [
        `GET /family-members/${id}`,
        answer(200, { ...base, id: Number(id), fullName, gender }),
      ]),
    );
  };

async function open(
  page: Page,
  handlers: Record<string, Handler> | ((rec: Recording) => Record<string, Handler>) = {},
) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const rec = recording('owner');
  const traffic = await serve(page, rec, {
    'GET /family-trees/3/consanguinity': consanguinityRead,
    'GET /me/subscription-orders': answer(200, paged([])),
    ...(typeof handlers === 'function' ? handlers(rec) : handlers),
  });
  await signIn(page, rec);
  return { traffic, errors, rec };
}
async function openTree(page: Page, handlers?: (rec: Recording) => Record<string, Handler>) {
  const opened = await open(page, handlers);
  await page.getByRole('link', { name: 'Cây gia phả', exact: true }).click();
  // The sidebar opens the clan's tree list; the recorded clan has one tree.
  await page
    .getByRole('button', { name: /^Mở cây / })
    .first()
    .click();
  await expect(page.locator('.api-tree-person')).not.toHaveCount(0);
  // The first open grows the tree one generation after another; explore once it has grown.
  await expect(page.locator('.api-tree-canvas.is-growing')).toHaveCount(0, { timeout: 10_000 });
  return opened;
}

test('resting on a person lights their parents, partner and children; the rest steps back', async ({
  page,
}) => {
  const { traffic, errors } = await openTree(page);
  const canvas = page.locator('.api-tree-canvas');
  await card(page, 'Lê Đình Hòa').hover();
  await expect(canvas).toHaveClass(/is-exploring/);
  expect(await lit(page)).toEqual(
    sorted(['Lê Đình Thuận', 'Phạm Thị Hiền', 'Nguyễn Thị Mai', 'Lê Đình Minh', 'Lê Thị Ngọc']),
  );
  // Gold ink from the person to each of them, spreading outwards.
  const ink = page.locator('.api-tree-kin-ink');
  await expect(ink).toHaveCount(5);
  expect(
    await ink
      .first()
      .evaluate((path) =>
        path.getAnimations().map((animation) => (animation as CSSAnimation).animationName),
      ),
  ).toContain('api-tree-ink');
  // Siblings and the other households step back; the family stays bright.
  await expect(card(page, 'Lê Thị Hạnh')).toHaveCSS('opacity', '0.38');
  await expect(card(page, 'Nguyễn Thị Mai')).toHaveCSS('opacity', '1');
  await expect(card(page, 'Lê Đình Hòa')).toHaveCSS('opacity', '1');
  // Moving on to someone else lights their own family.
  await card(page, 'Lê Đình Minh').hover();
  await expect
    .poll(() => lit(page))
    .toEqual(
      sorted(['Lê Đình Hòa', 'Nguyễn Thị Mai', 'Đỗ Thị Lan Anh', 'Lê Đình An', 'Lê Thị Bảo Châu']),
    );
  // Off the cards the drawing is plain again.
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 8, box.y + 8);
  await expect(canvas).not.toHaveClass(/is-exploring/);
  await expect(page.locator('.api-tree-kin')).toHaveCount(0);
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

test('a pointer sweeping across the cards lights nothing; one that rests does', async ({
  page,
}) => {
  await openTree(page);
  const flashed = await page.evaluate(async () => {
    const canvas = document.querySelector('.api-tree-canvas')!;
    let seen = false;
    const watch = new MutationObserver(() => {
      if (canvas.classList.contains('is-exploring')) seen = true;
    });
    watch.observe(canvas, { attributes: true, attributeFilter: ['class'] });
    const over = (target: Element) =>
      target.dispatchEvent(
        new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }),
      );
    // Across six cards and off the drawing, faster than a person stops to look.
    document.querySelectorAll('.api-tree-person').forEach((item, index) => index < 6 && over(item));
    over(canvas);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const swept = seen;
    over(document.querySelector('.api-tree-person')!);
    await new Promise((resolve) => setTimeout(resolve, 400));
    watch.disconnect();
    return { swept, rested: seen };
  });
  expect(flashed).toEqual({ swept: false, rested: true });
});

test('keyboard focus on a card shows the same family, and leaving the cards clears it', async ({
  page,
}) => {
  await openTree(page);
  const canvas = page.locator('.api-tree-canvas');
  await card(page, 'Lê Đình Minh').focus();
  await expect(canvas).toHaveClass(/is-exploring/);
  expect(await lit(page)).toEqual(
    sorted(['Lê Đình Hòa', 'Nguyễn Thị Mai', 'Đỗ Thị Lan Anh', 'Lê Đình An', 'Lê Thị Bảo Châu']),
  );
  await page.getByRole('region', { name: 'Sơ đồ gia phả' }).focus();
  await expect(canvas).not.toHaveClass(/is-exploring/);
});

test('with reduced motion the family is lit at once and nothing moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openTree(page);
  await card(page, 'Lê Đình Hòa').hover();
  await expect(page.locator('.api-tree-kin-ink')).toHaveCount(5);
  expect(
    await page
      .locator('.api-tree-canvas')
      .evaluate(
        (canvas) =>
          canvas
            .getAnimations({ subtree: true })
            .filter((animation) => Number(animation.effect?.getTiming().duration) > 1).length,
      ),
  ).toBe(0);
  await expect(card(page, 'Lê Thị Hạnh')).toHaveCSS('opacity', '0.38');
});

test('finding someone by name from far out zooms in, brings them into sight and rings them once', async ({
  page,
}) => {
  const { traffic, errors } = await openTree(page, profiles({ 21: ['Lê Thị Bảo Châu', 'FEMALE'] }));
  for (let step = 0; step < 5; step++)
    await page.getByRole('button', { name: 'Thu nhỏ cây' }).click();
  const zoom = page.locator('.genealogy-zoom span');
  await expect(zoom).toHaveText('50%');
  await findOnTree(page, 'Lê Thị Bảo Châu');
  await expect(zoom).toHaveText('100%');
  const found = card(page, 'Lê Thị Bảo Châu');
  await expect(found).toHaveClass(/tree-person--focus/);
  const ring = page.locator('.api-tree-reveal');
  await expect(ring).toHaveCount(1);
  // Measure together: smooth page scrolling can move both elements between two protocol calls.
  const [ringBox, cardBox] = await page.evaluate(
    ({ ring, card }) => [
      ring!.getBoundingClientRect().toJSON(),
      card!.getBoundingClientRect().toJSON(),
    ],
    { ring: await ring.elementHandle(), card: await found.elementHandle() },
  );
  expect(Math.abs(ringBox.x + ringBox.width / 2 - (cardBox.x + cardBox.width / 2))).toBeLessThan(3);
  expect(Math.abs(ringBox.y + ringBox.height / 2 - (cardBox.y + cardBox.height / 2))).toBeLessThan(
    3,
  );
  // It glows once and is gone, with the person in sight in the window.
  await expect(ring).toHaveCount(0, { timeout: 5000 });
  await expect
    .poll(async () => {
      const box = (await found.boundingBox())!;
      return box.y >= 0 && box.y + box.height <= 900;
    })
    .toBe(true);
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

test('a small tree keeps its map folded; it opens and folds again from buttons with their own names', async ({
  page,
}) => {
  const { traffic, errors } = await openTree(page);
  const map = page.locator('.api-tree-minimap');
  const openMap = page.getByRole('button', { name: 'Mở bản đồ cây', exact: true });
  await expect(openMap).toHaveText('Bản đồ cây');
  await expect(map).toHaveCount(0);
  // Its name is not taken for the zoom button's.
  await expect(page.getByRole('button', { name: 'Thu nhỏ cây' })).toHaveCount(1);
  await openMap.click();
  await expect(map).toBeVisible();
  // Only the drawing is left out of the accessibility tree; the button on it can be found.
  await page.getByRole('button', { name: 'Thu gọn bản đồ cây', exact: true }).click();
  await expect(map).toHaveCount(0);
  await expect(openMap).toBeVisible();
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

test('arriving with a person to show rings them once on the tree', async ({ page }) => {
  const { traffic, errors } = await open(page, profiles({ 18: ['Lê Đình Khang', 'MALE'] }));
  await go(page, '/tree?focus=18');
  await expect(card(page, 'Lê Đình Khang')).toHaveClass(/tree-person--focus/);
  const ring = page.locator('.api-tree-reveal');
  await expect(ring).toHaveCount(1);
  await expect(ring).toHaveCount(0, { timeout: 6000 });
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

/** Kinship answers from Lê Đình Hòa (9) along 9 → 7 → 11 → 18, as the server words them. */
function kinship(asked: string[]): Handler {
  const words: Record<number, [string, string]> = {
    7: ['cha', 'con trai'],
    11: ['em trai', 'anh trai'],
    18: ['cháu', 'bác'],
  };
  const paths: Record<number, { fromMembers: number[]; toMembers: number[] }> = {
    7: { fromMembers: [9, 7], toMembers: [7] },
    11: { fromMembers: [9, 7], toMembers: [11, 7] },
    18: { fromMembers: [9, 7], toMembers: [18, 11, 7] },
  };
  return async (route: Route, call: Call) => {
    const from = Number(call.query.get('fromMemberId'));
    const to = Number(call.query.get('toMemberId'));
    asked.push(`${from}→${to}:${call.query.get('mode')}`);
    const [fromCallsTo, toCallsFrom] = words[to]!;
    await route.fulfill({
      status: 200,
      json: envelope(200, {
        treeId: 3,
        graphVersion: 1,
        fromMemberId: from,
        toMemberId: to,
        mode: call.query.get('mode'),
        status: 'RESOLVED',
        relations: [
          {
            type: 'BLOOD',
            fromCallsTo,
            toCallsFrom,
            commonAncestorIds: [7],
            missingFacts: [],
            explanationsTruncated: false,
            temporalState: 'CURRENT',
            paths: [{ commonAncestorId: 7, ...paths[to]!, edgeIds: [], temporalState: 'CURRENT' }],
          },
        ],
        pathNodes: [9, 7, 11, 18].map((id) => ({
          id,
          fullName: {
            9: 'Lê Đình Hòa',
            7: 'Lê Đình Thuận',
            11: 'Lê Đình Nghĩa',
            18: 'Lê Đình Khang',
          }[id]!,
          gender: 'MALE',
          lifeStatus: 'ALIVE',
          archived: false,
        })),
        limitReached: false,
      }),
    });
  };
}

test('the relationship path is drawn step by step, with how the first person calls each one', async ({
  page,
}) => {
  const asked: string[] = [];
  const { traffic, errors } = await open(page, { 'GET /family-trees/3/kinship': kinship(asked) });
  await go(page, '/relationships?from=9&to=18');
  const path = page.locator('.relationship-path--ink');
  await expect(path.locator('.relationship-calls')).toHaveText([
    'Người thứ nhất',
    'gọi là cha',
    'gọi là em trai',
    'gọi là cháu',
  ]);
  await expect(path.locator('.relationship-step-label')).toHaveText([
    'Cha',
    'Con trai',
    'Con trai',
  ]);
  // The people on the way are asked about the same way as the result: the BE answers every
  // lookup over the whole family (FAMILY mode) since 3fd1b9b.
  expect(asked).toEqual(expect.arrayContaining(['9→18:FAMILY', '9→7:FAMILY', '9→11:FAMILY']));
  // One step after another: each person after the line that leads to them.
  expect(
    await path
      .locator('.relationship-person')
      .evaluateAll((people) => people.map((person) => getComputedStyle(person).animationDelay)),
  ).toEqual(['0s', '0.42s', '0.84s', '1.26s']);
  expect(
    await path
      .locator('.relationship-step-label > span')
      .evaluateAll((lines) =>
        lines.map((line) => [
          getComputedStyle(line).animationName,
          getComputedStyle(line).animationDelay,
        ]),
      ),
  ).toEqual([
    ['vl-fill', '0.12s'],
    ['vl-fill', '0.54s'],
    ['vl-fill', '0.96s'],
  ]);
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

test('with reduced motion the relationship path is simply there', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const asked: string[] = [];
  await open(page, { 'GET /family-trees/3/kinship': kinship(asked) });
  await go(page, '/relationships?from=9&to=18');
  const path = page.locator('.relationship-path--ink');
  await expect(path.locator('.relationship-calls')).toHaveCount(4);
  expect(
    await path
      .locator('.relationship-person, .relationship-step-label > span')
      .evaluateAll(
        (items) => items.filter((item) => getComputedStyle(item).animationName !== 'none').length,
      ),
  ).toBe(0);
});

/**
 * Lê Đình Nghĩa (11) asks about Nguyễn Thị Mai (12), the widow of his late brother Lê Đình Hòa
 * (9). The server words the tie through Hòa's union as past (“quan hệ lịch sử”) because Hòa has
 * died, and describes it by the link (“vợ của anh”); the family still calls her chị dâu.
 */
function widowKinship(asked: string[]): Handler {
  const answers: Record<number, [string, string, number[], string, string]> = {
    7: ['cha', 'con trai', [12], 'CURRENT', 'BLOOD'],
    9: ['anh trai', 'em trai', [12, 8], 'CURRENT', 'BLOOD'],
    12: [
      'vợ của anh (quan hệ lịch sử)',
      'em của chồng (quan hệ lịch sử)',
      [12, 8, 14],
      'HISTORICAL',
      'AFFINITY',
    ],
  };
  const toMembers: Record<number, number[]> = { 7: [7], 9: [9, 7], 12: [12, 9, 7] };
  const names: Record<number, [string, 'MALE' | 'FEMALE', 'ALIVE' | 'DECEASED']> = {
    7: ['Lê Đình Thuận', 'MALE', 'DECEASED'],
    9: ['Lê Đình Hòa', 'MALE', 'DECEASED'],
    11: ['Lê Đình Nghĩa', 'MALE', 'ALIVE'],
    12: ['Nguyễn Thị Mai', 'FEMALE', 'ALIVE'],
  };
  return async (route: Route, call: Call) => {
    const from = Number(call.query.get('fromMemberId'));
    const to = Number(call.query.get('toMemberId'));
    asked.push(`${from}→${to}`);
    const [fromCallsTo, toCallsFrom, edgeIds, temporalState, type] = answers[to]!;
    await route.fulfill({
      status: 200,
      json: envelope(200, {
        treeId: 3,
        graphVersion: 1,
        fromMemberId: from,
        toMemberId: to,
        mode: call.query.get('mode'),
        status: 'RESOLVED',
        relations: [
          {
            type,
            fromCallsTo,
            toCallsFrom,
            commonAncestorIds: [7],
            missingFacts: [],
            explanationsTruncated: false,
            temporalState,
            paths: [
              {
                commonAncestorId: 7,
                fromMembers: [11, 7],
                toMembers: toMembers[to]!,
                edgeIds,
                temporalState,
              },
            ],
          },
        ],
        pathNodes: [11, 7, 9, 12].map((id) => ({
          id,
          fullName: names[id]![0],
          gender: names[id]![1],
          lifeStatus: names[id]![2],
          archived: false,
        })),
        limitReached: false,
      }),
    });
  };
}

/** She married in, so the two share no known ancestor and the blood question stays open. */
const widowConsanguinity = answer(200, {
  treeId: 3,
  graphVersion: 1,
  fromMemberId: 11,
  toMemberId: 12,
  status: 'UNDETERMINED',
  commonAncestorId: null,
  fromPath: [11],
  toPath: [12],
  limitReached: false,
});

test('the widow of a late brother is still chị dâu on the relationship page', async ({ page }) => {
  const asked: string[] = [];
  const { traffic, errors } = await open(page, {
    'GET /family-trees/3/kinship': widowKinship(asked),
    'GET /family-trees/3/consanguinity': widowConsanguinity,
  });
  await go(page, '/relationships?from=11&to=12');
  const answer = page.locator('main');
  await expect(answer.getByRole('heading', { name: 'Chị dâu', exact: true })).toBeVisible();
  await expect(answer).toContainText('Lê Đình Nghĩa gọi Nguyễn Thị Mai là chị dâu.');
  await expect(answer).toContainText('Ngược lại, Nguyễn Thị Mai gọi Lê Đình Nghĩa là em chồng.');
  await expect(page.locator('.relationship-path--ink .relationship-calls')).toHaveText([
    'Người thứ nhất',
    'gọi là cha',
    'gọi là anh trai',
    'gọi là chị dâu',
  ]);
  await expect(answer).not.toContainText('trước đây');
  await expect(answer).not.toContainText('vợ của anh');
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

test('the tree lookup names the sister-in-law and says which way the generations go', async ({
  page,
}) => {
  const asked: string[] = [];
  const { traffic, errors } = await openTree(page, () => ({
    'GET /family-trees/3/kinship': widowKinship(asked),
  }));
  await page.getByRole('button', { name: 'Tra xưng hô', exact: true }).click();
  await page.getByLabel('Chọn người thứ nhất').selectOption({ label: 'Lê Đình Nghĩa' });
  await page.getByLabel('Chọn người thứ hai').selectOption({ label: 'Nguyễn Thị Mai' });
  const result = page.locator('.api-tree-kinship-answer');
  await expect(result.locator('strong')).toHaveText(['chị dâu', 'em chồng']);
  await expect(result.locator('.api-tree-kinship-badge')).toHaveText('Cùng Đời 2');
  await page.getByLabel('Chọn người thứ hai').selectOption({ label: 'Lê Đình Thuận' });
  await expect(result.locator('strong')).toHaveText(['cha', 'con trai']);
  await expect(result.locator('.api-tree-kinship-badge')).toHaveText('Đời 2 → Đời 1 (lên 1 đời)');
  expect(asked).toEqual(['11→12', '11→7']);
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

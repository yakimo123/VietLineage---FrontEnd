import { expect, test, type CDPSession, type Page, type Route } from '@playwright/test';
import {
  answer,
  envelope,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
  type Call,
} from '../support/stitch-replay';

/**
 * Motion on the family tree (đợt 1): the bloodline to the founder, the first-open growth, the
 * rearrangement when the view changes, smooth zoom and the profile panel. Replayed over the
 * recorded clan (Họ Lê Đình, 15 people over four generations); with reduced motion nothing moves
 * but every highlight stays.
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Isolated API-mode contract tests replayed from recorded fixtures, not live backend evidence.',
);
test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });

type Edge = { fromMemberId: number; toMemberId: number };
type Graph = { nodes: { id: number }[]; edges: Edge[] };
const wholeKey = '/family-trees/3/graph?maxNodes=500&maxEdges=1500&direction=FAMILY&depth=20';

/** People within `depth` recorded links of the focus: close enough to the server's scopes. */
function around(graph: Graph, focus: number, depth: number): Graph {
  const keep = new Set([focus]);
  let frontier = [focus];
  for (let step = 0; step < depth; step++) {
    const next: number[] = [];
    for (const id of frontier)
      for (const edge of graph.edges) {
        const other =
          edge.fromMemberId === id
            ? edge.toMemberId
            : edge.toMemberId === id
              ? edge.fromMemberId
              : null;
        if (other !== null && !keep.has(other)) {
          keep.add(other);
          next.push(other);
        }
      }
    frontier = next;
  }
  return {
    ...graph,
    nodes: graph.nodes.filter((node) => keep.has(node.id)),
    edges: graph.edges.filter((edge) => keep.has(edge.fromMemberId) && keep.has(edge.toMemberId)),
  };
}

async function openTree(page: Page, graphs?: (call: Call, whole: Graph) => Graph | Promise<Graph>) {
  await recordMotion(page);
  const rec = recording('owner');
  const whole = (rec.reads as Record<string, { body: { data: Graph } }>)[wholeKey]!.body.data;
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    ...(graphs && {
      'GET /family-trees/3/graph': async (route: Route, call: Call) =>
        route.fulfill({ status: 200, json: envelope(200, await graphs(call, whole)) }),
    }),
  });
  await signIn(page, rec);
  await page.getByRole('link', { name: 'Cây gia phả', exact: true }).click();
  // The sidebar opens the clan's tree list; the recorded clan has one tree.
  await page
    .getByRole('button', { name: /^Mở cây / })
    .first()
    .click();
  await expect(page.locator('.api-tree-person')).not.toHaveCount(0);
  return traffic;
}
/** Slows every animation of the page (Chrome DevTools), so a check never races a short one. */
const sessions = new WeakMap<Page, CDPSession>();
async function slowMotion(page: Page, playbackRate: number) {
  let client = sessions.get(page);
  if (!client) {
    client = await page.context().newCDPSession(page);
    await client.send('Animation.enable');
    sessions.set(page, client);
  }
  await client.send('Animation.setPlaybackRate', { playbackRate });
}
/** Every finite animation has played (a loader that spins forever does not count). */
const settled = (page: Page) =>
  page.waitForFunction(
    () =>
      document
        .getAnimations()
        .every(
          (item) =>
            item.playState !== 'running' || item.effect?.getTiming().iterations === Infinity,
        ),
    undefined,
    { polling: 100 },
  );
type Played = { target: string; keyframes: string };
/** Script animations started by the page, recorded as they start (none is missed when short). */
const recordMotion = (page: Page) =>
  page.addInitScript(() => {
    const played: { target: string; keyframes: string }[] = [];
    (window as unknown as { __played: typeof played }).__played = played;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, keyframes, options) {
      played.push({
        target: `${this.id} ${typeof this.className === 'string' ? this.className : this.getAttribute('class')}`,
        keyframes: JSON.stringify(keyframes),
      });
      return animate.call(this, keyframes, options);
    };
  });
const played = (page: Page) =>
  page.evaluate(() => (window as unknown as { __played: Played[] }).__played.splice(0));
const animationNames = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((elements) =>
    elements.flatMap((element) =>
      element
        .getAnimations()
        .map((item) => (item as CSSAnimation).animationName ?? 'script')
        .filter(Boolean),
    ),
  );
const lineage = (page: Page) =>
  page
    .locator('.api-tree-person.is-bloodline')
    .evaluateAll((cards) => cards.map((card) => card.id.replace('api-tree-member-', '')).sort());

test('choosing someone draws the bloodline in gold up to the founder', async ({ page }) => {
  const problems = watchConsole(page);
  await openTree(page);
  await settled(page);
  // Lê Đình An (Đời 4) → Minh → Hòa → Thuận, never through the mother who married in.
  await page.locator('#api-tree-member-20').click();
  const ink = page.locator('.api-tree-bloodline-ink');
  await expect(ink).toHaveCount(1);
  expect(await animationNames(page, '.api-tree-bloodline-ink')).toContain('api-tree-ink');
  expect(await lineage(page)).toEqual(['15', '7', '9']);
  await expect(page.locator('.genealogy-legend')).toContainText('Dòng trực hệ');
  await expect(page.locator('.api-tree-bloodline-note')).toHaveText(
    'Nét vàng là dòng trực hệ tới Lê Đình Thuận, người đứng đầu cây.',
  );
  // The panel settles in afresh for each person (new elements, with the entrance animation).
  const heading = await page.locator('.genealogy-member-panel h2').elementHandle();
  expect(
    await page
      .locator('.genealogy-member-panel > *')
      .evaluateAll((parts) => parts.map((part) => getComputedStyle(part).animationName)),
  ).toEqual(expect.arrayContaining(['vl-rise']));
  await settled(page);
  // Someone who married in reaches the family through her husband.
  await page.locator('#api-tree-member-19').click();
  await expect(page.locator('.genealogy-member-panel h2')).toHaveText('Đỗ Thị Lan Anh');
  await expect.poll(() => lineage(page)).toEqual(['15', '7', '9']);
  expect(await heading!.evaluate((element) => element.isConnected)).toBe(false);
  // The founder has no line to draw.
  await page.locator('#api-tree-member-7').click();
  await expect(ink).toHaveCount(0);
  await expect(page.locator('.api-tree-bloodline-note')).toHaveCount(0);
  await expect(page.locator('.genealogy-legend')).not.toContainText('Dòng trực hệ');
  expect(problems).toEqual([]);
});

test('the tree grows one generation after another on the first open only', async ({ page }) => {
  await slowMotion(page, 0.1);
  await openTree(page);
  await expect(page.locator('.api-tree-canvas')).toHaveClass(/is-growing/);
  expect(
    await page
      .locator('.api-tree-person')
      .evaluateAll((cards) => cards.map((card) => getComputedStyle(card).animationName)),
  ).toEqual(Array(15).fill('vl-rise'));
  // Each row starts later than the one above it.
  const delays = await page
    .locator('.api-tree-person')
    .evaluateAll((cards) =>
      cards.map((card) => [
        Number(getComputedStyle(card).getPropertyValue('--row')),
        getComputedStyle(card).animationDelay,
      ]),
    );
  for (const [row, delay] of delays) expect(delay).toBe(`${Number(row) * 0.12}s`);
  await slowMotion(page, 1);
  await settled(page);
  await expect(page.locator('.api-tree-canvas')).not.toHaveClass(/is-growing/);
  // Back on the tree later in the session: it opens at once.
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Bảng điều khiển' })
    .click();
  await page.getByRole('link', { name: 'Cây gia phả', exact: true }).click();
  // The sidebar opens the clan's tree list; the recorded clan has one tree.
  await page
    .getByRole('button', { name: /^Mở cây / })
    .first()
    .click();
  await expect(page.locator('.api-tree-person')).toHaveCount(15);
  expect(await animationNames(page, '.api-tree-person')).not.toContain('vl-rise');
});

test('a new view glides the cards that stay and redraws the lines after them', async ({ page }) => {
  let delay = 0;
  await openTree(page, async (call, whole) => {
    await new Promise((resolve) => setTimeout(resolve, delay));
    const focus = Number(call.query.get('focusMemberId'));
    return focus ? around(whole, focus, Number(call.query.get('depth'))) : whole;
  });
  await settled(page);
  await page.locator('#api-tree-member-17').click();
  await settled(page);
  await played(page);
  delay = 300;
  await page.getByRole('combobox', { name: 'Phạm vi hiển thị' }).selectOption('FAMILY');
  const drawing = page.getByRole('region', { name: 'Sơ đồ gia phả' });
  await expect(drawing).toHaveAttribute('aria-busy', 'true');
  await expect(drawing).toHaveAttribute('aria-busy', 'false');
  // Cards still drawn glide from where they were, newcomers fade in, the lines wait for them.
  await expect
    .poll(async () => {
      const motion = await played(page);
      return {
        glides: motion.some(
          (item) => item.target.includes('api-tree-person') && item.keyframes.includes('translate'),
        ),
        lines: motion.some(
          (item) => item.target.includes('tree-connectors') && item.keyframes.includes('opacity'),
        ),
      };
    })
    .toEqual({ glides: true, lines: true });
  await settled(page);
  // Nothing is left displaced once the motion ends, and the chosen person is in view.
  expect(
    await page
      .locator('[data-motion-key]')
      .evaluateAll((cards) => cards.every((card) => getComputedStyle(card).translate === 'none')),
  ).toBe(true);
  await expect(page.locator('#api-tree-member-17')).toBeInViewport();
});

test('zoom keeps the middle of the view still and scales smoothly', async ({ page }) => {
  await openTree(page);
  await settled(page);
  const middle = () =>
    page.evaluate(() => {
      const view = document.querySelector<HTMLElement>('.genealogy-scroll')!;
      const drawing = document.querySelector<HTMLElement>('.api-tree-canvas')!;
      const box = view.getBoundingClientRect();
      const rect = drawing.getBoundingClientRect();
      const zoom = rect.width / parseFloat(drawing.style.width);
      return (box.left + view.clientLeft + view.clientWidth / 2 - rect.left) / zoom;
    });
  const before = await middle();
  await played(page);
  await page.getByRole('button', { name: 'Thu nhỏ cây' }).click();
  // The drawing starts at its previous size (100 / 90) and settles at the new one.
  await expect
    .poll(async () =>
      (await played(page)).some(
        (item) => item.target.includes('api-tree-canvas') && item.keyframes.includes('scale(1.111'),
      ),
    )
    .toBe(true);
  await settled(page);
  await expect(page.locator('.genealogy-zoom')).toContainText('90%');
  expect(Math.abs((await middle()) - before)).toBeLessThan(2);
});

test('with reduced motion nothing moves, yet the bloodline is shown at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openTree(page);
  await page.locator('#api-tree-member-20').click();
  await page.getByRole('button', { name: 'Thu nhỏ cây' }).click();
  await page.getByRole('button', { name: 'Vừa màn hình', exact: true }).click();
  expect(
    await page.evaluate(() =>
      document
        .getAnimations()
        .filter((item) => item.playState === 'running')
        .map((item) => ({
          name:
            item instanceof CSSAnimation
              ? item.animationName
              : item instanceof CSSTransition
                ? item.transitionProperty
                : item.id,
          target:
            (item.effect as KeyframeEffect | null)?.target instanceof Element
              ? ((item.effect as KeyframeEffect).target as Element).className
              : null,
        })),
    ),
  ).toEqual([]);
  await expect(page.locator('.api-tree-bloodline-ink')).toHaveCount(1);
  expect(await lineage(page)).toEqual(['15', '7', '9']);
});

test('a large tree opens without the growth so it stays smooth', async ({ page }) => {
  // 4 founders' lines of 40 descendants each: 164 people, above the growth limit.
  const nodes: object[] = [];
  const person = (key: number) => ({
    id: key,
    fullName: `Người ${key}`,
    gender: 'MALE',
    lifeStatus: 'ALIVE',
    archived: false,
  });
  const edges: object[] = [];
  let id = 1000;
  for (let line = 0; line < 4; line++) {
    let parent = id++;
    nodes.push(person(parent));
    for (let step = 0; step < 40; step++) {
      const child = id++;
      nodes.push(person(child));
      edges.push({
        id: child,
        version: 0,
        fromMemberId: parent,
        toMemberId: child,
        type: 'PARENT_CHILD',
        kind: 'BIOLOGICAL',
        role: 'FATHER',
      });
      parent = step % 2 ? child : parent;
    }
  }
  await openTree(page, (_call, whole) => ({ ...whole, nodes, edges }) as unknown as Graph);
  // Too tall to read whole, the founder's line opens folded from Đời 4 (P1-9): the other three
  // families stay drawn, and nothing grows in either view.
  await expect(page.locator('.api-tree-person')).toHaveCount(128);
  expect(await animationNames(page, '.api-tree-person')).not.toContain('vl-rise');
  await expect(page.locator('.api-tree-canvas')).not.toHaveClass(/is-growing/);
  await page.getByRole('button', { name: 'Mở tất cả', exact: true }).click();
  await expect(page.locator('.api-tree-person')).toHaveCount(164);
  expect(await animationNames(page, '.api-tree-person')).not.toContain('vl-rise');
  await expect(page.locator('.api-tree-canvas')).not.toHaveClass(/is-growing/);
});

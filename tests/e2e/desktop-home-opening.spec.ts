import { expect, test, type Page } from '@playwright/test';

/**
 * The home page's opening (đợt 3): one pass when the page opens on its hero — the heading rises
 * line by line, links only fade in place, the small family tree draws its lines and the
 * generations timeline runs from left to right. Blocks further down draw as they scroll in.
 * With reduced motion, or on a link to a section, nothing moves.
 */
test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
test.beforeEach(({ browserName }, testInfo) =>
  test.skip(browserName !== 'chromium' || testInfo.project.name !== 'chromium', 'Desktop motion'),
);

type Played = { cls: string; text: string; pseudo: string; delay: number; frames: string };
type MotionWindow = Window & { __played: Played[] };

/** Records every script animation as it starts (a short one is never missed). */
const recordMotion = (page: Page) =>
  page.addInitScript(() => {
    const played: Played[] = [];
    (window as unknown as MotionWindow).__played = played;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, keyframes, options) {
      const settings = typeof options === 'object' ? options : {};
      played.push({
        cls: this.getAttribute('class') ?? this.tagName,
        text: (this.textContent ?? '').trim().slice(0, 40),
        pseudo: settings.pseudoElement ?? '',
        delay: Number(settings.delay ?? 0),
        frames: JSON.stringify(keyframes),
      });
      return animate.call(this, keyframes, options);
    };
  });
const played = (page: Page) => page.evaluate(() => (window as unknown as MotionWindow).__played);
const settle = (page: Page) =>
  expect
    .poll(
      () =>
        page.locator('.home-page').evaluate((root) => root.getAnimations({ subtree: true }).length),
      { timeout: 10_000 },
    )
    .toBe(0);
const atRest = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((elements) =>
    elements.every((element) => {
      const style = getComputedStyle(element);
      return style.opacity === '1' && style.translate === 'none' && style.scale === 'none';
    }),
  );

test('the home page opens in one pass and leaves nothing behind', async ({ page }) => {
  await recordMotion(page);
  await page.goto('/');
  await expect(page.locator('.home-hero h1')).toBeVisible();
  await settle(page);
  const motion = await played(page);

  // The heading rises line by line: the words of one line move together.
  const words = motion.filter((item) => item.cls === 'home-word');
  expect(words.map((item) => item.text).join(' ')).toBe(
    'Mỗi gia đình là một câu chuyện đáng được lưu truyền',
  );
  expect(words.every((item) => item.frames.includes('translate'))).toBe(true);
  expect([...new Set(words.map((item) => item.delay))]).toEqual([60, 130, 200]);
  // The gold underline appears once the last line has landed.
  const underline = motion.filter((item) => item.cls === 'home-hero-mark');
  expect(underline).toHaveLength(1);
  expect(underline[0].frames).toContain('textDecorationColor');
  expect(underline[0].delay).toBeGreaterThan(200);

  // Links never move: the actions only fade in place.
  const actions = motion.filter((item) => item.cls === 'home-hero-actions');
  expect(actions).toHaveLength(1);
  expect(actions[0].frames).not.toMatch(/translate|transform|scale/);
  expect(motion.filter((item) => item.cls.includes('home-button'))).toEqual([]);

  // The small tree on the photo draws: partners, the tie, the stem, the rail, then the children.
  const delays = (match: (item: Played) => boolean) =>
    motion.filter(match).map((item) => item.delay);
  const partners = delays((item) => item.cls === 'SPAN' && ['Ông', 'Bà'].includes(item.text));
  const tie = delays((item) => item.cls === 'I' && item.frames.includes('"scale":"0 1"'));
  const stem = delays((item) => item.cls === 'home-family-stem');
  const rail = delays((item) => item.cls === 'home-family-children' && item.pseudo === '::before');
  const children = delays((item) => item.cls === 'SPAN' && ['Bác', 'Bố', 'Cô'].includes(item.text));
  expect([partners.length, tie.length, stem.length, rail.length, children.length]).toEqual([
    2, 1, 1, 1, 3,
  ]);
  expect(Math.max(...partners)).toBeLessThan(tie[0]);
  expect(tie[0]).toBeLessThan(stem[0]);
  expect(stem[0]).toBeLessThan(rail[0]);
  expect(rail[0]).toBeLessThan(Math.min(...children));

  // The generations timeline runs from left to right.
  const stages = motion.filter(
    (item) => /^(Đời thứ|Hôm nay)/.test(item.text) && item.cls === 'SPAN',
  );
  expect(stages.map((item) => item.text.split(' — ')[0])).toEqual([
    'Đời thứ 1',
    'Đời thứ 2',
    'Đời thứ 3',
    'Hôm nay',
  ]);
  expect(stages.map((item) => item.delay)).toEqual(
    [...stages.map((item) => item.delay)].sort((a, b) => a - b),
  );
  const links = motion.filter((item) => item.cls === 'B');
  expect(links).toHaveLength(3);
  expect(links.every((item) => item.frames.includes('"scale":"0 1"'))).toBe(true);

  // The scroll reveal does not play a second entrance for blocks the opening has shown.
  expect(
    motion.filter(
      (item) => /\bhome-(hero-copy|hero-art|timeline)\b/.test(item.cls) && !item.pseudo,
    ),
  ).toHaveLength(1); // the timeline's own fade inside the opening
  // Nothing is left behind once it has played.
  for (const selector of [
    '.home-hero h1 .home-word',
    '.home-hero-actions',
    '.home-hero-description',
    '.home-floating-tree',
    '.home-family-children > span',
    '.home-family-stem',
    '.home-timeline > span',
    '.home-timeline > b',
  ])
    expect(await atRest(page, selector), selector).toBe(true);
  await expect(page.locator('.home-hero-mark')).toHaveCSS(
    'text-decoration-color',
    'rgba(198, 146, 46, 0.28)',
  );
});

test('a hero link pressed during the opening stays put and works on the first click', async ({
  page,
}) => {
  await page.goto('/');
  const copy = page.locator('.home-hero-copy');
  // Hold the opening mid-flight so the press happens while the copy is still arriving.
  await expect
    .poll(() =>
      copy.evaluate((element) => {
        const running = element.getAnimations({ subtree: true });
        running.forEach((animation) => {
          animation.pause();
          animation.currentTime = 300;
        });
        return running.length;
      }),
    )
    .toBeGreaterThan(0);
  await expect(page.locator('.home-hero-actions')).not.toHaveCSS('opacity', '1');
  const link = page.getByRole('link', { name: 'Tạo gia phả đầu tiên', exact: true });
  const before = (await link.boundingBox())!;
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  // Focus settles the copy at once, so the link is fully shown where it was pressed.
  await expect(link).toBeFocused();
  // (Only the hover feedback of the link itself may run: CSS transitions, not the opening.)
  expect(
    await copy.evaluate(
      (element) =>
        element
          .getAnimations({ subtree: true })
          .filter((animation) => !(animation instanceof CSSTransition)).length,
    ),
  ).toBe(0);
  await expect(page.locator('.home-hero-actions')).toHaveCSS('opacity', '1');
  expect(await link.boundingBox()).toEqual(before);
  await page.mouse.up();
  await expect(page).toHaveURL(/\/register$/);
});

test('with reduced motion, or on a link to a section, the hero is simply there', async ({
  page,
}) => {
  await recordMotion(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.home-hero h1')).toBeVisible();
  await page.locator('.home-tree-art').scrollIntoViewIfNeeded();
  expect(await played(page)).toEqual([]);
  expect(await atRest(page, '.home-hero h1 .home-word')).toBe(true);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/#features');
  await expect(page.locator('#home-features-title')).toBeInViewport();
  await page.waitForTimeout(300);
  const motion = await played(page);
  expect(
    motion.filter((item) => /home-word|home-hero|home-family|home-memory/.test(item.cls)),
  ).toEqual([]);
});

/** The timeline's own steps: four generations, each with its dot, and the three lines between. */
const TIMELINE_STEPS = 4 * 2 + 3;
const timelineMotion = async (page: Page) =>
  (await played(page)).filter(
    (item) =>
      item.cls === 'B' ||
      (item.cls === 'I' && item.frames.includes('[{"scale":"0"}')) ||
      (item.cls === 'SPAN' && /^(Đời thứ|Hôm nay)/.test(item.text)),
  );

for (const size of [
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
])
  test(`at ${size.width}×${size.height} the whole timeline is in the first view and plays with the opening`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await recordMotion(page);
    await page.goto('/');
    await expect(page.locator('.home-timeline')).toBeInViewport({ ratio: 1 });
    await settle(page);
    expect(await timelineMotion(page)).toHaveLength(TIMELINE_STEPS);
    // Scrolling away and back does not replay it.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    expect(await timelineMotion(page)).toHaveLength(TIMELINE_STEPS);
  });

test('in a short window the timeline and the family drawing play once as they scroll in', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 600 });
  await recordMotion(page);
  await page.goto('/');
  await expect(page.locator('.home-hero h1')).toBeVisible();
  await settle(page);
  // Below the fold at first: the timeline waits for the visitor.
  expect(await timelineMotion(page)).toEqual([]);
  await page.locator('.home-timeline').scrollIntoViewIfNeeded();
  await expect.poll(async () => (await timelineMotion(page)).length).toBe(TIMELINE_STEPS);
  await settle(page);
  expect(await atRest(page, '.home-timeline > span, .home-timeline i, .home-timeline > b')).toBe(
    true,
  );
  // Scrolling away and back does not replay it.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('.home-timeline').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  expect(await timelineMotion(page)).toHaveLength(TIMELINE_STEPS);

  // The family illustration of the first chapter draws itself as the chapter appears.
  const rails = async () =>
    (await played(page)).filter(
      (item) => item.cls === 'home-family-children' && item.pseudo === '::before',
    ).length;
  await page.locator('.home-tree-art').scrollIntoViewIfNeeded();
  // The tree on the photo, then the chapter's.
  await expect.poll(rails).toBe(2);
  await settle(page);
  expect(await atRest(page, '.home-tree-art .home-family-children > span')).toBe(true);
});

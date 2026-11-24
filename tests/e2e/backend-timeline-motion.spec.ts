import { expect, test, type Page } from '@playwright/test';
import { answer, envelope, go, paged, recording, serve, signIn } from '../support/stitch-replay';

/** Fictional API replay: no live BE writes, fabricated dates, or changes to source genealogy. */
test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'API-mode intercepted contracts only.');
const capturing = process.env.PHASE3_CAPTURE === 'true';
test.use({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: 'no-preference',
  video: capturing ? { mode: 'on', size: { width: 1440, height: 1000 } } : 'off',
});

async function watchTimeline(page: Page) {
  await page.addInitScript(() => {
    const calls: string[] = [];
    (window as unknown as { __timelineCalls: string[] }).__timelineCalls = calls;
    const native = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      if (this.matches('[data-timeline-key]')) calls.push(this.getAttribute('data-timeline-key')!);
      return native.call(this, frames, options);
    };
  });
}
const calls = (page: Page) =>
  page.evaluate(() => (window as unknown as { __timelineCalls: string[] }).__timelineCalls);
const timeline = (page: Page) => page.locator('.fr-timeline');

async function open(page: Page, failProfile?: () => boolean) {
  const rec = recording('owner');
  const profile = rec.reads['/family-members/7']!;
  const traffic = await serve(page, rec, {
    'GET /family-trees/3/evidence': answer(200, paged([])),
    'GET /family-members/7': (route) =>
      failProfile?.()
        ? route.fulfill({ status: 403, json: envelope(403, null, 'ACCESS_DENIED') })
        : route.fulfill({ status: profile.status, json: profile.body }),
  });
  await signIn(page, rec);
  await go(page, '/family-records?member=7&tab=timeline');
  return traffic;
}

test('life moments reveal once, remain aligned and keep recorded year/day/lunar precision', async ({
  page,
}) => {
  await watchTimeline(page);
  const traffic = await open(page);
  const story = timeline(page);
  await expect(story).toBeVisible();
  await story.locator('article').first().scrollIntoViewIfNeeded();
  await expect.poll(async () => (await calls(page)).length).toBeGreaterThan(0);
  await expect(story.locator('[data-timeline-key="birth"]')).toContainText('1918');
  await expect(story.locator('[data-timeline-key="birth"]')).toContainText('Chỉ biết năm');
  await expect(story.locator('[data-timeline-key="birth"]')).not.toContainText('01/01');
  await expect(story.locator('[data-timeline-key="death"]')).toContainText('12/03/1989');
  await expect(story.locator('[data-timeline-key="death"]')).toContainText('âm lịch');
  await story.locator('article').last().scrollIntoViewIfNeeded();
  // Where the last moment starts below the fold (Linux fonts on CI make the page taller), its
  // reveal waits for the page's own viewport check. A probe with the same threshold is notified in
  // the same step, after the page's observer, so once it reports the last moment has been revealed
  // or skipped, and only then is the record taken.
  await story
    .locator('article')
    .last()
    .evaluate(
      (row) =>
        new Promise<void>((resolve) => {
          const probe = new IntersectionObserver(
            (entries) => {
              if (!entries.some((entry) => entry.isIntersecting)) return;
              probe.disconnect();
              resolve();
            },
            { threshold: 0.08 },
          );
          probe.observe(row);
        }),
    );
  await expect
    .poll(() => story.evaluate((el) => el.getAnimations({ subtree: true }).length))
    .toBe(0);
  const before = await calls(page);
  expect(new Set(before).size).toBe(before.length);
  await page.getByRole('tab', { name: 'Hôn phối & cha mẹ' }).click();
  await page.getByRole('tab', { name: 'Dòng thời gian' }).click();
  await story.locator('article').last().scrollIntoViewIfNeeded();
  await expect(story.locator('article')).not.toHaveCount(0);
  expect(await calls(page)).toEqual(before);
  expect(
    await story
      .locator('article')
      .evaluateAll((rows) => rows.map((row) => getComputedStyle(row).translate)),
  ).toEqual(await story.locator('article').evaluateAll((rows) => rows.map(() => 'none')));
  expect(traffic.misses).toEqual([]);
  expect(traffic.writes).toEqual([]);
});

test('switching to reduced motion cancels reveal while all dates remain readable', async ({
  page,
}) => {
  await watchTimeline(page);
  await open(page);
  await timeline(page).scrollIntoViewIfNeeded();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect
    .poll(() => timeline(page).evaluate((el) => el.getAnimations({ subtree: true }).length))
    .toBe(0);
  await expect(timeline(page)).toContainText('Chào đời');
  await expect(timeline(page)).toContainText('Qua đời');
  const before = await calls(page);
  await page.getByRole('tab', { name: 'Hôn phối & cha mẹ' }).click();
  await page.getByRole('tab', { name: 'Dòng thời gian' }).click();
  await timeline(page).scrollIntoViewIfNeeded();
  expect(await calls(page)).toEqual(before);
});

test('without the browser observer the complete timeline is visible and interactive tabs work', async ({
  page,
}) => {
  await watchTimeline(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'IntersectionObserver', { value: undefined, configurable: true });
  });
  await open(page);
  await expect(timeline(page)).toContainText('Chào đời');
  await expect(timeline(page)).toContainText('Qua đời');
  expect(await calls(page)).toEqual([]);
  await page.getByRole('tab', { name: 'Dòng thời gian' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: 'Hôn phối & cha mẹ' })).toBeFocused();
  await expect(timeline(page)).toHaveCount(0);
});

test('a denied profile shows an error instead of an invented or stale timeline and retry recovers', async ({
  page,
}) => {
  let denied = true;
  const traffic = await open(page, () => denied);
  await expect(timeline(page)).toHaveCount(0);
  const problem = page.locator('[role="tabpanel"] .workspace-problem');
  await expect(problem).toBeVisible();
  denied = false;
  await problem.getByRole('button', { name: /Thử lại/ }).click();
  await expect(timeline(page)).toContainText('Chào đời');
  expect(traffic.misses).toEqual([]);
  expect(traffic.writes).toEqual([]);
});

test('capture life timeline using the same fictional API data', async ({ page }, testInfo) => {
  test.skip(!capturing, 'Opt-in visual evidence; works on baseline and updated builds.');
  await open(page);
  await page.getByRole('tab', { name: 'Hôn phối & cha mẹ' }).click();
  await page.getByRole('tab', { name: 'Dòng thời gian' }).click();
  await timeline(page).scrollIntoViewIfNeeded();
  await expect
    .poll(() => timeline(page).evaluate((el) => el.getAnimations({ subtree: true }).length))
    .toBe(0);
  await page.screenshot({ path: testInfo.outputPath('timeline.png'), fullPage: true });
});

import { expect, test, type CDPSession, type Page, type Route } from '@playwright/test';
import { answer, envelope, go, paged, recording, serve, signIn } from '../support/stitch-replay';

/**
 * Motion of the app frame (đợt 2): the sidebar highlight glides between items, dialogs settle in
 * and out with their backdrop, and content that replaces a loading placeholder fades in. With
 * reduced motion nothing moves. Replayed over the recorded clan.
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Isolated API-mode contract tests replayed from recorded fixtures, not live backend evidence.',
);
test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });

const free = {
  clanId: 3,
  planCode: 'FREE',
  startsAt: null,
  endsAt: null,
  maxTrees: 100,
  maxMembers: 100000,
};
const plan = {
  id: 1,
  code: 'SANDBOX_30D',
  name: 'Gói 30 ngày',
  description: 'Gói thử nghiệm cho dòng họ.',
  price: 12000,
  currency: 'VND',
  durationDays: 30,
  maxTrees: 200,
  maxMembers: 200000,
  version: 4,
};
type Played = { target: string; keyframes: string };

/** Script animations started by the page, recorded as they start (a short one is never missed). */
const recordMotion = (page: Page) =>
  page.addInitScript(() => {
    const played: { target: string; keyframes: string }[] = [];
    (window as unknown as { __played: typeof played }).__played = played;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, keyframes, options) {
      played.push({
        target: this.getAttribute('class') ?? this.tagName,
        keyframes: JSON.stringify(keyframes),
      });
      return animate.call(this, keyframes, options);
    };
  });
const played = (page: Page) =>
  page.evaluate(() => (window as unknown as { __played: Played[] }).__played.splice(0));
const sessions = new WeakMap<Page, CDPSession>();
/** Slows CSS transitions too (Chrome DevTools), so a check never races a short one. */
async function slowMotion(page: Page, playbackRate: number) {
  let client = sessions.get(page);
  if (!client) {
    client = await page.context().newCDPSession(page);
    await client.send('Animation.enable');
    sessions.set(page, client);
  }
  await client.send('Animation.setPlaybackRate', { playbackRate });
}
const transitions = (page: Page, selector: string) =>
  page.locator(selector).evaluate((element) =>
    element
      .getAnimations()
      .filter((item) => item.playState === 'running')
      .map((item) => (item as CSSTransition).transitionProperty)
      .filter(Boolean),
  );

async function open(page: Page, planDelay = 0) {
  await recordMotion(page);
  const rec = recording('owner');
  await serve(page, rec, {
    'GET /subscriptions': answer(200, [plan]),
    'GET /clans/3/subscription': async (route: Route) => {
      await new Promise((resolve) => setTimeout(resolve, planDelay));
      await route.fulfill({ status: 200, json: envelope(200, free) });
    },
    'GET /clans/3/subscription/usage': answer(200, {
      subscription: free,
      treeCount: 2,
      memberCount: 12,
      treesExceeded: false,
      membersExceeded: false,
    }),
    'GET /me/subscription-orders': answer(200, paged([])),
  });
  await signIn(page, rec);
}
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Điều hướng chính' });

test('the sidebar highlight glides to the chosen item, which then lights up itself', async ({
  page,
}) => {
  await open(page);
  const nav = sidebar(page);
  await nav.getByRole('button', { name: 'Quản lý', exact: true }).click();
  const offsets = await nav.evaluate((element) =>
    Object.fromEntries(
      [...element.querySelectorAll<HTMLElement>('.nav-item')].map((item) => [
        item.textContent!.trim(),
        item.offsetTop,
      ]),
    ),
  );
  await played(page);
  await nav.getByRole('link', { name: 'Gói dịch vụ', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Gói dịch vụ', exact: true })).toBeVisible();
  const glide = (await played(page)).find((item) => item.target === 'nav-glide');
  expect(glide).toBeDefined();
  // From the dashboard item down to the plans item.
  expect(glide!.keyframes).toContain(`translateY(${offsets['Bảng điều khiển']}px)`);
  expect(glide!.keyframes).toContain(`translateY(${offsets['Gói dịch vụ']}px)`);
  // Once arrived, the item wears its own Stitch highlight again.
  await expect(nav).not.toHaveAttribute('data-gliding');
  const active = nav.locator('.nav-item.active');
  await expect(active).toHaveText('Gói dịch vụ');
  await expect(active).toHaveCSS('background-color', 'rgb(1, 45, 29)');
  await expect(active).toHaveCSS('color', 'rgb(255, 255, 255)');
});

test('a dialog settles in, and settles out before the page removes it', async ({ page }) => {
  await open(page);
  await go(page, '/subscription');
  await slowMotion(page, 0.1);
  await page.getByRole('button', { name: 'Mua gói này' }).click();
  const dialog = page.getByRole('dialog', { name: /Mua gói cho/ });
  await expect(dialog).toBeVisible();
  expect(await transitions(page, '.subscription-dialog')).toEqual(
    expect.arrayContaining(['opacity', 'translate', 'scale']),
  );
  await slowMotion(page, 1);
  await page.waitForTimeout(400);
  // Watches the closing marks as they are set: the exit only lasts a fifth of a second.
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { __closing: string[] }).__closing = seen;
    new MutationObserver((changes) =>
      changes.forEach((change) => {
        const target = change.target as Element;
        if (target.hasAttribute(change.attributeName!)) seen.push(change.attributeName!);
      }),
    ).observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-closing', 'inert'],
    });
  });
  await dialog.getByRole('button', { name: 'Để sau' }).click();
  // Marked closing (and no longer clickable) while it fades, then removed by the page.
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __closing: string[] }).__closing))
    .toEqual(expect.arrayContaining(['data-closing', 'inert']));
  await expect(page.locator('.subscription-dialog')).toHaveCount(0);
});

test('a confirmation that stays on the page fades out when it closes', async ({ page }) => {
  await open(page);
  await go(page, '/administration/permissions');
  await page.getByRole('button', { name: /^Lê Thị Ngọc/ }).click();
  await page.getByRole('button', { name: 'Gỡ liên kết', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Gỡ liên kết hồ sơ?' });
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(400);
  await slowMotion(page, 0.1);
  await dialog.getByRole('button', { name: 'Để sau' }).click();
  // Closed already, yet still drawn while its opacity transition runs.
  await expect
    .poll(() =>
      page
        .locator('dialog.api-confirm-dialog')
        .evaluateAll((dialogs) =>
          dialogs.some(
            (item) =>
              !(item as HTMLDialogElement).open &&
              item
                .getAnimations()
                .some(
                  (animation) =>
                    (animation as CSSTransition).transitionProperty === 'opacity' &&
                    animation.playState === 'running',
                ),
          ),
        ),
    )
    .toBe(true);
  await slowMotion(page, 1);
  await expect(dialog).toBeHidden();
});

test('content that replaces a loading placeholder fades in', async ({ page }) => {
  await open(page, 600);
  await played(page);
  await go(page, '/subscription');
  await expect(page.getByRole('region', { name: 'Gói hiện tại' })).toBeVisible();
  await expect
    .poll(async () =>
      (await played(page)).some(
        (item) =>
          item.target.includes('subscription-current') && item.keyframes.includes('opacity'),
      ),
    )
    .toBe(true);
});

test('with reduced motion the frame changes without any movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 300);
  await played(page);
  await sidebar(page).getByRole('button', { name: 'Quản lý', exact: true }).click();
  await sidebar(page).getByRole('link', { name: 'Gói dịch vụ', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Gói hiện tại' })).toBeVisible();
  await page.getByRole('button', { name: 'Mua gói này' }).click();
  await page
    .getByRole('dialog', { name: /Mua gói cho/ })
    .getByRole('button', { name: 'Để sau' })
    .click();
  await expect(page.locator('.subscription-dialog')).toHaveCount(0);
  expect(await played(page)).toEqual([]);
  await expect(sidebar(page)).not.toHaveAttribute('data-gliding');
});

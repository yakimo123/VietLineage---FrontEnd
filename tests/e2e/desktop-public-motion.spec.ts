import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 900 } });
test.beforeEach(({ browserName }, testInfo) =>
  test.skip(browserName !== 'chromium' || testInfo.project.name !== 'chromium', 'Desktop motion'),
);

type RevealRecord = { element: Element; animation: Animation };
type MotionWindow = Window & { publicRevealRecords?: RevealRecord[] };

async function recordReveals(page: Page) {
  await page.addInitScript(() => {
    const original = Element.prototype.animate;
    (window as MotionWindow).publicRevealRecords = [];
    Element.prototype.animate = function (frames, options) {
      const animation = original.call(this, frames, options);
      if (this.hasAttribute('data-reveal'))
        (window as MotionWindow).publicRevealRecords!.push({ element: this, animation });
      return animation;
    };
  });
}

async function belowFoldTarget(page: Page, withLink = false) {
  const found = await page.evaluate((needsLink) => {
    const element = [...document.querySelectorAll<HTMLElement>('[data-reveal]')].find(
      (item) =>
        item.getBoundingClientRect().top > window.innerHeight + 40 &&
        (!needsLink || item.querySelector('a[href]')),
    );
    element?.setAttribute('data-test-motion-target', '');
    return !!element;
  }, withLink);
  expect(found).toBe(true);
  return page.locator('[data-test-motion-target]');
}

test('public scroll reveals run once and leave no lasting hidden styles or animation layers', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await recordReveals(page);
  for (const route of ['/', '/families/nguyen-dinh']) {
    await page.goto(route);
    await expect(page.locator('main h1')).toBeVisible();
    const target = await belowFoldTarget(page);
    await target.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await expect
      .poll(() =>
        target.evaluate(
          (element) =>
            (window as MotionWindow).publicRevealRecords?.filter((item) => item.element === element)
              .length ?? 0,
        ),
      )
      .toBe(1);
    await expect(target).toHaveCSS('opacity', '1');
    await expect(target).toHaveCSS('transform', 'none');
    await target.evaluate(() => window.scrollTo(0, 0));
    await target.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    expect(
      await target.evaluate(
        (element) =>
          (window as MotionWindow).publicRevealRecords?.filter((item) => item.element === element)
            .length,
      ),
    ).toBe(1);
    await expect(target).toHaveCSS('will-change', 'auto');
  }
});

test('reduced-motion changes immediately stop reveals and keyboard focus never remains on a moving block', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await recordReveals(page);
  await page.goto('/');
  await expect(page.locator('main h1')).toBeVisible();
  const target = await belowFoldTarget(page, true);
  await target.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await page.waitForFunction(() =>
    document
      .querySelector('[data-test-motion-target]')!
      .getAnimations()
      .some((item) => item.playState === 'running'),
  );
  await target.locator('a[href]').first().focus();
  await expect(target).toHaveCSS('transform', 'none');
  await expect(target.locator('a[href]').first()).toBeFocused();
  expect(await target.evaluate((element) => element.getAnimations().length)).toBe(0);

  await page.goto('/families/nguyen-dinh');
  await expect(page.locator('main h1')).toBeVisible();
  const clanTarget = await belowFoldTarget(page);
  await clanTarget.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await page.waitForFunction(() =>
    document
      .querySelector('[data-test-motion-target]')!
      .getAnimations()
      .some((item) => item.playState === 'running'),
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(clanTarget).toHaveCSS('transform', 'none');
  await expect(clanTarget).toHaveCSS('opacity', '1');
  expect(await clanTarget.evaluate((element) => element.getAnimations().length)).toBe(0);
});

test('interactive reveal targets stay still between pointer-down and pointer-up and navigate on the first click', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await recordReveals(page);
  await page.goto('/');
  await expect(page.locator('main h1')).toBeVisible();
  const target = await belowFoldTarget(page, true);
  await target.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await page.waitForFunction(
    () => document.querySelector('[data-test-motion-target]')!.getAnimations().length > 0,
  );
  // Hold a real native reveal mid-flight to make the focus/click race deterministic.
  await target.evaluate((element) => {
    const animation = element.getAnimations()[0];
    animation.pause();
    animation.currentTime = 80;
  });
  const link = target.getByRole('link', { name: 'Khám phá gia phả', exact: true });
  const before = (await link.boundingBox())!;
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await expect(link).toBeFocused();
  const after = (await link.boundingBox())!;
  expect(Math.abs(after.x - before.x)).toBeLessThan(0.5);
  expect(Math.abs(after.y - before.y)).toBeLessThan(0.5);
  expect(await target.evaluate((element) => element.getAnimations().length)).toBe(0);
  await page.mouse.up();
  await expect(page).toHaveURL(/\/login\?returnTo=%2Ftree$/);
});

test('reduced-motion initial load and missing observer keep all public content visible and usable', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordReveals(page);
  for (const route of ['/', '/families/nguyen-dinh']) {
    await page.goto(route);
    await expect(page.locator('main h1')).toBeVisible();
    await page.locator('[data-reveal]').last().scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => (window as MotionWindow).publicRevealRecords?.length)).toBe(0);
    expect(
      await page.locator('[data-reveal]').evaluateAll((elements) =>
        elements.every((element) => {
          const style = getComputedStyle(element);
          return (
            style.opacity === '1' && style.visibility === 'visible' && style.transform === 'none'
          );
        }),
      ),
    ).toBe(true);
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
  });
  await page.goto('/');
  await expect(page.locator('main h1')).toBeVisible();
  const final = page.locator('.home-final-cta');
  await final.scrollIntoViewIfNeeded();
  await expect(final).toHaveCSS('opacity', '1');
  await expect(final).toHaveCSS('transform', 'none');
  await final.getByRole('link').click();
  await expect(page).toHaveURL(/\/register$/);
});

test('public report validation is associated, recoverable and returns focus after cancel or save', async ({
  page,
}) => {
  await page.goto('/public/members/vl-an');
  const opener = page.getByRole('button', { name: 'Báo sai sót', exact: true });
  await opener.click();
  const input = page.getByRole('textbox', { name: 'Thông tin cần đối chiếu', exact: true });
  await expect(input).toBeFocused();
  await page.getByRole('button', { name: 'Lưu phản ánh cục bộ', exact: true }).click();
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(input).toHaveAttribute('aria-describedby', 'public-profile-report-error');
  await input.fill('Mong Ban liên lạc đối chiếu lại câu chuyện của hồ sơ.');
  await expect(input).toHaveAttribute('aria-invalid', 'false');
  await page.getByRole('button', { name: 'Hủy', exact: true }).click();
  await expect(opener).toBeFocused();
  await opener.click();
  await page.getByRole('button', { name: 'Lưu phản ánh cục bộ', exact: true }).click();
  await expect(opener).toBeFocused();
  await expect(page.getByRole('status')).toContainText('chưa gửi tới Ban liên lạc');
  await opener.click();
  await expect(input).toHaveValue('');
});

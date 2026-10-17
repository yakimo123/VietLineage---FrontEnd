import { expect, test, type Page } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(({ browserName }, testInfo) =>
  test.skip(browserName !== 'chromium' || testInfo.project.name !== 'chromium', 'Desktop audit'),
);

async function readyHome(page: Page) {
  await page.goto('/');
  await expect(page.locator('.home-hero h1')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('.home-hero-art img')).toHaveJSProperty('complete', true);
}

async function settleReveals(page: Page) {
  await expect
    .poll(() =>
      page.locator('.home-page').evaluate((root) => root.getAnimations({ subtree: true }).length),
    )
    .toBe(0);
}

test('home composition and illustrations stay contained at desktop widths', async ({
  page,
}, testInfo) => {
  await readyHome(page);
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await settleReveals(page);
    await page.screenshot({ path: testInfo.outputPath(`home-hero-${width}.png`) });
    await page.screenshot({ path: testInfo.outputPath(`home-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator('.home-tree-art').scrollIntoViewIfNeeded();
  await settleReveals(page);
  await page.screenshot({ path: testInfo.outputPath('home-family-1440.png') });
  await page.locator('.home-events-art').scrollIntoViewIfNeeded();
  await settleReveals(page);
  await page.screenshot({ path: testInfo.outputPath('home-events-1440.png') });
  await page.locator('.home-footer').scrollIntoViewIfNeeded();
  await page.locator('.home-support-note summary').click();
  await settleReveals(page);
  await page.screenshot({ path: testInfo.outputPath('home-footer-1440.png') });
});

test('full and compact genealogy illustrations connect parent rails without a dangling stem', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await readyHome(page);
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    const geometries = await page
      .locator('.home-family-illustration')
      .evaluateAll((illustrations) =>
        illustrations.map((illustration) => {
          const box = (selector: string) =>
            illustration.querySelector(selector)!.getBoundingClientRect();
          const parents = box('.home-family-parents');
          const marriage = box('.home-family-parents > i');
          const stemElement = illustration.querySelector('.home-family-stem')!;
          const stem = stemElement.getBoundingClientRect();
          const extension = parseFloat(getComputedStyle(stemElement, '::before').height);
          const childrenElement = illustration.querySelector('.home-family-children')!;
          const children = childrenElement.getBoundingClientRect();
          const rail = getComputedStyle(childrenElement, '::before');
          const first = box('.home-family-children > span:first-child');
          const last = box('.home-family-children > span:last-child');
          return {
            unionSource: Math.abs(stem.y - extension - (marriage.y + marriage.height / 2)),
            unionCenter: Math.abs(stem.x + stem.width / 2 - (parents.x + parents.width / 2)),
            siblingRail: Math.abs(stem.bottom - children.y),
            firstChildPort: Math.abs(
              children.x + parseFloat(rail.left) - (first.x + first.width / 2),
            ),
            lastChildPort: Math.abs(
              children.right - parseFloat(rail.right) - (last.x + last.width / 2),
            ),
          };
        }),
      );
    expect(geometries).toHaveLength(2);
    geometries.forEach((geometry) =>
      Object.values(geometry).forEach((delta) => expect(delta).toBeLessThan(2)),
    );
  }
});

test('Home uses real local photographs, honest illustrative content and readable footer support', async ({
  page,
}, testInfo) => {
  await readyHome(page);
  const comparison = page.locator('.home-photo-comparison');
  await comparison.scrollIntoViewIfNeeded();
  await expect(comparison.locator('img')).toHaveCount(2);
  const media = comparison.locator('img');
  await expect
    .poll(() =>
      media.evaluateAll((images) =>
        images.every(
          (image) =>
            image instanceof HTMLImageElement &&
            image.complete &&
            image.naturalWidth === 512 &&
            image.src.endsWith('/assets/stitch-family-memory.jpg'),
        ),
      ),
    )
    .toBe(true);
  await expect(page.locator('.home-page img[src*="stitch-family-memory"]')).toHaveCount(2);
  await expect(page.locator('.home-old-photo img')).toHaveAttribute(
    'src',
    '/assets/ceremony-03.jpg',
  );
  await expect(page.locator('.home-ai-action .home-button-gold')).toHaveAttribute(
    'href',
    '/heritage/restore',
  );
  await expect(page.locator('.home-calendar-caption')).toHaveText('Lịch minh họa · Dương lịch');
  await expect(page.locator('.home-upcoming h4')).toHaveText('Dịp sum họp');
  await expect(page.locator('.home-ai-note')).toContainText('cùng một ảnh minh họa');
  await expect(page.locator('.home-ai-note')).toContainText('đang được phát triển');
  await settleReveals(page);
  await page.screenshot({ path: testInfo.outputPath('home-comparison-1440.png') });
  await page.locator('.home-support-note summary').click();
  const ratio = await page.locator('.home-support-note').evaluate((element) => {
    const luminance = (color: string) => {
      const values = color
        .match(/[\d.]+/g)!
        .slice(0, 3)
        .map((value) => Number(value) / 255)
        .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
      return values[0]! * 0.2126 + values[1]! * 0.7152 + values[2]! * 0.0722;
    };
    const foreground = luminance(getComputedStyle(element).color);
    const background = luminance(getComputedStyle(element.closest('footer')!).backgroundColor);
    return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
  });
  expect(ratio).toBeGreaterThanOrEqual(4.5);
  await expect(page.locator('.home-support-note p')).toContainText('chưa đồng bộ máy chủ');
  expect(await page.evaluate(() => document.fonts.check('400 16px "Be Vietnam Pro"'))).toBe(true);
});

test('keyboard and fragment navigation land below the sticky header and retain useful focus', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await readyHome(page);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Đến nội dung chính', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#home-content')).toBeFocused();
  const navigation = page.getByRole('navigation', { name: 'Điều hướng trang chủ', exact: true });
  for (const [label, id] of [
    ['Tính năng', 'features'],
    ['Cách hoạt động', 'how-it-works'],
    ['An toàn dữ liệu', 'privacy'],
  ]) {
    const link = navigation.getByRole('link', { name: label, exact: true });
    await link.focus();
    await page.keyboard.press('Enter');
    const section = page.locator(`#${id}`);
    await expect(section).toBeFocused();
    const geometry = await section.evaluate((element) => ({
      top: element.getBoundingClientRect().top,
      headerBottom: document.querySelector('.home-nav')!.getBoundingClientRect().bottom,
    }));
    expect(geometry.top).toBeGreaterThanOrEqual(geometry.headerBottom + 12);
  }
  await page.goto('/#photo-restoration');
  await expect(page.locator('#home-restoration-title')).toBeInViewport();
  const targetTop = await page
    .locator('#photo-restoration')
    .evaluate((element) => element.getBoundingClientRect().top);
  expect(targetTop).toBeGreaterThanOrEqual(90);
});

test('comparison keyboard state is announced and reduced motion keeps decorative artwork stable', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await readyHome(page);
  const slider = page.getByRole('slider', { name: 'So sánh ảnh minh họa' });
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveValue('51');
  await expect(slider).toHaveAttribute('aria-valuetext', '51% hiệu ứng ảnh cũ, 49% ảnh tư liệu');
  await page.keyboard.press('Home');
  await expect(slider).toHaveValue('5');
  await page.keyboard.press('End');
  await expect(slider).toHaveValue('95');
  const art = page.locator('.home-library-art');
  const before = await art
    .locator('.home-old-photo')
    .evaluate((element) => getComputedStyle(element).transform);
  await art.hover();
  await expect(art.locator('.home-old-photo')).toHaveCSS('transform', before);
  expect(
    await page
      .locator('.home-page')
      .evaluate((root) => root.getAnimations({ subtree: true }).length),
  ).toBe(0);
  const action = page.getByRole('link', { name: 'Tạo gia phả đầu tiên', exact: true });
  await action.hover();
  await expect(action).toHaveCSS('transform', 'none');
});

test('normal motion adds finite tactile feedback to the library stack without shifting its layout', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await readyHome(page);
  const art = page.locator('.home-library-art');
  await art.scrollIntoViewIfNeeded();
  await settleReveals(page);
  const initial = await art.boundingBox();
  const photograph = art.locator('.home-old-photo');
  const rest = await photograph.evaluate((element) => getComputedStyle(element).transform);
  await art.hover();
  await expect
    .poll(() => photograph.evaluate((element) => getComputedStyle(element).transform))
    .not.toBe(rest);
  await settleReveals(page);
  const hovered = await art.boundingBox();
  expect(hovered).toEqual(initial);
  const effect = await photograph.evaluate((element) => ({
    duration: getComputedStyle(element).transitionDuration,
    timing: getComputedStyle(element).transitionTimingFunction,
    animations: element.getAnimations().length,
  }));
  expect(effect.duration).toBe('0.18s');
  expect(effect.timing).toContain('cubic-bezier');
  expect(effect.animations).toBe(0);
  await page.screenshot({ path: testInfo.outputPath('home-library-hover-1440.png') });
  await page.mouse.move(0, 0);
  await expect(photograph).toHaveCSS('transform', rest);
});

test('Home calls to action route guests through auth and returning clan accounts into their workspace', async ({
  page,
}) => {
  await readyHome(page);
  await page.getByRole('link', { name: 'Khám phá gia phả', exact: true }).click();
  await expect(page).toHaveURL(/\/login\?returnTo=%2Ftree$/);
  await signInAccount(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Tạo gia phả đầu tiên', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

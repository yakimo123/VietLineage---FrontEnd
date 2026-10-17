import { expect, test, type Locator, type Page } from '@playwright/test';
import { signInAccount } from './auth-helpers';

const captureBaseline = process.env.MEMBER_READABILITY_BASELINE === 'true';

test.use({ viewport: { width: 1440, height: 1000 }, timezoneId: 'Asia/Bangkok' });
test.skip(({ isMobile }) => isMobile, 'Member readability pilot uses the desktop browser.');

async function openPersonalProfile(page: Page) {
  await signInAccount(page, 'member@example.test');
  await page.goto('/members/hung');
  await expect(page.locator('.member-personal-form')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function expectReadableCopy(copy: Locator) {
  const styles = await copy.evaluateAll((elements) =>
    elements.map((element) => {
      const style = getComputedStyle(element);
      const luminance = (color: string) => {
        const [red, green, blue] = color
          .match(/[\d.]+/g)!
          .slice(0, 3)
          .map(Number)
          .map((value) => value / 255)
          .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
        return red * 0.2126 + green * 0.7152 + blue * 0.0722;
      };
      let backgroundElement: Element | null = element;
      let background = style.backgroundColor;
      while (backgroundElement && /rgba\([^)]*,\s*0\)$/.test(background)) {
        backgroundElement = backgroundElement.parentElement;
        if (backgroundElement) background = getComputedStyle(backgroundElement).backgroundColor;
      }
      const foregroundLuminance = luminance(style.color);
      const backgroundLuminance = luminance(background);
      return {
        text: element.textContent?.trim(),
        font: Number.parseFloat(style.fontSize),
        line: Number.parseFloat(style.lineHeight),
        family: style.fontFamily,
        contrast:
          (Math.max(foregroundLuminance, backgroundLuminance) + 0.05) /
          (Math.min(foregroundLuminance, backgroundLuminance) + 0.05),
      };
    }),
  );
  expect(styles.length).toBeGreaterThan(0);
  for (const style of styles) {
    expect(style.font, style.text).toBeGreaterThanOrEqual(12);
    expect(style.line / style.font, style.text).toBeGreaterThanOrEqual(1.5);
    expect(style.family).toContain('Be Vietnam Pro');
    expect(style.contrast, style.text).toBeGreaterThanOrEqual(4.5);
  }
}

async function expectContained(page: Page, scope: Locator) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
  const clipped = await scope
    .locator('input, select, textarea, .field, .button')
    .evaluateAll((elements) =>
      elements
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          const parent = element.parentElement?.getBoundingClientRect();
          return (
            rect.width > 0 &&
            parent &&
            (rect.left < parent.left - 1 || rect.right > parent.right + 1)
          );
        })
        .map((element) => element.className),
    );
  expect(clipped).toEqual([]);
}

for (const width of [1440, 1920]) {
  test(`member profile and edit form visual sample ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openPersonalProfile(page);
    await expectContained(page, page.locator('.member-detail-page'));
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({
      path: info.outputPath(`member-profile-${width}.png`),
      animations: 'disabled',
      fullPage: true,
    });
    await page.goto('/members/hung/edit');
    await expect(page.locator('.member-create-form')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expectContained(page, page.locator('.member-create-page'));
    await page.screenshot({
      path: info.outputPath(`member-edit-form-${width}.png`),
      animations: 'disabled',
      fullPage: true,
    });
    await page.evaluate(() => {
      document.documentElement.style.zoom = '2';
    });
    await page.locator('.member-basic-layout').scrollIntoViewIfNeeded();
    await page.screenshot({
      path: info.outputPath(`member-edit-zoom200-${width}.png`),
      animations: 'disabled',
    });
  });
}

test('supporting profile and edit copy stays readable without changing the review flow', async ({
  page,
}) => {
  test.skip(captureBaseline, 'Capture the previous production before applying the prototype.');
  await openPersonalProfile(page);
  await expectReadableCopy(
    page.locator(
      '.member-detail-heading p, .member-profile-meta > span, .member-personal-aside .members-record-note, .member-profile-completion p, .member-profile-completion a, .member-personal-contact small, .member-personal-contact p',
    ),
  );
  const name = page.getByRole('textbox', { name: 'Họ và tên *', exact: true });
  await name.fill('Nguyễn Đình Hùng Đối Chiếu');
  await expectReadableCopy(page.locator('.member-edit-dirty'));
  await page.getByRole('button', { name: 'Gửi đề xuất cập nhật', exact: true }).click();
  const reason = page.getByRole('textbox', { name: 'Lý do cập nhật *', exact: true });
  await expect(reason).toBeFocused();
  await expect(reason).toHaveAttribute('aria-describedby', 'personal-reason-error');
  await expectReadableCopy(page.locator('#personal-reason-error'));
  await expect(page.locator('.member-profile-title h1')).toHaveText('Nguyễn Đình Hùng');
  // A fresh document discards only this test's unsent local input.
  await page.reload();
  await page.goto('/members/hung/edit');
  await expect(page.locator('.member-create-form')).toBeVisible();
  await expectReadableCopy(
    page.locator('.member-create-form .field > small, .member-edit-privacy small'),
  );
  await expect(page.getByRole('switch')).toBeChecked();
});

test('profile and portrait controls retain fixed targets, focus and short reduced-motion feedback', async ({
  page,
}) => {
  test.skip(captureBaseline, 'Capture the previous production before applying the prototype.');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openPersonalProfile(page);
  const profileActions = page.locator('.member-detail-header-actions .button');
  for (const action of await profileActions.all()) {
    const before = await action.boundingBox();
    expect(before?.height).toBeGreaterThanOrEqual(44);
    await action.hover();
    expect(await action.boundingBox()).toEqual(before);
    await action.focus();
    await expect(action).toBeFocused();
    await expect(action).toHaveCSS('outline-style', 'solid');
  }
  await page.goto('/members/hung/edit');
  const upload = page.locator('.member-portrait-upload');
  await expect(upload).toBeVisible();
  await expectReadableCopy(upload.locator('> span:not(.avatar)'));
  await expectReadableCopy(upload.locator('> .avatar'));
  const before = await upload.boundingBox();
  await upload.hover();
  expect(await upload.boundingBox()).toEqual(before);
  await expect(upload).toHaveCSS('transform', 'none');
  const transitions = await upload.evaluate((element) =>
    getComputedStyle(element).transitionDuration.split(',').map(Number.parseFloat),
  );
  expect(transitions.every((duration) => duration > 0 && duration <= 0.18)).toBe(true);
  await page.getByLabel('Chọn ảnh đại diện hồ sơ', { exact: true }).focus();
  await expect(upload).toHaveCSS('outline-style', 'solid');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const reduced = await upload.evaluate((element) =>
    Math.max(...getComputedStyle(element).transitionDuration.split(',').map(Number.parseFloat)),
  );
  expect(reduced).toBeLessThanOrEqual(0.001);
  const privacy = page.getByRole('switch');
  await privacy.focus();
  await expect(privacy).toBeFocused();
  await page.keyboard.press('Space');
  await expect(privacy).not.toBeChecked();
});

for (const width of [1280, 1366, 390]) {
  const zoomLabel = width === 390 ? '' : ' and 200% text/layout zoom';
  test(`member readability remains contained at ${width}px${zoomLabel}`, async ({ page }, info) => {
    test.skip(captureBaseline, 'Capture the previous production before applying the prototype.');
    await page.setViewportSize({ width, height: 1000 });
    await openPersonalProfile(page);
    await expectContained(page, page.locator('.member-detail-page'));
    await expectReadableCopy(page.locator('.member-self-banner p'));
    if (width !== 390) {
      expect(
        await page
          .locator('.member-personal-layout')
          .evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length),
      ).toBe(2);
      await page.evaluate(() => {
        document.documentElement.style.zoom = '2';
      });
      await expectContained(page, page.locator('.member-detail-page'));
      expect(
        await page
          .locator('.member-personal-layout')
          .evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length),
      ).toBe(1);
      await page.evaluate(() => {
        document.documentElement.style.zoom = '1';
      });
    }
    await page.goto('/members/hung/edit');
    await expect(page.locator('.member-create-form')).toBeVisible();
    await expectContained(page, page.locator('.member-create-page'));
    await expectReadableCopy(page.locator('.member-edit-privacy small'));
    if (width === 390) return;
    expect(
      await page
        .locator('.member-basic-layout')
        .evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length),
    ).toBe(2);
    // CSS zoom exercises doubled text/control geometry without changing the desktop project.
    await page.evaluate(() => {
      document.documentElement.style.zoom = '2';
    });
    await expectContained(page, page.locator('.member-create-page'));
    expect(
      await page
        .locator('.member-basic-layout')
        .evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length),
    ).toBe(1);
    const name = page.getByRole('textbox', { name: 'Họ và tên *', exact: true });
    await name.focus();
    await expect(name).toBeFocused();
    await page.screenshot({
      path: info.outputPath(`member-edit-zoom200-${width}.png`),
      animations: 'disabled',
    });
  });
}

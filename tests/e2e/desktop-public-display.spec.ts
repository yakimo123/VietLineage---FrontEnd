import { expect, test, type Page } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(({ browserName }, testInfo) =>
  test.skip(browserName !== 'chromium' || testInfo.project.name !== 'chromium', 'Desktop audit'),
);

async function expectNoDocumentOverflow(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true);
}

test('public excerpt connects disclosed parents and spouses to card ports at desktop widths', async ({
  page,
}, testInfo) => {
  await page.goto('/families/nguyen-dinh');
  const tree = page.locator('#pha-he');
  await expect(tree.getByRole('link', { name: /Nguyễn Đình An/ })).toBeVisible();
  await tree.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('public-tree-1440.png') });
  await expect(tree.locator('[data-public-relationship="marriage"]')).toHaveCount(1);
  await expect(tree.locator('[data-public-relationship="parent"]')).toHaveCount(3);
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    const geometry = await tree.locator('.clan-tree-excerpt').evaluate((element) => {
      const box = (selector: string) => element.querySelector(selector)!.getBoundingClientRect();
      const minh = box('[data-public-member="vl-minh"]');
      const hung = box('[data-public-member="vl-hung"]');
      const ha = box('[data-public-member="vl-ha"]');
      const an = box('[data-public-member="vl-an"]');
      const source = box('.clan-tree-parent-source');
      const left = box('.clan-tree-child-port-left');
      const right = box('.clan-tree-child-port-right');
      const descendant = box('.clan-tree-descendant-connector');
      return {
        source: Math.abs(source.x + source.width / 2 - (minh.x + minh.width / 2)),
        firstChild: Math.abs(left.x + left.width / 2 - (hung.x + hung.width / 2)),
        secondChild: Math.abs(right.x + right.width / 2 - (ha.x + ha.width / 2)),
        descendant: Math.abs(descendant.x + descendant.width / 2 - (an.x + an.width / 2)),
        descendantFather: Math.abs(an.x + an.width / 2 - (hung.x + hung.width / 2)),
        joined: Math.abs(source.y - minh.bottom) + Math.abs(left.bottom - hung.top),
      };
    });
    Object.values(geometry).forEach((delta) => expect(delta).toBeLessThan(2));
    await expectNoDocumentOverflow(page);
  }
  await tree.getByRole('link', { name: /Nguyễn Đình An/ }).click();
  await expect(page).toHaveURL(/\/public\/members\/vl-an$/);
  await expect(page.getByRole('link', { name: /Nguyễn Đình Hùng/ })).toBeVisible();
  await expect(page.getByText('Thông tin liên hệ', { exact: true })).toHaveCount(0);
});

test('maximum public identity text stays readable in editor preview and applied desktop layout', async ({
  page,
}, testInfo) => {
  await signInAccount(page);
  await page.goto('/administration/public-page');
  const name = `Dòng họ ${'NguyễnĐình'.repeat(9)}`.slice(0, 100);
  const slogan = 'GìnGiữCộiNguồn'.repeat(12).slice(0, 180);
  const hometown = 'ĐịaDanhGiaTộc'.repeat(12).slice(0, 150);
  await page.getByRole('textbox', { name: 'Tên hiển thị dòng họ', exact: true }).fill(name);
  await page.getByRole('textbox', { name: 'Slogan / Câu đối dòng họ', exact: true }).fill(slogan);
  await page.getByRole('textbox', { name: 'Địa danh gốc / Quê quán', exact: true }).fill(hometown);
  await page.screenshot({ path: testInfo.outputPath('public-editor-long-1440.png') });
  const preview = page.locator('.public-editor-preview');
  expect(await preview.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(
    true,
  );
  await page.getByRole('button', { name: 'Áp dụng xem trước', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận áp dụng', exact: true }).click();
  await page.goto('/families/nguyen-dinh');
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect(page.locator('.clan-hero h1')).toHaveText(name);
    await expectNoDocumentOverflow(page);
    const constrained = page.locator('.clan-identity, .clan-hero-inner, .clan-stat-strip');
    expect(
      await constrained.evaluateAll((elements) =>
        elements.every((element) => element.scrollWidth <= element.clientWidth + 1),
      ),
    ).toBe(true);
  }
  await page.screenshot({ path: testInfo.outputPath('public-long-1920.png') });
});

test('public story dialog cycles its controls and returns focus to its opener', async ({
  page,
}, testInfo) => {
  await page.goto('/families/nguyen-dinh');
  const opener = page.locator('.clan-event-grid').getByRole('button').first();
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Lễ giỗ Tổ Nguyễn Đình', exact: true });
  const close = dialog.getByRole('button', { name: 'Đóng', exact: true });
  const connect = dialog.getByRole('link', { name: 'Kết nối để đăng ký sinh hoạt' });
  await expect(close).toBeFocused();
  await close.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(connect).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath('public-story-dialog-1440.png') });
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(opener).toBeFocused();
});

test('home comparison exposes keyboard focus and reduced motion does not move calls to action', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const comparison = page.getByRole('slider', { name: 'So sánh ảnh minh họa' });
  await comparison.focus();
  await page.keyboard.press('ArrowRight');
  await expect(comparison).toHaveValue('51');
  await expect(page.locator('.home-photo-divider')).toHaveCSS('left', /px/);
  const comparisonOutline = await page.locator('.home-photo-comparison').evaluate((element) => {
    const style = getComputedStyle(element);
    return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2;
  });
  expect(comparisonOutline).toBe(true);
  const action = page.getByRole('link', { name: 'Tạo gia phả đầu tiên', exact: true });
  await action.hover();
  await expect(action).toHaveCSS('transform', 'none');
  await expectNoDocumentOverflow(page);
});

test('credential and provider screens keep local branding, complete imagery and desktop form layout', async ({
  page,
}, testInfo) => {
  for (const width of [1280, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const route of ['/login', '/register', '/login/google', '/register/google']) {
      await page.goto(route);
      await expect(page.locator('main')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expectNoDocumentOverflow(page);
      expect(
        await page
          .locator('img')
          .evaluateAll((images) =>
            images.every(
              (image) =>
                image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0,
            ),
          ),
      ).toBe(true);
      expect(await page.evaluate(() => document.fonts.check('400 16px "Be Vietnam Pro"'))).toBe(
        true,
      );
      if (route === '/register' || route === '/register/google') {
        expect(
          await page.locator('.sr-only').evaluateAll(
            (hints) =>
              hints.length > 0 &&
              hints.every((hint) => {
                const style = getComputedStyle(hint);
                return style.position === 'absolute' && style.clipPath !== 'none';
              }),
          ),
        ).toBe(true);
      }
      if (route.includes('google')) {
        await expect(page).toHaveURL(route === '/login/google' ? /\/login$/ : /\/register$/);
      }
      await expect(page.getByRole('button', { name: 'Google', exact: true })).toBeDisabled();
      await expect(page.locator('.oauth-unavailable')).toBeVisible();
    }
    await page.screenshot({
      path: testInfo.outputPath(`google-register-${width}.png`),
      fullPage: true,
    });
  }
  await page.goto('/register');
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  await expect(page.locator('#register-full-name-error')).toBeVisible();
  await expectNoDocumentOverflow(page);
  await page.screenshot({
    path: testInfo.outputPath('register-validation-1920.png'),
    fullPage: true,
  });
});

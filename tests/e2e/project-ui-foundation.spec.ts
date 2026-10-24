import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(({ browserName }, info) => {
  test.skip(browserName !== 'chromium' || info.project.name !== 'chromium', 'Desktop foundation');
});

test('native support dialog keeps padding clicks inside and dismisses only on the backdrop', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAccount(page);
  const opener = page
    .locator('.desktop-sidebar')
    .getByRole('button', { name: 'Hỗ trợ', exact: true });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Hỗ trợ VietLineage', exact: true });
  const box = (await dialog.boundingBox())!;
  await page.mouse.click(box.x + 8, box.y + 8);
  await expect(dialog).toBeVisible();
  await page.mouse.click(box.x - 12, box.y + 20);
  await expect(dialog).not.toBeVisible();
  await expect(opener).toBeFocused();
});

test('skip navigation stays clipped until keyboard focus, including after scrolling', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAccount(page);
  await page.goto('/settings/privacy');
  const skip = page.getByRole('link', { name: 'Đến nội dung chính', exact: true });
  await page.locator('main').evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(skip).toHaveCSS('clip-path', 'inset(50%)');
  await skip.focus();
  await expect(skip).toHaveCSS('clip-path', 'none');
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();
  await expect(skip).toHaveCSS('clip-path', 'inset(50%)');
});

test('shared buttons keep their hit boxes fixed during pointer feedback and navigate first time', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await signInAccount(page);
  const action = page
    .locator('.desktop-sidebar')
    .getByRole('link', { name: 'Thêm thành viên', exact: true });
  await action.scrollIntoViewIfNeeded();
  const before = (await action.boundingBox())!;
  // Pressed near its edge: the button may look a little smaller (đợt 7), but the area answering
  // the pointer stays its whole resting box, so letting go there still opens the link.
  await page.mouse.move(before.x + 1, before.y + before.height / 2);
  await page.mouse.down();
  await expect(action).toHaveCSS('transform', 'none');
  const answering = await action.evaluate(
    (element, box) =>
      [
        [box.x + box.width / 2, box.y + 0.6],
        [box.x + box.width / 2, box.y + box.height - 0.6],
        [box.x + 0.6, box.y + box.height / 2],
        [box.x + box.width - 0.6, box.y + box.height / 2],
      ]
        // Only points on screen can be checked (the sidebar may end a fraction of a pixel below).
        .map(([x, y]) => [x!, Math.min(y!, innerHeight - 0.6)])
        .map(([x, y]) => element.contains(document.elementFromPoint(x!, y!))),
    before,
  );
  expect(answering).toEqual([true, true, true, true]);
  await page.mouse.up();
  await expect(page).toHaveURL(/\/members\/new$/);
  const input = page.getByLabel('Họ và tên *', { exact: true });
  await input.focus();
  await expect(input).toHaveCSS('outline-style', 'solid');
  await expect(input).toHaveCSS('outline-color', 'rgb(136, 91, 37)');
  await expect(input).toHaveCSS('outline-width', '2px');
  const placeholder = await input.evaluate(
    (element) => getComputedStyle(element, '::placeholder').color,
  );
  expect(placeholder).toBe('rgb(102, 112, 103)');
});

test('relationship transitions preserve result geometry and announce the selected tree member', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await signInAccount(page);
  await page.goto('/relationships');
  const result = page.locator('.relationship-result');
  await expect(result).toHaveCSS('animation-name', 'relationship-result-enter');
  await expect(result).toHaveCSS('transform', 'none');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(result).toHaveCSS('animation-name', 'none');
  await page.goto('/tree');
  await page
    .getByRole('combobox', { name: 'Tìm thành viên trên cây', exact: true })
    .selectOption('linh');
  await expect(page.locator('.genealogy-context-bar').getByRole('status')).toContainText(
    'Nguyễn Đình Linh',
  );
});

test('unknown paths have a branded recovery page, correct title and focus without a session bypass', async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/this-page-does-not-exist');
  await expect(page).toHaveTitle('Không tìm thấy trang · VietLineage');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Chưa tìm thấy trang bạn cần');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page.getByRole('link', { name: 'Bảng điều khiển', exact: true })).toHaveCount(0);
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1080 });
    await page.screenshot({ path: info.outputPath(`not-found-${width}.png`), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  await page.getByRole('link', { name: 'Về trang chủ', exact: true }).click();
  await expect(page).toHaveURL('/');
  await expect(page.locator('.home-hero h1')).toBeVisible();
});

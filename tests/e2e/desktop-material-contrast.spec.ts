import { expect, test, type Locator } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
test.skip(({ isMobile }) => isMobile, 'Desktop material text contrast regression.');

async function contrast(element: Locator) {
  return element.evaluate((node) => {
    const luminance = (color: string) => {
      const [red, green, blue] = color
        .match(/[\d.]+/g)!
        .slice(0, 3)
        .map((value) => Number(value) / 255)
        .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
      return red * 0.2126 + green * 0.7152 + blue * 0.0722;
    };
    const style = getComputedStyle(node);
    const foreground = luminance(style.color);
    const background = luminance(style.backgroundColor);
    return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
  });
}

test.beforeEach(async ({ page }) => {
  await signInAccount(page);
});

test('event category gold retains its fill with readable small text', async ({ page }) => {
  await page.goto('/events/gio-to-2026');
  const category = page.locator('.event-detail-hero .event-category-gold');
  await expect(category).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('event-category-gold-1440.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await expect(category).toHaveCSS('background-color', 'rgb(247, 238, 220)');
  expect(await contrast(category)).toBeGreaterThanOrEqual(4.5);
});

test('event photo captions remain readable without changing the gold tile fill', async ({
  page,
}) => {
  await page.goto('/events/gio-to-2026');
  const caption = page.locator('.event-material-caption').first();
  await expect(caption).toBeVisible();
  await page.locator('.event-materials-section').screenshot({
    path: test.info().outputPath('event-photo-caption-1440.png'),
    animations: 'disabled',
  });
  await expect(caption).toHaveCSS('background-color', 'rgb(233, 219, 197)');
  expect(await contrast(caption)).toBeGreaterThanOrEqual(4.5);
});

test('heritage PDF labels and viewer filename meet text contrast with the same cream background', async ({
  page,
}) => {
  await page.goto('/heritage');
  await expect(page.getByRole('button', { name: 'Tải tư liệu lên', exact: true })).toBeEnabled();
  await page.getByLabel('Chọn ảnh hoặc tài liệu từ thiết bị', { exact: true }).setInputFiles({
    name: 'Tư liệu kiểm tra.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF'),
  });
  const preview = page.getByRole('article').filter({ hasText: 'Tư liệu kiểm tra' });
  await expect(preview).toBeVisible();
  await preview.getByRole('button', { name: 'Xem chi tiết', exact: true }).click();
  const document = page.getByRole('dialog', { name: 'Xem tài liệu Tư liệu kiểm tra', exact: true });
  const paper = document.locator('.heritage-document-preview');
  await expect(document).toBeVisible();
  await document.screenshot({
    path: test.info().outputPath('heritage-pdf-viewer-1440.png'),
    animations: 'disabled',
  });
  await expect(paper).toHaveCSS('background-color', 'rgb(238, 232, 219)');
  expect(await contrast(paper)).toBeGreaterThanOrEqual(4.5);
  await expect(paper.locator('strong')).toHaveCSS(
    'color',
    await paper.evaluate((node) => getComputedStyle(node).color),
  );
});

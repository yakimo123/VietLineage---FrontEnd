import { expect, test, type Locator } from '@playwright/test';
import { answer, go, recording, serve, signIn } from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Needs API mode and recorded responses.',
);
test.use({ hasTouch: true, reducedMotion: 'reduce' });

const noSideScroll = async (area: Locator) => {
  await expect
    .poll(() => area.evaluate((node) => node.scrollWidth <= node.clientWidth + 1))
    .toBe(true);
};

test('tree search selects a person by touch and leaves the drawing ready to use', async ({
  page,
}, info) => {
  const rec = recording('owner');
  const traffic = await serve(page, rec);
  await page.setViewportSize({ width: 1280, height: 720 });
  await signIn(page, rec);
  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, '/tree');
  const search = page.getByRole('combobox', { name: 'Tìm thành viên trên cây' });
  await search.tap();
  await search.fill('le dinh hoa');
  await page.getByRole('option').filter({ hasText: 'Lê Đình Hòa' }).tap();
  await expect(search).not.toBeFocused();
  await expect(search).toHaveValue('Lê Đình Hòa');
  await expect(page.getByRole('listbox', { name: 'Tìm thành viên trên cây' })).toBeHidden();
  const tree = page.getByRole('region', { name: 'Sơ đồ gia phả' });
  const selected = tree.locator('.api-tree-person').filter({ hasText: 'Lê Đình Hòa' });
  await expect(selected).toBeInViewport({ ratio: 0.5 });
  const zoom = page.getByRole('button', { name: 'Thu nhỏ cây' });
  expect((await zoom.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await zoom.tap();
  await expect(page.locator('.genealogy-zoom')).toContainText('90%');
  await page.getByRole('button', { name: 'Vừa màn hình', exact: true }).tap();
  await expect(tree).toBeInViewport();
  await expect(page.getByText('Vuốt trong khung sơ đồ để xem tiếp', { exact: true })).toBeVisible();
  await noSideScroll(page.locator('html'));
  await page.screenshot({ path: info.outputPath('tree-390.png') });
  await page.setViewportSize({ width: 320, height: 720 });
  const tools = page.getByRole('button', { name: 'Công cụ', exact: true });
  await tools.tap();
  await expect(page.getByRole('button', { name: 'Sắp xếp bố cục', exact: true })).toBeVisible();
  await noSideScroll(page.locator('html'));
  await tools.tap();
  await page.setViewportSize({ width: 430, height: 932 });
  await noSideScroll(page.locator('html'));
  expect(traffic.writes).toEqual([]);
});

test('search results open as cards on a phone and the profile returns to the same search', async ({
  page,
}, info) => {
  const rec = recording('owner');
  const path = '/family-trees/3/members/search';
  const searchPage = (
    rec.reads[path + '?page=0&size=20']!.body as {
      data: { content: { id: number }[] };
    }
  ).data;
  const traffic = await serve(page, rec, {
    [`GET ${path}?page=0&size=20&q=H%C3%B2a`]: answer(200, {
      ...searchPage,
      content: searchPage.content.filter(({ id }) => id === 9),
      totalElements: 1,
      scopedTotalElements: 1,
    }),
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await signIn(page, rec);
  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, '/members');
  const search = page.getByRole('searchbox', { name: 'Tìm thành viên' });
  await search.fill('Hòa');
  const result = page.locator('.member-card').filter({ hasText: 'Lê Đình Hòa' });
  await expect(page.locator('.member-card')).toHaveCount(1);
  await noSideScroll(page.locator('html'));
  await page.screenshot({ path: info.outputPath('search-390.png') });
  await result.tap();
  await expect(page.getByRole('heading', { name: 'Lê Đình Hòa', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Dòng thời gian' }).tap();
  await page.getByRole('link', { name: 'Quay lại danh sách thành viên', exact: true }).tap();
  await expect(search).toHaveValue('Hòa');
  await expect(result).toBeVisible();
  await page.getByRole('button', { name: 'Hiển thị dạng danh sách' }).tap();
  await expect(page).toHaveURL(/view=list/);
  await expect(page.getByRole('table', { name: 'Danh sách thành viên gia phả' })).toBeVisible();
  await page.setViewportSize({ width: 430, height: 932 });
  await noSideScroll(page.locator('html'));
  expect(traffic.writes).toEqual([]);
});

test('profile actions and their menus stay within a 320px phone', async ({ page }, info) => {
  const rec = recording('owner');
  const traffic = await serve(page, rec);
  await page.setViewportSize({ width: 1280, height: 720 });
  await signIn(page, rec);
  await page.setViewportSize({ width: 320, height: 720 });
  await go(page, '/members/9');
  await expect(page.getByRole('heading', { name: 'Lê Đình Hòa', exact: true })).toBeVisible();
  const tree = page.getByRole('link', { name: 'Xem trên cây', exact: true });
  const share = page.getByRole('button', { name: 'Chia sẻ', exact: true });
  expect((await tree.boundingBox())?.x).toBeCloseTo((await share.boundingBox())!.x);
  expect((await share.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await share.tap();
  const qr = page.getByRole('button', { name: 'Mã QR', exact: true });
  await expect(qr).toBeVisible();
  const box = await qr.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  await noSideScroll(page.locator('html'));
  await share.tap();
  const tabs = page.getByRole('tablist', { name: 'Nội dung hồ sơ' });
  await noSideScroll(tabs);
  await tabs.getByRole('tab', { name: 'Thư viện ảnh' }).tap();
  await expect(page.getByRole('tabpanel', { name: 'Thư viện ảnh' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('profile-320.png') });
  await page.setViewportSize({ width: 430, height: 932 });
  await noSideScroll(page.locator('html'));
  expect(traffic.writes).toEqual([]);
});

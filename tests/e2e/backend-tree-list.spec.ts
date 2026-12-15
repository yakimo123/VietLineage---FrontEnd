import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  answer,
  envelope,
  expectPlainWords,
  go,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
  type Handler,
} from '../support/stitch-replay';
import { openTreeTool } from '../support/tree-tools';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'API-mode tree list contracts with recorded reads; not live backend evidence.',
);
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Điều hướng chính' });

async function start(page: Page, role: 'owner' | 'member', extra: Record<string, Handler> = {}) {
  const rec = recording(role);
  const errors = watchConsole(page);
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    ...extra,
  });
  await signIn(page, rec);
  return { rec, errors, traffic };
}

test('the framed print filters profiles and downloads the same view as a PNG', async ({
  page,
}, testInfo) => {
  const { errors, traffic } = await start(page, 'owner');
  await sidebar(page).getByRole('link', { name: 'Cây gia phả', exact: true }).click();
  await page.getByRole('button', { name: 'Mở cây Gia phả họ Lê Đình — chi trưởng' }).click();
  await openTreeTool(page, 'Xuất sơ đồ');
  const dialog = page.getByRole('dialog', { name: 'Xuất sơ đồ gia phả' });
  const preview = dialog.getByRole('img', { name: 'Bản xem trước sơ đồ gia phả sẽ xuất' });
  const previewSvg = () =>
    preview.evaluate((image: HTMLImageElement) =>
      fetch(image.src).then((response) => response.text()),
    );
  await dialog.getByLabel('Kiểu bản xuất').selectOption('framed');
  await expect.poll(previewSvg).toContain('Phạm Thị Hiền');
  await page.screenshot({ path: testInfo.outputPath('framed-print-full.png') });
  await dialog.getByLabel('Số đời trong phạm vi').selectOption('1');
  await dialog.getByLabel('Ẩn vợ/chồng ngoài nhánh').check();
  await dialog.getByLabel('Ẩn năm sinh/mất').check();
  await dialog.getByLabel('Ẩn hình đại diện').check();
  await dialog.getByLabel('Câu đối trái').fill('Nhớ nguồn');
  await dialog.getByLabel('Màu nền').selectOption('#f8f3e5');
  const downloadButton = dialog.getByRole('button', { name: 'Tải ảnh PNG' });
  await expect(downloadButton).toBeEnabled();
  const svg = await previewSvg();
  expect(svg).toContain('Nhớ nguồn');
  expect(svg).toContain('#f8f3e5');
  expect(svg).toContain('Lê Đình Thuận');
  expect(svg).not.toContain('Phạm Thị Hiền');
  expect(svg).not.toContain('Lê Đình Hòa');
  expect(svg).not.toMatch(/>1918[\s–<]/);
  expect(svg).not.toContain('#e5ebde');
  const expectedPng = await preview.evaluate(async (image: HTMLImageElement) => {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext('2d')!.drawImage(image, 0, 0);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  await page.screenshot({ path: testInfo.outputPath('framed-print.png') });
  const downloading = page.waitForEvent('download');
  await downloadButton.click();
  const download = await downloading;
  const pngPath = testInfo.outputPath('phả-đồ.png');
  await download.saveAs(pngPath);
  const png = await readFile(pngPath);
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(png.equals(Buffer.from(expectedPng, 'base64'))).toBe(true);
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(errors).toEqual([]);
});

test('the sidebar opens the list of the clan’s trees and a tree opens from its card', async ({
  page,
}, testInfo) => {
  const { errors, traffic } = await start(page, 'owner');
  await sidebar(page).getByRole('link', { name: 'Cây gia phả', exact: true }).click();
  await expect(page).toHaveURL(/\/trees$/);
  await expect(page.getByRole('heading', { name: 'Danh sách cây gia phả' })).toBeVisible();
  const card = page.locator('.api-tree-card');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Gia phả họ Lê Đình — chi trưởng');
  await expect(card).toContainText('Đang xem');
  await expect(card).toContainText('15 hồ sơ');
  await expect(page.getByRole('button', { name: 'Tạo cây gia phả' })).toBeVisible();
  // One bold button on the screen (V2): the owner's “Tạo cây gia phả”; opening a tree is secondary.
  await expect(page.locator('main .button-primary')).toHaveCount(1);
  await expect(card.getByRole('button', { name: /Chi gia phả/ })).toHaveCount(0);
  await expect(card).not.toContainText('gọi Cháu');
  await page.screenshot({ path: testInfo.outputPath('tree-list.png') });
  await expectPlainWords(page, 'tree list');
  await page.getByRole('button', { name: 'Mở cây Gia phả họ Lê Đình — chi trưởng' }).click();
  await expect(page).toHaveURL('/tree?clanId=3&treeId=3');
  await expect(page.locator('.api-tree-person')).toHaveCount(15);
  // On one tree the sidebar item stays lit and the breadcrumb leads back to the list.
  const active = sidebar(page).locator('.nav-item.active');
  await expect(active).toHaveText('Cây gia phả');
  await expect(active).toHaveAttribute('aria-current', 'page');
  await expect(
    page.locator('.page-breadcrumb').getByRole('link', { name: 'Danh sách cây gia phả' }),
  ).toHaveAttribute('href', '/trees');
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(errors).toEqual([]);
});

test('the owner starts another tree and lands on it, empty and ready for profiles', async ({
  page,
}) => {
  const rec = recording('owner');
  const trees = rec.reads['/family-trees?clanId=3&page=0&size=50']!.body as {
    data: { content: Record<string, unknown>[]; totalElements: number };
  };
  const first = trees.data.content[0]!;
  const second = {
    ...first,
    id: 4,
    version: 0,
    name: 'Gia phả chi thứ',
    description: 'Nhánh con cháu cụ Lê Đình Phúc.',
  };
  let created = false;
  const { errors, traffic } = await start(page, 'owner', {
    'GET /family-trees?clanId=3&page=0&size=50': (route) =>
      route.fulfill({
        json: envelope(200, {
          ...trees.data,
          content: [first],
          totalElements: created ? 2 : 1,
          totalPages: created ? 2 : 1,
          last: !created,
        }),
      }),
    'GET /family-trees?clanId=3&page=1&size=50': answer(200, {
      ...trees.data,
      content: [second],
      pageNumber: 1,
      totalElements: 2,
      totalPages: 2,
      last: true,
    }),
    'POST /family-trees': (route) => {
      created = true;
      return route.fulfill({ status: 201, json: envelope(201, second) });
    },
    'GET /family-trees/4/graph': answer(200, {
      treeId: 4,
      version: 0,
      focusMemberId: null,
      direction: 'FAMILY',
      depth: 20,
      nodes: [],
      edges: [],
      limitReached: false,
      hasMore: false,
      completeness: 'SCOPE_COMPLETE',
    }),
    'GET /family-trees/4/members/search': answer(200, paged([], 1)),
  });
  await sidebar(page).getByRole('link', { name: 'Cây gia phả', exact: true }).click();
  await page.getByRole('button', { name: 'Tạo cây gia phả' }).click();
  const dialog = page.getByRole('dialog', { name: 'Tạo cây gia phả' });
  await dialog.getByLabel('Tên cây gia phả').fill('Gia phả chi thứ');
  await dialog.getByLabel('Mô tả ngắn (không bắt buộc)').fill('Nhánh con cháu cụ Lê Đình Phúc.');
  await dialog.getByRole('button', { name: 'Tạo cây gia phả' }).click();
  await expect(page).toHaveURL('/tree?clanId=3&treeId=4');
  await expect(page.getByRole('heading', { name: 'Chưa có thành viên' })).toBeVisible();
  await page.getByLabel('Chọn cây gia phả').selectOption('3');
  await expect(page).toHaveURL('/tree?clanId=3&treeId=3');
  await expect(page.locator('.api-tree-person')).toHaveCount(15);
  await page.goBack();
  await expect(page.getByLabel('Chọn cây gia phả')).toHaveValue('4');
  await expect(page.getByRole('heading', { name: 'Chưa có thành viên' })).toBeVisible();
  await go(page, '/tree?clanId=3&treeId=999999');
  await expect(page.getByRole('heading', { name: 'Không mở được cây gia phả này' })).toBeVisible();
  await expect(page.locator('.api-tree-person')).toHaveCount(0);
  const write = traffic.writes.find((call) => call.path === '/family-trees')!;
  expect(write.body).toEqual({
    clanId: 3,
    name: 'Gia phả chi thứ',
    description: 'Nhánh con cháu cụ Lê Đình Phúc.',
  });
  await sidebar(page).getByRole('link', { name: 'Cây gia phả', exact: true }).click();
  await expect(page.locator('.api-tree-card')).toHaveCount(2);
  await expect(page.locator('.api-tree-card.is-current')).toContainText('Gia phả chi thứ');
  expect(errors).toEqual([]);
});

test('members see the list and open a tree, without the tools to start one', async ({ page }) => {
  const { errors, traffic } = await start(page, 'member');
  await sidebar(page).getByRole('link', { name: 'Cây gia phả', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Danh sách cây gia phả' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tạo cây gia phả' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Thao tác khác cho cây / })).toHaveCount(0);
  await page.getByRole('button', { name: /^Mở cây / }).click();
  await expect(page.locator('.api-tree-person').first()).toBeVisible();
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('the owner confirms an empty tree by name and the list refreshes after deletion', async ({
  page,
}) => {
  const rec = recording('owner');
  const treePage = rec.reads['/family-trees?clanId=3&page=0&size=50']!.body as {
    data: { content: Record<string, unknown>[]; totalElements: number };
  };
  const original = treePage.data.content[0]!;
  const emptyTree = { ...original, id: 4, name: 'Gia phả chi thứ' };
  let deleted = false;
  const { errors, traffic } = await start(page, 'owner', {
    'GET /family-trees?clanId=3&page=0&size=50': (route) =>
      route.fulfill({
        json: envelope(200, {
          ...treePage.data,
          content: deleted ? [original] : [original, emptyTree],
          totalElements: deleted ? 1 : 2,
        }),
      }),
    'GET /family-trees/4/members/search': answer(200, paged([], 1)),
    'DELETE /family-trees/4': (route) => {
      deleted = true;
      return route.fulfill({ status: 204 });
    },
  });
  await sidebar(page).getByRole('link', { name: 'Cây gia phả', exact: true }).click();
  await expect(page.locator('.api-tree-card')).toHaveCount(2);
  await page.getByRole('button', { name: 'Thao tác khác cho cây Gia phả chi thứ' }).click();
  await page.getByRole('button', { name: 'Xóa cây Gia phả chi thứ' }).click();
  const dialog = page.getByRole('dialog', { name: 'Xóa cây Gia phả chi thứ?' });
  const confirm = dialog.getByRole('button', { name: 'Xóa cây gia phả' });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox').fill('Sai tên');
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox').fill('Gia phả chi thứ');
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.api-tree-card')).toHaveCount(1);
  await expect(page.locator('.api-tree-card')).toContainText('Gia phả họ Lê Đình');
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'DELETE /family-trees/4',
  ]);
  expect(traffic.misses).toEqual([]);
  expect(errors).toEqual([]);
});

test('a tree with linked data stays listed when deletion is refused', async ({ page }) => {
  const { errors, traffic } = await start(page, 'owner', {
    'DELETE /family-trees/3': answer(409, null, 'TREE_IN_USE'),
  });
  await sidebar(page).getByRole('link', { name: 'Cây gia phả', exact: true }).click();
  await page
    .getByRole('button', { name: 'Thao tác khác cho cây Gia phả họ Lê Đình — chi trưởng' })
    .click();
  await page.getByRole('button', { name: 'Xóa cây Gia phả họ Lê Đình — chi trưởng' }).click();
  const dialog = page.getByRole('dialog', {
    name: 'Xóa cây Gia phả họ Lê Đình — chi trưởng?',
  });
  await dialog.getByRole('textbox').fill('Gia phả họ Lê Đình — chi trưởng');
  await dialog.getByRole('button', { name: 'Xóa cây gia phả' }).click();
  await expect(dialog).toContainText('Cây gia phả còn dữ liệu liên quan nên chưa thể xóa');
  await expect(page.locator('.api-tree-card')).toHaveCount(1);
  expect(traffic.writes).toHaveLength(1);
  expect(errors).toEqual([]);
});

const usageRead = (path: string) => /^\/clans\/\d+\/subscription\/usage$/.test(path);
const freeTier = {
  clanId: 3,
  planCode: 'FREE',
  startsAt: null,
  endsAt: null,
  maxTrees: 100,
  maxMembers: 100000,
};

test('the plan quota remains available under tree management with the server’s own counts', async ({
  page,
}) => {
  // The replay answers the recorded clan on the free tier: 1 tree, 15 profiles.
  const { errors, traffic } = await start(page, 'owner');
  await go(page, '/trees');
  const trees = page.getByRole('link', { name: 'Hạn mức gói: 1 / 100 cây', exact: true });
  await expect(trees).toBeVisible();
  await expect(trees).toHaveAttribute('href', '/subscription');
  const reads = () => traffic.calls.filter((call) => usageRead(call.path)).length;
  const first = reads();
  await go(page, '/members');
  await expect(
    page.getByRole('link', { name: 'Hạn mức gói: 15 / 100.000 hồ sơ', exact: true }),
  ).toBeVisible();
  await go(page, '/tree');
  await page
    .locator('.genealogy-page-heading')
    .getByRole('button', { name: 'Quản lý', exact: true })
    .click();
  await expect(
    page
      .locator('.genealogy-page-heading')
      .getByRole('link', { name: 'Hạn mức gói: 15 / 100.000 hồ sơ', exact: true }),
  ).toBeVisible();
  // The first read serves the other screens while it is fresh.
  expect(reads()).toBe(first);
  expect(traffic.misses).toEqual([]);
  expect(errors).toEqual([]);
});

test('a full plan says so beside the button', async ({ page }) => {
  const { errors } = await start(page, 'owner', {
    'GET /clans/3/subscription/usage': answer(200, {
      subscription: { ...freeTier, maxTrees: 1 },
      treeCount: 1,
      memberCount: 15,
      treesExceeded: false,
      membersExceeded: false,
    }),
  });
  await go(page, '/trees');
  const full = page.getByRole('link', { name: 'Hạn mức gói: 1 / 1 cây · đã đủ', exact: true });
  await expect(full).toBeVisible();
  await expect(full).toHaveClass(/is-full/);
  expect(errors).toEqual([]);
});

for (const [what, reply] of [
  ['a failed', answer(500, null, 'INTERNAL_ERROR')],
  ['a refused', answer(403, null, 'ACCESS_DENIED')],
] as const)
  test(`${what} usage read shows no number at all`, async ({ page }) => {
    const { errors } = await start(page, 'owner', { 'GET /clans/3/subscription/usage': reply });
    await go(page, '/trees');
    await expect(page.getByRole('button', { name: 'Tạo cây gia phả' })).toBeVisible();
    await expect(page.locator('.plan-limit')).toHaveCount(0);
    await go(page, '/members');
    await expect(page.getByRole('link', { name: 'Thêm thành viên' })).toBeVisible();
    await expect(page.locator('.plan-limit')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

test('members are never asked for the quota and see none', async ({ page }) => {
  const { errors, traffic } = await start(page, 'member');
  await go(page, '/trees');
  await go(page, '/members');
  await expect(page.locator('.plan-limit')).toHaveCount(0);
  expect(traffic.calls.some((call) => usageRead(call.path))).toBe(false);
  expect(errors).toEqual([]);
});

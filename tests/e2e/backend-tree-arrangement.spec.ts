import { emptyPresentation } from '../support/tree-presentation';
import { expect, test, type Page } from '@playwright/test';
import {
  answer,
  envelope,
  go,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
} from '../support/stitch-replay';
import { openTreeTool } from '../support/tree-tools';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Fictional intercepted API contracts only.',
);
test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
const people = [
  { id: 9, fullName: 'Nguyễn Văn Khải', gender: 'MALE', birthYear: 1940 },
  { id: 10, fullName: 'Lê Thị Lan', gender: 'FEMALE', birthYear: 1945 },
  { id: 11, fullName: 'Nguyễn Minh Quân', gender: 'MALE', birthYear: 1970 },
  { id: 12, fullName: 'Nguyễn Gia Bảo', gender: 'MALE', birthYear: 1972 },
].map((person) => ({ ...person, archived: false, lifeStatus: 'ALIVE' }));
const relation = (id: number, from: number, to: number, type: string, more = {}) => ({
  id,
  version: 0,
  fromMemberId: from,
  toMemberId: to,
  type,
  ...more,
});
const graph = {
  treeId: 3,
  version: 2,
  direction: 'FAMILY',
  depth: 20,
  completeness: 'SCOPE_COMPLETE',
  limitReached: false,
  hasMore: false,
  nodes: people,
  edges: [
    relation(1, 9, 10, 'SPOUSE', { partnershipState: 'ACTIVE' }),
    ...[11, 12].flatMap((id) => [
      relation(id * 2, 9, id, 'PARENT_CHILD', { kind: 'BIOLOGICAL', role: 'FATHER' }),
      relation(id * 2 + 1, 10, id, 'PARENT_CHILD', { kind: 'BIOLOGICAL', role: 'MOTHER' }),
    ]),
  ],
};
async function open(
  page: Page,
  options: { partial?: boolean; conflict?: boolean; denied?: () => boolean } = {},
) {
  const rec = recording('owner'),
    errors = watchConsole(page);
  const profile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  const views = new Map<string, { version: number; value: unknown }>();
  const traffic = await serve(page, rec, {
    'GET /family-trees/3/presentation': (route, call) => {
      const view = call.query.get('view')!;
      const saved = views.get(view) ?? emptyPresentation(3, view);
      return route.fulfill({ json: envelope(200, { treeId: 3, ...saved }) });
    },
    'PUT /family-trees/3/presentation': (route, call) => {
      const view = call.query.get('view')!;
      const body = call.body as { expectedVersion: number; value: unknown };
      const version = views.get(view)?.version ?? 0;
      if (options.conflict || body.expectedVersion !== version)
        return route.fulfill({ status: 409, json: envelope(409, null, 'VERSION_CONFLICT') });
      const saved = { version: version + 1, value: body.value };
      views.set(view, saved);
      return route.fulfill({ json: envelope(200, { treeId: 3, ...saved }) });
    },
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /family-trees/3/sibling-orders': answer(200, paged([], 100)),
    'GET /family-trees/3/graph': (route) =>
      options.denied?.()
        ? route.fulfill({ status: 403, json: envelope(403, null, 'FORBIDDEN') })
        : route.fulfill({
            json: envelope(200, {
              ...graph,
              ...(options.partial
                ? { completeness: 'LIMIT_REACHED', limitReached: true, hasMore: true }
                : {}),
            }),
          }),
    ...Object.fromEntries(
      people.map((person) => [
        `GET /family-members/${person.id}`,
        answer(200, { ...profile, ...person, version: 0, familyTreeId: 3 }),
      ]),
    ),
  });
  await signIn(page, rec);
  await go(page, '/tree');
  await expect(page.locator('.api-tree-person')).toHaveCount(4);
  await page.evaluate(() => document.fonts.ready);
  return { traffic, errors, rec, views };
}
const position = (page: Page, id = 12) =>
  page.locator(`#api-tree-member-${id}`).evaluate((element) => ({
    x: parseFloat((element as HTMLElement).style.left),
    y: parseFloat((element as HTMLElement).style.top),
    width: element.getBoundingClientRect().width,
  }));

test('keyboard arrangement reroutes the existing family and supports undo redo reset without writes', async ({
  page,
}) => {
  const { traffic, errors } = await open(page);
  const before = await position(page),
    oldPaths = await page
      .locator('.tree-lineage path')
      .evaluateAll((paths) => paths.map((path) => path.getAttribute('d')));
  await openTreeTool(page, 'Sắp xếp bố cục');
  const grip = page.getByRole('button', { name: 'Di chuyển Nguyễn Gia Bảo', exact: true });
  await grip.focus();
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(async () => (await position(page)).y).toBeGreaterThan(before.y);
  expect(
    await page
      .locator('.tree-lineage path')
      .evaluateAll((paths) => paths.map((path) => path.getAttribute('d'))),
  ).not.toEqual(oldPaths);
  await expect(page.locator('.tree-lineage')).toHaveAttribute('data-tree-parents', '9,10');
  await page.getByRole('button', { name: 'Hoàn tác vị trí', exact: true }).click();
  expect(await position(page)).toEqual(before);
  await page.getByRole('button', { name: 'Làm lại vị trí', exact: true }).click();
  expect((await position(page)).y).toBeGreaterThan(before.y);
  await page.getByRole('button', { name: 'Tự sắp xếp', exact: true }).click();
  expect(await position(page)).toEqual(before);
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('arrangement and appearance survive reload and returning to the same account', async ({
  page,
}) => {
  const { traffic, errors, rec } = await open(page);
  const before = await position(page);
  await openTreeTool(page, 'Sắp xếp bố cục');
  await page.getByRole('button', { name: 'Di chuyển Nguyễn Gia Bảo', exact: true }).focus();
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(async () => (await position(page)).y).toBeGreaterThan(before.y);
  const moved = await position(page);
  // While arranging, its own bar ends it; focus returns to “Công cụ”, where it began.
  await page.getByRole('button', { name: 'Công cụ', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sắp xếp bố cục', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Xong sắp xếp', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Xong sắp xếp', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Công cụ', exact: true })).toBeFocused();
  await openTreeTool(page, 'Giao diện cây');
  await page.getByLabel('Màu nền cây').fill('#203a2c');
  await page.getByRole('button', { name: 'Lưu giao diện', exact: true }).click();
  // Cards may still be fading in after a screen change; compare once they are drawn.
  const settled = async () => {
    await expect.poll(async () => (await position(page)).width).toBeGreaterThan(0);
    return position(page);
  };
  const background = () =>
    page
      .locator('.genealogy-scroll')
      .evaluate((element) => getComputedStyle(element).backgroundColor);
  await expect.poll(background).toBe('rgb(32, 58, 44)');

  // Another screen and back, in the same tab: the shared drawing is still there.
  await go(page, '/members/12');
  await expect(page.locator('main h1').first()).toBeVisible();
  await go(page, '/tree');
  await expect(page.locator('.api-tree-person')).toHaveCount(4);
  expect(await settled()).toEqual(moved);
  await expect.poll(background).toBe('rgb(32, 58, 44)');
  await openTreeTool(page, 'Sắp xếp bố cục');
  await expect(page.getByRole('button', { name: 'Tự sắp xếp', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Xong sắp xếp', exact: true }).click();

  // The same account keeps its shared saved drawing after signing in again.
  await page.locator('aside.desktop-sidebar').getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(page).not.toHaveURL(/\/tree/);
  await go(page, '/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(rec.meta.user.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('StitchContract2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const clan = page
    .locator('dialog[open], .clan-scope')
    .getByRole('button', { name: new RegExp(rec.meta.clan) })
    .first();
  if (await clan.isVisible().catch(() => false)) await clan.click();
  await go(page, '/tree');
  await expect(page.locator('.api-tree-person')).toHaveCount(4);
  expect(await settled()).toEqual(moved);
  await expect.poll(background).toBe('rgb(32, 58, 44)');
  await page.reload();
  await signIn(page, rec);
  await go(page, '/tree');
  await expect(page.locator('.api-tree-person')).toHaveCount(4);
  expect(await settled()).toEqual(moved);
  expect(traffic.writes.map((call) => [call.method, call.path])).toEqual(
    Array(2).fill(['PUT', '/family-trees/3/presentation']),
  );
  expect(errors).toEqual([]);
});

test('pointer drag uses zoom-correct coordinates then connects the dropped card', async ({
  page,
}) => {
  const { traffic, errors } = await open(page);
  for (let i = 0; i < 5; i++)
    await page.getByRole('button', { name: 'Thu nhỏ cây', exact: true }).click();
  await openTreeTool(page, 'Sắp xếp bố cục');
  const before = await position(page),
    grip = page.getByRole('button', { name: 'Di chuyển Nguyễn Gia Bảo', exact: true });
  await grip.scrollIntoViewIfNeeded();
  const box = (await grip.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 24, box.y + box.height / 2 + 24, { steps: 5 });
  await expect(page.locator('.api-tree-drag-ghost')).toBeVisible();
  expect((await position(page)).y).toBe(before.y);
  await page.mouse.up();
  await expect(page.locator('.api-tree-drag-ghost')).toHaveCount(0);
  const after = await position(page);
  expect(after.x - before.x).toBeGreaterThanOrEqual(44);
  expect(after.x - before.x).toBeLessThanOrEqual(52);
  expect(after.y - before.y).toBeGreaterThanOrEqual(44);
  expect(after.y - before.y).toBeLessThanOrEqual(52);
  await expect(page.getByRole('menu')).toHaveCount(0);
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('appearance grows cards and changes only the tree font while preserving the website theme', async ({
  page,
}) => {
  const { traffic, errors } = await open(page);
  const before = await position(page),
    shellBackground = await page
      .locator('aside.desktop-sidebar')
      .evaluate((node) => getComputedStyle(node).backgroundColor);
  await openTreeTool(page, 'Giao diện cây');
  const dialog = page.getByRole('dialog', { name: 'Giao diện cây', exact: true });
  await dialog.getByLabel('Cỡ chữ', { exact: true }).selectOption('18');
  await dialog.getByLabel('Phông chữ', { exact: true }).selectOption('noto-serif');
  await dialog.getByRole('button', { name: 'Lưu giao diện', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect((await position(page)).width / before.width).toBeCloseTo(18 / 14, 2);
  expect(
    await page.locator('#api-tree-member-12').evaluate((node) => getComputedStyle(node).fontFamily),
  ).toContain('Noto Serif');
  expect(
    await page
      .locator('aside.desktop-sidebar')
      .evaluate((node) => getComputedStyle(node).backgroundColor),
  ).toBe(shellBackground);
  await openTreeTool(page, 'Giao diện cây');
  await dialog.getByRole('button', { name: 'Khôi phục mặc định', exact: true }).click();
  await dialog.getByRole('button', { name: 'Lưu giao diện', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await position(page)).toEqual(before);
  expect(traffic.writes.map((call) => [call.method, call.path])).toEqual(
    Array(2).fill(['PUT', '/family-trees/3/presentation']),
  );
  expect(errors).toEqual([]);
});

test('PNG download from the real tree UI has a preview and rechecks access', async ({
  page,
}, testInfo) => {
  const { traffic, errors } = await open(page, { partial: true });
  await openTreeTool(page, 'Xuất sơ đồ');
  const dialog = page.getByRole('dialog', { name: 'Xuất sơ đồ gia phả', exact: true });
  await expect(dialog.getByText('Cây chưa tải đủ dữ liệu.', { exact: false })).toBeVisible();
  await expect(
    dialog.getByRole('img', { name: 'Bản xem trước sơ đồ gia phả sẽ xuất' }),
  ).toBeVisible();
  const count = traffic.calls.filter((call) => call.path === '/family-trees/3/graph').length;
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Tải ảnh PNG', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.png$/);
  await download.saveAs(testInfo.outputPath('tree-from-ui.png'));
  expect(
    traffic.calls.filter((call) => call.path === '/family-trees/3/graph').length,
  ).toBeGreaterThanOrEqual(count + 2);
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('PDF downloads from the tree dialog with Vietnamese font and local background', async ({
  page,
}, testInfo) => {
  const { traffic, errors } = await open(page);
  await openTreeTool(page, 'Giao diện cây');
  const appearance = page.getByRole('dialog', { name: 'Giao diện cây', exact: true });
  await appearance.getByLabel('Phông chữ', { exact: true }).selectOption('noto-serif');
  await appearance.getByLabel('Ảnh nền cây', { exact: true }).setInputFiles({
    name: 'nen-thu.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
      'base64',
    ),
  });
  await expect(appearance.getByRole('button', { name: 'Bỏ ảnh nền' })).toBeVisible();
  await appearance.getByRole('button', { name: 'Lưu giao diện', exact: true }).click();
  await expect(appearance).toHaveCount(0);
  await openTreeTool(page, 'Xuất sơ đồ');
  const dialog = page.getByRole('dialog', { name: 'Xuất sơ đồ gia phả', exact: true });
  await dialog.getByRole('radio', { name: 'Tài liệu PDF', exact: true }).check();
  await expect(dialog.getByRole('img')).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Tải PDF', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.pdf$/);
  await download.saveAs(testInfo.outputPath('tree-from-ui.pdf'));
  expect(traffic.writes.map((call) => [call.method, call.path])).toEqual(
    Array(1).fill(['PUT', '/family-trees/3/presentation']),
  );
  expect(errors).toEqual([]);
});

test('loss of graph access during export removes the drawing and never downloads', async ({
  page,
}) => {
  let denied = false;
  const downloads: string[] = [];
  await open(page, { denied: () => denied });
  await openTreeTool(page, 'Xuất sơ đồ');
  const dialog = page.getByRole('dialog', { name: 'Xuất sơ đồ gia phả', exact: true });
  await expect(dialog.getByRole('img')).toBeVisible();
  page.on('download', (download) => downloads.push(download.suggestedFilename()));
  denied = true;
  await dialog.getByRole('button', { name: 'Tải ảnh PNG', exact: true }).click();
  await expect(page.locator('.api-tree-canvas')).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
  expect(downloads).toEqual([]);
});

test('changing scope while holding a drag cancels its ghost and old position', async ({ page }) => {
  const { traffic, errors } = await open(page);
  await openTreeTool(page, 'Sắp xếp bố cục');
  const before = await position(page);
  const grip = page.getByRole('button', { name: 'Di chuyển Nguyễn Gia Bảo', exact: true });
  await grip.scrollIntoViewIfNeeded();
  const box = (await grip.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 24, box.y + box.height / 2 + 24);
  await expect(page.locator('.api-tree-drag-ghost')).toBeVisible();
  await page.route('**/api/v1/family-trees/3/graph?**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 350));
    await route.fulfill({
      json: envelope(200, { ...graph, direction: 'DESCENDANTS', depth: 3, focusMemberId: 9 }),
    });
  });
  await page.getByRole('combobox', { name: /Phạm vi hiển thị/ }).selectOption('DESCENDANTS');
  await expect(page.locator('.api-tree-drag-ghost')).toHaveCount(0);
  await page.mouse.up();
  await expect(page.locator('.genealogy-scroll--updating')).toHaveCount(0);
  expect(await position(page)).toEqual(before);
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('custom dark background retains visible family lines and restores the default theme', async ({
  page,
}, testInfo) => {
  const { traffic, errors } = await open(page);
  await openTreeTool(page, 'Giao diện cây');
  const appearance = page.getByRole('dialog', { name: 'Giao diện cây', exact: true });
  await appearance.getByLabel('Màu nền cây', { exact: true }).fill('#012d1d');
  await appearance.getByRole('button', { name: 'Lưu giao diện', exact: true }).click();
  await expect(appearance).toHaveCount(0);
  // Applying appearance commits separately from closing its dialog. Read settled CSS.
  await expect(page.locator('.genealogy-scroll')).toHaveCSS('background-color', 'rgb(1, 45, 29)');
  const colors = await page.locator('.genealogy-scroll').evaluate((stage) => ({
    bg: getComputedStyle(stage).backgroundColor,
    line: getComputedStyle(stage.querySelector('.tree-lineage--selected path')!).stroke,
    marriage: getComputedStyle(stage.querySelector('.tree-marriage-line')!).stroke,
  }));
  expect(colors.bg).toBe('rgb(1, 45, 29)');
  expect(colors.line).not.toBe(colors.bg);
  expect(colors.marriage).not.toBe(colors.bg);
  await page.screenshot({ path: testInfo.outputPath('tree-dark-background.png'), fullPage: true });
  expect(traffic.writes.map((call) => [call.method, call.path])).toEqual(
    Array(1).fill(['PUT', '/family-trees/3/presentation']),
  );
  expect(errors).toEqual([]);
});

test('desktop editor controls and menu fit projector and desktop widths', async ({
  page,
}, testInfo) => {
  const { errors } = await open(page);
  for (const width of [1024, 1280, 1366, 1920]) {
    await page.setViewportSize({ width, height: width === 1280 ? 720 : 800 });
    await expect(page.getByRole('button', { name: 'Công cụ', exact: true })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    if (width >= 1280) {
      // The display-controls row starts immediately below the toolbar.
      const toolbar = (await page.locator('.genealogy-toolbar').boundingBox())!;
      const displayBar = (await page.locator('.api-tree-display-bar').boundingBox())!;
      expect(toolbar.height).toBeLessThan(80);
      expect(Math.abs(displayBar.y - (toolbar.y + toolbar.height))).toBeLessThan(2);
    }
    await page.getByRole('button', { name: 'Thao tác với Nguyễn Văn Khải', exact: true }).click();
    await expect(page.getByRole('menu', { name: 'Nguyễn Văn Khải', exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`tree-menu-${width}.png`), fullPage: true });
    await page.keyboard.press('Escape');
  }
  expect(errors).toEqual([]);
});

test('saved dragon artwork and its position survive reloading the tree', async ({ page }) => {
  const { rec } = await open(page);
  await openTreeTool(page, 'Giao diện cây');
  const dialog = page.getByRole('dialog', { name: 'Giao diện cây', exact: true });
  await dialog.getByRole('button', { name: 'Thêm Long phụng', exact: true }).click();
  await dialog.getByLabel('Vị trí ngang').focus();
  await page.keyboard.press('End');
  await dialog.getByLabel('Kích thước hình').focus();
  await page.keyboard.press('End');
  await dialog.getByRole('button', { name: 'Lưu giao diện', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await signIn(page, rec);
  await go(page, '/tree');
  await expect(page.locator('.api-tree-person')).toHaveCount(4);
  await expect(page.getByRole('region', { name: 'Sơ đồ gia phả', exact: true })).toHaveCSS(
    'background-image',
    /long-phung.webp/,
  );
  await openTreeTool(page, 'Giao diện cây');
  await dialog.getByRole('button', { name: '1. Long phụng', exact: true }).click();
  await expect(dialog.getByLabel('Vị trí ngang')).toHaveValue('100');
  await expect(dialog.getByLabel('Kích thước hình')).toHaveValue('60');
  await page.screenshot({ path: 'test-results/tree-art-saved.png' });
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click();
  await openTreeTool(page, 'Xuất sơ đồ');
  const exported = page.getByRole('dialog', { name: 'Xuất sơ đồ gia phả', exact: true });
  await expect(exported.getByRole('img')).toBeVisible();
  const download = page.waitForEvent('download');
  await exported.getByRole('button', { name: 'Tải ảnh PNG', exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
});

test('a blocked save keeps the artwork draft open and reports the failure', async ({ page }) => {
  await open(page, { conflict: true });
  await openTreeTool(page, 'Giao diện cây');
  const dialog = page.getByRole('dialog', { name: 'Giao diện cây', exact: true });
  await dialog.getByRole('button', { name: 'Thêm Rồng vàng', exact: true }).click();
  await dialog.getByRole('button', { name: 'Lưu giao diện', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Chưa lưu được');
  await expect(dialog.getByRole('button', { name: 'Điều chỉnh Rồng vàng' })).toBeVisible();
});

test('another account sees the shared art and card offsets but cannot edit either', async ({
  page,
  browser,
}) => {
  const { views } = await open(page);
  await openTreeTool(page, 'Giao diện cây');
  await page.getByRole('button', { name: 'Thêm Rồng vàng', exact: true }).click();
  await page.getByRole('button', { name: 'Lưu giao diện', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await openTreeTool(page, 'Sắp xếp bố cục');
  const before = await position(page);
  await page
    .getByRole('button', { name: 'Di chuyển Nguyễn Gia Bảo', exact: true })
    .press('Shift+ArrowDown');
  await page.getByRole('button', { name: 'Xong sắp xếp', exact: true }).click();
  await expect(page.getByText('Đã lưu bố cục cho mọi người xem cây.')).toBeVisible();
  const moved = await position(page);
  expect(moved.y).toBeGreaterThan(before.y);

  const viewer = await browser.newPage({
    reducedMotion: 'reduce',
    baseURL: new URL(page.url()).origin,
  });
  try {
    const rec = recording('member');
    const traffic = await serve(viewer, rec, {
      'GET /family-trees/3/graph': answer(200, graph),
      'GET /family-trees/3/sibling-orders': answer(200, paged([], 100)),
      'GET /family-trees/3/presentation': (route, call) => {
        const saved = views.get(call.query.get('view')!);
        return route.fulfill({ json: envelope(200, { treeId: 3, ...saved }) });
      },
    });
    await signIn(viewer, rec);
    await go(viewer, '/tree');
    await expect(viewer.locator('.genealogy-scroll')).toHaveCSS('background-image', /rong\.webp/);
    await expect.poll(async () => (await position(viewer)).y).toEqual(moved.y);
    await viewer.getByRole('button', { name: 'Công cụ', exact: true }).click();
    for (const name of ['Sắp xếp bố cục', 'Giao diện cây'])
      await expect(viewer.getByRole('button', { name, exact: true })).toHaveCount(0);
    expect(traffic.writes).toEqual([]);
  } finally {
    await viewer.close();
  }
});

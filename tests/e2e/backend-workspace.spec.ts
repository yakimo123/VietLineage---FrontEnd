import { expect, test } from '@playwright/test';
import {
  apiUser,
  chooseMainClan,
  loginApi,
  mainGraph,
  noPersistedTokens,
  stitchContracts,
  writesOf,
} from '../support/stitch-api-fixture';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Isolated API-mode intercepted contracts, not live backend or production-ACL evidence.',
);

test('Stitch tree preserves historical partners, exact parentage and year-only dates without desktop overflow', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const state = await stitchContracts(page);
  await loginApi(page);
  await chooseMainClan(page);
  await expect(page.getByRole('heading', { name: 'Cây gia phả', exact: true })).toBeVisible();
  await expect(page.locator('.api-tree-person')).toHaveCount(6);
  await page.locator('#api-tree-member-1').click();
  const panel = page.locator('.genealogy-member-panel');
  await expect(panel).toContainText('Trần Thị Ngọc');
  await expect(panel).toContainText('ly hôn');
  await expect(panel).toContainText('Lê Thị Lan');
  await expect(panel).toContainText('1940');
  await expect(panel).toContainText('Quảng Nam');
  await expect(panel).not.toContainText('01/01/1940');
  await page.locator('#api-tree-member-4').click();
  await expect(
    panel.locator('dl > div').filter({ has: page.locator('dt', { hasText: /^Cha$/ }) }),
  ).toContainText('Nguyễn Văn Khải');
  await expect(
    panel.locator('dl > div').filter({ has: page.locator('dt', { hasText: /^Mẹ$/ }) }),
  ).toContainText('Trần Thị Ngọc');
  await page.locator('#api-tree-member-5').click();
  await expect(
    panel.locator('dl > div').filter({ has: page.locator('dt', { hasText: /^Mẹ$/ }) }),
  ).toContainText('Lê Thị Lan');
  const geometry = await page.locator('.api-tree-canvas').evaluate((canvas) => {
    const cards = [...canvas.querySelectorAll<HTMLElement>('.api-tree-person')].map((card) =>
      card.getBoundingClientRect(),
    );
    const paths = [...canvas.querySelectorAll<SVGPathElement>('svg > path')];
    const svgRect = canvas.querySelector('svg')!.getBoundingClientRect();
    const card = (id: number) =>
      canvas.querySelector<HTMLElement>(`#api-tree-member-${id}`)!.getBoundingClientRect();
    const parentageErrors = [
      [1, 2, 4],
      [1, 3, 5],
    ].map(([fatherId, motherId, childId]) => {
      const pair = [card(fatherId!), card(motherId!)].sort((a, b) => a.left - b.left);
      const child = card(childId!);
      const origin = {
        x: (pair[0]!.right + pair[1]!.left) / 2 - svgRect.left,
        y: pair[0]!.top + pair[0]!.height / 2 + 9 - svgRect.top,
      };
      const target = { x: child.left + child.width / 2 - svgRect.left, y: child.top - svgRect.top };
      return Math.min(
        ...[...canvas.querySelectorAll<SVGPathElement>('.tree-lineage')].map((path) => {
          const start = path.getPointAtLength(0);
          const end = path.getPointAtLength(path.getTotalLength());
          return (
            Math.abs(start.x - origin.x) +
            Math.abs(start.y - origin.y) +
            Math.abs(end.x - target.x) +
            Math.abs(end.y - target.y)
          );
        }),
      );
    });
    return {
      overlap: cards.some((a, i) =>
        cards
          .slice(i + 1)
          .some(
            (b) =>
              a.left < b.right - 1 &&
              a.right > b.left + 1 &&
              a.top < b.bottom - 1 &&
              a.bottom > b.top + 1,
          ),
      ),
      invalidPath: paths.some((path) => /NaN|Infinity/.test(path.getAttribute('d') ?? '')),
      lineagePaths: canvas.querySelectorAll('.tree-lineage').length,
      marriagePaths: canvas.querySelectorAll('.tree-marriage-line').length,
      maxParentageError: Math.max(...parentageErrors),
    };
  });
  expect(geometry).toMatchObject({ overlap: false, invalidPath: false, marriagePaths: 2 });
  expect(geometry.lineagePaths).toBeGreaterThanOrEqual(2);
  expect(geometry.maxParentageError).toBeLessThan(1);
  await expect(page.getByRole('link', { name: 'Chỉnh sửa hồ sơ', exact: true })).toHaveCount(0);
  await noPersistedTokens(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)).toBe(
    false,
  );
  await expect
    .poll(() =>
      page.locator('.genealogy-workspace').evaluate((node) => node.getBoundingClientRect().width),
    )
    .toBeGreaterThan(650);
  await page.screenshot({
    path: testInfo.outputPath('desktop-stitch-api-tree.png'),
    fullPage: true,
  });
  await page
    .locator('.genealogy-scroll')
    .screenshot({ path: testInfo.outputPath('native-stitch-family-graph.png') });
  expect(writesOf(state)).toEqual([]);
  expect(state.unknown).toEqual([]);
});

test('Stitch relationship lookup uses the server result and both directional terms', async ({
  page,
}) => {
  const state = await stitchContracts(page);
  await loginApi(page, '/relationships');
  await chooseMainClan(page);
  for (const [label, name] of [
    ['Người thứ nhất', 'Nguyễn Minh Quân'],
    ['Người thứ hai', 'Nguyễn Gia Bảo'],
  ]) {
    const picker = page.getByRole('combobox', { name: label, exact: true });
    await picker.click();
    await picker.fill(name!);
    await page.getByRole('option', { name: new RegExp(name!) }).click();
  }
  await page.getByRole('button', { name: 'Tìm quan hệ', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Em trai cùng cha khác mẹ', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.relationship-conclusion')).toContainText('Anh trai cùng cha khác mẹ');
  await expect(
    page.locator('.relationship-comparison-person').filter({ hasText: 'Nguyễn Minh Quân' }),
  ).toContainText('Trần Thị Ngọc');
  await expect(
    page.locator('.relationship-comparison-person').filter({ hasText: 'Nguyễn Gia Bảo' }),
  ).toContainText('Lê Thị Lan');
  expect(state.requests.filter((request) => request.path.endsWith('/kinship'))).toHaveLength(1);
  expect(writesOf(state)).toEqual([]);
  expect(state.unknown).toEqual([]);
});

test('switching authorized trees and clans clears the previous private graph', async ({ page }) => {
  const state = await stitchContracts(page);
  await loginApi(page);
  await chooseMainClan(page);
  await expect(page.locator('.api-tree-person')).toHaveCount(6);
  await page.getByRole('combobox', { name: 'Chọn cây gia phả', exact: true }).selectOption('12');
  await expect(page.locator('.api-tree-person')).toHaveCount(1);
  await expect(page.locator('.api-tree-person')).toContainText('Trần Văn Phúc');
  await expect(page.locator('.api-tree-person')).not.toContainText('Nguyễn Văn Khải');
  await page.getByRole('button', { name: /^Dòng họ đang xem Dòng họ Nguyễn Đình$/ }).click();
  await page
    .getByRole('dialog', { name: 'Chọn dòng họ', exact: true })
    .getByRole('button', { name: /Dòng họ Trần Một dòng họ khác/ })
    .click();
  await expect(page.getByRole('combobox', { name: 'Chọn cây gia phả', exact: true })).toHaveCount(
    0,
  );
  await expect(page.locator('.api-tree-person')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^Dòng họ đang xem Dòng họ Trần$/ })).toBeVisible();
  await expect(page.locator('.api-tree-person')).toContainText('Trần Văn Hùng');
  await expect(page.locator('.api-tree-person')).not.toContainText('Trần Văn Phúc');
  expect(state.requests.some((request) => request.path === '/family-trees/41/graph')).toBe(true);
  expect(state.unknown).toEqual([]);
});

for (const status of [403, 404]) {
  test(`remembered clan denied with ${status} never displays cached graph or fallback fixtures`, async ({
    page,
  }) => {
    const state = await stitchContracts(page);
    state.access.set(1, status);
    await page.addInitScript(
      (id) => localStorage.setItem(`vietlineage.api.clan.${id}`, '1'),
      String(apiUser.id),
    );
    await loginApi(page);
    await expect(page.getByRole('alert')).toContainText('Bạn chưa là thành viên');
    await expect(page.locator('.api-tree-person')).toHaveCount(0);
    await expect(page.getByText('Nguyễn Văn Khải', { exact: true })).toHaveCount(0);
    expect(state.requests.filter((request) => request.path.includes('/graph'))).toEqual([]);
    expect(state.requests.filter((request) => request.path === '/clans/1/members')).toEqual([]);
    expect(writesOf(state)).toEqual([]);
    expect(state.unknown).toEqual([]);
  });
}

test('late graph response cannot reappear after a switch to another allowed clan', async ({
  page,
}) => {
  const state = await stitchContracts(page);
  let release!: () => void;
  let requested = false;
  let completed = false;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  state.graphOverride = async (route, treeId) => {
    if (treeId === 11) {
      requested = true;
      await gate;
      await route.fulfill({ json: { status: 200, data: mainGraph() } }).catch(() => {});
      completed = true;
    } else
      await route.fulfill({
        json: { status: 200, data: { ...mainGraph(treeId), nodes: [], edges: [] } },
      });
  };
  await loginApi(page);
  await chooseMainClan(page);
  await expect.poll(() => requested).toBe(true);
  await page.getByRole('button', { name: /^Dòng họ đang xem Dòng họ Nguyễn Đình$/ }).click();
  await page
    .getByRole('dialog', { name: 'Chọn dòng họ', exact: true })
    .getByRole('button', { name: /Dòng họ Trần Một dòng họ khác/ })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Chưa có thành viên', exact: true }),
  ).toBeVisible();
  release();
  await expect.poll(() => completed).toBe(true);
  await expect(page.locator('.api-tree-person')).toHaveCount(0);
  await expect(page.getByText('Nguyễn Văn Khải', { exact: true })).toHaveCount(0);
  expect(state.unknown).toEqual([]);
});

test('a mismatched graph treeId is rejected on the Stitch tree route', async ({ page }) => {
  const state = await stitchContracts(page);
  state.graphOverride = (route) => route.fulfill({ json: { status: 200, data: mainGraph(99) } });
  await loginApi(page);
  await chooseMainClan(page);
  await expect(page.getByRole('alert')).toContainText('không thuộc cây gia phả đang xem');
  await expect(page.locator('.api-tree-person')).toHaveCount(0);
  expect(state.unknown).toEqual([]);
});

test('hasMore from the server is visibly marked as a partial tree even without limitReached', async ({
  page,
}) => {
  const state = await stitchContracts(page);
  state.graphOverride = (route) =>
    route.fulfill({
      json: { status: 200, data: { ...mainGraph(), hasMore: true } },
    });
  await loginApi(page);
  await chooseMainClan(page);
  await expect(page.locator('.api-tree-person')).toHaveCount(6);
  await expect(page.locator('.genealogy-note')).toContainText(
    'Sơ đồ chỉ hiển thị một phần cây gia phả',
  );
  await expect(page.locator('.genealogy-page-heading')).toContainText('6+ thành viên');
  expect(state.unknown).toEqual([]);
});

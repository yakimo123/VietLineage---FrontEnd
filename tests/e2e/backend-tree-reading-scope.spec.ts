import { expect, test, type Page, type Route } from '@playwright/test';
import { envelope, go, recording, serve, signIn, watchConsole } from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Intercepted API contracts only.');
const reply = (route: Route, data: unknown) =>
  route.fulfill({ status: 200, json: envelope(200, data) });
const person = (id: number, name: string, archived = false) => ({
  id,
  fullName: name,
  gender: 'MALE',
  lifeStatus: archived ? null : 'ALIVE',
  birthYear: archived ? null : 1950,
  earliestBirth: null,
  latestBirth: null,
  earliestDeath: null,
  latestDeath: null,
  archived,
  mergedIntoId: null,
  avatarUrl: null,
});
const edge = (id: number, fromMemberId: number, toMemberId: number) => ({
  id,
  version: 0,
  fromMemberId,
  toMemberId,
  type: 'PARENT_CHILD',
  kind: 'BIOLOGICAL',
  role: 'FATHER',
  partnershipState: null,
  episode: null,
  assertedGenerations: null,
  validFrom: null,
  validUntil: null,
});
const branch = (
  id: number,
  name: string,
  rootMemberId: number | null,
  parentBranchId: number | null = null,
) => ({
  id,
  treeId: 3,
  version: 0,
  name,
  rootMemberId,
  parentBranchId,
  status: 'ACTIVE',
  description: null,
  headUserId: null,
  leadershipVersion: 0,
});
const branches = [
  branch(14, 'Chi cả', 9),
  branch(15, 'Chi Đông', 130, 14),
  ...Array.from({ length: 99 }, (_, i) => branch(20 + i, `Chi tư liệu ${i + 1}`, null)),
  branch(200, 'Chi xa chưa tải', 900),
];
const marker = (id: number, collapsed: boolean) => {
  const b = branches.find((item) => item.id === id)!;
  return {
    branchId: id,
    version: 0,
    name: b.name,
    rootMemberId: b.rootMemberId,
    parentBranchId: b.parentBranchId,
    collapsed,
    expandable: collapsed,
  };
};
const graph = (
  branchId: number | null,
  nodes: ReturnType<typeof person>[],
  edges: ReturnType<typeof edge>[],
  markers: ReturnType<typeof marker>[] = [],
  focusMemberId: number | null = null,
) => ({
  branchId,
  branchVersion: branchId ? 0 : null,
  graph: {
    treeId: 3,
    version: 25,
    focusMemberId,
    direction: 'DESCENDANTS',
    depth: 2,
    nodes,
    edges,
    limitReached: false,
    hasMore: markers.some((m) => m.collapsed),
    completeness: 'SCOPE_COMPLETE',
  },
  branches: markers,
});
async function fixture(page: Page, role: 'owner' | 'member' = 'owner') {
  const rec = recording(role);
  let denied = false;
  const traffic = await serve(page, rec, {
    'GET /family-trees/3/branches': async (route, call) => {
      const start = Number(call.query.get('page') ?? '0') * Number(call.query.get('size') ?? '20');
      const size = Number(call.query.get('size') ?? '20');
      await route.fulfill({
        status: 200,
        json: envelope(200, {
          content: branches.slice(start, start + size),
          pageNumber: Math.floor(start / size),
          pageSize: size,
          totalElements: branches.length,
          totalPages: Math.ceil(branches.length / size),
          last: start + size >= branches.length,
        }),
      });
    },
    'GET /family-trees/3/branch-graph': async (route, call) => {
      const focus = Number(call.query.get('focusMemberId'));
      await reply(
        route,
        graph(
          null,
          focus
            ? [
                person(focus, focus === 130 ? 'Ông Bình' : 'Ông An'),
                person(140, 'Hồ sơ đã lưu trữ', true),
                person(150, 'Cháu Minh'),
              ]
            : [person(1, 'Cụ gốc'), person(9, 'Ông An')],
          focus ? [edge(7, focus, 140), edge(8, 140, 150)] : [edge(1, 1, 9)],
          focus ? [] : [marker(14, true)],
          focus || null,
        ),
      );
    },
    'GET /family-trees/3/branches/14/graph': (route) =>
      reply(
        route,
        graph(
          14,
          [person(9, 'Ông An'), person(130, 'Ông Bình')],
          [edge(2, 9, 130)],
          [marker(14, false), marker(15, true)],
          9,
        ),
      ),
    'GET /family-trees/3/branches/15/graph': async (route) => {
      if (denied) {
        await route.fulfill({ status: 404, json: envelope(404, null, 'Không tìm thấy') });
        return;
      }
      await reply(
        route,
        graph(
          15,
          [
            person(130, 'Ông Bình'),
            person(140, 'Hồ sơ đã lưu trữ', true),
            person(150, 'Cháu Minh'),
          ],
          [edge(3, 130, 140), edge(4, 140, 150)],
          [marker(15, false)],
          130,
        ),
      );
    },
    'GET /family-trees/3/branches/200/graph': (route) =>
      reply(
        route,
        graph(
          200,
          [person(900, 'Ông xa'), person(901, 'Con chi xa')],
          [edge(5, 900, 901)],
          [marker(200, false)],
          900,
        ),
      ),
  });
  await signIn(page, rec);
  return {
    rec: traffic,
    deny: () => {
      denied = true;
    },
  };
}

test('read a nested branch independently, reload its link and return to the expanded overview', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = watchConsole(page);
  const { rec } = await fixture(page);
  await go(page, '/tree?view=branches');
  const readsBefore = rec.calls.length;
  await page.getByRole('button', { name: 'Mở Chi cả', exact: true }).click();
  await expect(page.locator('#api-tree-member-130')).toBeVisible();
  await page.getByRole('button', { name: 'Các chi', exact: true }).click();
  await page.getByRole('button', { name: 'Xem riêng chi Chi Đông', exact: true }).click();
  await expect(page).toHaveURL(/scopeBranch=15/);
  await expect(page.locator('#api-tree-member-150')).toBeVisible();
  await expect(page.locator('#api-tree-member-1')).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Vị trí trong cây' })).toContainText('Chi cả');
  await expect(page.getByRole('navigation', { name: 'Vị trí trong cây' })).toContainText(
    'Chi Đông',
  );
  await expect(page.getByText('Đời thứ 1', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Quay lại vị trí trước' }).click();
  await expect(page.locator('#api-tree-member-130')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Thu gọn Chi cả', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Các chi', exact: true }).click();
  await page.getByRole('button', { name: 'Xem riêng chi Chi Đông', exact: true }).click();
  await page.reload();
  // Test auth is memory-only: signing in must preserve the requested deep link.
  await expect(page).toHaveURL(/login.*returnTo/);
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(recording('owner').meta.user.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('StitchContract2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/scopeBranch=15/);
  await expect(page.locator('#api-tree-member-150')).toBeVisible();
  await expect(page.locator('#api-tree-member-1')).toHaveCount(0);
  expect(
    rec.calls
      .slice(readsBefore)
      .filter((c) => c.path === '/family-trees/3/graph' && !c.query.has('focusMemberId')),
  ).toEqual([]);
  await page.screenshot({ path: 'test-results/tree-reading-branch-1280.png' });
  expect(errors).toEqual([]);
});

test('directory reads later metadata pages and offers branches absent from the loaded graph to members', async ({
  page,
}) => {
  const { rec } = await fixture(page, 'member');
  await go(page, '/tree?view=branches');
  await page.getByRole('button', { name: 'Các chi', exact: true }).click();
  await page.getByRole('textbox', { name: 'Tìm chi theo tên' }).fill('chi xa');
  await page.getByRole('button', { name: 'Xem riêng chi Chi xa chưa tải' }).click();
  await expect(page.locator('#api-tree-member-901')).toBeVisible();
  expect(
    rec.calls.some((c) => c.path === '/family-trees/3/branches' && c.query.get('page') === '1'),
  ).toBe(true);
  await expect(page.getByRole('button', { name: /Quản lý chi/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Thêm thành viên/ })).toHaveCount(0);
});

test('a subtree link keeps an archived connector and does not invent clan generation numbers', async ({
  page,
}) => {
  await fixture(page, 'member');
  await go(page, '/tree?view=branches&scopeRoot=130');
  await expect(page.locator('#api-tree-member-140')).toBeVisible();
  await expect(page.locator('#api-tree-member-150')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Vị trí trong cây' })).toContainText(
    'Cây con từ Ông Bình',
  );
  await expect(page.getByText('Đời thứ 1', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Về tổng quan', exact: true }).click();
  await expect(page.locator('#api-tree-member-1')).toBeVisible();
});

test('a branch revoked after navigation cannot return old graph data from history', async ({
  page,
}) => {
  const { deny } = await fixture(page);
  await go(page, '/tree?view=branches&scopeBranch=15');
  await expect(page.locator('#api-tree-member-150')).toBeVisible();
  await page.getByRole('button', { name: 'Về tổng quan', exact: true }).click();
  await expect(page.locator('#api-tree-member-1')).toBeVisible();
  deny();
  await page.getByRole('button', { name: 'Quay lại vị trí trước' }).click();
  await expect(page.locator('#api-tree-member-150')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Xem cả cây', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Không tìm thấy chi này' })).toBeVisible();
});

test('a slow previous branch response cannot replace the newest reading scope', async ({
  page,
}) => {
  await fixture(page, 'member');
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let arrived!: () => void;
  const requested = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  await page.route('**/family-trees/3/branches/15/graph?*', async (route) => {
    arrived();
    await gate;
    await reply(
      route,
      graph(
        15,
        [person(130, 'Ông Bình'), person(150, 'Cháu Minh')],
        [edge(9, 130, 150)],
        [marker(15, false)],
        130,
      ),
    );
  });
  await go(page, '/tree?view=branches');
  await page.getByRole('button', { name: 'Các chi', exact: true }).click();
  await page.getByRole('button', { name: 'Xem riêng chi Chi Đông', exact: true }).click();
  await requested;
  await page.getByRole('button', { name: 'Về tổng quan', exact: true }).click();
  await page.getByRole('button', { name: 'Các chi', exact: true }).click();
  await page.getByRole('textbox', { name: 'Tìm chi theo tên' }).fill('chi xa');
  await page.getByRole('button', { name: 'Xem riêng chi Chi xa chưa tải' }).click();
  await expect(page.locator('#api-tree-member-901')).toBeVisible();
  release();
  await expect(page).toHaveURL(/scopeBranch=200/);
  await expect(page.locator('#api-tree-member-150')).toHaveCount(0);
  await expect(page.locator('#api-tree-member-901')).toBeVisible();
});

test('ten generations stay scoped, preserve zoom and viewport on Back, and fit laptop chrome', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await fixture(page, 'member');
  await page.route('**/family-trees/3/branches/15/graph?*', async (route) => {
    const depth = Number(new URL(route.request().url()).searchParams.get('depth'));
    const count = Math.min(depth + 1, 10);
    const nodes = Array.from({ length: count }, (_, i) =>
      person(130 + i * 10, `Người thế hệ ${i + 1}`),
    );
    await reply(
      route,
      graph(
        15,
        nodes,
        nodes.slice(1).map((n, i) => edge(80 + i, nodes[i]!.id, n.id)),
        [marker(15, false)],
        130,
      ),
    );
  });
  await go(page, '/tree?view=branches&scopeBranch=15');
  await page.getByRole('button', { name: 'Tùy chọn hiển thị', exact: true }).click();
  await page.getByLabel('Độ sâu tổng quan theo chi').selectOption('12');
  await expect(page.locator('#api-tree-member-220')).toBeAttached();
  await page.getByRole('button', { name: 'Tùy chọn hiển thị', exact: true }).click();
  await page.getByRole('button', { name: 'Thu nhỏ cây', exact: true }).click();
  const scroll = page.locator('.genealogy-scroll');
  await scroll.evaluate((el) => {
    el.scrollTop = 250;
  });
  const before = await scroll.evaluate((el) => ({ left: el.scrollLeft, top: el.scrollTop }));
  await page.getByRole('button', { name: 'Về chi cha', exact: true }).click();
  await expect(page).toHaveURL(/scopeBranch=14/);
  await page.getByRole('button', { name: 'Quay lại vị trí trước' }).click();
  await expect(page.locator('#api-tree-member-220')).toBeAttached();
  await expect(page.locator('.genealogy-zoom')).toContainText('90%');
  await expect.poll(async () => scroll.evaluate((el) => el.scrollTop)).toBeCloseTo(before.top, 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  expect(await scroll.evaluate((el) => el.getBoundingClientRect().top)).toBeLessThan(400);
  await page.screenshot({ path: 'test-results/tree-reading-ten-generations-1280.png' });
});

test('locating a nested branch switches to the shared overview in one navigation', async ({
  page,
}) => {
  await fixture(page, 'member');
  await go(page, '/tree?view=branches&scopeBranch=15');
  await expect(page.locator('#api-tree-member-150')).toBeVisible();
  await page.getByRole('button', { name: 'Định vị trong cây chung' }).click();
  await expect(page).not.toHaveURL(/scopeBranch|scopeRoot/);
  await expect(page.locator('#api-tree-member-1')).toBeAttached();
  await expect(page.locator('#api-tree-member-130')).toBeVisible();
});

test('browser Back restores the reading scope and fullscreen retains its navigation', async ({
  page,
}) => {
  await fixture(page, 'member');
  await go(page, '/tree?view=branches');
  await page.getByRole('button', { name: 'Mở Chi cả', exact: true }).click();
  await expect(page.locator('#api-tree-member-130')).toBeVisible();
  await page.getByRole('button', { name: 'Các chi', exact: true }).click();
  await page.getByRole('button', { name: 'Xem riêng chi Chi Đông', exact: true }).click();
  await expect(page).toHaveURL(/scopeBranch=15/);
  await expect(page.locator('#api-tree-member-150')).toBeVisible();
  await page.goBack();
  await expect(page).not.toHaveURL(/scopeBranch/);
  await expect(page.getByRole('button', { name: 'Thu gọn Chi cả', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Toàn màn hình', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() => document.fullscreenElement?.classList.contains('api-tree-page')),
    )
    .toBe(true);
  await expect(page.getByRole('button', { name: 'Các chi', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Toàn màn hình', exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
});

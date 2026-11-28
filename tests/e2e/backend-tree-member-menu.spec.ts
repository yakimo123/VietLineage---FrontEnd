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
  type Handler,
} from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'API-mode menu contracts with recorded reads; not live backend evidence.',
);
test.use({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });

const personCard = (page: Page) =>
  page.locator('.api-tree-person').filter({ hasText: 'Lê Đình Hòa' });
const menuButton = (page: Page) =>
  page.getByRole('button', { name: 'Thao tác với Lê Đình Hòa', exact: true });
const menu = (page: Page) => page.getByRole('menu', { name: 'Lê Đình Hòa', exact: true });

async function openTree(
  page: Page,
  role: 'owner' | 'member' = 'owner',
  extra: Record<string, Handler> = {},
) {
  const rec = recording(role);
  const errors = watchConsole(page);
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    ...extra,
  });
  await signIn(page, rec);
  await page.getByRole('link', { name: 'Cây gia phả', exact: true }).click();
  // The sidebar opens the clan's tree list; the recorded clan has one tree.
  await page
    .getByRole('button', { name: /^Mở cây / })
    .first()
    .click();
  await expect(personCard(page)).toBeVisible();
  return { rec, traffic, errors };
}

test('card menu is keyboard operable, fits desktop bounds, and returns focus on Escape', async ({
  page,
}, testInfo) => {
  const { traffic, errors } = await openTree(page);
  // Clicking a card selects the person and opens the side panel without covering the tree with a menu (N11).
  await personCard(page).click();
  await expect(page.locator('.genealogy-member-panel h2')).toHaveText('Lê Đình Hòa');
  await expect(menu(page)).toHaveCount(0);
  await menuButton(page).click();
  const actions = menu(page);
  await expect(actions).toBeVisible();
  await expect(actions.getByRole('menuitem', { name: 'Xem hồ sơ', exact: true })).toBeFocused();
  await expect(actions.getByRole('menuitem', { name: 'Thêm con', exact: true })).toBeVisible();
  // Read once the grown menu has been placed again (a quick read can see the last drawn spot).
  const placed = async () => (await page.locator('.tree-member-menu').boundingBox())!;
  await expect
    .poll(async () => (await placed()).y + (await placed()).height)
    .toBeLessThanOrEqual(768);
  const bounds = await placed();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(1366);
  await page.screenshot({ path: testInfo.outputPath('member-menu-desktop.png') });
  // The member QR link sits right under “Xem hồ sơ”; the arrows reach it, then the story.
  await page.keyboard.press('ArrowDown');
  await expect(actions.getByRole('menuitem', { name: 'Mã QR', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(actions.getByRole('menuitem', { name: 'Xem tiểu sử', exact: true })).toBeFocused();
  await page.keyboard.press('End');
  await expect(actions.getByRole('menuitem', { name: 'Đóng menu', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(actions).toHaveCount(0);
  await expect(menuButton(page)).toBeFocused();
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('story and parent shortcuts open existing screens in the right section without saving', async ({
  page,
}) => {
  const { traffic, errors } = await openTree(page);
  await menuButton(page).click();
  await menu(page).getByRole('menuitem', { name: 'Xem tiểu sử', exact: true }).click();
  await expect(page).toHaveURL(/\/members\/9\?tab=story$/);
  await expect(page.getByRole('heading', { name: 'Tiểu sử chi tiết', exact: true })).toBeVisible();
  await go(page, '/tree?focus=9');
  await menuButton(page).click();
  await menu(page).getByRole('menuitem', { name: 'Bổ sung cha/mẹ', exact: true }).click();
  await expect(page).toHaveURL(/\/members\/9\/edit\?section=relations&from=tree$/);
  await expect(page.getByRole('heading', { name: 'Quan hệ gia đình', exact: true })).toBeFocused();
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('the child box opens over the tree with the father set and his wife offered as the mother', async ({
  page,
}) => {
  const { traffic, errors } = await openTree(page);
  await menuButton(page).click();
  await menu(page).getByRole('menuitem', { name: 'Thêm con', exact: true }).click();
  const box = page.getByRole('dialog', { name: 'Thêm con' });
  await expect(box).toBeVisible();
  await expect(page).toHaveURL(/\/tree\?clanId=3&treeId=3&focus=9$/);
  await expect(box.locator('.tree-quick-add-parents strong')).toHaveText('Lê Đình Hòa');
  const mother = box.getByRole('combobox', { name: 'Mẹ', exact: true });
  await expect(mother).toHaveValue('12');
  // A biological child (the usual choice) needs a mother: “Chưa rõ tên” makes a temporary
  // profile; “Chưa rõ” (no mother at all) is for adopted ones.
  await expect(mother.locator('option')).toHaveText(['Nguyễn Thị Mai', 'Chưa rõ tên']);
  await box.getByLabel('Là con').selectOption('ADOPTIVE');
  await expect(mother.locator('option')).toHaveText(['Nguyễn Thị Mai', 'Chưa rõ']);
  await box.getByLabel('Là con').selectOption('BIOLOGICAL');
  await expect(mother.locator('option')).toHaveText(['Nguyễn Thị Mai', 'Chưa rõ tên']);
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(errors).toEqual([]);
});

test('a child added in the box is linked to both parents and shown on the tree', async ({
  page,
}) => {
  const rec = recording('owner');
  const graphRead = rec.reads[
    '/family-trees/3/graph?maxNodes=500&maxEdges=1500&direction=FAMILY&depth=20'
  ]!.body as { data: { version: number; nodes: object[]; edges: object[] } };
  const profile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  const child = {
    ...profile,
    id: 77,
    version: 0,
    familyTreeId: 3,
    fullName: 'Lê Đình An',
    gender: 'MALE',
    lifeStatus: 'ALIVE',
    birthDate: null,
    deathDate: null,
  };
  let saved = false;
  let finishProfile!: () => void;
  const profileReady = new Promise<void>((resolve) => {
    finishProfile = resolve;
  });
  const relationship = (id: number, from: number, role: 'FATHER' | 'MOTHER') => ({
    id,
    familyTreeId: 3,
    version: 0,
    fromMemberId: from,
    toMemberId: 77,
    relationshipType: 'PARENT_CHILD',
    parentageKind: 'BIOLOGICAL',
    parentRole: role,
    visibility: 'MEMBERS_ONLY',
    status: 'ACCEPTED',
    warnings: [],
  });
  const { traffic, errors } = await openTree(page, 'owner', {
    'POST /family-members': (route) => {
      saved = true;
      return route.fulfill({ status: 201, json: envelope(201, child) });
    },
    'POST /family-trees/3/relationships': (route, call) => {
      const body = call.body as { fromMemberId: number; parentRole: 'FATHER' | 'MOTHER' };
      return route.fulfill({
        status: 201,
        json: envelope(
          201,
          relationship(900 + body.fromMemberId, body.fromMemberId, body.parentRole),
        ),
      });
    },
    'GET /family-members/77': async (route) => {
      await profileReady;
      await route.fulfill({ status: 200, json: envelope(200, child) });
    },
    'GET /family-trees/3/graph': (route) =>
      route.fulfill({
        json: envelope(
          200,
          saved
            ? {
                ...graphRead.data,
                version: graphRead.data.version + 1,
                nodes: [
                  ...graphRead.data.nodes,
                  {
                    id: 77,
                    fullName: 'Lê Đình An',
                    gender: 'MALE',
                    lifeStatus: 'ALIVE',
                    archived: false,
                  },
                ],
                edges: [
                  ...graphRead.data.edges,
                  {
                    id: 909,
                    version: 0,
                    fromMemberId: 9,
                    toMemberId: 77,
                    type: 'PARENT_CHILD',
                    kind: 'BIOLOGICAL',
                    role: 'FATHER',
                  },
                  {
                    id: 912,
                    version: 0,
                    fromMemberId: 12,
                    toMemberId: 77,
                    type: 'PARENT_CHILD',
                    kind: 'BIOLOGICAL',
                    role: 'MOTHER',
                  },
                ],
              }
            : graphRead.data,
        ),
      }),
  });
  await menuButton(page).click();
  await menu(page).getByRole('menuitem', { name: 'Thêm con', exact: true }).click();
  const box = page.getByRole('dialog', { name: 'Thêm con' });
  await expect(box.getByRole('combobox', { name: 'Mẹ', exact: true })).toHaveValue('12');
  await box.getByLabel('Họ và tên *').fill('Lê Đình An');
  await box.getByRole('button', { name: 'Thêm vào gia phả' }).click();
  await expect(box).toHaveCount(0);
  await expect(page).toHaveURL(/\/tree\?clanId=3&treeId=3&focus=77&saved=created$/);
  await expect(page.locator('#api-tree-member-77')).toBeInViewport({ ratio: 1 });
  // The late private profile adds family actions to the side panel without moving the child
  // out of sight or stretching the drawing to the panel's full content height.
  finishProfile();
  await expect(
    page.locator('.genealogy-member-panel').getByRole('button', { name: 'Thêm con', exact: true }),
  ).toBeVisible();
  // A biological child is one request naming the mother; the server adds her link (BE cc80755).
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'POST /family-members',
    'POST /family-trees/3/relationships',
  ]);
  expect(traffic.writes[1]!.body).toMatchObject({
    fromMemberId: 9,
    toMemberId: 77,
    relationshipType: 'PARENT_CHILD',
    parentRole: 'FATHER',
    parentageKind: 'BIOLOGICAL',
    otherParentId: 12,
    sourceNote: 'Quản trị viên dòng họ ghi nhận',
  });
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã thêm thành viên vào cây gia phả.' }),
  ).toBeVisible();
  await expect(page.locator('#api-tree-member-77')).toBeVisible();
  // The new person is in the window, not below the fold of a short laptop screen.
  await expect(page.locator('#api-tree-member-77')).toBeInViewport();
  await expect(page.locator('.genealogy-member-panel h2')).toHaveText('Lê Đình An');
  expect(errors).toEqual([]);
});

test('lifecycle shortcut reaches the existing confirmation control but never archives on navigation', async ({
  page,
}) => {
  const { traffic, errors } = await openTree(page);
  await menuButton(page).click();
  await menu(page).getByRole('menuitem', { name: 'Quản lý lưu trữ hồ sơ…', exact: true }).click();
  await expect(page).toHaveURL(/\/members\/9\?tab=overview#member-management$/);
  await expect(page.getByRole('button', { name: 'Lưu trữ hồ sơ', exact: true })).toBeFocused();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('member sees proposal instead of owner family-write and archive actions', async ({ page }) => {
  const { traffic, errors } = await openTree(page, 'member');
  await menuButton(page).click();
  const actions = menu(page);
  await expect(
    actions.getByRole('menuitem', { name: 'Đề xuất chỉnh sửa', exact: true }),
  ).toBeVisible();
  await expect(actions.getByRole('menuitem', { name: 'Thêm con', exact: true })).toHaveCount(0);
  await expect(actions.getByRole('menuitem', { name: 'Thêm vợ/chồng', exact: true })).toHaveCount(
    0,
  );
  await expect(actions.getByRole('menuitem', { name: 'Bổ sung cha/mẹ', exact: true })).toHaveCount(
    0,
  );
  await expect(actions.getByRole('menuitem', { name: /lưu trữ/i })).toHaveCount(0);
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('cross-tree route hints are ignored without reading or preselecting the other tree profile', async ({
  page,
}) => {
  const { traffic, errors } = await openTree(page);
  await go(page, '/members/new?parent=999999&role=FATHER&tree=9999');
  await expect(page.getByRole('combobox', { name: 'Cha', exact: true })).toHaveValue('');
  await expect(page.getByRole('combobox', { name: 'Mẹ', exact: true })).toHaveValue('');
  expect(traffic.calls.some((call) => call.path === '/family-members/999999')).toBe(false);
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('a shortcut never preselects a profile returned from the wrong tree', async ({ page }) => {
  const rec = recording('owner');
  const base = (rec.reads['/family-members/9']!.body as { data: Record<string, unknown> }).data;
  const { traffic, errors } = await openTree(page, 'owner', {
    'GET /family-members/9': answer(200, { ...base, familyTreeId: 9999 }),
  });
  await go(page, '/members/new?parent=9&role=FATHER&tree=3');
  await expect(
    page.getByText('Không dùng được thông tin điền sẵn.', { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Cha', exact: true })).toHaveValue('');
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('a permitted shortcut outside the initial graph cap still appears in the correct parent picker', async ({
  page,
}) => {
  const rec = recording('owner');
  const base = (rec.reads['/family-members/9']!.body as { data: Record<string, unknown> }).data;
  const { traffic, errors } = await openTree(page, 'owner', {
    'GET /family-members/9999': answer(200, {
      ...base,
      id: 9999,
      fullName: 'Người được phép ngoài phạm vi đã tải',
      gender: 'FEMALE',
    }),
  });
  await go(page, '/members/new?parent=9999&role=MOTHER&tree=3');
  await expect(page.getByRole('combobox', { name: 'Mẹ', exact: true })).toHaveValue(
    'Người được phép ngoài phạm vi đã tải',
  );
  await expect(page.getByRole('combobox', { name: 'Cha', exact: true })).toHaveValue('');
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(errors).toEqual([]);
});

test('menu branch action reads the chosen descendant scope and closes the menu', async ({
  page,
}) => {
  const rec = recording('owner');
  const graphKey = Object.keys(rec.reads).find((key) => key.startsWith('/family-trees/3/graph?'))!;
  const graph = (rec.reads[graphKey]!.body as { data: Record<string, unknown> }).data;
  const { traffic, errors } = await openTree(page, 'owner', {
    'GET /family-trees/3/graph': (route, call) =>
      answer(200, {
        ...graph,
        focusMemberId: call.query.has('focusMemberId')
          ? Number(call.query.get('focusMemberId'))
          : null,
        direction: call.query.get('direction'),
        depth: Number(call.query.get('depth')),
      })(route, call),
  });
  await menuButton(page).click();
  await menu(page).getByRole('menuitem', { name: 'Xem nhánh hậu duệ', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Phạm vi hiển thị', exact: true })).toHaveValue(
    'DESCENDANTS',
  );
  await expect(menu(page)).toHaveCount(0);
  expect(
    traffic.calls.some(
      (call) =>
        call.path === '/family-trees/3/graph' &&
        call.query.get('focusMemberId') === '9' &&
        call.query.get('direction') === 'DESCENDANTS',
    ),
  ).toBe(true);
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('reopening a card rechecks its profile and hides actions after read access is revoked', async ({
  page,
}) => {
  const rec = recording('owner');
  const base = (rec.reads['/family-members/9']!.body as { data: Record<string, unknown> }).data;
  let denied = false;
  let reads = 0;
  const { traffic, errors } = await openTree(page, 'owner', {
    'GET /family-members/9': (route, call) => {
      reads += 1;
      return denied
        ? answer(403, null, 'ACCESS_DENIED')(route, call)
        : answer(200, base)(route, call);
    },
  });
  await menuButton(page).click();
  await expect(
    menu(page).getByRole('menuitem', { name: 'Chỉnh sửa hồ sơ', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  const allowedReads = reads;
  denied = true;
  await menuButton(page).click();
  await expect(menu(page).getByRole('alert')).toBeVisible();
  await expect(
    menu(page).getByRole('menuitem', { name: 'Chỉnh sửa hồ sơ', exact: true }),
  ).toHaveCount(0);
  await expect(menu(page).getByRole('menuitem', { name: 'Thêm con', exact: true })).toHaveCount(0);
  expect(reads).toBeGreaterThan(allowedReads);
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('context menu fits 1024×640 and Space activates a focused navigation item', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  const { traffic, errors } = await openTree(page);
  await personCard(page).focus();
  await page.keyboard.press('Shift+F10');
  const actions = menu(page);
  await expect(actions).toBeVisible();
  await expect(actions.getByRole('menuitem', { name: 'Xem hồ sơ', exact: true })).toBeFocused();
  const bounds = (await page.locator('.tree-member-menu').boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(1024);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(640);
  expect(await page.locator('.api-tree-canvas button button').count()).toBe(0);
  await page.screenshot({ path: testInfo.outputPath('member-menu-1024x640.png') });
  await page.keyboard.press('ArrowDown');
  await expect(actions.getByRole('menuitem', { name: 'Mã QR', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(actions.getByRole('menuitem', { name: 'Xem tiểu sử', exact: true })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page).toHaveURL(/\/members\/9\?tab=story$/);
  await expect(page.getByRole('heading', { name: 'Tiểu sử chi tiết', exact: true })).toBeVisible();
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('switching trees closes the old menu and removes its old member actions', async ({ page }) => {
  const rec = recording('owner');
  const treePage = (
    rec.reads['/family-trees?clanId=3&page=0&size=50']!.body as {
      data: { content: Record<string, unknown>[] };
    }
  ).data;
  const second = { ...treePage.content[0], id: 33, name: 'Cây khác — dữ liệu thử menu' };
  const graphKey = Object.keys(rec.reads).find((key) => key.startsWith('/family-trees/3/graph?'))!;
  const graph = (rec.reads[graphKey]!.body as { data: Record<string, unknown> }).data;
  const { traffic, errors } = await openTree(page, 'owner', {
    'GET /family-trees': (route, call) => {
      if (call.query.get('clanId') === '3')
        return answer(200, paged([...treePage.content, second], 50))(route, call);
      const reply = rec.reads[`/family-trees?${call.query}`]!;
      return route.fulfill({ status: reply.status, json: reply.body });
    },
    'GET /family-trees/33': answer(200, second),
    'GET /family-trees/33/graph': answer(200, { ...graph, treeId: 33, nodes: [], edges: [] }),
    'GET /family-trees/33/sibling-orders': answer(200, paged([])),
    'GET /family-trees/33/account-links': answer(200, paged([])),
    'GET /family-trees/33/members/search': answer(200, {
      ...paged([]),
      scopedTotalElements: 0,
      completeness: 'SCOPE_COMPLETE',
      graphVersion: 0,
      generationDistances: {},
    }),
  });
  await menuButton(page).click();
  await expect(menu(page).getByRole('menuitem', { name: 'Thêm con', exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Chọn cây gia phả', exact: true }).selectOption('33');
  await expect(menu(page)).toHaveCount(0);
  await expect(personCard(page)).toHaveCount(0);
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(errors).toEqual([]);
});

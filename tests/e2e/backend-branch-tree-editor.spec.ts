import { expect, test, type Page } from '@playwright/test';
import { answer, envelope, go, paged, recording, serve, signIn } from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'API contracts only');
test.use({ viewport: { width: 1280, height: 720 } });

async function openBranch(
  page: Page,
  {
    granted = true,
    restricted = false,
    denied,
  }: { granted?: boolean; restricted?: boolean; denied?: 403 | 404 } = {},
) {
  const rec = recording('member');
  const branch = {
    id: 14,
    treeId: 3,
    version: 0,
    name: 'Chi thử nghiệm',
    rootMemberId: 9,
    parentBranchId: null,
    status: 'ACTIVE',
    headUserId: rec.meta.user.id,
    managementEnabled: granted,
    leadershipVersion: 0,
  };
  const graph = (
    rec.reads['/family-trees/3/graph?maxNodes=500&maxEdges=1500&direction=FAMILY&depth=20']
      .body as { data: Record<string, unknown> }
  ).data;
  const slice = {
    branchId: 14,
    branchVersion: 0,
    graph,
    branches: [],
    continuations: [],
    nextRootAfterId: null,
    expansion: null,
  };

  const old = (rec.reads['/family-members/9'].body as { data: object }).data;
  const profile = restricted
    ? {
        ...old,
        names: [
          { id: 23, value: 'Tên riêng', nameType: 'NICKNAME', visibility: 'RESTRICTED' },
          { id: 24, value: 'Tên cũ', nameType: 'FORMER', visibility: 'MEMBERS_ONLY' },
        ],
      }
    : old;
  const patches: Record<string, unknown>[] = [];
  let refreshed = false;
  await serve(page, rec, {
    'GET /family-members/9': answer(200, profile),
    'GET /family-trees/3/branches': async (route, call) => {
      const revoked = !!denied && patches.length > 0;
      await answer(200, paged([{ ...branch, managementEnabled: revoked ? false : granted }]))(
        route,
        call,
      );
      if (revoked) refreshed = true;
    },
    'GET /family-trees/3/branches/14/graph': answer(200, slice),
    'GET /family-trees/3/branch-graph': answer(200, { ...slice, branchId: null }),
    'PATCH /family-trees/3/branches/14/members/9': async (route, call) => {
      const body = call.body as Record<string, unknown>;
      patches.push(body);
      if (denied)
        return answer(denied, null, denied === 403 ? 'FORBIDDEN' : 'NOT_FOUND')(route, call);
      await route.fulfill({
        status: 200,
        json: envelope(200, {
          ...profile,
          ...body,
          ...(Array.isArray(body.names) && {
            names: body.names.map((alias, i) => ({ ...alias, id: i + 1 })),
          }),
          version: 1,
        }),
      });
    },
  });
  await signIn(page, rec);
  await go(page, '/branches?treeId=3&branchId=14');
  await expect(page.getByText('Chỉnh sửa gia phả trong chi', { exact: true })).toHaveCount(0);
  await go(page, '/tree?clanId=3&treeId=3&view=branches&scopeBranch=14&focus=9');
  await page.getByRole('button', { name: 'Thao tác với Lê Đình Hòa', exact: true }).click();
  const menu = page.getByRole('menu', { name: 'Lê Đình Hòa', exact: true });
  await expect(menu).toBeVisible();

  const dialog = page.getByRole('dialog', { name: 'Sửa hồ sơ trong chi', exact: true });
  if (granted) {
    await menu.getByRole('menuitem', { name: 'Sửa hồ sơ trong chi', exact: true }).click();
    await expect(page.getByRole('dialog').getByLabel('Quê quán')).toBeVisible();
  }
  return { menu, dialog, patches, refreshed: () => refreshed };
}
for (const granted of [true, false]) {
  test(`branch head edits from tree only, grant=${granted}`, async ({ page }) => {
    const { menu, patches } = await openBranch(page, { granted });
    if (!granted) {
      await expect(
        menu.getByRole('menuitem', { name: 'Sửa hồ sơ trong chi', exact: true }),
      ).toHaveCount(0);
      await expect(menu.getByRole('menuitem', { name: 'Thêm con', exact: true })).toHaveCount(0);
      return;
    }
    await page.screenshot({ animations: 'disabled', path: 'test-results/branch-edit-1280.png' });
    await page.getByLabel('Họ tên trên hồ sơ', { exact: true }).fill('Họ tên đã sửa');
    await page.getByRole('button', { name: 'Lưu trên cây', exact: true }).click();
    await expect
      .poll(() => patches[0])
      .toMatchObject({ fullName: 'Họ tên đã sửa', expectedVersion: 0 });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: 'Thao tác với Lê Đình Hòa', exact: true }).click();
    await menu.getByRole('menuitem', { name: 'Thêm con', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Thêm con', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Thêm con', exact: true })).toBeVisible();
    await page.screenshot({ path: 'test-results/branch-tree-add-1280.png' });
  });
}

test('manager edits profiles without creation controls without relationship actions', async ({
  page,
}) => {
  const rec = recording('member');
  const clan = (rec.reads['/clans/3'].body as { data: object }).data;
  await serve(page, rec, {
    'GET /clans/3': answer(200, { ...clan, canManageMemberProfiles: true }),
  });
  await signIn(page, rec);
  await go(page, '/tree?clanId=3&treeId=3&focus=9');
  await expect(page.getByRole('button', { name: 'Thêm thành viên', exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'Thao tác với Lê Đình Hòa', exact: true }).click();
  const menu = page.getByRole('menu', { name: 'Lê Đình Hòa', exact: true });
  await expect(menu.getByRole('menuitem', { name: 'Chỉnh sửa hồ sơ', exact: true })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Thêm con', exact: true })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: 'Thêm vợ/chồng', exact: true })).toHaveCount(0);
});

test('branch profile hides visibility and submits Vietnamese alias choices as codes', async ({
  page,
}) => {
  const { dialog, patches } = await openBranch(page);
  await dialog.getByRole('button', { name: 'Thêm tên khác' }).click();
  await expect.soft(dialog.getByLabel('Phạm vi hồ sơ')).toHaveCount(0);
  await expect.soft(dialog.getByLabel('Phạm vi tên')).toHaveCount(0);
  const type = dialog.getByLabel('Loại tên');
  await expect(type.locator('option')).toHaveText([
    'Tên gọi khác',
    'Tên cũ',
    'Tên húy',
    'Tên ở nhà',
    'Pháp danh / tên thánh',
    'Tên phiên âm',
    'Tên tự',
    'Bút danh',
  ]);
  await type.selectOption({ label: 'Tên húy' });
  await dialog.getByLabel('Tên khác 1').fill('Minh');
  await page.screenshot({ path: 'test-results/branch-alias-1280.png' });
  await dialog.getByRole('button', { name: 'Lưu trên cây' }).click();
  await expect(dialog).toHaveCount(0);
  expect(patches[0]).toMatchObject({
    names: [{ value: 'Minh', nameType: 'TABOO', visibility: 'MEMBERS_ONLY' }],
  });
  expect(patches[0]).not.toHaveProperty('visibility');
});
test('branch profile locks all aliases when one is restricted but allows hometown edits', async ({
  page,
}) => {
  const { dialog, patches } = await openBranch(page, { restricted: true });
  await expect(dialog.getByRole('button', { name: 'Thêm tên khác' })).toBeDisabled();
  await expect(dialog.getByText('Hồ sơ có tên khác chỉ chủ dòng họ được sửa.')).toBeVisible();
  await expect(dialog.getByLabel('Tên khác 2')).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Bỏ tên 1' })).toBeDisabled();
  await dialog.getByLabel('Quê quán').fill('Hà Tĩnh');
  await dialog.getByRole('button', { name: 'Lưu trên cây' }).click();
  await expect(dialog).toHaveCount(0);
  expect(patches).toEqual([{ expectedVersion: 0, hometown: 'Hà Tĩnh' }]);
});
for (const denied of [403, 404] as const) {
  test(`branch profile keeps draft after ${denied} and a revoked grant`, async ({ page }) => {
    const { dialog, patches, refreshed } = await openBranch(page, { denied });
    const field = dialog.getByLabel('Quê quán');
    await field.fill('Bình Định');
    const save = dialog.getByRole('button', { name: 'Lưu trên cây' });
    await save.click();
    await expect.poll(refreshed).toBe(true);
    await expect(dialog).toBeVisible();
    await expect(field).toHaveValue('Bình Định');
    await expect(dialog.getByRole('alert')).toContainText(
      denied === 403 ? 'không được phép' : 'không tìm thấy',
    );
    await expect(save).toBeDisabled();
    expect(patches).toHaveLength(1);
    if (denied === 403) await page.screenshot({ path: 'test-results/branch-denied-1280.png' });
  });
}

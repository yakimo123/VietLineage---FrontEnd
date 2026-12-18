import { expect, test } from '@playwright/test';
import { answer, envelope, go, paged, recording, serve, signIn } from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'API contracts only');
test.use({ viewport: { width: 1280, height: 720 } });

for (const granted of [true, false]) {
  test(`branch head edits from tree only, grant=${granted}`, async ({ page }) => {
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
    let renamed = '';
    await serve(page, rec, {
      'GET /family-trees/3/branches': answer(200, paged([branch])),
      'GET /family-trees/3/branches/14/graph': answer(200, slice),
      'GET /family-trees/3/branch-graph': answer(200, { ...slice, branchId: null }),
      'PATCH /family-trees/3/branches/14/members/9': async (route, call) => {
        const body = call.body as { fullName: string; expectedVersion: number };
        expect(body.expectedVersion).toBe(0);
        renamed = body.fullName;
        const old = (rec.reads['/family-members/9'].body as { data: object }).data;
        await route.fulfill({
          status: 200,
          json: envelope(200, { ...old, fullName: renamed, version: 1 }),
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
    if (!granted) {
      await expect(
        menu.getByRole('menuitem', { name: 'Sửa hồ sơ trong chi', exact: true }),
      ).toHaveCount(0);
      await expect(menu.getByRole('menuitem', { name: 'Thêm con', exact: true })).toHaveCount(0);
      return;
    }
    await menu.getByRole('menuitem', { name: 'Sửa hồ sơ trong chi', exact: true }).click();
    await page.getByLabel('Họ tên trên hồ sơ', { exact: true }).fill('Họ tên đã sửa');
    await page.getByRole('button', { name: 'Lưu trên cây', exact: true }).click();
    await expect.poll(() => renamed).toBe('Họ tên đã sửa');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: 'Thao tác với Lê Đình Hòa', exact: true }).click();
    await menu.getByRole('menuitem', { name: 'Thêm con', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Thêm con', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Thêm con', exact: true })).toBeVisible();
    await page.screenshot({ path: 'test-results/branch-tree-add-1280.png' });
  });
}

test('manager gets member create/edit controls without relationship actions', async ({ page }) => {
  const rec = recording('member');
  const clan = (rec.reads['/clans/3'].body as { data: object }).data;
  await serve(page, rec, {
    'GET /clans/3': answer(200, { ...clan, canManageMemberProfiles: true }),
  });
  await signIn(page, rec);
  await go(page, '/tree?clanId=3&treeId=3&focus=9');
  await expect(page.getByRole('button', { name: 'Thêm thành viên', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Thao tác với Lê Đình Hòa', exact: true }).click();
  const menu = page.getByRole('menu', { name: 'Lê Đình Hòa', exact: true });
  await expect(menu.getByRole('menuitem', { name: 'Chỉnh sửa hồ sơ', exact: true })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Thêm con', exact: true })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: 'Thêm vợ/chồng', exact: true })).toHaveCount(0);
});

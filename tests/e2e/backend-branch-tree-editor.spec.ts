import { expect, test, type Locator, type Page } from '@playwright/test';
import { answer, go, paged, recording, serve, signIn } from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'API contracts only');
test.use({ viewport: { width: 1280, height: 720 } });

type Body = Record<string, unknown>;
const errorCodes: Record<number, string> = {
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  500: 'INTERNAL_ERROR',
};
const reply = (status: number, data: unknown) =>
  status < 400 ? answer(status, data) : answer(status, null, errorCodes[status]);
/** An alias as BE shows it to a branch head: never a restricted one, and never its source. */
const alias = (id: number, value: string, nameType: string) => ({
  id,
  value,
  nameType,
  visibility: 'MEMBERS_ONLY',
  sourceNote: null,
});

async function openBranch(
  page: Page,
  {
    granted = true,
    open = granted,
    names,
  }: { granted?: boolean; open?: boolean; names?: object[] } = {},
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
      .body as {
      data: { nodes: { id: number }[]; edges: { fromMemberId: number; toMemberId: number }[] };
    }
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

  const recorded = (rec.reads['/family-members/9'].body as { data: object }).data;
  const profile = names ? { ...recorded, names } : recorded;
  const patches: Body[] = [];
  // What BE answers; a test may change it while the form is open.
  const be = {
    granted,
    branches: 200,
    graph: 200,
    slice,
    patch: (() => 200) as (body: Body) => number,
    branchReads: 0,
    scopeReads: 0,
  };
  await serve(page, rec, {
    'GET /family-members/9': answer(200, profile),
    'GET /family-trees/3/branches': async (route, call) => {
      await reply(be.branches, paged([{ ...branch, managementEnabled: be.granted }]))(route, call);
      be.branchReads += 1;
    },
    'GET /family-trees/3/branches/14/graph': async (route, call) => {
      await reply(be.graph, be.slice)(route, call);
      // The form reads the whole branch; the tree behind it asks for less.
      if (call.query.get('maxNodes') === '1000') be.scopeReads += 1;
    },
    'GET /family-trees/3/branch-graph': answer(200, { ...slice, branchId: null }),
    'PATCH /family-trees/3/branches/14/members/9': async (route, call) => {
      const body = call.body as Body;
      patches.push(body);
      await reply(be.patch(body), {
        ...profile,
        ...body,
        ...(Array.isArray(body.names) && {
          names: body.names.map((name: object, i) => ({ ...name, id: i + 1 })),
        }),
        version: 1,
      })(route, call);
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
  if (open) {
    await menu.getByRole('menuitem', { name: 'Sửa hồ sơ trong chi', exact: true }).click();
    await expect(page.getByRole('dialog').getByLabel('Quê quán')).toBeVisible();
  }
  const save = dialog.getByRole('button', { name: 'Lưu trên cây', exact: true });
  return { menu, dialog, save, patches, be };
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
// BE hides alias sources from a branch head and rewrites every alias it receives, so sending the
// stored ones back would erase those sources. NICKNAME is a stored type the save form refuses.
for (const nameType of ['HOUSEHOLD', 'NICKNAME']) {
  test(`branch profile leaves stored aliases alone (${nameType}) and saves the hometown`, async ({
    page,
  }) => {
    const { dialog, save, patches } = await openBranch(page, {
      names: [alias(23, 'Bé An', nameType), alias(24, 'Tên cũ', 'FORMER')],
    });
    await expect
      .soft(dialog.getByText('Hồ sơ đã có tên khác. Chỉ chủ dòng họ được sửa phần này.'))
      .toBeVisible();
    await expect.soft(dialog.getByRole('button', { name: 'Thêm tên khác' })).toBeDisabled();
    await expect.soft(dialog.getByLabel('Tên khác 2')).toBeDisabled();
    await expect.soft(dialog.getByRole('button', { name: 'Bỏ tên 1' })).toBeDisabled();
    await dialog.getByLabel('Quê quán').fill('Hà Tĩnh');
    await save.click();
    await expect(dialog).toHaveCount(0);
    expect(patches).toEqual([{ expectedVersion: 0, hometown: 'Hà Tĩnh' }]);
  });
}
test('branch profile tells why an added alias is refused and saves without it', async ({
  page,
}) => {
  // The profile has a restricted alias that BE does not show to a branch head.
  const { dialog, save, patches, be } = await openBranch(page, { names: [] });
  be.patch = (body) => ('names' in body ? 403 : 200);
  await dialog.getByLabel('Quê quán').fill('Hà Tĩnh');
  await dialog.getByRole('button', { name: 'Thêm tên khác' }).click();
  await dialog.getByLabel('Tên khác 1').fill('Minh');
  await save.click();
  await expect(dialog.getByRole('alert')).toContainText(
    'Hồ sơ này có thể có tên khác chỉ chủ dòng họ được sửa. Hãy bỏ tên vừa thêm rồi lưu lại.',
  );
  await expect(dialog.getByLabel('Tên khác 1')).toHaveValue('Minh');
  await page.screenshot({ path: 'test-results/branch-alias-refused-1280.png' });
  await dialog.getByRole('button', { name: 'Bỏ tên 1' }).click();
  await save.click();
  await expect(dialog).toHaveCount(0);
  expect(patches).toHaveLength(2);
  expect(patches[1]).toEqual({ expectedVersion: 0, hometown: 'Hà Tĩnh' });
});
for (const denied of [403, 404]) {
  test(`branch profile keeps draft after ${denied} and a revoked grant`, async ({ page }) => {
    const { dialog, save, patches, be } = await openBranch(page);
    be.patch = () => {
      be.granted = false;
      return denied;
    };
    const field = dialog.getByLabel('Quê quán');
    await field.fill('Bình Định');
    const read = be.branchReads;
    await save.click();
    await expect.poll(() => be.branchReads).toBeGreaterThan(read);
    await expect(dialog).toBeVisible();
    await expect(field).toHaveValue('Bình Định');
    await expect(dialog.getByRole('alert')).toContainText(
      denied === 403 ? 'không được phép' : 'không tìm thấy',
    );
    await expect(dialog.getByRole('status')).toContainText('Chưa xác nhận được quyền sửa');
    await expect(save).toBeDisabled();
    expect(patches).toHaveLength(1);
    if (denied === 403) await page.screenshot({ path: 'test-results/branch-denied-1280.png' });
  });
}
test('branch profile can check the grant again when that read failed', async ({ page }) => {
  const { dialog, save, patches, be } = await openBranch(page);
  be.patch = () => 403;
  be.branches = 500;
  const field = dialog.getByLabel('Quê quán');
  await field.fill('Bình Định');
  await save.click();
  await expect(dialog.getByRole('alert')).toContainText('không được phép');
  await expect(dialog.getByRole('status')).toContainText('Chưa xác nhận được quyền sửa');
  await expect(save).toBeDisabled();
  be.patch = () => 200;
  be.branches = 200;
  await dialog.getByRole('button', { name: 'Kiểm tra lại', exact: true }).click();
  await expect(dialog.getByRole('status')).toHaveCount(0);
  await expect(field).toHaveValue('Bình Định');
  await save.click();
  await expect(dialog).toHaveCount(0);
  expect(patches).toHaveLength(2);
});
test('branch profile closes when its first read is refused', async ({ page }) => {
  const { menu, dialog, be } = await openBranch(page, { open: false });
  be.graph = 403;
  await menu.getByRole('menuitem', { name: 'Sửa hồ sơ trong chi', exact: true }).click();
  await expect.poll(() => be.scopeReads).toBeGreaterThan(0);
  await expect(dialog).toHaveCount(0);
});
for (const change of [500, 403, 404, 'moved out of the branch'] as const) {
  test(`branch profile keeps the draft when a reconnect re-read finds ${change}`, async ({
    page,
    context,
  }) => {
    const { dialog, save, patches, be } = await openBranch(page);
    const field = dialog.getByLabel('Quê quán');
    await field.fill('Bình Định');
    const read = be.scopeReads;
    const { slice } = be;
    if (typeof change === 'number') be.graph = change;
    else {
      const nodes = slice.graph.nodes.filter((node) => node.id !== 9);
      const edges = slice.graph.edges.filter(
        (edge) => edge.fromMemberId !== 9 && edge.toMemberId !== 9,
      );
      be.slice = { ...slice, graph: { ...slice.graph, nodes, edges } };
    }
    await context.setOffline(true);
    await context.setOffline(false);
    await expect.poll(() => be.scopeReads).toBeGreaterThan(read);
    if (change !== 500) {
      await expect(dialog.getByRole('status')).toContainText('Chưa xác nhận được quyền sửa');
      await expect(save).toBeDisabled();
      await expect(field).toHaveValue('Bình Định');
      be.graph = 200;
      be.slice = slice;
      await dialog.getByRole('button', { name: 'Kiểm tra lại', exact: true }).click();
    }
    await expect(field).toHaveValue('Bình Định');
    await save.click();
    await expect(dialog).toHaveCount(0);
    expect(patches).toEqual([{ expectedVersion: 0, hometown: 'Bình Định' }]);
  });
}
test('branch profile keeps its own layout and explains refused input', async ({ page }) => {
  const { dialog, save, patches } = await openBranch(page);
  await dialog.getByRole('button', { name: 'Thêm tên khác' }).click();
  const box = async (target: Locator) => (await target.boundingBox())!;
  const [value, type] = [dialog.getByLabel('Tên khác 1'), dialog.getByLabel('Loại tên')];
  expect.soft((await box(value)).y).toBeCloseTo((await box(type)).y, 0);
  // A checkbox stays on the same line as its text.
  const check = dialog.getByText('Tên chưa xác định (giữ ghi chú nguồn)', { exact: true });
  expect.soft((await box(check)).height).toBeLessThan(30);
  await value.fill('Minh');
  await dialog.getByLabel('Họ tên trên hồ sơ', { exact: true }).fill('123');
  await save.click();
  const problem = dialog.getByRole('alert');
  await expect.soft(problem).toHaveText(/Họ tên cần có ít nhất một chữ cái\.$/);
  await expect.soft(problem).toHaveCSS('background-color', 'rgb(255, 244, 239)');
  const [frame, button] = [await box(dialog), await box(save)];
  expect(button.x + button.width).toBeLessThanOrEqual(frame.x + frame.width);
  expect(patches).toHaveLength(0);
  await page.screenshot({ path: 'test-results/branch-refused-input-1280.png' });
});

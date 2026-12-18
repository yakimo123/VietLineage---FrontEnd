import { expect, test } from '@playwright/test';
import {
  answer,
  envelope,
  go,
  paged,
  recording,
  serve,
  signIn,
  technicalCodes,
  technicalWords,
  watchConsole,
} from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Intercepted API contracts only.');

const node = (id: number, fullName: string, birthYear = 1950) => ({
  id,
  fullName,
  gender: 'MALE',
  lifeStatus: 'ALIVE',
  birthYear,
  earliestBirth: `${birthYear}-01-01`,
  latestBirth: `${birthYear}-12-31`,
  earliestDeath: null,
  latestDeath: null,
  archived: false,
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

test('owner creates branch from card, expands/collapses nested slices, reconciles 409 conflict without losing draft, and archives/restores at 1280x720', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = watchConsole(page);
  const rec = recording('owner');

  type StoredBranch = {
    id: number;
    treeId: number;
    version: number;
    name: string;
    description: string | null;
    rootMemberId: number | null;
    parentBranchId: number | null;
    status: 'ACTIVE' | 'ARCHIVED';
    headUserId: number | null;
    leadershipVersion: number;
  };

  let branches: StoredBranch[] = [];
  const createPayloads: unknown[] = [];
  const patchPayloads: unknown[] = [];
  let triggerConflictOnce = true;

  await serve(page, rec, {
    'GET /family-trees/3/branches': async (route, call) => {
      const statusFilter = call.query.get('status');
      const filtered = branches.filter((b) => !statusFilter || b.status === statusFilter);
      await route.fulfill({ status: 200, json: envelope(200, paged(filtered)) });
    },
    'POST /family-trees/3/branches': async (route, call) => {
      createPayloads.push(call.body);
      const body = call.body as {
        name: string;
        description: string | null;
        rootMemberId: number | null;
        parentBranchId: number | null;
      };
      const created: StoredBranch = {
        id: 14,
        treeId: 3,
        version: 0,
        name: body.name,
        description: body.description,
        rootMemberId: body.rootMemberId,
        parentBranchId: body.parentBranchId,
        status: 'ACTIVE',
        headUserId: null,
        leadershipVersion: 0,
      };
      const childBranch: StoredBranch = {
        id: 15,
        treeId: 3,
        version: 0,
        name: 'Chi con Đông Tộc',
        description: null,
        rootMemberId: 130,
        parentBranchId: 14,
        status: 'ACTIVE',
        headUserId: null,
        leadershipVersion: 0,
      };
      branches = [created, childBranch];
      // HTTP 201 while envelope.status is 200 (exact BE behavior)
      await route.fulfill({
        status: 201,
        json: { status: 200, message: 'Success', data: created },
      });
    },
    'GET /family-trees/3/branches/14': async (route) => {
      const target = branches.find((b) => b.id === 14)!;
      await route.fulfill({ status: 200, json: envelope(200, target) });
    },
    'PATCH /family-trees/3/branches/14': async (route, call) => {
      patchPayloads.push(call.body);
      const body = call.body as Record<string, unknown>;
      const target = branches.find((b) => b.id === 14)!;
      if (triggerConflictOnce) {
        triggerConflictOnce = false;
        target.version = 2;
        target.description = 'Ghi chú vừa được cập nhật ở phiên khác';
        await route.fulfill({
          status: 409,
          json: envelope(409, null, 'VERSION_CONFLICT'),
        });
        return;
      }
      expect(body.expectedVersion).toBe(target.version);
      if ('name' in body) target.name = body.name as string;
      if ('description' in body) target.description = (body.description as string | null) ?? null;
      if ('status' in body) target.status = body.status as 'ACTIVE' | 'ARCHIVED';
      target.version += 1;
      await route.fulfill({ status: 200, json: envelope(200, { ...target }) });
    },
    'GET /family-trees/3/branch-graph': async (route, call) => {
      expect([...call.query.keys()].sort()).toEqual(['depth', 'maxEdges', 'maxNodes']);
      expect(call.query.get('depth')).toBe('2');
      expect(call.query.get('maxNodes')).toBe('200');
      expect(call.query.get('maxEdges')).toBe('400');
      await route.fulfill({
        status: 200,
        json: envelope(200, {
          branchId: null,
          branchVersion: null,
          graph: {
            treeId: 3,
            version: 25,
            focusMemberId: null,
            direction: 'DESCENDANTS',
            depth: 2,
            nodes: [node(1, 'Cụ Thủy Tổ', 1910), node(9, 'Ông Trưởng Chi', 1940)],
            edges: [edge(501, 1, 9)],
            limitReached: false,
            hasMore: true,
            completeness: 'SCOPE_COMPLETE',
          },
          branches: branches
            .filter((b) => b.id === 14 && b.status === 'ACTIVE')
            .map((b) => ({
              branchId: b.id,
              version: b.version,
              name: b.name,
              rootMemberId: 9,
              parentBranchId: null,
              collapsed: true,
              expandable: true,
            })),
        }),
      });
    },
    'GET /family-trees/3/branches/14/graph': async (route, call) => {
      expect([...call.query.keys()].sort()).toEqual([
        'depth',
        'expectedVersion',
        'maxEdges',
        'maxNodes',
      ]);
      expect(call.query.get('depth')).toBe('2');
      expect(call.query.get('expectedVersion')).toBe('25');
      const mainBranch = branches.find((b) => b.id === 14)!;
      await route.fulfill({
        status: 200,
        json: envelope(200, {
          branchId: 14,
          branchVersion: mainBranch.version,
          graph: {
            treeId: 3,
            version: 25,
            focusMemberId: 9,
            direction: 'DESCENDANTS',
            depth: 4,
            nodes: [node(9, 'Ông Trưởng Chi', 1940), node(130, 'Ông Đời Thứ Ba', 1968)],
            edges: [edge(502, 9, 130)],
            limitReached: false,
            hasMore: true,
            completeness: 'SCOPE_COMPLETE',
          },
          branches: [
            {
              branchId: 14,
              version: mainBranch.version,
              name: mainBranch.name,
              rootMemberId: 9,
              parentBranchId: null,
              collapsed: false,
              expandable: false,
            },
            {
              branchId: 15,
              version: 0,
              name: 'Chi con Đông Tộc',
              rootMemberId: 130,
              parentBranchId: 14,
              collapsed: true,
              expandable: true,
            },
          ],
        }),
      });
    },
    'GET /family-trees/3/branches/15/graph': async (route) => {
      await route.fulfill({
        status: 200,
        json: envelope(200, {
          branchId: 15,
          branchVersion: 0,
          graph: {
            treeId: 3,
            version: 25,
            focusMemberId: 130,
            direction: 'DESCENDANTS',
            depth: 4,
            nodes: [node(130, 'Ông Đời Thứ Ba', 1968), node(140, 'Cháu Đời Thứ Tư', 1995)],
            edges: [edge(503, 130, 140)],
            limitReached: false,
            hasMore: false,
            completeness: 'SCOPE_COMPLETE',
          },
          branches: [
            {
              branchId: 15,
              version: 0,
              name: 'Chi con Đông Tộc',
              rootMemberId: 130,
              parentBranchId: 14,
              collapsed: false,
              expandable: false,
            },
          ],
        }),
      });
    },
  });

  await signIn(page, rec);
  await go(page, '/tree');
  await expect(page.getByRole('heading', { level: 1, name: 'Cây gia phả' })).toBeVisible();

  // Open member menu on member #9 and create branch anchored at #9
  const member9Tool = page.locator('#api-tree-member-9 ~ .api-tree-card-tool').first();
  const anyCardTool = page.locator('.api-tree-card-tool').first();
  if ((await member9Tool.count()) > 0) await member9Tool.click();
  else await anyCardTool.click();

  await page.getByRole('menuitem', { name: 'Tạo chi tại người này', exact: true }).click();
  const createDialog = page.getByRole('dialog', { name: /Tạo chi mới trên/ });
  await createDialog.getByLabel(/Tên chi/).fill('Chi cả');
  await createDialog.getByLabel(/Mô tả chi/).fill('Nhánh trưởng tại quê gốc');
  await createDialog.getByRole('button', { name: 'Tạo chi', exact: true }).click();

  expect(createPayloads).toHaveLength(1);
  expect(Object.keys(createPayloads[0] as object).sort()).toEqual([
    'description',
    'name',
    'parentBranchId',
    'rootMemberId',
  ]);
  await expect(page.getByText(/Đã tạo chi “Chi cả”/)).toBeVisible();

  // Tree switched to branch mode and displays collapsed Chi cả marker
  await expect(page.getByRole('button', { name: 'Mở Chi cả' })).toBeVisible();
  await page.getByRole('button', { name: 'Tùy chọn hiển thị', exact: true }).click();
  const branchShortcut = page
    .getByRole('group', { name: 'Các chi trong sơ đồ' })
    .getByRole('button', { name: /Chi cả/ });
  await expect(branchShortcut).toHaveAttribute('aria-pressed', 'false');
  await branchShortcut.click();

  // Nested Chi con Đông Tộc appears; Chi cả still shows Thu gọn despite expandable=false!
  await expect(page.getByRole('button', { name: 'Thu gọn Chi cả' })).toBeVisible();
  await expect(branchShortcut).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Mở Chi con Đông Tộc' })).toBeVisible();
  await page.getByRole('button', { name: 'Mở Chi con Đông Tộc' }).click();
  await expect(page.getByText('Cháu Đời Thứ Tư')).toBeVisible();

  // Collapse parent Chi cả -> removes both Chi cả slice and nested Chi con slice!
  await page.getByRole('button', { name: 'Thu gọn Chi cả' }).click();
  await expect(page.getByText('Cháu Đời Thứ Tư')).toHaveCount(0);
  await expect(page.getByText('Ông Đời Thứ Ba')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mở Chi cả' })).toBeVisible();
  await page.getByRole('button', { name: 'Tùy chọn hiển thị', exact: true }).click();
  await expect(branchShortcut).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');

  // Open detail drawer from marker info button -> edit -> test 409 conflict draft preservation
  await page.getByRole('button', { name: 'Chi tiết Chi cả' }).click();
  const detailDrawer = page.getByRole('dialog', { name: 'Chi tiết: Chi cả' });
  await detailDrawer.getByRole('button', { name: 'Sửa tên, điểm neo & chi cha' }).click();

  const editDialog = page.getByRole('dialog', { name: 'Chỉnh sửa chi: Chi cả' });
  await editDialog.getByLabel(/Tên chi/).fill('Chi trưởng');
  await editDialog.getByLabel(/Mô tả chi/).fill('');
  await editDialog.getByRole('button', { name: 'Lưu cập nhật chi' }).click();

  // 409 conflict preserves draft and shows latest stored description
  await expect(editDialog.getByText('Ghi chú vừa được cập nhật ở phiên khác')).toBeVisible();
  await expect(editDialog.getByLabel(/Tên chi/)).toHaveValue('Chi trưởng');
  await editDialog.getByRole('button', { name: 'Giữ bản nháp của tôi để lưu tiếp' }).click();
  await editDialog.getByRole('button', { name: 'Lưu cập nhật chi' }).click();

  expect(patchPayloads).toEqual([
    { expectedVersion: 0, name: 'Chi trưởng', description: null },
    { expectedVersion: 2, name: 'Chi trưởng', description: null },
  ]);
  await expect(page.getByText('Đã cập nhật thông tin chi “Chi trưởng”.')).toBeVisible();

  // Archive and restore branch
  await page.getByRole('button', { name: 'Chi tiết Chi trưởng' }).click();
  await page
    .getByRole('dialog', { name: 'Chi tiết: Chi trưởng' })
    .getByRole('button', { name: 'Lưu trữ chi' })
    .click();
  await page
    .getByRole('dialog', { name: 'Lưu trữ chi “Chi trưởng”?' })
    .getByRole('button', { name: 'Lưu trữ chi' })
    .click();
  await expect(page.getByText(/Đã lưu trữ chi\./)).toBeVisible();

  await page.getByRole('button', { name: 'Khôi phục chi' }).click();
  await page
    .getByRole('dialog', { name: 'Khôi phục chi “Chi trưởng”?' })
    .getByRole('button', { name: 'Khôi phục chi' })
    .click();
  await expect(page.getByText('Đã khôi phục chi về trạng thái Đang hoạt động.')).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('tree with anchored branches opens in full-tree view until selected and owner appoints branch head using leadershipVersion (HTTP 204)', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = watchConsole(page);
  const rec = recording('owner');
  let headUserId: number | null = null;
  let leadershipVersion = 2;
  let branchVersion = 5;
  let branchGraphCalls = 0;
  const appointCalls: unknown[] = [];

  await serve(page, rec, {
    'GET /family-trees/3/graph': answer(200, {
      treeId: 3,
      version: 25,
      focusMemberId: null,
      direction: 'FAMILY',
      depth: 0,
      nodes: [node(1, 'Cụ Tổ', 1910), node(9, 'Ông Trưởng Chi', 1940)],
      edges: [edge(501, 1, 9)],
      limitReached: false,
      hasMore: false,
      completeness: 'SCOPE_COMPLETE',
    }),
    'GET /clans/3/events/responsible-candidates': answer(
      200,
      paged([{ userId: 90, fullName: 'Nguyễn Đình Minh Quân' }]),
    ),
    'GET /family-trees/3/branches': async (route) => {
      await route.fulfill({
        status: 200,
        json: envelope(
          200,
          paged([
            {
              id: 14,
              treeId: 3,
              version: branchVersion,
              name: 'Chi cả',
              description: 'Chi lớn 8 đời',
              rootMemberId: 9,
              parentBranchId: null,
              status: 'ACTIVE',
              headUserId,
              leadershipVersion,
            },
          ]),
        ),
      });
    },
    'GET /family-trees/3/branches/14': async (route) => {
      await route.fulfill({
        status: 200,
        json: envelope(200, {
          id: 14,
          treeId: 3,
          version: branchVersion,
          name: 'Chi cả',
          description: 'Chi lớn 8 đời',
          rootMemberId: 9,
          parentBranchId: null,
          status: 'ACTIVE',
          headUserId,
          leadershipVersion,
        }),
      });
    },
    'PUT /clans/3/succession/branch-heads/14': async (route, call) => {
      appointCalls.push(call.body);
      const body = call.body as { expectedVersion: number; candidateUserId: number };
      headUserId = body.candidateUserId;
      leadershipVersion = body.expectedVersion + 1;
      branchVersion += 1;
      await route.fulfill({ status: 204, body: '' });
    },
    'GET /family-trees/3/branch-graph': async (route) => {
      branchGraphCalls += 1;
      await route.fulfill({
        status: 200,
        json: envelope(200, {
          branchId: null,
          branchVersion: null,
          graph: {
            treeId: 3,
            version: 25,
            focusMemberId: null,
            direction: 'DESCENDANTS',
            depth: 5,
            nodes: [node(1, 'Cụ Tổ', 1910), node(9, 'Ông Trưởng Chi', 1940)],
            edges: [edge(501, 1, 9)],
            limitReached: false,
            hasMore: true,
            completeness: 'SCOPE_COMPLETE',
          },
          branches: [
            {
              branchId: 14,
              version: branchVersion,
              name: 'Chi cả',
              rootMemberId: 9,
              parentBranchId: null,
              collapsed: true,
              expandable: true,
            },
          ],
        }),
      });
    },
  });

  await signIn(page, rec);
  await go(page, '/tree');

  const scope = page.getByLabel('Phạm vi hiển thị');
  await expect(scope).toHaveValue('all');
  await expect(page.getByText('Ông Trưởng Chi', { exact: true }).first()).toBeVisible();
  expect(branchGraphCalls).toBe(0);
  await scope.selectOption('BRANCHES');
  // Branch view remains available on request.
  await expect(
    page.getByRole('region', { name: 'Phạm vi xem theo chi' }).getByText('Gốc + 2 đời'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mở Chi cả' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('branch-canvas-1280x720.png') });

  await page.getByRole('button', { name: 'Chi tiết Chi cả' }).click();
  const drawer = page.getByRole('dialog', { name: 'Chi tiết: Chi cả' });
  const rights = drawer.getByRole('region', { name: 'Quyền quản lý trưởng chi' });
  await expect(rights).toContainText('Chưa xác định được quyền quản lý của trưởng chi.');
  await expect(rights).not.toContainText('Chưa cấp quyền');
  await expect(rights.getByRole('button', { name: 'Tải lại' })).toBeVisible();
  await drawer.getByRole('button', { name: 'Bổ nhiệm trưởng chi' }).click();
  await drawer.getByLabel('Tài khoản nhận chức danh trưởng chi').selectOption('90');
  await drawer.getByRole('button', { name: 'Xác nhận bổ nhiệm' }).click();

  // Must send leadershipVersion (2), NEVER branch.version (5)!
  expect(appointCalls).toEqual([{ expectedVersion: 2, candidateUserId: 90 }]);
  await expect(drawer.getByText('Nguyễn Đình Minh Quân')).toBeVisible();
  await expect(drawer.getByText(/đợt chức danh/i)).toHaveCount(0);

  await drawer.getByRole('button', { name: 'Đóng hộp thoại' }).click();
  const visibleCopy = await page.locator('main').innerText();
  expect(visibleCopy).not.toMatch(technicalWords);
  expect(visibleCopy).not.toMatch(technicalCodes);
  expect(errors).toEqual([]);
});

test('manager and branch head remain read-only for branch management, unanchored branch has no canvas expand button, and graph.version mismatch resyncs cleanly', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = watchConsole(page);
  const rec = recording('member');
  const me = rec.meta.user.id;
  const baseClan = (rec.reads['/clans/3']!.body as { data: Record<string, unknown> }).data;
  let overviewCalls = 0;

  await serve(page, rec, {
    // Even with all three manager flags true AND being headUserId, user is NOT clan owner!
    'GET /clans/3': answer(200, {
      ...baseClan,
      canManageMemberProfiles: true,
      canManageEvents: true,
      canManagePosts: true,
    }),
    'GET /family-trees/3/branches': answer(
      200,
      paged([
        {
          id: 14,
          treeId: 3,
          version: 1,
          name: 'Chi cả',
          description: null,
          rootMemberId: 9,
          parentBranchId: null,
          status: 'ACTIVE',
          headUserId: me,
          leadershipVersion: 1,
        },
        {
          id: 19,
          treeId: 3,
          version: 0,
          name: 'Chi chưa gắn gốc',
          description: 'Chưa xác định người gốc',
          rootMemberId: null,
          parentBranchId: null,
          status: 'ACTIVE',
          headUserId: null,
          leadershipVersion: 0,
        },
      ]),
    ),
    'GET /family-trees/3/branches/14': answer(200, {
      id: 14,
      treeId: 3,
      version: 1,
      name: 'Chi cả',
      description: null,
      rootMemberId: 9,
      parentBranchId: null,
      status: 'ACTIVE',
      headUserId: me,
      leadershipVersion: 1,
    }),
    'GET /family-trees/3/branch-graph': async (route) => {
      overviewCalls += 1;
      const treeVer = overviewCalls === 1 ? 25 : 26;
      await route.fulfill({
        status: 200,
        json: envelope(200, {
          branchId: null,
          branchVersion: null,
          graph: {
            treeId: 3,
            version: treeVer,
            focusMemberId: null,
            direction: 'DESCENDANTS',
            depth: 5,
            nodes: [node(1, 'Cụ Tổ', 1910), node(9, 'Ông Trưởng Chi', 1940)],
            edges: [edge(501, 1, 9)],
            limitReached: overviewCalls > 1,
            hasMore: true,
            completeness: overviewCalls > 1 ? 'LIMIT_REACHED' : 'SCOPE_COMPLETE',
          },
          branches: [
            {
              branchId: 14,
              version: 1,
              name: 'Chi cả',
              rootMemberId: 9,
              parentBranchId: null,
              collapsed: true,
              expandable: true,
            },
          ],
        }),
      });
    },
    'GET /family-trees/3/branches/14/graph': async (route) => {
      // Always returns version 26: first expand sees mismatch (26 !== 25), triggers overview resync & clean re-expand!
      await route.fulfill({
        status: 200,
        json: envelope(200, {
          branchId: 14,
          branchVersion: 1,
          graph: {
            treeId: 3,
            version: 26,
            focusMemberId: 9,
            direction: 'DESCENDANTS',
            depth: 4,
            nodes: [node(9, 'Ông Trưởng Chi', 1940), node(130, 'Con Ông Trưởng Chi', 1970)],
            edges: [edge(502, 9, 130)],
            limitReached: false,
            hasMore: false,
            completeness: 'SCOPE_COMPLETE',
          },
          branches: [
            {
              branchId: 14,
              version: 1,
              name: 'Chi cả',
              rootMemberId: 9,
              parentBranchId: null,
              collapsed: false,
              expandable: false,
            },
          ],
        }),
      });
    },
  });

  await signIn(page, rec);
  await go(page, '/tree');

  // Unanchored branch 19 has NO marker on canvas; SCOPE_COMPLETE + hasMore=true shows honest partial note
  await page.getByLabel('Phạm vi hiển thị').selectOption('BRANCHES');
  await expect(page.getByText(/Còn phần chưa tải/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Chi chưa gắn gốc/ })).toHaveCount(0);

  // Reading navigation is available to members, management remains owner-only.
  await page.getByRole('button', { name: 'Các chi', exact: true }).click();
  const directory = page.getByRole('complementary', { name: 'Danh sách chi được phép xem' });
  await expect(directory.getByRole('button', { name: 'Tạo chi mới' })).toHaveCount(0);
  await expect(directory.getByText('Chưa có người gốc')).toBeVisible();
  await page.getByRole('button', { name: 'Đóng danh sách chi' }).click();
  await page.getByRole('button', { name: 'Chi tiết Chi cả' }).click();
  const detailDrawer = page.getByRole('dialog', { name: 'Chi tiết: Chi cả' });
  await expect(detailDrawer.getByRole('button', { name: /Sửa tên/ })).toHaveCount(0);
  await expect(detailDrawer.getByRole('button', { name: /Lưu trữ chi/ })).toHaveCount(0);
  await expect(detailDrawer.getByRole('button', { name: /Bổ nhiệm/ })).toHaveCount(0);
  await detailDrawer.getByRole('button', { name: 'Đóng hộp thoại' }).click();

  // Expand Chi cả -> detects graph.version mismatch (25 vs 26), reloads overview (26, limitReached=true), and merges v26 slice!
  await page.getByRole('button', { name: 'Mở Chi cả' }).click();
  await expect(page.getByText('Con Ông Trưởng Chi')).toBeVisible();
  expect(overviewCalls).toBe(2);
  await expect(page.getByText(/Đang chạm giới hạn tải:/)).toBeVisible();
  expect(errors).toEqual([]);
});

test('dedicated sidebar tab /branches manages branches across trees, archives/restores, and opens branch on tree canvas', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = watchConsole(page);
  const rec = recording('owner');

  type StoredBranch = {
    id: number;
    treeId: number;
    version: number;
    name: string;
    description: string | null;
    rootMemberId: number | null;
    parentBranchId: number | null;
    status: 'ACTIVE' | 'ARCHIVED';
    headUserId: number | null;
    leadershipVersion: number;
  };
  const branches: StoredBranch[] = [
    {
      id: 14,
      treeId: 3,
      version: 1,
      name: 'Chi cả',
      description: 'Nhánh trưởng tại quê gốc',
      rootMemberId: 9,
      parentBranchId: null,
      status: 'ACTIVE',
      headUserId: null,
      leadershipVersion: 0,
    },
  ];
  const patchCalls: unknown[] = [];

  await serve(page, rec, {
    'GET /family-trees/3/branches': async (route) => {
      const url = new URL(route.request().url());
      const status = url.searchParams.get('status');
      const filtered = branches.filter((item) => !status || item.status === status);
      await route.fulfill({ status: 200, json: envelope(200, paged(filtered)) });
    },
    'POST /family-trees/3/branches': async (route, call) => {
      const body = call.body as {
        name: string;
        description?: string;
        rootMemberId?: number;
        parentBranchId?: number;
      };
      const created: StoredBranch = {
        id: 22,
        treeId: 3,
        version: 0,
        name: body.name,
        description: body.description ?? null,
        rootMemberId: body.rootMemberId ?? null,
        parentBranchId: body.parentBranchId ?? null,
        status: 'ACTIVE',
        headUserId: null,
        leadershipVersion: 0,
      };
      branches.push(created);
      await route.fulfill({ status: 201, json: envelope(200, created) });
    },
    'PATCH /family-trees/3/branches/22': async (route, call) => {
      patchCalls.push(call.body);
      const body = call.body as { expectedVersion: number; status?: 'ACTIVE' | 'ARCHIVED' };
      const target = branches.find((item) => item.id === 22)!;
      if (body.status) target.status = body.status;
      target.version = body.expectedVersion + 1;
      await route.fulfill({ status: 200, json: envelope(200, target) });
    },
    'GET /family-trees/3/branch-graph': answer(200, {
      branchId: null,
      branchVersion: null,
      graph: {
        treeId: 3,
        version: 10,
        focusMemberId: null,
        direction: 'DESCENDANTS',
        depth: 5,
        nodes: [node(1, 'Cụ Tổ', 1910), node(9, 'Ông Trưởng Chi', 1940)],
        edges: [edge(501, 1, 9)],
        limitReached: false,
        hasMore: true,
        completeness: 'SCOPE_COMPLETE',
      },
      branches: [
        {
          branchId: 14,
          version: 1,
          name: 'Chi cả',
          rootMemberId: 9,
          parentBranchId: null,
          collapsed: true,
          expandable: true,
        },
      ],
    }),
  });

  await signIn(page, rec);
  const sidebar = page.locator('aside.desktop-sidebar');
  await sidebar.getByRole('link', { name: 'Quản lý chi', exact: true }).click();
  await expect(page).toHaveURL(/\/branches$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Quản lý chi gia phả' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Chi cả' })).toBeVisible();

  // Create a sub-branch directly from the dedicated /branches page
  await page.getByRole('button', { name: 'Tạo chi mới' }).click();
  const createDialog = page.getByRole('dialog', { name: /Tạo chi mới/ });
  await expect(createDialog).toHaveCSS('border-radius', '12px');
  await createDialog.getByLabel(/Tên chi/).fill('Chi thứ hai');
  await createDialog.getByLabel(/Chi cha trong cùng cây/).selectOption('14');
  await createDialog.getByRole('button', { name: 'Tạo chi' }).click();
  await expect(page.getByText(/Đã tạo chi “Chi thứ hai”/)).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Chi thứ hai' })).toBeVisible();

  // Archive and verify badge updates immediately without leaving /branches
  await page.getByRole('button', { name: 'Lưu trữ Chi thứ hai' }).click();
  const confirmArchive = page.getByRole('dialog', { name: /Lưu trữ chi “Chi thứ hai”/ });
  await confirmArchive.getByRole('button', { name: 'Lưu trữ chi' }).click();
  expect(patchCalls).toEqual([{ expectedVersion: 0, status: 'ARCHIVED' }]);
  await expect(page.getByText(/Đã lưu trữ chi “Chi thứ hai”/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Khôi phục Chi thứ hai' })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const visibleCopy = await page.locator('main').innerText();
  expect(visibleCopy).not.toMatch(technicalWords);
  expect(visibleCopy).not.toMatch(technicalCodes);

  // Jump straight to the tree canvas focused on Chi cả
  await page.getByRole('button', { name: 'Xem trên sơ đồ' }).first().click();
  await expect(page).toHaveURL(/\/tree\?.*view=branches.*branchId=14/);
  expect(errors).toEqual([]);
});

test('10/12 continuation & root cursor: avoids full-tree snapshot, paginates cursor 0 -> next -> null, loads disconnected roots, and discards stale cursors on 409', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = watchConsole(page);
  const rec = recording('member');
  let fullGraphCalls = 0;
  let siblingOrderCalls = 0;
  let treeVersion = 25;
  const expandQueries: string[] = [];
  const rootQueries: string[] = [];

  await serve(page, rec, {
    'GET /family-trees/3/graph': async (route) => {
      fullGraphCalls += 1;
      await route.fulfill({
        status: 200,
        json: envelope(200, {
          treeId: 3,
          version: treeVersion,
          focusMemberId: null,
          direction: 'FAMILY',
          depth: 0,
          nodes: [node(1, 'Cụ Tổ', 1910)],
          edges: [],
          limitReached: false,
          hasMore: false,
          completeness: 'SCOPE_COMPLETE',
        }),
      });
    },
    'GET /family-trees/3/sibling-orders': async (route) => {
      siblingOrderCalls += 1;
      await route.fulfill({ status: 200, json: envelope(200, paged([])) });
    },
    'GET /family-trees/3/branches': answer(
      200,
      paged([
        {
          id: 14,
          treeId: 3,
          version: 1,
          name: 'Chi cả',
          description: null,
          rootMemberId: 9,
          parentBranchId: null,
          status: 'ACTIVE',
          headUserId: null,
          leadershipVersion: 0,
        },
      ]),
    ),
    'GET /family-trees/3/branch-graph': async (route, call) => {
      rootQueries.push(call.query.toString());
      const afterRootId = Number(call.query.get('afterRootId') ?? '0');
      if (afterRootId === 50) {
        expect(call.query.get('expectedVersion')).toBe('25');
        await route.fulfill({
          status: 200,
          json: envelope(200, {
            branchId: null,
            branchVersion: null,
            graph: {
              treeId: 3,
              version: treeVersion,
              focusMemberId: null,
              direction: 'DESCENDANTS',
              depth: 2,
              nodes: [node(80, 'Cụ Nhánh Rời Thứ Hai', 1915)],
              edges: [],
              limitReached: false,
              hasMore: false,
              completeness: 'SCOPE_COMPLETE',
            },
            branches: [],
            continuations: [
              {
                memberId: 80,
                childrenAfterRelationshipId: 10,
                partnersAfterRelationshipId: null,
              },
            ],
            nextRootAfterId: null,
            expansion: null,
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        json: envelope(200, {
          branchId: null,
          branchVersion: null,
          graph: {
            treeId: 3,
            version: treeVersion,
            focusMemberId: null,
            direction: 'DESCENDANTS',
            depth: 2,
            nodes: [
              node(1, 'Cụ Tổ Gốc Đầu', 1910),
              node(9, 'Ông Trưởng Chi', 1940),
              node(20, 'Ông Chưa Gắn Chi', 1945),
            ],
            edges: [edge(501, 1, 9), edge(502, 1, 20)],
            limitReached: false,
            hasMore: true,
            completeness: 'SCOPE_COMPLETE',
          },
          branches: [
            {
              branchId: 14,
              version: 1,
              name: 'Chi cả',
              rootMemberId: 9,
              parentBranchId: null,
              collapsed: true,
              expandable: true,
            },
          ],
          continuations:
            treeVersion === 25
              ? [
                  // Cursor 0 is valid!
                  {
                    memberId: 20,
                    childrenAfterRelationshipId: 0,
                    partnersAfterRelationshipId: 0,
                  },
                ]
              : [],
          nextRootAfterId: treeVersion === 25 ? 50 : null,
          expansion: null,
        }),
      });
    },
    'GET /family-trees/3/branch-graph/members/20/expand': async (route, call) => {
      expandQueries.push(call.query.toString());
      expect([...call.query.keys()].sort()).toEqual([
        'afterRelationshipId',
        'expectedVersion',
        'kind',
        'limit',
      ]);
      const kind = call.query.get('kind');
      const cursor = Number(call.query.get('afterRelationshipId'));

      if (kind === 'PARTNERS') {
        await route.fulfill({
          status: 200,
          json: envelope(200, {
            branchId: null,
            branchVersion: null,
            graph: {
              treeId: 3,
              version: 25,
              focusMemberId: 20,
              direction: 'DESCENDANTS',
              depth: 1,
              nodes: [node(20, 'Ông Chưa Gắn Chi', 1945), node(21, 'Bà Phối Ngẫu', 1948)],
              edges: [
                {
                  ...edge(610, 20, 21),
                  type: 'SPOUSE',
                  kind: null,
                  role: null,
                  partnershipState: 'ACTIVE',
                },
              ],
              limitReached: false,
              hasMore: false,
              completeness: 'SCOPE_COMPLETE',
            },
            branches: [],
            continuations: [],
            nextRootAfterId: null,
            expansion: {
              memberId: 20,
              kind: 'PARTNERS',
              afterRelationshipId: 0,
              nextAfterRelationshipId: null,
            },
          }),
        });
        return;
      }

      if (cursor === 0) {
        await route.fulfill({
          status: 200,
          json: envelope(200, {
            branchId: null,
            branchVersion: null,
            graph: {
              treeId: 3,
              version: 25,
              focusMemberId: 20,
              direction: 'DESCENDANTS',
              depth: 1,
              nodes: [node(20, 'Ông Chưa Gắn Chi', 1945), node(22, 'Con Đầu Của Ông 20', 1972)],
              edges: [edge(601, 20, 22)],
              limitReached: false,
              hasMore: true,
              completeness: 'SCOPE_COMPLETE',
            },
            branches: [],
            continuations: [
              { memberId: 20, childrenAfterRelationshipId: 601, partnersAfterRelationshipId: 0 },
            ],
            nextRootAfterId: null,
            expansion: {
              memberId: 20,
              kind: 'CHILDREN',
              afterRelationshipId: 0,
              nextAfterRelationshipId: 601,
            },
          }),
        });
        return;
      }

      // Page 2 (cursor 601) -> finishes with null
      await route.fulfill({
        status: 200,
        json: envelope(200, {
          branchId: null,
          branchVersion: null,
          graph: {
            treeId: 3,
            version: 25,
            focusMemberId: 20,
            direction: 'DESCENDANTS',
            depth: 1,
            nodes: [node(20, 'Ông Chưa Gắn Chi', 1945), node(23, 'Con Thứ Của Ông 20', 1975)],
            edges: [edge(602, 20, 23)],
            limitReached: false,
            hasMore: false,
            completeness: 'SCOPE_COMPLETE',
          },
          branches: [],
          continuations: [],
          nextRootAfterId: null,
          expansion: {
            memberId: 20,
            kind: 'CHILDREN',
            afterRelationshipId: 601,
            nextAfterRelationshipId: null,
          },
        }),
      });
    },
    'GET /family-trees/3/branch-graph/members/80/expand': async (route) => {
      // Simulate concurrent tree modification -> 409 VERSION_CONFLICT on stale cursor!
      treeVersion = 26;
      await route.fulfill({
        status: 409,
        json: envelope(409, null, 'VERSION_CONFLICT'),
      });
    },
  });

  await signIn(page, rec);
  // Reset counters after /dashboard initial load so we measure requests triggered by /tree itself
  fullGraphCalls = 0;
  siblingOrderCalls = 0;
  await go(page, '/tree');

  // Must NOT load the full 10,000-node /graph snapshot or full /sibling-orders when branch-graph opens!
  await expect(page.getByLabel('Phạm vi hiển thị')).toHaveValue('all');
  fullGraphCalls = 0;
  siblingOrderCalls = 0;
  await page.getByLabel('Phạm vi hiển thị').selectOption('BRANCHES');
  expect(fullGraphCalls).toBe(0);
  expect(siblingOrderCalls).toBe(0);

  // Cursor 0 renders both continuation buttons on Ông Chưa Gắn Chi.
  const loadChildrenBtn = page.getByRole('button', { name: 'Tải tiếp con của Ông Chưa Gắn Chi' });
  const loadPartnersBtn = page.getByRole('button', {
    name: 'Tải tiếp phối ngẫu của Ông Chưa Gắn Chi',
  });
  await expect(loadChildrenBtn).toBeVisible();
  await expect(loadPartnersBtn).toBeVisible();

  // Page 1 (cursor=0) -> loads Con Đầu Của Ông 20, advances cursor to 601
  await loadChildrenBtn.click();
  await expect(page.getByText('Con Đầu Của Ông 20')).toBeVisible();
  await expect(loadChildrenBtn).toBeVisible();

  // Page 2 (cursor=601) -> loads Con Thứ Của Ông 20, keeps Con Đầu, and hides CHILDREN button (exhausted null)!
  await loadChildrenBtn.click();
  await expect(page.getByText('Con Thứ Của Ông 20')).toBeVisible();
  await expect(page.getByText('Con Đầu Của Ông 20')).toBeVisible();
  await expect(loadChildrenBtn).toHaveCount(0);

  // Partner cursor (0) is still active independently -> loads Bà Phối Ngẫu, then hides!
  await loadPartnersBtn.click();
  await expect(page.getByText('Bà Phối Ngẫu')).toBeVisible();
  await expect(loadPartnersBtn).toHaveCount(0);

  expect(expandQueries).toEqual([
    'kind=CHILDREN&expectedVersion=25&afterRelationshipId=0&limit=100',
    'kind=CHILDREN&expectedVersion=25&afterRelationshipId=601&limit=100',
    'kind=PARTNERS&expectedVersion=25&afterRelationshipId=0&limit=100',
  ]);

  // Disconnected root pagination via nextRootAfterId=50
  await page.getByRole('button', { name: 'Tùy chọn hiển thị', exact: true }).click();
  const loadRootsBtn = page.getByRole('button', { name: 'Tải thêm nhánh gốc khác' });
  await expect(loadRootsBtn).toBeVisible();
  await loadRootsBtn.click();
  await expect(page.getByText('Cụ Nhánh Rời Thứ Hai')).toBeVisible();
  await expect(loadRootsBtn).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Triggering 409 VERSION_CONFLICT on Cụ Nhánh Rời Thứ Hai discards all old slices/cursors and reloads v26 overview!
  await page.getByRole('button', { name: 'Tải tiếp con của Cụ Nhánh Rời Thứ Hai' }).click();
  await expect(page.getByText(/đã bỏ vị trí tải cũ và làm mới tổng quan từ đầu/)).toBeVisible();
  await expect(page.getByText('Con Đầu Của Ông 20')).toHaveCount(0);
  await expect(page.getByText('Cụ Nhánh Rời Thứ Hai')).toHaveCount(0);

  expect(fullGraphCalls).toBe(0);
  expect(siblingOrderCalls).toBe(0);
  expect(errors).toEqual([]);
});

test('archived connector nodes: member sees “Đã lưu trữ” bridge + continuation without marker or detail/edit access; owner sees branch marker and reloads restored version', async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = watchConsole(page);
  const memberRec = recording('member');
  let archivedDetailReads = 0;

  const redactedNode = (id: number) => ({
    id,
    fullName: 'Hồ sơ đã lưu trữ',
    gender: null,
    lifeStatus: null,
    birthYear: null,
    earliestBirth: null,
    latestBirth: null,
    earliestDeath: null,
    latestDeath: null,
    archived: true,
    mergedIntoId: null,
    avatarUrl: null,
  });

  await serve(page, memberRec, {
    'GET /members/50': async (route) => {
      archivedDetailReads += 1;
      await route.fulfill({ status: 403, json: envelope(403, null, 'ACCESS_DENIED') });
    },
    'GET /family-trees/3/branches': answer(
      200,
      paged([
        {
          id: 18,
          treeId: 3,
          version: 1,
          name: 'Chi khác còn mở',
          description: null,
          rootMemberId: 1,
          parentBranchId: null,
          status: 'ACTIVE',
          headUserId: null,
          leadershipVersion: 0,
        },
      ]),
    ),
    'GET /family-trees/3/branch-graph': answer(200, {
      branchId: null,
      branchVersion: null,
      graph: {
        treeId: 3,
        version: 30,
        focusMemberId: null,
        direction: 'DESCENDANTS',
        depth: 2,
        nodes: [
          node(1, 'Cụ Tổ Tuyến Chính', 1910),
          redactedNode(50),
          node(60, 'Cháu Dưới Nút Nối', 1975),
        ],
        edges: [edge(701, 1, 50), edge(702, 50, 60)],
        limitReached: false,
        hasMore: true,
        completeness: 'SCOPE_COMPLETE',
      },
      // Member does NOT receive branch marker for archived branch root 50; uses continuation instead!
      branches: [],
      continuations: [
        {
          memberId: 50,
          childrenAfterRelationshipId: 702,
          partnersAfterRelationshipId: null,
        },
      ],
      nextRootAfterId: null,
      expansion: null,
    }),
    'GET /family-trees/3/branch-graph/members/50/expand': answer(200, {
      branchId: null,
      branchVersion: null,
      graph: {
        treeId: 3,
        version: 30,
        focusMemberId: 50,
        direction: 'DESCENDANTS',
        depth: 1,
        nodes: [redactedNode(50), node(61, 'Cháu Thứ Hai Qua Nút Nối', 1978)],
        edges: [edge(703, 50, 61)],
        limitReached: false,
        hasMore: false,
        completeness: 'SCOPE_COMPLETE',
      },
      branches: [],
      continuations: [],
      nextRootAfterId: null,
      expansion: {
        memberId: 50,
        kind: 'CHILDREN',
        afterRelationshipId: 702,
        nextAfterRelationshipId: null,
      },
    }),
  });

  await signIn(page, memberRec);
  await go(page, '/tree');
  await page.getByLabel('Phạm vi hiển thị').selectOption('BRANCHES');

  const archivedCard = page.locator('#api-tree-member-50');
  await expect(archivedCard).toBeVisible();
  await expect(archivedCard).toContainText('Hồ sơ đã lưu trữ');
  await expect(archivedCard).toContainText('Đã lưu trữ');
  await expect(page.getByText('Cháu Dưới Nút Nối')).toBeVisible();
  // No card action menu button (`⋯`) for non-owner on archived connector node
  await expect(page.locator('#api-tree-member-50 + .api-tree-card-tool')).toHaveCount(0);

  // Clicking the archived connector opens info panel with family links, ZERO GET /members/50, and NO detail/edit links!
  await archivedCard.click();
  const sidePanel = page.locator('aside.genealogy-member-panel');
  await expect(sidePanel).toContainText('Đã lưu trữ');
  await expect(sidePanel.getByRole('link', { name: /Xem hồ sơ chi tiết/ })).toHaveCount(0);
  await expect(sidePanel.getByRole('link', { name: /Chỉnh sửa|Đề xuất/ })).toHaveCount(0);
  expect(archivedDetailReads).toBe(0);

  // Member expands more children directly from the archived connector node via continuation!
  await page.locator('.api-tree-continuation-btn', { hasText: 'Tải tiếp con' }).click();
  await expect(page.locator('#api-tree-member-61')).toContainText('Cháu Thứ Hai Qua Nút Nối');
  expect(errors).toEqual([]);

  // Owner context: sees branch marker at archived root, restores through real lifecycle UI, and reloads v31!
  const ownerCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const ownerPage = await ownerCtx.newPage();
  const ownerErrors = watchConsole(ownerPage);
  const ownerRec = recording('owner');
  const nativeMember9 = (isArchived: boolean, version: number) => ({
    id: 9,
    version,
    familyTreeId: 3,
    fullName: 'Ông Trưởng Chi Đã Khôi Phục',
    gender: 'MALE',
    lifeStatus: 'ALIVE',
    visibility: 'MEMBERS_ONLY',
    archived: isArchived,
    unknownName: false,
    names: [],
    userId: null,
    avatarUrl: null,
    erasurePending: false,
    directIdentifiersRemoved: false,
    mergedIntoId: null,
  });
  let restored = false;

  await serve(ownerPage, ownerRec, {
    'GET /members/9': async (route) => {
      await route.fulfill({
        status: 200,
        json: envelope(200, nativeMember9(!restored, restored ? 4 : 3)),
      });
    },
    'GET /family-members/9': async (route) => {
      await route.fulfill({
        status: 200,
        json: envelope(200, nativeMember9(!restored, restored ? 4 : 3)),
      });
    },
    'GET /family-trees/3/graph': answer(200, {
      treeId: 3,
      version: 30,
      focusMemberId: null,
      direction: 'FAMILY',
      depth: 0,
      nodes: [node(1, 'Cụ Tổ Tuyến Chính', 1910), node(9, 'Ông Trưởng Chi Đã Khôi Phục', 1942)],
      edges: [edge(701, 1, 9)],
      limitReached: false,
      hasMore: false,
      completeness: 'SCOPE_COMPLETE',
    }),
    'POST /family-trees/3/members/9/restore': async (route, call) => {
      expect(call.body).toEqual({ expectedVersion: 3 });
      restored = true;
      await route.fulfill({
        status: 200,
        json: envelope(200, nativeMember9(false, 4)),
      });
    },
    'GET /family-trees/3/branches': answer(
      200,
      paged([
        {
          id: 14,
          treeId: 3,
          version: 1,
          name: 'Chi cả',
          description: null,
          rootMemberId: 9,
          parentBranchId: null,
          status: 'ACTIVE',
          headUserId: null,
          leadershipVersion: 0,
        },
      ]),
    ),
    'GET /family-trees/3/branch-graph': async (route) => {
      await route.fulfill({
        status: 200,
        json: envelope(200, {
          branchId: null,
          branchVersion: null,
          graph: {
            treeId: 3,
            version: restored ? 31 : 30,
            focusMemberId: null,
            direction: 'DESCENDANTS',
            depth: 2,
            nodes: [
              node(1, 'Cụ Tổ Tuyến Chính', 1910),
              restored ? node(9, 'Ông Trưởng Chi Đã Khôi Phục', 1942) : redactedNode(9),
            ],
            edges: [edge(701, 1, 9)],
            limitReached: false,
            hasMore: true,
            completeness: 'SCOPE_COMPLETE',
          },
          branches: [
            {
              branchId: 14,
              version: 1,
              name: 'Chi cả',
              rootMemberId: 9,
              parentBranchId: null,
              collapsed: true,
              expandable: true,
            },
          ],
          continuations: [],
          nextRootAfterId: null,
          expansion: null,
        }),
      });
    },
  });

  await signIn(ownerPage, ownerRec);
  await go(ownerPage, '/tree');
  await ownerPage.getByLabel('Phạm vi hiển thị').selectOption('BRANCHES');

  // Owner still sees branch marker `Mở Chi cả` even while root #9 is archived
  await expect(ownerPage.getByRole('button', { name: 'Mở Chi cả' })).toBeVisible();
  await ownerPage.locator('#api-tree-member-9').click();
  const ownerPanel = ownerPage.locator('aside.genealogy-member-panel');
  await expect(ownerPanel.getByRole('link', { name: 'Quản lý & khôi phục hồ sơ' })).toBeVisible();
  await expect(ownerPanel.getByRole('link', { name: 'Chỉnh sửa hồ sơ' })).toHaveCount(0);

  // Restore via the real lifecycle page -> invalidates caches -> returning to `/tree` loads version 31!
  await ownerPanel.getByRole('link', { name: 'Quản lý & khôi phục hồ sơ' }).click();
  await ownerPage.getByRole('button', { name: 'Khôi phục hồ sơ' }).click();
  await ownerPage
    .getByRole('dialog', { name: 'Khôi phục hồ sơ?' })
    .getByRole('button', { name: 'Khôi phục', exact: true })
    .click();
  await expect(ownerPage.getByRole('button', { name: 'Lưu trữ hồ sơ' })).toBeVisible();

  await go(ownerPage, '/tree');
  await expect(ownerPage.locator('#api-tree-member-9')).toContainText(
    'Ông Trưởng Chi Đã Khôi Phục',
  );
  expect(ownerErrors).toEqual([]);
  await ownerCtx.close();
});

test('owner grants and revokes branch head management with the branch version at 1280x720', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  const branch = {
    id: 14,
    treeId: 3,
    version: 5,
    name: 'Chi cả',
    description: 'Chi tại quê gốc',
    rootMemberId: 9,
    parentBranchId: null,
    status: 'ACTIVE',
    headUserId: 21,
    leadershipVersion: 2,
    managementEnabled: false,
  };
  const writes: unknown[] = [];
  await serve(page, rec, {
    'GET /family-trees/3/branches': async (route) => {
      await route.fulfill({ status: 200, json: envelope(200, paged([branch])) });
    },
    'GET /family-trees/3/branches/14': async (route) => {
      await route.fulfill({ status: 200, json: envelope(200, branch) });
    },
    'PUT /family-trees/3/branches/14/management': async (route, call) => {
      writes.push(call.body);
      const body = call.body as { expectedVersion: number; enabled: boolean };
      expect(body.expectedVersion).toBe(branch.version);
      branch.managementEnabled = body.enabled;
      branch.version += 1;
      branch.leadershipVersion += 1;
      await route.fulfill({ status: 200, json: envelope(200, branch) });
    },
  });
  await signIn(page, rec);
  await go(page, '/branches?treeId=3&branchId=14');
  const section = page.getByRole('region', { name: 'Quyền quản lý trưởng chi' });
  await expect(section).not.toContainText('đang hoàn thiện');
  await expect(section).toContainText(
    'Sau khi được cấp quyền, trưởng chi có thể tạo và sửa sự kiện của chi này.',
  );
  await section.getByRole('button', { name: 'Cấp quyền quản lý', exact: true }).click();
  await expect(section.getByText('Đã cấp quyền', { exact: true })).toBeVisible();
  await expect(section).toContainText(
    'Trưởng chi có thể tạo và sửa sự kiện của chi này trong mục Sự kiện.',
  );
  await section.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/branch-owner-management.png' });
  await section.getByRole('button', { name: 'Thu hồi quyền quản lý', exact: true }).click();
  await expect(section.getByText('Chưa cấp quyền', { exact: true })).toBeVisible();
  expect(writes).toEqual([
    { expectedVersion: 5, enabled: true },
    { expectedVersion: 6, enabled: false },
  ]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test('granted head can edit a profile and add a child only through branch endpoints', async ({
  page,
}) => {
  const rec = recording('member');
  const branch = {
    id: 14,
    treeId: 3,
    version: 2,
    name: 'Chi cả',
    rootMemberId: 9,
    parentBranchId: null,
    status: 'ACTIVE',
    headUserId: rec.meta.user.id,
    leadershipVersion: 1,
    managementEnabled: true,
  };
  const profile = {
    ...node(9, 'Nguyễn An'),
    version: 3,
    familyTreeId: 3,
    names: [],
    unknownName: false,
    visibility: 'MEMBERS_ONLY',
    erasurePending: false,
    directIdentifiersRemoved: false,
  };
  const child = { ...profile, id: 22, fullName: 'Nguyễn Minh', version: 0 };
  let added = false;
  const path = '/family-trees/3/branches/14';
  await serve(page, rec, {
    'GET /family-trees/3/branches': answer(200, paged([branch])),
    ['GET ' + path]: answer(200, branch),
    ['GET ' + path + '/graph']: async (route) => {
      await route.fulfill({
        status: 200,
        json: envelope(200, {
          branchId: 14,
          branchVersion: 2,
          branches: [],
          graph: {
            treeId: 3,
            version: added ? 12 : 11,
            direction: 'DESCENDANTS',
            depth: 2,
            nodes: added ? [profile, child] : [profile],
            edges: added ? [edge(3, 9, 22)] : [],
            hasMore: false,
            limitReached: false,
            completeness: 'SCOPE_COMPLETE',
          },
        }),
      });
    },
    'GET /family-members/9': async (route) => {
      await route.fulfill({ status: 200, json: envelope(200, profile) });
    },
    'GET /family-members/22': answer(200, child),
    ['PATCH ' + path + '/members/9']: async (route, call) => {
      expect(call.body).toEqual({ expectedVersion: 3, fullName: 'Nguyễn Văn An' });
      profile.fullName = 'Nguyễn Văn An';
      profile.version++;
      await route.fulfill({ status: 200, json: envelope(200, profile) });
    },
    ['POST ' + path + '/members']: async (route, call) => {
      expect(call.body).toMatchObject({
        expectedTreeVersion: 11,
        member: { familyTreeId: 3, fullName: 'Nguyễn Minh' },
        parentMemberId: 9,
        parentageKind: 'ADOPTIVE',
        parentRole: 'FATHER',
        sourceNote: 'Sổ gia đình',
      });
      added = true;
      await route.fulfill({ status: 201, json: envelope(201, child) });
    },
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await signIn(page, rec);
  await go(page, '/branches?treeId=3&branchId=14');
  await expect(page.getByText('Chỉnh sửa gia phả trong chi', { exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Xem chi trên sơ đồ' }).click();
  await page.getByRole('button', { name: 'Thao tác với Nguyễn An', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Sửa hồ sơ trong chi', exact: true }).click();
  await page.getByLabel('Họ tên trên hồ sơ').fill('Nguyễn Văn An');
  await page.getByRole('button', { name: 'Lưu trên cây' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Thao tác với Nguyễn Văn An', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Thêm con', exact: true }).click();
  await page.getByRole('combobox', { name: 'Là con', exact: true }).selectOption('ADOPTIVE');
  await page.getByRole('combobox', { name: 'Mẹ', exact: true }).selectOption('none');
  await page.getByLabel('Họ và tên *', { exact: true }).fill('Nguyễn Minh');
  await page.getByRole('button', { name: /Thông tin thêm/ }).click();
  await page.getByRole('textbox', { name: /Nguồn thông tin quan hệ/ }).fill('Sổ gia đình');
  await page.getByRole('button', { name: 'Thêm vào gia phả', exact: true }).click();
  await expect.poll(() => added).toBe(true);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

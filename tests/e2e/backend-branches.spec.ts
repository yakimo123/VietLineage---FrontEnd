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
      expect(call.query.get('depth')).toBe('5');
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
      expect([...call.query.keys()].sort()).toEqual(['depth', 'maxEdges', 'maxNodes']);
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
  await page.getByRole('button', { name: 'Mở Chi cả' }).click();

  // Nested Chi con Đông Tộc appears; Chi cả still shows Thu gọn despite expandable=false!
  await expect(page.getByRole('button', { name: 'Thu gọn Chi cả' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mở Chi con Đông Tộc' })).toBeVisible();
  await page.getByRole('button', { name: 'Mở Chi con Đông Tộc' }).click();
  await expect(page.getByText('Cháu Đời Thứ Tư')).toBeVisible();

  // Collapse parent Chi cả -> removes both Chi cả slice and nested Chi con slice!
  await page.getByRole('button', { name: 'Thu gọn Chi cả' }).click();
  await expect(page.getByText('Cháu Đời Thứ Tư')).toHaveCount(0);
  await expect(page.getByText('Ông Đời Thứ Ba')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mở Chi cả' })).toBeVisible();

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

test('tree with anchored active branch auto-opens in 6-generation branch view and owner appoints branch head using leadershipVersion (HTTP 204)', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = watchConsole(page);
  const rec = recording('owner');
  let headUserId: number | null = null;
  let leadershipVersion = 2;
  let branchVersion = 5;
  const appointCalls: unknown[] = [];

  await serve(page, rec, {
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
    'GET /family-trees/3/branch-graph': answer(200, {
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

  await signIn(page, rec);
  await go(page, '/tree');

  // Auto-switched to Theo chi (thu gọn) showing 6 generations (depth=5)
  await expect(page.getByText(/Xem theo chi: tổng quan tối đa 6 đời/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mở Chi cả' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('branch-canvas-1280x720.png') });

  await page.getByRole('button', { name: 'Chi tiết Chi cả' }).click();
  const drawer = page.getByRole('dialog', { name: 'Chi tiết: Chi cả' });
  await drawer.getByRole('button', { name: 'Bổ nhiệm trưởng chi' }).click();
  await drawer.getByLabel('Tài khoản nhận chức danh trưởng chi').selectOption('90');
  await drawer.getByRole('button', { name: 'Xác nhận bổ nhiệm' }).click();

  // Must send leadershipVersion (2), NEVER branch.version (5)!
  expect(appointCalls).toEqual([{ expectedVersion: 2, candidateUserId: 90 }]);
  await expect(drawer.getByText('Nguyễn Đình Minh Quân')).toBeVisible();
  await expect(drawer.getByText(/đợt chức danh #3/)).toBeVisible();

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
  await expect(
    page.getByText(/Còn chi đang thu gọn hoặc nhánh vượt độ sâu hiện tại/),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Chi chưa gắn gốc/ })).toHaveCount(0);

  // Open Branch Manager drawer -> no create button for non-owner manager; unanchored branch says "Chưa có điểm neo khả dụng"
  await page.getByRole('button', { name: /Chi gia phả/ }).click();
  const listDrawer = page.getByRole('dialog', { name: /Chi gia phả ·/ });
  await expect(listDrawer.getByRole('button', { name: 'Tạo chi mới' })).toHaveCount(0);
  await expect(listDrawer.getByText('Chưa có điểm neo khả dụng')).toBeVisible();
  await listDrawer.getByRole('button', { name: 'Chi tiết' }).first().click();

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

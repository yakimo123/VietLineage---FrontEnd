import { expect, test } from '@playwright/test';
import {
  answer,
  envelope,
  go,
  paged,
  recording,
  serve,
  signIn,
  type Handler,
} from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'API contract replay only.');

const base = '/genealogy-imports';
const path = base + '/91';
const hash = 'a'.repeat(64);
const source = { id: 101, fullName: 'Nguyễn Phúc An' };
const target = { id: 201, fullName: 'Nguyễn Phúc Bình' };
const root = { id: 102, fullName: 'Nguyễn Phúc Cường' };
const fields = [
  'fullName',
  'gender',
  'birthDate',
  'deathDate',
  'deathAnniversary',
  'lifeStatus',
  'unknownName',
];
const node = { ...target, archived: false, gender: 'MALE', lifeStatus: 'UNKNOWN' };

test('copies only the receive code and explains same-clan rejection', async ({ page, context }) => {
  const rec = recording('owner');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await serve(page, rec, {
    'GET /genealogy-imports': answer(200, paged([])),
    'POST /genealogy-imports/receive-links': answer(200, {
      token: 'test-receive-code',
      expiresAt: '2099-01-01T00:00:00Z',
    }),
    'POST /genealogy-imports/receive-links/resolve': async (route) => {
      await route.fulfill({
        status: 400,
        json: {
          status: 400,
          errorCode: 'RECEIVE_CODE_SAME_CLAN',
          message: 'Receive code could not be resolved',
        },
      });
    },
  });
  const viewport = page.viewportSize();
  if (viewport && viewport.width < 768) await page.setViewportSize({ width: 1280, height: 720 });
  await signIn(page, rec);
  if (viewport && viewport.width < 768) {
    await page.setViewportSize(viewport);
    await page.getByRole('button', { name: 'Mở menu' }).click();
  }
  const navigation =
    viewport && viewport.width < 768
      ? page.locator('#mobile-navigation')
      : page.locator('aside.desktop-sidebar');
  const importLink = navigation.getByRole('link', { name: 'Nhập cây hoặc chi' });
  await expect(importLink).toHaveAttribute('href', base);
  await importLink.click();
  await expect(page.getByRole('heading', { name: 'Kết nối gia phả' })).toBeVisible();
  await page.getByRole('button', { name: 'Nhận gia phả', exact: true }).click();
  await page.getByRole('button', { name: 'Tạo mã nhận gia phả' }).click();
  await expect(page.getByLabel('Mã nhận gia phả', { exact: true })).toHaveValue(
    'test-receive-code',
  );
  await page.getByRole('button', { name: 'Sao chép mã', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('test-receive-code');
  await page.getByRole('button', { name: 'Gửi đề nghị mới' }).click();
  await page.getByLabel('Dán mã nhận').fill('test-receive-code');
  await page.getByRole('button', { name: 'Kiểm tra dòng họ nhận' }).click();
  await expect(page.getByRole('alert')).toContainText('chính dòng họ nhận');
  await expect(page.getByRole('alert')).toContainText('RECEIVE_CODE_SAME_CLAN');
  await expect(page.getByRole('alert')).not.toContainText('Chưa tải được nội dung này');
});

for (const scope of ['branch', 'tree']) {
  test(`two owners review the same preview before importing a ${scope}`, async ({
    page: sender,
    browser,
  }) => {
    test.setTimeout(60000);
    const receiverContext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const receiver = await receiverContext.newPage();
    await sender.setViewportSize({ width: 1280, height: 720 });
    const senderRec = recording('owner');
    const receiverRec = recording('owner');
    receiverRec.meta.user = { ...receiverRec.meta.user, id: 44, email: 'target@example.test' };
    receiverRec.meta.clan = 'Dòng họ nhận';
    const targetClan = { id: 4, name: receiverRec.meta.clan };
    const targetTree = { id: 40, clanId: 4, version: 1, name: 'Cây nhận' };
    let created = false;
    let version = 0;
    let status = 'INVITED';
    let targetTreeId: number | null = null;
    let savedPlan: object = {};
    let sourceConfirmed = false;
    let targetConfirmed = false;
    let previewHash: string | null = null;
    let completed = false;
    let blocked = true;
    const writes: string[] = [];
    const detail = (summary = false) => ({
      id: 91,
      version,
      status,
      authorityCurrent: true,
      sourceClanId: 3,
      targetClanId: 4,
      sourceTreeId: 3,
      targetTreeId,
      sourceConfirmed,
      targetConfirmed,
      previewHash,
      manifest:
        summary || completed
          ? null
          : {
              sourceDisclosure: { fields, evidenceIds: [70], excludedMemberIds: [] },
              targetDisclosure: targetTreeId
                ? { fields, evidenceIds: [], excludedMemberIds: null, memberIds: [201] }
                : {},
              sourcePeople: [source, root],
              sourceEdges: [{ id: 900, fromMemberId: 101, toMemberId: 102, type: 'PARENT_CHILD' }],
              targetEdges: [],
              targetPeople: targetTreeId ? [target] : [],
              boundaryRelationships: 0,
            },
      plan: summary || completed ? null : savedPlan,
      result:
        completed && !summary
          ? { targetTreeId: 40, branchId: 59, reusedPeople: 0, newPeople: 2 }
          : null,
    });
    const scoped = (side: 'SOURCE' | 'TARGET'): Record<string, Handler> => ({
      [`GET ${base}`]: async (route, call) => {
        expect(call.query.get('clanId')).toBe(side === 'SOURCE' ? '3' : '4');
        await route.fulfill({
          status: 200,
          json: envelope(200, paged(created ? [detail(true)] : [])),
        });
      },
      [`GET ${path}`]: (route) => route.fulfill({ status: 200, json: envelope(200, detail()) }),
      [`POST ${path}/preview`]: async (route, call) => {
        expect(call.body).toEqual({ expectedVersion: version });
        previewHash = hash;
        writes.push(side + ':preview');
        await route.fulfill({
          status: 200,
          json: envelope(200, {
            importId: 91,
            version: ++version,
            hash,
            executable: !blocked,
            blockers: blocked ? ['Cần kiểm tra hồ sơ đang chờ duyệt'] : [],
            sourcePeople: 2,
            newPeople: 2,
            reusedPeople: 0,
            relationships: 1,
            branches: 1,
            targetPeople: 1,
            memberLimit: 100,
            projection: {
              members: [{ targetId: -101, profile: { fullName: source.fullName } }],
              relationships: [{ from: 201, to: -101, type: 'PARENT_CHILD' }],
            },
          }),
        });
      },
      [`POST ${path}/confirm`]: async (route, call) => {
        expect(blocked).toBe(false);
        expect(call.body).toEqual({ expectedVersion: version, side, previewHash: hash });
        if (side === 'SOURCE') sourceConfirmed = true;
        else targetConfirmed = true;
        version++;
        writes.push(side + ':confirm');
        await route.fulfill({ status: 200, json: envelope(200, detail()) });
      },
    });
    await serve(sender, senderRec, {
      'POST /genealogy-imports/receive-links/resolve': answer(200, {
        clanId: 4,
        name: 'Dòng họ nhận',
        code: 'HO-NHAN',
        expiresAt: '2099-01-01T00:00:00Z',
      }),
      ...scoped('SOURCE'),
      'GET /clans/3/family-members': answer(
        200,
        paged([{ member: { ...node, ...source }, treeId: 3, treeName: 'Cây muốn chuyển' }]),
      ),
      'GET /family-trees/3/branches/11/graph': answer(200, {
        branchId: 11,
        graph: {
          treeId: 3,
          version: 1,
          direction: 'DESCENDANTS',
          depth: 20,
          nodes: [{ ...node, ...source }],
          edges: [],
          limitReached: false,
          hasMore: false,
          completeness: 'SCOPE_COMPLETE',
        },
        branches: [],
      }),
      'GET /family-trees/3/evidence': answer(
        200,
        paged([
          {
            id: 70,
            version: 1,
            memberId: 101,
            title: 'Gia phả mẫu',
            sourceType: 'DOCUMENT',
            visibility: 'MEMBERS_ONLY',
            relationshipIds: [],
          },
        ]),
      ),
      'GET /family-trees/3/branches': answer(
        200,
        paged([
          { id: 11, treeId: 3, version: 1, rootMemberId: 101, name: 'Chi nguồn', status: 'ACTIVE' },
        ]),
      ),
      [`POST ${base}`]: async (route, call) => {
        expect(call.body).toEqual({
          sourceTreeId: 3,
          targetClanId: 4,
          fields,
          evidenceIds: [70],
          excludedMemberIds: [],
          ...(scope === 'branch' ? { sourceBranchId: 11 } : {}),
        });
        created = true;
        writes.push('SOURCE:create');
        await route.fulfill({ status: 201, json: envelope(201, detail()) });
      },
    });
    await serve(receiver, receiverRec, {
      ...scoped('TARGET'),
      'GET /clans?page=0&size=50': answer(200, paged([targetClan], 50)),
      'GET /clans/4': answer(200, targetClan),
      'GET /clans/4/members?page=0&size=1': answer(200, paged([], 1)),
      'GET /family-trees/40/evidence': answer(200, paged([])),
      'GET /family-trees?clanId=4&page=0&size=50': answer(200, paged([targetTree], 50)),
      'GET /family-trees/40/branches': answer(200, paged([])),
      'GET /clans/4/family-members': answer(
        200,
        paged([{ member: node, treeId: 40, treeName: 'Cây nhận' }]),
      ),
      [`POST ${path}/accept`]: async (route, call) => {
        expect(call.body).toEqual({ expectedVersion: version });
        status = 'REVIEW';
        version++;
        writes.push('TARGET:accept');
        await route.fulfill({ status: 200, json: envelope(200, detail()) });
      },
      [`PUT ${path}/disclosure`]: async (route, call) => {
        expect(call.body).toEqual({
          expectedVersion: version,
          side: 'TARGET',
          targetTreeId: 40,
          memberIds: [201],
          fields,
          evidenceIds: [],
        });
        targetTreeId = 40;
        version++;
        writes.push('TARGET:disclosure');
        await route.fulfill({ status: 200, json: envelope(200, detail()) });
      },
      [`GET ${path}/candidates`]: answer(200, []),
      [`PUT ${path}/plan`]: async (route, call) => {
        expect(call.body).toMatchObject({
          expectedVersion: version,
          connection: {
            type: 'PARENT_CHILD',
            sourceId: 101,
            targetId: 201,
            kind: 'BIOLOGICAL',
            role: 'FATHER',
            evidenceIds: [70],
          },
          branch: { rootSourceMemberId: scope === 'branch' ? 102 : 101, name: 'Chi sau nhập' },
          members: [{ sourceId: 101 }, { sourceId: 102 }],
        });
        savedPlan = call.body as object;
        version++;
        writes.push('TARGET:plan');
        await route.fulfill({ status: 200, json: envelope(200, detail()) });
      },
      [`POST ${path}/execute`]: async (route, call) => {
        expect(sourceConfirmed && targetConfirmed).toBe(true);
        expect(call.body).toEqual({ expectedVersion: version, previewHash: hash });
        completed = true;
        status = 'COMPLETED';
        version++;
        writes.push('TARGET:execute');
        await route.fulfill({ status: 200, json: envelope(200, detail()) });
      },
    });
    try {
      await signIn(sender, senderRec);
      await go(sender, base);
      await sender.getByRole('button', { name: 'Gửi đề nghị mới' }).click();
      await sender.getByLabel('Cây muốn chuyển').selectOption('3');
      if (scope === 'branch') await sender.getByLabel('Bạn muốn chuyển gì?').selectOption('11');
      await sender.getByLabel('Dán mã nhận').fill('signed-receive-link');
      await sender.getByRole('button', { name: 'Kiểm tra dòng họ nhận' }).click();
      await sender.getByLabel('Tôi xác nhận đúng dòng họ nhận.').check();
      await sender.getByText('Tùy chỉnh thông tin chia sẻ', { exact: true }).click();
      await sender.getByLabel('Gia phả mẫu (Nguyễn Phúc An)').check();
      await sender.getByLabel('Tôi đồng ý chia sẻ phạm vi').check();
      await sender.getByRole('button', { name: 'Gửi đề nghị', exact: true }).click();
      await expect(sender.getByRole('heading', { name: 'Đề nghị #91' })).toBeVisible();

      await signIn(receiver, receiverRec);
      await go(receiver, base);
      await receiver.getByRole('button', { name: /#91 · Nhận từ/ }).click();
      await receiver.getByRole('button', { name: 'Tiếp nhận đề nghị' }).click();
      await receiver.getByLabel('Cây nhận', { exact: true }).selectOption('40');
      await receiver.getByLabel('Tìm hồ sơ trong cây nhận').fill('binh');
      await receiver.getByRole('button', { name: 'Chọn Nguyễn Phúc Bình (#201)' }).click();
      await receiver.getByLabel('Tôi đồng ý cho chủ dòng họ nguồn').check();
      await receiver.getByRole('button', { name: 'Tiếp tục chọn cách ghép' }).click();
      await receiver.getByRole('combobox', { name: /Người được chuyển/ }).fill('phuc an');
      await receiver.getByRole('option', { name: /Hồ sơ #101$/ }).click();
      await receiver.getByRole('combobox', { name: /Người trên cây của bạn/ }).fill('binh');
      await receiver.getByRole('option', { name: /Hồ sơ #201$/ }).click();
      await receiver.getByRole('radio', { name: /Cha\/mẹ – con/ }).check();
      await receiver
        .getByRole('button', { name: `Chọn ${root.fullName} trên gia phả được gửi` })
        .click();
      await expect(
        receiver.getByRole('status', { name: 'Người gốc của chi sau nhập' }),
      ).toContainText(root.fullName);
      await receiver
        .getByRole('button', { name: `Chọn ${source.fullName} trên gia phả được gửi` })
        .click();
      await expect(
        receiver.getByRole('status', { name: 'Người gốc của chi sau nhập' }),
      ).toContainText(source.fullName);
      await expect(
        receiver.getByRole('img', { name: 'Hai gia phả và hai người được chọn' }),
      ).toBeVisible();
      await receiver.getByLabel('Tư liệu #70').check();
      await expect(receiver.getByLabel('Loại cha mẹ – con')).toHaveValue('');
      await receiver.getByLabel('Loại cha mẹ – con').selectOption('BIOLOGICAL');
      await receiver.getByLabel('Người trên cây của bạn là').selectOption('FATHER');
      const rootSummary = receiver.getByRole('status', { name: 'Người gốc của chi sau nhập' });
      await expect(rootSummary).toContainText(source.fullName);
      await expect(receiver.getByRole('combobox', { name: 'Chọn người gốc khác' })).toHaveCount(0);
      const chooseSource = async (name: string, id: number) => {
        await receiver.getByRole('combobox', { name: 'Người được chuyển' }).fill(name);
        await receiver.getByRole('option', { name: new RegExp('Hồ sơ #' + id + '$') }).click();
      };
      await chooseSource('cuong', 102);
      await expect(rootSummary).toContainText(root.fullName);
      await chooseSource('phuc an', 101);
      await expect(rootSummary).toContainText(source.fullName);
      await receiver.getByRole('button', { name: 'Đổi người gốc', exact: true }).click();
      await receiver.getByRole('combobox', { name: 'Chọn người gốc khác' }).fill('cuong');
      await receiver.getByRole('option', { name: /Hồ sơ #102$/ }).click();
      await chooseSource('cuong', 102);
      await chooseSource('phuc an', 101);
      await expect(rootSummary).toContainText(root.fullName);
      if (scope === 'tree') {
        await receiver.getByRole('button', { name: 'Dùng người đang chuyển', exact: true }).click();
        await expect(rootSummary).toContainText(source.fullName);
        await expect(receiver.getByRole('combobox', { name: 'Chọn người gốc khác' })).toHaveCount(
          0,
        );
      }
      await expect(receiver.getByLabel('Tên chi mới')).toHaveValue(
        'Chi ' + (scope === 'branch' ? root.fullName : source.fullName),
      );
      await receiver.getByLabel('Tên chi mới').fill('Chi sau nhập');
      await receiver.getByRole('button', { name: 'Lưu kế hoạch và xem trước' }).click();
      await expect(receiver.getByRole('alert')).toContainText('Cần kiểm tra hồ sơ đang chờ duyệt');
      await expect(receiver.getByRole('button', { name: 'Xác nhận phía nhận' })).toBeDisabled();
      expect(writes).not.toContain('TARGET:confirm');
      blocked = false;
      await receiver.getByRole('button', { name: 'Tạo bản xem trước' }).click();
      await expect(
        receiver.getByRole('img', { name: 'Cây đích và cây sắp nhập với vị trí ghép' }),
      ).toBeVisible();
      const previewDiagram = receiver.getByRole('img', {
        name: 'Cây đích và cây sắp nhập với vị trí ghép',
      });
      await expect(previewDiagram.locator('.import-diagram-connection path')).toHaveCount(1);
      await expect(previewDiagram.locator('.import-diagram-panel')).toHaveCount(2);
      await expect(previewDiagram.locator('.import-diagram-edge')).toHaveCount(1);
      await previewDiagram.locator('.import-diagram-connection').scrollIntoViewIfNeeded();
      await receiver.screenshot({ path: 'test-results/diagram-' + scope + '.png' });
      await receiver.getByRole('button', { name: 'Cây sau khi ghép', exact: true }).click();
      await expect(
        receiver.getByRole('img', { name: 'Sơ đồ cây gia phả sau khi nhập' }),
      ).toBeVisible();
      await receiver.getByRole('button', { name: 'Hồ sơ trước khi ghép', exact: true }).click();
      await expect(
        receiver.getByText('Chỉ hiển thị hồ sơ hai bên đã cho phép đối chiếu.'),
      ).toBeVisible();
      await receiver.getByRole('button', { name: 'Cây sau khi ghép', exact: true }).click();
      await expect(
        receiver.locator('.import-person-new .tree-person-copy strong').first(),
      ).toHaveCSS('color', 'rgb(23, 62, 43)');
      await receiver.screenshot({
        path: 'test-results/import-preview-' + scope + '.png',
        fullPage: true,
      });
      await receiver.getByLabel('Tôi đã đối chiếu bản xem trước này').check();
      await receiver.getByRole('button', { name: 'Xác nhận phía nhận' }).click();
      await expect(receiver.getByText(/Bên nhận: Đã xác nhận/)).toBeVisible();
      await expect(receiver.getByRole('button', { name: 'Thực hiện nhập' })).toHaveCount(0);

      await expect(
        sender.getByRole('img', { name: 'Cây đích và cây sắp nhập với vị trí ghép' }),
      ).toBeVisible({ timeout: 20000 });

      await sender.getByLabel('Tôi đã đối chiếu bản xem trước này').check();
      const confirmSource = sender.getByRole('button', { name: 'Xác nhận phía gửi' });
      await expect(confirmSource).toBeDisabled();
      await expect(sender.getByText(/2 hồ sơ.*không thể khôi phục/)).toBeVisible();
      await sender
        .getByLabel(/Nhập tên cây nguồn/)
        .fill(await sender.getByTestId('source-tree-name').innerText());
      await confirmSource.click();
      await expect(sender.getByText(/Bên gửi: Đã xác nhận/)).toBeVisible();
      await expect(sender.getByRole('button', { name: 'Thực hiện nhập' })).toHaveCount(0);
      await expect(receiver.getByText(/Bên gửi: Đã xác nhận/)).toBeVisible({ timeout: 20000 });
      await receiver.getByLabel('Tôi đồng ý nhập vào cây nhận').check();

      await receiver.getByRole('button', { name: 'Thực hiện nhập' }).click();
      await expect(receiver.getByRole('link', { name: 'Mở chi sau nhập' })).toHaveAttribute(
        'href',
        '/tree?clanId=4&treeId=40&view=branches&branchId=59',
      );
      await expect(receiver.getByText('Đã nhập 2 hồ sơ mới và dùng lại 0 hồ sơ.')).toBeVisible();
      expect(
        await receiver.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(1280);
      expect(writes).toEqual([
        'SOURCE:create',
        'TARGET:accept',
        'TARGET:disclosure',
        'TARGET:plan',
        'TARGET:preview',
        'TARGET:preview',
        'TARGET:confirm',
        'SOURCE:preview',
        'SOURCE:confirm',
        'TARGET:execute',
      ]);
    } finally {
      await receiverContext.close();
    }
  });
}

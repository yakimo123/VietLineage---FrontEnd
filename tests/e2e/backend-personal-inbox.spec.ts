import { expect, test } from '@playwright/test';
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
test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Intercepted API contracts only.');
const notice = {
  id: 80,
  sourceId: 7,
  category: 'SUCCESSION',
  clanId: 3,
  clanName: 'Dòng họ Lê Đình',
  referenceType: 'PLAN',
  referenceId: 55,
  branchId: null,
  kind: 'SUCCESSION_UPDATE',
  title: 'Cập nhật chỉ định người kế nhiệm',
  status: 'SENT',
  createdAt: '2026-12-13T05:00:00',
};
const basePlan = {
  id: 55,
  version: 3,
  revision: 2,
  clanId: 3,
  branchId: null,
  holderUserId: 1,
  primaryUserId: 2,
  backupUserId: 4,
  primaryAccepted: false,
  backupAccepted: false,
  revoked: false,
  requiredConfirmations: 2,
  objectionDays: 7,
};
test('first notice is visible and dismissing a nomination refusal makes no write', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('member');
  const traffic = await serve(page, rec, {
    'GET /notifications/inbox': answer(200, {
      ...paged([{ ...notice, status: 'READ' }]),
      unreadCount: 0,
    }),
    'GET /clans/3/succession/designation': answer(200, {
      ...basePlan,
      primaryUserId: Number(rec.meta.user.id),
    }),
  });
  await signIn(page, rec);
  await go(page, '/notifications');
  const row = page.getByRole('article').filter({ hasText: notice.title });
  await expect(row).toBeVisible();
  expect((await row.boundingBox())!.y).toBeLessThanOrEqual(360);
  await page.screenshot({ path: info.outputPath('notifications-1280x720.png') });
  await row.getByRole('button', { name: 'Xem chi tiết' }).click();
  const detail = page.getByRole('dialog', { name: 'Chỉ định người kế nhiệm' });
  await detail.getByRole('button', { name: 'Từ chối chỉ định', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Từ chối chỉ định?' });
  await expect(confirm.getByText(/Chủ dòng họ sẽ thấy bạn từ chối/)).toBeVisible();
  await confirm.getByRole('button', { name: 'Thôi' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(detail).toBeVisible();
  expect(traffic.writes).toEqual([]);
});

for (const choice of ['PRIMARY', 'BACKUP'] as const) {
  test(`${choice} nominee responds from personal inbox while owner page stays closed`, async ({
    page,
  }, testInfo) => {
    const viewport = page.viewportSize();
    await page.setViewportSize({ width: 1280, height: 720 });
    const rec = recording('member');
    const errors = watchConsole(page);
    const plan = {
      ...basePlan,
      primaryUserId: choice === 'PRIMARY' ? rec.meta.user.id : 4,
      backupUserId: choice === 'BACKUP' ? rec.meta.user.id : 4,
    };
    const item = { ...notice };
    const responses: unknown[] = [];
    const traffic = await serve(page, rec, {
      'GET /notifications/inbox': async (route) =>
        route.fulfill({
          json: envelope(200, { ...paged([item]), unreadCount: item.status === 'READ' ? 0 : 1 }),
        }),
      'POST /notifications/inbox/80/read': async (route) => {
        item.status = 'READ';
        await route.fulfill({ status: 204 });
      },
      'GET /clans/3/succession/designation': async (route) =>
        route.fulfill({ json: envelope(200, plan) }),
      'POST /clans/3/succession/designation/accept': async (route, call) => {
        responses.push(call.body);
        const body = call.body as { accept: boolean };
        if (choice === 'PRIMARY') plan.primaryAccepted = body.accept;
        else plan.backupAccepted = body.accept;
        plan.version++;
        await route.fulfill({ json: envelope(200, plan) });
      },
    });
    await signIn(page, rec);
    if (testInfo.project.name === 'mobile-chromium' && viewport)
      await page.setViewportSize(viewport);
    await go(page, '/notifications');
    await expect(page.getByText(notice.title, { exact: true })).toBeVisible();
    await expect(page.locator('main a[href^="/succession"]')).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('personal-inbox.png'), fullPage: true });
    await page.getByRole('button', { name: 'Xem chi tiết', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Chỉ định người kế nhiệm' });
    await expect(
      dialog.getByText(
        choice === 'PRIMARY'
          ? 'Bạn được chỉ định là người kế nhiệm chính.'
          : 'Bạn được chỉ định là người kế nhiệm dự phòng.',
      ),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Đồng ý chỉ định', exact: true }).click();
    await expect(dialog.getByText('Bạn đã đồng ý với chỉ định hiện tại.')).toBeVisible();
    await dialog.getByRole('button', { name: 'Rút lại đồng ý', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Rút lại đồng ý?' })
      .getByRole('button', { name: 'Rút lại đồng ý', exact: true })
      .click();
    await expect(dialog.getByText('Đã ghi nhận không đồng ý chỉ định.')).toBeVisible();
    expect(responses).toEqual([
      { expectedVersion: 3, choice, accept: true },
      { expectedVersion: 4, choice, accept: false },
    ]);
    await expect(page).toHaveURL(/\/notifications$/);
    await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
    await go(page, '/succession');
    await expect(page.getByText('Trang dành cho chủ dòng họ', { exact: true })).toBeVisible();
    expect(traffic.calls.filter((call) => call.path.includes('/succession/requests'))).toEqual([]);
    expect(traffic.misses).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('an accepted backup opens a case from the notice without changing the candidate', async ({
  page,
}) => {
  const rec = recording('member');
  const me = Number(rec.meta.user.id);
  const plan = {
    ...basePlan,
    primaryUserId: 11,
    backupUserId: me,
    primaryAccepted: true,
    backupAccepted: true,
  };
  const request = {
    id: 79,
    version: 0,
    revision: 1,
    clanId: 3,
    holderUserId: 1,
    candidateUserId: me,
    requesterUserId: me,
    planId: plan.id,
    backupCandidate: true,
    status: 'UNDER_REVIEW',
    triggerType: 'UNREACHABLE',
    description: 'Căn cứ chuyển giao thử.',
    candidateAccepted: false,
    validConfirmations: 0,
    requiredConfirmations: 2,
    objectionDays: 14,
    authorityCurrent: true,
  };
  const traffic = await serve(page, rec, {
    'GET /notifications/inbox': answer(200, {
      ...paged([{ ...notice, status: 'READ' }]),
      unreadCount: 0,
    }),
    'GET /clans/3/succession/designation': answer(200, plan),
    'POST /clans/3/succession/requests': answer(201, request),
    'GET /clans/3/succession/requests/79': answer(200, request),
    'GET /clans/3/succession/requests/999': answer(404, null),
  });
  await signIn(page, rec);
  await go(page, '/notifications');
  await page.getByRole('button', { name: 'Xem chi tiết', exact: true }).click();
  await page.getByRole('link', { name: 'Mở hồ sơ chuyển giao' }).click();
  const form = page.getByRole('dialog', { name: 'Mở hồ sơ chuyển giao quyền dự phòng' });
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(form.getByLabel('Chọn người kế nhiệm theo chỉ định')).toHaveValue(String(me));
  await expect(form.getByLabel('Chọn người kế nhiệm theo chỉ định')).toBeDisabled();
  await form
    .getByLabel('Mô tả chi tiết hoàn cảnh và căn cứ', { exact: false })
    .fill(request.description);
  await form.getByRole('button', { name: 'Mở hồ sơ chuyển giao', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Chi tiết hồ sơ chuyển giao #79' })).toBeVisible();
  expect(traffic.writes).toHaveLength(1);
  expect(traffic.writes[0]?.body).toMatchObject({ candidateUserId: me, planId: plan.id });
  await go(page, '/succession?clanId=3&requestId=999');
  await expect(page.getByText('Không tìm thấy hồ sơ này')).toBeVisible();
  await page.getByRole('link', { name: 'Về Thông báo' }).click();
  await expect(page).toHaveURL(/\/notifications$/);
});
test('filters and pagination apply across sources on the server, including an empty result', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('member');
  const traffic = await serve(page, rec, {
    'GET /notifications/inbox': async (route, call) => {
      const index = Number(call.query.get('page') ?? 0);
      const empty = call.query.get('q') === 'không có';
      const item =
        call.query.get('category') === 'EVENT'
          ? {
              ...notice,
              id: 81,
              category: 'EVENT',
              referenceType: 'EVENT',
              title: 'Lịch sinh hoạt',
            }
          : notice;
      await route.fulfill({
        json: envelope(200, {
          ...paged(empty ? [] : [{ ...item, id: item.id + index }]),
          pageNumber: index,
          totalElements: empty ? 0 : 21,
          totalPages: empty ? 0 : 2,
          last: empty || index === 1,
          unreadCount: empty ? 0 : 21,
        }),
      });
    },
  });
  await signIn(page, rec);
  await go(page, '/notifications');
  await page.getByRole('button', { name: 'Trang sau', exact: true }).click();
  await expect(page.getByText('Trang 2 / 2')).toBeVisible();
  await page.getByLabel('Loại thông báo', { exact: true }).selectOption('EVENT');
  await expect(page.getByText('Lịch sinh hoạt', { exact: true })).toBeVisible();
  await expect(page.getByText('Trang 1 / 2')).toBeVisible();
  await page.getByLabel('Trạng thái', { exact: true }).selectOption('UNREAD');
  await page.getByText('Lọc thêm', { exact: true }).click();
  await page.getByLabel('Dòng họ', { exact: true }).selectOption('3');
  await page.getByLabel('Tìm theo tiêu đề hoặc tên dòng họ').fill('không có');
  await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Không có thông báo phù hợp' })).toBeVisible();
  const call = traffic.calls.filter((call) => call.path === '/notifications/inbox').at(-1)!;
  expect(Object.fromEntries(call.query)).toMatchObject({
    page: '0',
    category: 'EVENT',
    status: 'UNREAD',
    clanId: '3',
    q: 'không có',
  });
  expect(traffic.calls.filter((call) => call.path.includes('/succession/'))).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});
test('stale designation refreshes before another response; removed nominee cannot respond', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('member');
  let plan = { ...basePlan };
  let posts = 0;
  await serve(page, rec, {
    'GET /notifications/inbox': answer(200, {
      ...paged([{ ...notice, status: 'READ' }]),
      unreadCount: 0,
    }),
    'GET /clans/3/succession/designation': async (route) =>
      route.fulfill({ json: envelope(200, plan) }),
    'POST /clans/3/succession/designation/accept': async (route) => {
      posts++;
      plan = { ...plan, version: 4, primaryUserId: 99 };
      await route.fulfill({ status: 409, json: envelope(409, null, 'VERSION_CONFLICT') });
    },
  });
  await signIn(page, rec);
  await go(page, '/notifications');
  await page.getByRole('button', { name: 'Xem chi tiết', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Chỉ định người kế nhiệm' });
  await dialog.getByRole('button', { name: 'Đồng ý chỉ định', exact: true }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Đồng ý chỉ định', exact: true })).toHaveCount(0);
  expect(posts).toBe(1);
});

test('ordinary recipient sees progress without management details or actions', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('member');
  const traffic = await serve(page, rec, {
    'GET /notifications/inbox': answer(200, {
      ...paged([{ ...notice, referenceType: 'REQUEST', referenceId: 77, status: 'READ' }]),
      unreadCount: 0,
    }),
    'GET /clans/3/succession/requests/77': answer(200, {
      id: 77,
      version: 5,
      revision: 1,
      clanId: 3,
      holderUserId: 1,
      candidateUserId: 4,
      requesterUserId: 5,
      backupCandidate: false,
      status: 'OBJECTION_WINDOW',
      candidateAccepted: true,
      validConfirmations: 2,
      requiredConfirmations: 2,
      objectionDays: 7,
      windowEndsAt: '2026-12-20T05:00:00Z',
      authorityCurrent: true,
      triggerType: null,
      description: null,
      evidence: [],
      statements: [],
    }),
  });
  await signIn(page, rec);
  await go(page, '/notifications');
  await page.getByRole('button', { name: 'Xem chi tiết', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Tiến độ chuyển giao' });
  await expect(dialog.getByText('Thời hạn phản đối', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Thời hạn phản đối: 20/12/2026 · 12:00')).toBeVisible();
  await expect(dialog.getByText('PRIVATE CASE DETAILS')).toHaveCount(0);
  await expect(dialog.getByRole('link', { name: 'Mở hồ sơ' })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: /Đồng ý|Từ chối|Chuyển giao/ })).toHaveCount(0);
  await expect(page.locator('main a[href^="/succession"]')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
  await go(page, '/succession?requestId=77');
  await expect(page.getByRole('region', { name: 'Chi tiết hồ sơ chuyển giao #77' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Mô tả hoàn cảnh & căn cứ khai báo' }),
  ).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Hội đồng xác nhận|Tiếp nhận hồ sơ/ })).toHaveCount(
    0,
  );
  expect(traffic.calls.some((call) => call.path === '/clans/3/succession/requests')).toBe(false);
  expect(traffic.writes).toEqual([]);
});

for (const role of ['candidate', 'council', 'requester', 'former-council'] as const) {
  test(`a ${role} opens just the notified succession case`, async ({ page }) => {
    const rec = recording('member');
    const me = Number(rec.meta.user.id);
    let councilRevoked = false;
    const request = {
      id: 77,
      version: 5,
      revision: 1,
      clanId: 3,
      holderUserId: 101,
      candidateUserId: role === 'candidate' ? me : 102,
      requesterUserId: role === 'requester' ? me : 103,
      backupCandidate: false,
      status: 'UNDER_REVIEW',
      triggerType: 'UNREACHABLE',
      candidateAccepted: role !== 'candidate',
      validConfirmations: 0,
      requiredConfirmations: 2,
      objectionDays: 14,
      authorityCurrent: true,
      description: 'Căn cứ đã được ghi nhận.',
      evidence: [
        {
          id: 1,
          uploaderUserId: 103,
          contentType: 'application/pdf',
          sizeBytes: 50,
          state: 'READY',
        },
      ],
      statements: [],
    };
    const traffic = await serve(page, rec, {
      'GET /notifications/inbox': answer(200, {
        ...paged([{ ...notice, referenceType: 'REQUEST', referenceId: 77, status: 'READ' }]),
        unreadCount: 0,
      }),
      'GET /clans/3/committee/terms': answer(403, null),
      'GET /clans/3/succession/requests/77': (route) =>
        route.fulfill({
          json: envelope(
            200,
            councilRevoked
              ? { ...request, triggerType: null, description: null, evidence: [] }
              : request,
          ),
        }),
      'POST /clans/3/succession/requests/77/accept': (route) => {
        request.candidateAccepted = true;
        request.version++;
        return route.fulfill({ json: envelope(200, request) });
      },
      'POST /clans/3/succession/requests/77/confirm': (route) => {
        if (role === 'former-council') {
          councilRevoked = true;
          return route.fulfill({ status: 403, json: envelope(403, null, 'ACCESS_DENIED') });
        }
        request.validConfirmations++;
        request.version++;
        return route.fulfill({ json: envelope(200, request) });
      },
    });
    await signIn(page, rec);
    await go(page, '/notifications');
    await page.getByRole('button', { name: 'Xem chi tiết', exact: true }).click();
    const open = page.getByRole('link', { name: 'Mở hồ sơ', exact: true });
    await expect(open).toHaveAttribute('href', '/succession?clanId=3&requestId=77');
    await open.click();
    await expect(
      page.getByRole('region', { name: 'Chi tiết hồ sơ chuyển giao #77' }),
    ).toBeVisible();
    await expect(page.getByText(request.description)).toBeVisible();
    const accept = page.getByRole('button', { name: 'Tiếp nhận hồ sơ này' });
    const confirm = page.getByRole('button', { name: 'Hội đồng xác nhận hợp lệ' });
    if (role === 'candidate') {
      await expect(confirm).toHaveCount(0);
      await accept.click();
      await expect(accept).toHaveCount(0);
    } else if (role === 'council' || role === 'former-council') {
      await expect(accept).toHaveCount(0);
      await confirm.click();
      const dialog = page.getByRole('dialog', { name: 'Xét duyệt hồ sơ của Hội đồng' });
      await dialog.getByRole('checkbox', { name: /Tôi đã trực tiếp kiểm tra/ }).check();
      await dialog.getByRole('button', { name: 'Gửi xác nhận hợp lệ' }).click();
      await expect(dialog).toHaveCount(0);
      if (role === 'former-council') {
        await expect(confirm).toHaveCount(0);
        await expect(page.getByText(request.description)).toHaveCount(0);
      }
    } else {
      await expect(accept).toHaveCount(0);
      await expect(confirm).toHaveCount(0);
    }
    expect(traffic.writes.map((call) => [call.path, call.body])).toEqual(
      role === 'candidate'
        ? [['/clans/3/succession/requests/77/accept', { expectedVersion: 5 }]]
        : role === 'council' || role === 'former-council'
          ? [
              [
                '/clans/3/succession/requests/77/confirm',
                { expectedVersion: 5, decision: 'CONFIRM', evidenceVerified: true },
              ],
            ]
          : [],
    );
    expect(traffic.calls.some((call) => call.path === '/clans/3/succession/requests')).toBe(false);
  });
}

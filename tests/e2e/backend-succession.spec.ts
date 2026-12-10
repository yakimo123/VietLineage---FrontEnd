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

const currentCouncilTerm = {
  id: 71,
  clanId: 3,
  termName: 'Hội đồng gia tộc 2026–2028',
  termStartDate: '2026-01-01',
  termEndDate: '2028-12-31',
  status: 'CURRENT',
  description: 'Nhiệm kỳ đương nhiệm',
  appointments: [
    {
      id: 801,
      familyMemberId: 101,
      fullName: 'Nguyễn Đình Minh',
      userId: 21,
      position: 'CLAN_HEAD',
      customPositionTitle: null,
      startDate: '2026-01-01',
      endDate: null,
    },
    {
      id: 802,
      familyMemberId: 102,
      fullName: 'Nguyễn Đình Phúc',
      userId: 22,
      position: 'SECRETARY',
      customPositionTitle: null,
      startDate: '2026-01-01',
      endDate: null,
    },
  ],
};

test('owner configures primary & backup designation and appoints initial branch head at 1280x720', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = watchConsole(page);
  const rec = recording('owner');
  let plan: Record<string, unknown> | null = null;
  let branchHeadUserId: number | null = null;
  let branchLeadershipVersion = 0;
  const appointedBodies: unknown[] = [];
  const configuredBodies: unknown[] = [];

  await serve(page, rec, {
    'GET /clans/3/committee-terms': answer(200, [currentCouncilTerm]),
    'GET /clans/3/events/responsible-candidates': answer(
      200,
      paged([
        { userId: 11, fullName: 'Nguyễn Đình Khôi' },
        { userId: 12, fullName: 'Nguyễn Đình Bảo' },
      ]),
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
              version: 0,
              name: 'Chi cả',
              description: 'Nhánh trưởng tại quê gốc',
              rootMemberId: 1,
              parentBranchId: null,
              status: 'ACTIVE',
              headUserId: branchHeadUserId,
              leadershipVersion: branchLeadershipVersion,
            },
          ]),
        ),
      });
    },
    'GET /clans/3/succession/designation': async (route) => {
      if (!plan) {
        await route.fulfill({
          status: 404,
          json: envelope(404, null, 'RESOURCE_NOT_FOUND'),
        });
        return;
      }
      await route.fulfill({ status: 200, json: envelope(200, plan) });
    },
    'PUT /clans/3/succession/designation': async (route, call) => {
      configuredBodies.push(call.body);
      const body = call.body as {
        expectedVersion: number;
        primaryUserId: number;
        backupUserId?: number;
      };
      plan = {
        id: 55,
        version: body.expectedVersion + 1,
        revision: 1,
        clanId: 3,
        branchId: null,
        holderUserId: rec.meta.user.id,
        primaryUserId: body.primaryUserId,
        backupUserId: body.backupUserId ?? null,
        primaryAccepted: false,
        backupAccepted: false,
        revoked: false,
        requiredConfirmations: 2,
        objectionDays: 14,
      };
      await route.fulfill({ status: 200, json: envelope(200, plan) });
    },
    'PUT /clans/3/succession/branch-heads/14': async (route, call) => {
      appointedBodies.push(call.body);
      const body = call.body as { expectedVersion: number; candidateUserId: number };
      branchHeadUserId = body.candidateUserId;
      branchLeadershipVersion = body.expectedVersion + 1;
      await route.fulfill({ status: 204, body: '' });
    },
    'GET /clans/3/succession/requests': answer(200, paged([])),
    'GET /clans/3/succession/notifications': answer(200, paged([])),
  });

  await signIn(page, rec);
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('link', { name: 'Kế nhiệm dòng họ' })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Kế nhiệm & chuyển giao dự phòng' }),
  ).toBeVisible();
  await expect(page.getByText('Hội đồng nhiệm kỳ đương nhiệm')).toBeVisible();
  await expect(page.getByText('Điều kiện mở thời hạn chờ')).toBeVisible();
  await expect(page.getByText('Thời hạn phản đối bắt buộc')).toHaveCount(0);
  await expect(page.getByText('Chi đang hoạt động')).toHaveCount(0);
  await expect(
    page.getByText(/Hội đồng đương nhiệm chưa đủ 2 thành viên liên kết tài khoản/),
  ).toHaveCount(0);

  await page.getByRole('tab', { name: 'Chỉ định kế nhiệm' }).click();
  await expect(page.getByText('Nhập mã tài khoản thành viên')).toHaveCount(0);
  await page.getByRole('button', { name: 'Mở hồ sơ chuyển giao' }).first().click();
  const createDialog = page.getByRole('dialog', {
    name: 'Mở hồ sơ chuyển giao quyền dự phòng',
  });
  await expect(createDialog.getByText('Nhập mã tài khoản thành viên')).toHaveCount(0);
  await createDialog.getByRole('button', { name: 'Đóng hộp thoại' }).click();

  await page.getByLabel('Người kế nhiệm chính (bắt buộc)').selectOption('11');
  await page.getByLabel('Người kế nhiệm dự phòng (không bắt buộc)').selectOption('12');
  await page.getByRole('button', { name: 'Lưu chỉ định kế nhiệm' }).click();

  expect(configuredBodies).toEqual([
    {
      expectedVersion: 0,
      primaryUserId: 11,
      backupUserId: 12,
    },
  ]);
  await expect(page.getByText('Đã lưu chỉ định kế nhiệm (đợt #1).')).toBeVisible();
  await expect(page.locator('strong', { hasText: 'Nguyễn Đình Khôi' })).toBeVisible();
  await expect(page.locator('strong', { hasText: 'Nguyễn Đình Bảo' })).toBeVisible();

  await page.getByRole('tab', { name: /Chức danh các chi/ }).click();
  await expect(page.getByRole('heading', { name: 'Chi cả' })).toBeVisible();
  await page.getByRole('button', { name: 'Bổ nhiệm chức danh' }).click();
  const dialog = page.getByRole('dialog', { name: 'Bổ nhiệm chức danh đứng đầu: Chi cả' });
  await dialog.getByLabel('Thành viên nhận chức danh đứng đầu chi').selectOption('12');
  await dialog.getByRole('button', { name: 'Xác nhận bổ nhiệm' }).click();

  expect(appointedBodies).toEqual([{ expectedVersion: 0, candidateUserId: 12 }]);
  await expect(
    page.getByText('Đã bổ nhiệm người giữ chức danh đứng đầu cho Chi cả.'),
  ).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const visibleCopy = await page.locator('main').innerText();
  expect(visibleCopy).not.toMatch(technicalWords);
  expect(visibleCopy).not.toMatch(technicalCodes);
  expect(errors).toEqual([]);
});

test('backup nominee responds to designation, opens planned request, seals private evidence, accepts, and executes after 14 days', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = watchConsole(page);
  const rec = recording('member');
  const me = rec.meta.user.id;
  const baseMs = Date.parse(rec.meta.recordedAt);
  const windowEndsIso = new Date(baseMs + 14 * 86_400_000).toISOString();
  let plan = {
    id: 55,
    version: 2,
    revision: 1,
    clanId: 3,
    branchId: null,
    holderUserId: 1,
    primaryUserId: 11,
    backupUserId: me,
    primaryAccepted: true,
    backupAccepted: false,
    revoked: false,
    requiredConfirmations: 2,
    objectionDays: 14,
  };
  let currentRequest: Record<string, unknown> | null = null;
  const storageUploads: { headers: Record<string, string>; bytes: number }[] = [];

  await page.route('http://127.0.0.1:19000/private-succession/**', async (route) => {
    const req = route.request();
    if (req.method() === 'PUT') {
      storageUploads.push({
        headers: req.headers(),
        bytes: req.postDataBuffer()?.byteLength ?? 0,
      });
      await route.fulfill({ status: 200, body: '' });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: { 'Content-Type': 'application/pdf' },
      body: '%PDF-1.4 sample',
    });
  });

  await serve(page, rec, {
    'GET /clans/3/committee-terms': answer(200, [currentCouncilTerm]),
    'GET /clans/3/succession/designation': async (route) => {
      await route.fulfill({ status: 200, json: envelope(200, plan) });
    },
    'POST /clans/3/succession/designation/accept': async (route, call) => {
      expect(call.body).toEqual({
        expectedVersion: 2,
        choice: 'BACKUP',
        accept: true,
      });
      plan = { ...plan, version: 3, backupAccepted: true };
      await route.fulfill({ status: 200, json: envelope(200, plan) });
    },
    'GET /clans/3/succession/requests': async (route) => {
      await route.fulfill({
        status: 200,
        json: envelope(200, paged(currentRequest ? [currentRequest] : [])),
      });
    },
    'POST /clans/3/succession/requests': async (route, call) => {
      expect(call.body).toEqual({
        candidateUserId: me,
        planId: 55,
        triggerType: 'INCAPACITY',
        description: 'Chủ dòng họ đang điều trị dài hạn và người kế nhiệm chính đi công tác xa.',
      });
      currentRequest = {
        id: 91,
        version: 0,
        revision: 1,
        clanId: 3,
        branchId: null,
        holderUserId: 1,
        candidateUserId: me,
        requesterUserId: me,
        planId: 55,
        backupCandidate: true,
        status: 'UNDER_REVIEW',
        triggerType: 'INCAPACITY',
        description: 'Chủ dòng họ đang điều trị dài hạn và người kế nhiệm chính đi công tác xa.',
        candidateAccepted: false,
        validConfirmations: 0,
        requiredConfirmations: 2,
        objectionDays: 14,
        windowEndsAt: null,
        completedAt: null,
        authorityCurrent: true,
        evidence: [],
        statements: [],
      };
      await route.fulfill({ status: 201, json: envelope(201, currentRequest) });
    },
    'GET /clans/3/succession/requests/91': async (route) => {
      await route.fulfill({ status: 200, json: envelope(200, currentRequest) });
    },
    'POST /clans/3/succession/requests/91/evidence/uploads': async (route, call) => {
      expect(call.body).toEqual({
        expectedVersion: 0,
        contentType: 'application/pdf',
        sizeBytes: 18,
      });
      await route.fulfill({
        status: 201,
        json: envelope(201, {
          evidenceId: 301,
          file: {
            url: 'http://127.0.0.1:19000/private-succession/pending-301.pdf',
            httpMethod: 'PUT',
            expiresAt: new Date(baseMs + 300_000).toISOString(),
            requiredHeaders: { 'Content-Type': 'application/pdf' },
          },
        }),
      });
    },
    'POST /clans/3/succession/requests/91/evidence/301/finalize': async (route, call) => {
      expect(call.body).toEqual({ expectedVersion: 0 });
      currentRequest = {
        ...currentRequest!,
        version: 1,
        revision: 2,
        evidence: [
          {
            id: 301,
            uploaderUserId: me,
            contentType: 'application/pdf',
            sizeBytes: 18,
            state: 'READY',
          },
        ],
      };
      await route.fulfill({ status: 200, json: envelope(200, currentRequest) });
    },
    'POST /clans/3/succession/requests/91/accept': async (route, call) => {
      expect(call.body).toEqual({ expectedVersion: 1 });
      currentRequest = {
        ...currentRequest!,
        version: 2,
        candidateAccepted: true,
        validConfirmations: 2,
        status: 'OBJECTION_WINDOW',
        windowEndsAt: windowEndsIso,
      };
      await route.fulfill({ status: 200, json: envelope(200, currentRequest) });
    },
    'POST /clans/3/succession/requests/91/execute': async (route, call) => {
      expect(call.body).toEqual({ expectedVersion: 2 });
      currentRequest = {
        ...currentRequest!,
        version: 3,
        status: 'COMPLETED',
        completedAt: '2026-12-23T06:00:00Z',
        authorityCurrent: false,
      };
      await route.fulfill({ status: 200, json: envelope(200, currentRequest) });
    },
    'GET /clans/3/succession/notifications': answer(200, paged([])),
  });

  await signIn(page, rec);
  await go(page, '/succession?tab=designation');
  await page.getByRole('button', { name: 'Chấp nhận chỉ định kế nhiệm' }).click();
  await expect(page.getByText('Đã ghi nhận bạn chấp nhận chỉ định kế nhiệm.')).toBeVisible();

  await page.getByRole('button', { name: 'Mở hồ sơ chuyển giao theo chỉ định này' }).click();
  const createDialog = page.getByRole('dialog', { name: 'Mở hồ sơ chuyển giao quyền dự phòng' });
  await createDialog.getByLabel('Chọn người kế nhiệm theo chỉ định').selectOption(String(me));
  await createDialog.getByLabel('Lý do khai báo').selectOption('INCAPACITY');
  await createDialog
    .getByLabel('Mô tả chi tiết hoàn cảnh và căn cứ (bắt buộc, tối đa 4.000 ký tự)')
    .fill('Chủ dòng họ đang điều trị dài hạn và người kế nhiệm chính đi công tác xa.');
  await createDialog.getByRole('button', { name: 'Mở hồ sơ chuyển giao' }).click();

  await expect(page.getByText('Đã mở hồ sơ chuyển giao #91.')).toBeVisible();

  const fileInput = page.locator('input[type="file"]');
  await fileInput.setInputFiles({
    name: 'bien-ban-hop-ho.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 minhchung'),
  });
  await expect(page.getByText('Tài liệu PDF #301')).toBeVisible();
  expect(storageUploads).toHaveLength(1);
  expect(storageUploads[0]!.headers.authorization).toBeUndefined();
  expect(storageUploads[0]!.bytes).toBe(18);

  await page.getByRole('button', { name: 'Tiếp nhận hồ sơ này' }).click();
  await expect(page.getByRole('button', { name: 'Chờ hết hạn 14 ngày phản đối' })).toBeDisabled();

  // Advance clock past the 14 x 24h UTC objection window and re-open detail
  await page.clock.setFixedTime(new Date(baseMs + 14 * 86_400_000 + 1000));
  await go(page, '/succession?tab=designation');
  await go(page, '/succession?requestId=91');
  await expect(
    page.getByRole('button', { name: 'Hoàn tất nhận chuyển giao', exact: true }),
  ).toBeEnabled();
  await page.getByRole('button', { name: 'Hoàn tất nhận chuyển giao', exact: true }).click();

  await expect(page.getByText('Biên nhận hoàn tất chuyển giao.')).toBeVisible();
  await expect(page.getByText('Quyền hoặc chỉ định gốc đã thay đổi.')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('independent council verifies backup activation, member submits redacted objection, council resolves, and notices mark read', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = watchConsole(page);
  const rec = recording('member');
  const me = rec.meta.user.id;
  const baseMs = Date.parse(rec.meta.recordedAt);
  const windowEndsIso = new Date(baseMs + 14 * 86_400_000).toISOString();
  let councilMode = true;
  let noticeStatus: 'SENT' | 'READ' = 'SENT';
  const confirmCalls: unknown[] = [];
  const objectCalls: unknown[] = [];
  const resolveCalls: unknown[] = [];
  let readCalled = 0;

  let requestState: Record<string, unknown> = {
    id: 105,
    version: 4,
    revision: 1,
    clanId: 3,
    branchId: null,
    holderUserId: 1,
    candidateUserId: 12,
    requesterUserId: 11,
    planId: 55,
    backupCandidate: true,
    status: 'UNDER_REVIEW',
    triggerType: 'UNREACHABLE',
    description: 'Không liên lạc được với chủ dòng họ trong 60 ngày.',
    candidateAccepted: true,
    validConfirmations: 1,
    requiredConfirmations: 2,
    objectionDays: 14,
    windowEndsAt: null,
    completedAt: null,
    authorityCurrent: true,
    evidence: [
      {
        id: 401,
        uploaderUserId: 11,
        contentType: 'image/png',
        sizeBytes: 2048,
        state: 'READY',
      },
    ],
    statements: [],
  };

  await serve(page, rec, {
    'GET /clans/3/committee-terms': async (route) => {
      const term = councilMode
        ? {
            ...currentCouncilTerm,
            appointments: [
              ...currentCouncilTerm.appointments,
              {
                id: 803,
                familyMemberId: 103,
                fullName: rec.meta.user.fullName,
                userId: me,
                position: 'MEMBER',
                customPositionTitle: null,
                startDate: '2026-01-01',
                endDate: null,
              },
            ],
          }
        : currentCouncilTerm;
      await route.fulfill({ status: 200, json: envelope(200, [term]) });
    },
    'GET /clans/3/succession/requests': async (route) => {
      const item = councilMode
        ? requestState
        : {
            ...requestState,
            triggerType: null,
            description: null,
            evidence: [],
            statements: [],
          };
      await route.fulfill({ status: 200, json: envelope(200, paged([item])) });
    },
    'GET /clans/3/succession/requests/105': async (route) => {
      const item = councilMode
        ? requestState
        : {
            ...requestState,
            triggerType: null,
            description: null,
            evidence: [],
            statements: [],
          };
      await route.fulfill({ status: 200, json: envelope(200, item) });
    },
    'POST /clans/3/succession/requests/105/confirm': async (route, call) => {
      confirmCalls.push(call.body);
      requestState = {
        ...requestState,
        version: 5,
        validConfirmations: 2,
        status: 'OBJECTION_WINDOW',
        windowEndsAt: windowEndsIso,
      };
      await route.fulfill({ status: 200, json: envelope(200, requestState) });
    },
    'POST /clans/3/succession/requests/105/object': async (route, call) => {
      objectCalls.push(call.body);
      requestState = {
        ...requestState,
        version: 6,
        status: 'DISPUTED',
        windowEndsAt: null,
      };
      await route.fulfill({
        status: 200,
        json: envelope(200, {
          ...requestState,
          triggerType: null,
          description: null,
          evidence: [],
          statements: [],
        }),
      });
    },
    'POST /clans/3/succession/requests/105/resolve': async (route, call) => {
      resolveCalls.push(call.body);
      requestState = {
        ...requestState,
        version: 7,
        revision: 2,
        status: 'UNDER_REVIEW',
        candidateAccepted: false,
        validConfirmations: 0,
      };
      await route.fulfill({ status: 200, json: envelope(200, requestState) });
    },
    'GET /clans/3/succession/notifications': async (route) => {
      await route.fulfill({
        status: 200,
        json: envelope(
          200,
          paged([
            {
              id: 501,
              clanId: 3,
              referenceType: 'REQUEST',
              referenceId: 105,
              title: 'Cập nhật chuyển giao quyền',
              status: noticeStatus,
              createdAt: '2026-12-09T05:30:00',
            },
          ]),
        ),
      });
    },
    'POST /clans/3/succession/notifications/501/read': async (route) => {
      readCalled += 1;
      noticeStatus = 'READ';
      await route.fulfill({ status: 204, body: '' });
    },
  });

  await signIn(page, rec);
  await go(page, '/succession');
  await page.getByRole('button', { name: 'Hội đồng xác nhận hợp lệ' }).click();
  const confirmDialog = page.getByRole('dialog', { name: 'Xét duyệt hồ sơ của Hội đồng' });
  const submitConfirm = confirmDialog.getByRole('button', { name: 'Gửi xác nhận hợp lệ' });
  await expect(submitConfirm).toBeDisabled();
  await confirmDialog.getByText(/Tôi đã trực tiếp kiểm tra các tệp minh chứng/).click();
  // Backup activation also requires backupVerified!
  await expect(submitConfirm).toBeDisabled();
  await confirmDialog
    .getByText(/Tôi xác minh thêm lý do kích hoạt người kế nhiệm dự phòng/)
    .click();
  await expect(submitConfirm).toBeEnabled();
  await submitConfirm.click();

  expect(confirmCalls).toEqual([
    {
      expectedVersion: 4,
      decision: 'CONFIRM',
      evidenceVerified: true,
      backupVerified: true,
    },
  ]);

  // Switch to redacted ordinary member view and submit an objection
  councilMode = false;
  await go(page, '/notifications');
  await expect(page.getByRole('heading', { name: /Thông báo kế nhiệm/ })).toBeVisible();
  await page.getByRole('button', { name: /Mở chi tiết kế nhiệm/ }).click();
  expect(readCalled).toBe(1);
  await expect(page).toHaveURL(/\/succession\?.*requestId=105/);
  await expect(
    page.getByText(/Mô tả chi tiết, tệp minh chứng và nhật ký ý kiến riêng tư chỉ hiển thị/),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Gửi phản đối' }).click();
  const objectDialog = page.getByRole('dialog', { name: 'Gửi phản đối chuyển giao' });
  await objectDialog
    .getByLabel('Lý do phản đối (bắt buộc)')
    .fill('Đã liên lạc lại được với chủ dòng họ qua điện thoại gia đình.');
  await objectDialog.getByRole('button', { name: 'Gửi phản đối' }).click();
  expect(objectCalls).toEqual([
    {
      expectedVersion: 5,
      reason: 'Đã liên lạc lại được với chủ dòng họ qua điện thoại gia đình.',
    },
  ]);

  // Council member resolves the dispute -> resets to revision #2 UNDER_REVIEW
  councilMode = true;
  await go(page, '/succession?requestId=105');
  await page.getByRole('button', { name: 'Giải quyết tranh chấp' }).click();
  const resolveDialog = page.getByRole('dialog', { name: 'Giải quyết tranh chấp hồ sơ' });
  await resolveDialog
    .getByLabel('Kết luận và lý do giải quyết tranh chấp (bắt buộc)')
    .fill('Hội đồng đã đối chiếu biên bản xác nhận mới của gia đình.');
  await resolveDialog.getByRole('button', { name: 'Xác nhận giải quyết & thẩm tra lại' }).click();

  expect(resolveCalls).toEqual([
    {
      expectedVersion: 6,
      reason: 'Hội đồng đã đối chiếu biên bản xác nhận mới của gia đình.',
    },
  ]);
  await expect(page.getByText('Lượt thẩm tra #2').first()).toBeVisible();
  expect(errors).toEqual([]);
});

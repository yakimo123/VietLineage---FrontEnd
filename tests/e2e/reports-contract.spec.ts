import { expect, test } from '@playwright/test';
import {
  answer,
  envelope,
  expectNoSideScroll,
  expectPlainWords,
  go,
  paged,
  recording,
  serve,
  signIn,
  type Handler,
} from '../support/stitch-replay';

/**
 * Reports on the Stitch "Yêu cầu & phản ánh" screen. Reads of the fictional demo clan are
 * replayed (tests/fixtures/api-stitch/owner.json); each test answers the report calls itself.
 * Intercepted contracts only: not evidence that the report policy is approved.
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'API-mode intercepted contracts only; not live policy approval.',
);

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const receipt = {
  id: 30,
  version: 2,
  status: 'PENDING',
  submittedAt: '2026-10-20T08:00:00Z',
  updatedAt: '2026-10-20T08:00:00Z',
  reviewAvailability: 'AVAILABLE',
};
const privateWords = 'Tư liệu cần đối chiếu độc lập.';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
});

test('a report keeps its words and request through an unclear failure and never claims it was sent', async ({
  page,
}) => {
  const rec = recording('owner');
  const bodies: Record<string, unknown>[] = [];
  const traffic = await serve(page, rec, {
    // The clan page exists for members, so it can be the subject of a report.
    'GET /clans/3/website/content': answer(200, {
      slug: 'ho-le-dinh-trinh-dien',
      title: 'Họ Lê Đình — Tiên Điền',
      description: 'Trang nội bộ của dòng họ.',
      theme: 'DEFAULT',
    }),
    'POST /clans/3/reports': async (route, call) => {
      bodies.push(call.body as Record<string, unknown>);
      // First an answer that leaves it unknown whether anything was kept, then the closed gate.
      await (bodies.length === 1
        ? route.fulfill({ status: 500, json: envelope(500, null, 'REPORT_INTERNAL_ERROR') })
        : route.fulfill({ status: 503, json: envelope(503, null, 'REPORT_POLICY_UNAVAILABLE') }));
    },
  });
  await signIn(page, rec);
  await go(page, '/requests');
  await page.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  const dialog = page.locator('dialog[open]');
  await dialog.getByText('Trang dòng họ', { exact: true }).click();
  await expect(dialog.getByRole('radio', { name: /Trang dòng họ/ })).toBeChecked();
  const words = dialog.getByLabel('Điều bạn thấy chưa đúng');
  await words.fill('Tài liệu lịch sử này cần được đối chiếu.');
  await dialog.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Chưa rõ phản ánh đã được ghi nhận');
  await expect(words).toHaveValue('Tài liệu lịch sử này cần được đối chiếu.');
  await expectPlainWords(page, 'unclear report failure');
  await dialog.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  await expect.poll(() => bodies.length).toBe(2);
  // The retry is the very same request, so the server can recognise it instead of keeping two.
  expect(bodies[0]).toEqual(bodies[1]);
  expect(bodies[0]).toMatchObject({
    target: { type: 'CLAN_WEBSITE' },
    reasonCode: 'CONTENT_INACCURACY',
    description: 'Tài liệu lịch sử này cần được đối chiếu.',
    concernsOwner: false,
  });
  expect(String(bodies[0]!.requestId)).toMatch(uuidV4);
  await expect(dialog.getByText('Gửi phản ánh trực tuyến đang hoàn thiện')).toBeVisible();
  await expect(words).toHaveValue('Tài liệu lịch sử này cần được đối chiếu.');
  await expect(dialog.getByRole('button', { name: 'Gửi phản ánh', exact: true })).toHaveCount(0);
  await expect(page.getByText(/Đã gửi phản ánh/)).toHaveCount(0);
  await expectPlainWords(page, 'closed report intake');
  await expectNoSideScroll(page);
  // Reopening shows the known state at once instead of inviting another doomed attempt.
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).last().click();
  await page.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  await expect(
    page.locator('dialog[open]').getByText('Gửi phản ánh trực tuyến đang hoàn thiện'),
  ).toBeVisible();
  await expect(page.locator('dialog[open]').getByLabel('Điều bạn thấy chưa đúng')).toBeHidden();
  expect(bodies).toHaveLength(2);
  expect(traffic.misses).toEqual([]);
});

test('owner can receive a report about themselves for review', async ({ page }) => {
  const rec = recording('owner');
  const traffic = await serve(page, rec, {
    'GET /clans/3/reports': answer(
      200,
      paged(
        [
          {
            ...receipt,
            contentAvailable: true,
            target: { type: 'CLAN_WEBSITE' },
            reasonCode: 'CONTENT_INACCURACY',
          },
        ],
        12,
      ),
    ),
    'GET /clans/3/reports/30': answer(200, {
      ...receipt,
      submittedContent: {
        target: { type: 'CLAN_WEBSITE' },
        reasonCode: 'CONTENT_INACCURACY',
        description: privateWords,
        concernsOwner: true,
      },
      review: { currentTargetVersion: 0 },
    }),
    'POST /clans/3/reports/30/start-review': answer(200, {
      ...receipt,
      version: 3,
      status: 'REVIEWING',
    }),
  });
  await signIn(page, rec);
  await go(page, '/requests');
  await page.getByRole('button', { name: 'Phản ánh về dòng họ', exact: true }).click();
  const card = page.locator('.requests-report').filter({ hasText: 'Phản ánh về dòng họ' });
  await expect(card).toHaveCount(1);
  await expect(card.getByRole('heading', { name: 'Trang dòng họ' })).toBeVisible();
  await expect(card.getByText('Chờ xem xét')).toBeVisible();
  await card.getByRole('button', { name: 'Nhận xem xét' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Nhận xem xét' }).click();
  await expect.poll(() => traffic.writes.length).toBe(1);
  expect(traffic.writes[0]?.path).toBe('/clans/3/reports/30/start-review');
  await expect(page.getByRole('button', { name: 'Kết luận' })).toHaveCount(0);
  await expect(page.getByText(privateWords)).toBeVisible();
  const reads = traffic.calls.map((call) => call.path);
  expect(reads).toContain('/clans/3/reports/30');
  expect(reads.some((path) => /\/reports\/\d+\/history$/.test(path))).toBe(false);
  await expectPlainWords(page, 'owner report');
  expect(traffic.misses).toEqual([]);
});

test('a report names the people of its own tree, whichever tree is being viewed', async ({
  page,
}) => {
  const rec = recording('owner');
  const trees = '/family-trees?clanId=3&page=0&size=50';
  const viewed = (rec.reads[trees]!.body as { data: { content: { id: number }[] } }).data
    .content[0]!;
  const person = (id: number, fullName: string, gender: 'MALE' | 'FEMALE') => ({
    id,
    fullName,
    gender,
    lifeStatus: 'ALIVE',
    archived: false,
  });
  const drawing = (treeId: number, nodes: unknown[], edges: unknown[] = []) =>
    answer(200, {
      treeId,
      version: 1,
      direction: 'FAMILY',
      depth: 20,
      nodes,
      edges,
      limitReached: false,
      hasMore: false,
      completeness: 'SCOPE_COMPLETE',
    });
  const about = (id: number, target: Record<string, unknown>) => {
    const row = { ...receipt, id, reviewAvailability: 'AVAILABLE' };
    const content = { target, reasonCode: 'OTHER', description: 'Nội dung cần đối chiếu.' };
    return {
      row,
      queued: { ...row, contentAvailable: true, target, reasonCode: 'OTHER' },
      detail: answer(200, { ...row, submittedContent: { ...content, concernsOwner: false } }),
    };
  };
  // Received by the clan: two about its second tree (4), one about the tree being viewed (3).
  const sister = about(30, { type: 'FAMILY_MEMBER', treeId: 4, memberId: 41 });
  const link = about(31, { type: 'FAMILY_RELATIONSHIP', treeId: 4, relationshipId: 43 });
  const near = about(32, { type: 'FAMILY_MEMBER', treeId: 3, memberId: 9 });
  // Sent by this account: the second tree, a tree of another clan, and a tree now closed to it.
  const brother = about(33, { type: 'FAMILY_MEMBER', treeId: 4, memberId: 42 });
  const elsewhere = about(34, { type: 'FAMILY_MEMBER', treeId: 1, memberId: 11 });
  const closed = about(35, { type: 'FAMILY_MEMBER', treeId: 9, memberId: 91 });
  const traffic = await serve(page, rec, {
    [`GET ${trees}`]: answer(
      200,
      paged([viewed, { ...viewed, id: 4, name: 'Gia phả họ Lê Đình — chi thứ' }], 50),
    ),
    'GET /family-trees/4/members/search': answer(200, paged([], 1)),
    'GET /family-trees/4/graph': drawing(
      4,
      [person(41, 'Đỗ Thị Sen', 'FEMALE'), person(42, 'Lê Đình Phúc', 'MALE')],
      [
        {
          id: 43,
          version: 0,
          fromMemberId: 41,
          toMemberId: 42,
          type: 'PARENT_CHILD',
          kind: 'BIOLOGICAL',
          role: 'MOTHER',
        },
      ],
    ),
    'GET /family-trees/1/graph': drawing(1, [person(11, 'Nguyễn Văn Khoa', 'MALE')]),
    'GET /family-trees/9/graph': answer(403, null, 'ACCESS_DENIED'),
    'GET /clans/3/reports': answer(200, paged([sister.queued, link.queued, near.queued], 12)),
    'GET /clans/3/reports/30': sister.detail,
    'GET /clans/3/reports/31': link.detail,
    'GET /clans/3/reports/32': near.detail,
    'GET /reports/me': answer(200, paged([brother.row, elsewhere.row, closed.row], 12)),
    'GET /reports/me/33': brother.detail,
    'GET /reports/me/34': elsewhere.detail,
    'GET /reports/me/35': closed.detail,
  });
  await signIn(page, rec);
  await page.waitForLoadState('networkidle');
  const readAtHome = traffic.calls.length;
  const card = (id: number) => page.locator(`[data-list-key="report:${id}"]`);
  const subject = (id: number) => card(id).getByRole('heading', { level: 3 });
  for (const [screen, search] of [
    ['/administration/approvals?section=reports', 'Tìm phản ánh'],
    ['/requests?tab=queue', 'Tìm trong danh sách'],
  ] as const) {
    await go(page, screen);
    await expect(subject(30)).toHaveText('Đỗ Thị Sen');
    await expect(subject(30).getByRole('link')).toHaveAttribute('href', '/members/41');
    await expect(subject(31)).toHaveText('Đỗ Thị Sen là mẹ của Lê Đình Phúc');
    await expect(subject(32)).toHaveText('Lê Đình Hòa');
    await expect(subject(32).getByRole('link')).toHaveAttribute('href', '/members/9');
    // Searching by that name finds them as well.
    await page.getByLabel(search, { exact: true }).fill('do thi sen');
    await expect(card(32)).toHaveCount(0);
    await expect(card(30)).toBeVisible();
    await expect(card(31)).toBeVisible();
  }
  await go(page, '/requests');
  await page.getByLabel('Tìm trong danh sách', { exact: true }).fill('');
  await expect(subject(33)).toHaveText('Lê Đình Phúc');
  await expect(subject(33).getByRole('link')).toHaveAttribute('href', '/members/42');
  // A profile of another clan does not open from here, so it is named without a link.
  await expect(subject(34)).toHaveText('Nguyễn Văn Khoa');
  await expect(subject(34).getByRole('link')).toHaveCount(0);
  await expect(subject(35)).toHaveText('Hồ sơ trong gia phả');
  await expectPlainWords(page, 'reports about several trees');
  // The tree being viewed was read by the home page; these screens share that answer.
  expect(traffic.calls.slice(readAtHome).map((call) => call.path)).not.toContain(
    '/family-trees/3/graph',
  );
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

test('manager with queue access can receive another account report for review', async ({
  page,
}) => {
  const rec = recording('member');
  const traffic = await serve(page, rec, {
    'GET /clans/3/reports': answer(
      200,
      paged([
        {
          ...receipt,
          contentAvailable: true,
          target: { type: 'CLAN_WEBSITE' },
          reasonCode: 'CONTENT_INACCURACY',
        },
      ]),
    ),
    'GET /clans/3/reports/30': answer(200, {
      ...receipt,
      submittedContent: {
        target: { type: 'CLAN_WEBSITE' },
        reasonCode: 'CONTENT_INACCURACY',
        description: privateWords,
        concernsOwner: true,
      },
      review: { currentTargetVersion: 0 },
    }),
    'POST /clans/3/reports/30/start-review': answer(200, {
      ...receipt,
      version: 3,
      status: 'REVIEWING',
    }),
  });
  await signIn(page, rec);
  await go(page, '/requests?tab=queue');
  await expect(page.getByText(privateWords)).toBeVisible();
  await page.getByRole('button', { name: 'Nhận xem xét' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Nhận xem xét' }).click();
  await expect.poll(() => traffic.writes.length).toBe(1);
  await expect(page.getByRole('button', { name: 'Kết luận' })).toHaveCount(0);
  await go(page, '/administration/approvals?section=reports');
  await expect(page.getByText(privateWords)).toBeVisible();
  expect(traffic.writes[0]?.path).toBe('/clans/3/reports/30/start-review');
});

test('a conclusion refused because the content changed keeps the note and is not retried blindly', async ({
  page,
}) => {
  const rec = recording('owner');
  let changed = false;
  const open = {
    ...receipt,
    status: 'REVIEWING',
    reviewAvailability: 'AVAILABLE',
    updatedAt: '2026-10-20T09:00:00Z',
  };
  const detail: Handler = (route) =>
    route.fulfill({
      json: envelope(200, {
        ...open,
        submittedContent: {
          target: { type: 'CLAN_WEBSITE' },
          reasonCode: 'CONTENT_INACCURACY',
          description: privateWords,
          concernsOwner: false,
        },
        review: {
          reviewerId: rec.meta.user.id,
          startedAt: '2026-10-20T09:00:00Z',
          submittedTargetVersion: 7,
          reviewedTargetVersion: 7,
          // The clan page was edited while the conclusion was being written.
          currentTargetVersion: changed ? 8 : 7,
        },
      }),
    });
  const conclusions: Record<string, unknown>[] = [];
  const traffic = await serve(page, rec, {
    'GET /clans/3/reports': answer(
      200,
      paged(
        [
          {
            ...open,
            contentAvailable: true,
            target: { type: 'CLAN_WEBSITE' },
            reasonCode: 'CONTENT_INACCURACY',
          },
        ],
        12,
      ),
    ),
    'GET /clans/3/reports/30': detail,
    'POST /clans/3/reports/30/conclusion': async (route, call) => {
      conclusions.push(call.body as Record<string, unknown>);
      changed = true;
      await route.fulfill({ status: 409, json: envelope(409, null, 'REPORT_TARGET_CHANGED') });
    },
  });
  await signIn(page, rec);
  await go(page, '/requests');
  await page.getByRole('button', { name: 'Phản ánh về dòng họ', exact: true }).click();
  await expect(page.getByText(privateWords)).toBeVisible();
  await page.getByRole('button', { name: 'Kết luận', exact: true }).click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByRole('heading', { name: 'Kết luận phản ánh' })).toBeVisible();
  await dialog.getByLabel('Kết quả').selectOption({ label: 'Cần thêm thông tin để xem xét.' });
  // Round 7, P0-6: the reporter sees the outcome only, and editing the profile first strands it.
  await expect(dialog).toContainText(
    'Người gửi thấy kết quả bạn chọn; ghi chú này chỉ người xem xét đọc được.',
  );
  await expect(dialog).toContainText(
    'Bản này chưa ghi được kết luận “đã điều chỉnh theo phản ánh”',
  );
  await expect(dialog).not.toContainText('hãy cập nhật trực tiếp tại hồ sơ');
  const note = dialog.getByLabel('Ghi chú kết luận');
  await note.fill('Chưa đủ chứng cứ để kết luận chính xác.');
  await dialog.getByRole('button', { name: 'Lưu kết luận' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Nội dung được phản ánh vừa thay đổi');
  await expect(note).toHaveValue('Chưa đủ chứng cứ để kết luận chính xác.');
  expect(conclusions).toEqual([
    {
      expectedVersion: 2,
      expectedTargetVersion: 7,
      decision: 'REJECTED',
      outcomeCode: 'INSUFFICIENT_INFORMATION',
      note: 'Chưa đủ chứng cứ để kết luận chính xác.',
    },
  ]);
  expect(conclusions[0]).not.toHaveProperty('actionReference');
  // Read again: the content moved on after review started, so "not adjusted" cannot be saved.
  await expect(dialog.getByRole('status')).toContainText(
    'không thể ghi kết luận “không điều chỉnh”',
  );
  await expect(dialog.getByRole('button', { name: 'Lưu kết luận' })).toBeDisabled();
  await expect(note).toHaveValue('Chưa đủ chứng cứ để kết luận chính xác.');
  await expectPlainWords(page, 'conclusion conflict');
  // Closing with a written note asks first; staying keeps every word.
  await page.keyboard.press('Escape');
  const confirm = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(note).toHaveValue('Chưa đủ chứng cứ để kết luận chính xác.');
  await dialog.getByRole('button', { name: 'Quay lại' }).click();
  await confirm.getByRole('button', { name: 'Bỏ thay đổi' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(conclusions).toHaveLength(1);
  // The list behind the dialog was read again after the refusal.
  expect(
    traffic.calls.filter((call) => call.method === 'GET' && call.path === '/clans/3/reports')
      .length,
  ).toBeGreaterThan(1);
  expect(traffic.misses).toEqual([]);
});

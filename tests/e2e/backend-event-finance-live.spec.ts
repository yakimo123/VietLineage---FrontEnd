import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  assertOwnedLoopback,
  backendOrigin,
  call,
  fixtureEmail,
  register,
  suffixOf,
  uiLogin,
} from '../support/live-backend';
import { go } from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_EVENT_FINANCE_LIVE !== 'true',
  'Opt-in owned loopback H2 and fictional test-mailbox accounts only.',
);
test.use({ viewport: { width: 1280, height: 720 }, trace: 'off', video: 'off', screenshot: 'off' });
test.setTimeout(240_000);

type Item = { id: number; version: number; name: string; workState: string; assigneeId?: number };
type Plan = { id: number; version: number; state: string; budgetTotal: number; items: Item[] };
type Cash = {
  id: number;
  version: number;
  state: string;
  donorId: number;
  collectedById: number;
  recordedById: number;
  confirmedById?: number | null;
  receiptNumber: string;
  amount: number;
  refundedAmount: number;
  decisionReason?: string | null;
  proofIds: number[];
};
type Expense = {
  id: number;
  version: number;
  state: string;
  budgetItemId: number;
  description: string;
  method: string;
  amount: number;
  returnedAmount: number;
  payee?: string | null;
  paymentReference?: string | null;
  decisionReason?: string | null;
  proofIds: number[];
};
/**
 * The evidence store of this run: `memory` is tests/support/local-object-store.mjs on 18083,
 * wired into the isolated H2 backend only; without it the backend has no private bucket (503).
 */
const storageOn = process.env.EVENT_FINANCE_LIVE_STORAGE === 'memory';
const store = 'http://127.0.0.1:18083';
const evidence = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4ea0000000049454e44ae426082',
  'hex',
);
/** A minute ago on the Vietnam wall clock, as the server expects (no zone). */
const vietnamMinuteAgo = () =>
  new Date(Date.now() + 7 * 3_600_000 - 60_000).toISOString().slice(0, 19);

/** A finance command with its own Idempotency-Key, as a second device would send it. */
function command(
  request: APIRequestContext,
  path: string,
  method: 'PATCH' | 'POST',
  data: unknown,
  token: string,
  key: string = randomUUID(),
) {
  return request.fetch(`${backendOrigin}/api/v1${path}`, {
    method,
    data,
    headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': key },
    maxRedirects: 0,
  });
}

test('real HTTP: a campaign waits for the plan; the owner drafts, approves, opens and tracks it; a member only reads', async ({
  page,
  browser,
  request,
  baseURL,
}, testInfo) => {
  assertOwnedLoopback(baseURL);
  expect((await request.get(`${backendOrigin}/actuator/health`)).status()).toBe(200);
  const email = fixtureEmail(),
    memberEmail = fixtureEmail(),
    password = 'EventFinance2026!';
  const owner = await register(request, email, password, 'Chủ họ kiểm thử dự toán');
  const member = await register(request, memberEmail, password, 'Thành viên lo mâm cỗ');
  const suffix = suffixOf(email);
  const clanName = `Dòng họ dự toán ${suffix}`;
  const clan = await call<{ id: number }>(
    request,
    '/clans',
    'POST',
    { name: clanName, code: `PLAN-${suffix}` },
    owner.accessToken,
  );
  const invite = await call<{ inviteCode: string }>(
    request,
    '/invitations',
    'POST',
    {
      clanId: clan.id,
      inviterId: owner.user.id,
      inviteeEmail: memberEmail,
      inviteeId: member.user.id,
    },
    owner.accessToken,
  );
  await call(
    request,
    `/invitations/code/${invite.inviteCode}/accept`,
    'POST',
    undefined,
    member.accessToken,
    200,
  );
  const created = await call<{ id: number; version: number }>(
    request,
    `/clans/${clan.id}/events`,
    'POST',
    {
      name: 'Giỗ kiểm thử dự toán',
      description: null,
      type: 'MEMORIAL',
      startTime: '2027-01-20T08:00:00',
      endTime: null,
      relatedMemberId: null,
      locationId: null,
    },
    owner.accessToken,
  );
  const eventId = created.id;
  await call(
    request,
    `/clans/${clan.id}/events/${eventId}/publish`,
    'POST',
    { expectedVersion: created.version },
    owner.accessToken,
    200,
  );
  const fund = await call<{ id: number; version: number }>(
    request,
    `/clans/${clan.id}/fund-accounts`,
    'POST',
    {
      bankSource: 'DEMO-BANK',
      accountNumber: `000-${suffix}`,
      holderName: 'Quy thu nghiem (hu cau)',
      enabled: true,
    },
    owner.accessToken,
  );
  const campaignName = `Quỹ giỗ kiểm thử ${suffix}`;
  const campaign = await call<{ id: number }>(
    request,
    `/clans/${clan.id}/donation-campaigns`,
    'POST',
    {
      name: campaignName,
      purpose: 'Góp chung cho lễ giỗ (dữ liệu hư cấu)',
      cancellationRules: 'Nếu đợt bị hủy, ban liên lạc hoàn lại từng người.',
      supportContact: 'Ban liên lạc hư cấu',
      targetAmount: 1_000_000,
      eventId,
      opensAt: '2026-11-01T00:00:00',
      closesAt: '2027-12-31T00:00:00',
      fundAccountId: fund.id,
      expectedFundAccountVersion: fund.version,
      currency: 'VND',
    },
    owner.accessToken,
  );
  const planPath = `/clans/${clan.id}/events/${eventId}/finance/plan`;
  const readPlan = (token = owner.accessToken) =>
    call<Plan>(request, planPath, 'GET', undefined, token);
  const planStatus = async (token: string) =>
    (
      await request.get(`${backendOrigin}/api/v1${planPath}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
    ).status();

  // 1. The campaign of a new event cannot open before the event has an approved plan.
  await uiLogin(page, email, password, clanName);
  await go(page, '/donations');
  await page.getByRole('button', { name: 'Mở tiếp nhận', exact: true }).click();
  const opening = page.getByRole('dialog', { name: 'Mở tiếp nhận đóng góp?' });
  await opening.getByRole('button', { name: 'Mở tiếp nhận', exact: true }).click();
  await expect(opening.getByRole('alert')).toContainText(
    'Sự kiện cần dự toán đã duyệt và đang mở thu',
  );
  await opening.getByRole('link', { name: 'Mở kế hoạch & dự toán của sự kiện' }).click();
  await expect(page).toHaveURL(new RegExp(`/events/${eventId}\\?tab=plan$`));
  const panel = page.getByRole('tabpanel');
  await expect(panel.getByText('Chưa có kế hoạch', { exact: true })).toBeVisible();

  // 2. Draft: real accounts as assignees, whole đồng, total by the server.
  await panel.getByRole('button', { name: 'Lập kế hoạch', exact: true }).click();
  await page.getByLabel('Tên kế hoạch *', { exact: true }).fill('Kế hoạch giỗ kiểm thử');
  await page
    .getByRole('textbox', { name: 'Mục đích *', exact: true })
    .fill('Dự trù chi phí trước khi kêu gọi đóng góp');
  await expect(page.locator('.finance-collection-methods')).toContainText('Tiền mặt');
  await expect(page.locator('.finance-collection-methods')).toContainText('Chuyển khoản');
  await page.getByLabel('Tên hạng mục 1', { exact: true }).fill('Mâm cỗ');
  await page.getByLabel('Số lượng hạng mục 1', { exact: true }).fill('2');
  await page.getByLabel('Đơn giá hạng mục 1', { exact: true }).fill('500000');
  await page
    .getByLabel('Người phụ trách hạng mục 1', { exact: true })
    .selectOption(String(member.user.id));
  await page.getByRole('button', { name: 'Thêm hạng mục', exact: true }).click();
  await page.getByLabel('Tên hạng mục 2', { exact: true }).fill('Hương hoa');
  await page.getByLabel('Đơn giá hạng mục 2', { exact: true }).fill('200000');
  await page.getByRole('button', { name: 'Lưu dự toán nháp', exact: true }).click();
  await expect(page.getByText(/Đã lập kế hoạch nháp\./)).toBeVisible();
  let plan = await readPlan();
  expect([plan.state, plan.budgetTotal, plan.items.map((item) => item.assigneeId ?? null)]).toEqual(
    ['DRAFT', 1_200_000, [member.user.id, null]],
  );
  // A draft is the owner's alone.
  expect(await planStatus(member.accessToken)).toBe(404);

  // 3. Edit the draft (every item is replaced), then approve and open collection.
  await page.getByRole('button', { name: 'Sửa dự toán', exact: true }).click();
  await page.getByLabel('Đơn giá hạng mục 2', { exact: true }).fill('250000');
  await page.getByRole('button', { name: 'Lưu dự toán nháp', exact: true }).click();
  await expect(page.getByText('Đã lưu dự toán nháp.', { exact: true })).toBeVisible();
  await expect(page.locator('.finance-table tfoot')).toContainText('1.250.000 đ');
  await page.getByRole('button', { name: 'Duyệt dự toán', exact: true }).click();
  const approve = page.getByRole('dialog', { name: 'Duyệt dự toán?' });
  await approve.getByRole('button', { name: 'Duyệt dự toán', exact: true }).click();
  await expect(approve).toBeHidden();
  await expect(page.getByText(/Đã duyệt dự toán\./)).toBeVisible();
  expect((await readPlan(member.accessToken)).state).toBe('APPROVED');
  await page.getByRole('button', { name: 'Mở thu đóng góp', exact: true }).click();
  const open = page.getByRole('dialog', { name: 'Mở thu đóng góp?' });
  await open.getByRole('button', { name: 'Mở thu', exact: true }).click();
  await expect(open).toBeHidden();
  await expect(page.getByText('Đã mở thu đóng góp theo dự toán đã duyệt.')).toBeVisible();
  plan = await readPlan();
  expect([plan.state, plan.budgetTotal]).toEqual(['FUNDRAISING', 1_250_000]);

  // 4. Progress, then a change made elsewhere: the screen reloads and the owner chooses again.
  await page.getByRole('combobox', { name: 'Tiến độ: Mâm cỗ', exact: true }).selectOption('DONE');
  await expect(page.getByText('Đã lưu tiến độ “Mâm cỗ”: Đã xong.')).toBeVisible();
  const incense = plan.items.find((item) => item.name === 'Hương hoa')!;
  const elsewhere = await command(
    request,
    `${planPath}/items/${incense.id}/progress`,
    'PATCH',
    { expectedVersion: incense.version, workState: 'IN_PROGRESS' },
    owner.accessToken,
  );
  expect(elsewhere.status()).toBe(200);
  const incenseProgress = page.getByRole('combobox', { name: 'Tiến độ: Hương hoa', exact: true });
  await incenseProgress.selectOption('DONE');
  await expect(page.getByText(/Hạng mục vừa được cập nhật ở nơi khác/)).toBeVisible();
  await expect(incenseProgress).toHaveValue('IN_PROGRESS');
  await incenseProgress.selectOption('DONE');
  await expect(page.getByText('Đã lưu tiến độ “Hương hoa”: Đã xong.')).toBeVisible();
  plan = await readPlan();
  expect(plan.items.map((item) => item.workState)).toEqual(['DONE', 'DONE']);
  await expect(page.locator('.finance-plan')).not.toContainText('undefined');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('live-plan-owner-1280.png') });

  // 5. With the plan collecting, the same campaign opens and is bound to it.
  await go(page, '/donations');
  await page.getByRole('button', { name: 'Mở tiếp nhận', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Mở tiếp nhận đóng góp?' })
    .getByRole('button', { name: 'Mở tiếp nhận', exact: true })
    .click();
  await expect(page.getByText(new RegExp(`Đã mở tiếp nhận “${campaignName}”`))).toBeVisible();
  const campaigns = await call<{ content: { id: number; status: string }[] }>(
    request,
    `/clans/${clan.id}/donation-campaigns?page=0&size=20`,
    'GET',
    undefined,
    owner.accessToken,
  );
  expect(campaigns.content.find((item) => item.id === campaign.id)?.status).toBe('OPEN');
  expect((await readPlan()).state).toBe('FUNDRAISING');

  // 6. A member reads the plan, without tools; the server refuses their writes.
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const memberPage = await context.newPage();
  try {
    await uiLogin(memberPage, memberEmail, password, clanName);
    await go(memberPage, `/events/${eventId}?tab=plan`);
    const memberPanel = memberPage.getByRole('tabpanel');
    await expect(memberPanel.locator('.finance-plan-title h2')).toHaveText('Kế hoạch giỗ kiểm thử');
    await expect(memberPanel.locator('.finance-table tbody tr').first()).toContainText(
      'Thành viên lo mâm cỗ',
    );
    await expect(memberPanel.getByRole('combobox')).toHaveCount(0);
    for (const name of ['Sửa dự toán', 'Duyệt dự toán', 'Mở thu đóng góp'])
      await expect(memberPage.getByRole('button', { name, exact: true })).toHaveCount(0);
    await memberPage.screenshot({ path: testInfo.outputPath('live-plan-member-1280.png') });
  } finally {
    await context.close();
  }
  const first = (await readPlan()).items[0]!;
  const progressPath = `${planPath}/items/${first.id}/progress`;
  const memberTry = await command(
    request,
    progressPath,
    'PATCH',
    { expectedVersion: first.version, workState: 'TODO' },
    member.accessToken,
  );
  expect(memberTry.status()).toBe(403);

  // 7. What the screen relies on: the same key and body replay the first answer, once.
  const key = randomUUID();
  const body = { expectedVersion: first.version, workState: 'IN_PROGRESS' };
  const once = await command(request, progressPath, 'PATCH', body, owner.accessToken, key);
  const again = await command(request, progressPath, 'PATCH', body, owner.accessToken, key);
  expect([once.status(), again.status()]).toEqual([200, 200]);
  expect(await again.json()).toMatchObject({ data: (await once.json()).data });
  expect((await readPlan()).items[0]!.version).toBe(first.version + 1);
  const changed = await command(
    request,
    progressPath,
    'PATCH',
    { ...body, workState: 'TODO' },
    owner.accessToken,
    key,
  );
  expect([changed.status(), (await changed.json()).errorCode]).toEqual([
    409,
    'EVENT_FINANCE_COMMAND_CONFLICT',
  ]);
});

test(`real HTTP: cash receipts — the owner writes them for a member, ${
  storageOn
    ? 'confirms one with evidence and refunds part'
    : 'finds the evidence store not set up (503)'
}; only the donor and the owner see a receipt`, async ({
  page,
  browser,
  request,
  baseURL,
}, testInfo) => {
  assertOwnedLoopback(baseURL);
  expect((await request.get(`${backendOrigin}/actuator/health`)).status()).toBe(200);
  const password = 'EventCash2026!';
  const emails = [fixtureEmail(), fixtureEmail(), fixtureEmail()] as const;
  const owner = await register(request, emails[0], password, 'Chủ họ kiểm thử tiền mặt');
  const donor = await register(request, emails[1], password, 'Thành viên nộp tiền mặt');
  const other = await register(request, emails[2], password, 'Thành viên không liên quan');
  const suffix = suffixOf(emails[0]);
  const clanName = `Dòng họ tiền mặt ${suffix}`;
  const clan = await call<{ id: number }>(
    request,
    '/clans',
    'POST',
    { name: clanName, code: `CASH-${suffix}` },
    owner.accessToken,
  );
  for (const [account, address] of [
    [donor, emails[1]],
    [other, emails[2]],
  ] as const) {
    const invite = await call<{ inviteCode: string }>(
      request,
      '/invitations',
      'POST',
      {
        clanId: clan.id,
        inviterId: owner.user.id,
        inviteeEmail: address,
        inviteeId: account.user.id,
      },
      owner.accessToken,
    );
    await call(
      request,
      `/invitations/code/${invite.inviteCode}/accept`,
      'POST',
      undefined,
      account.accessToken,
      200,
    );
  }
  const created = await call<{ id: number; version: number }>(
    request,
    `/clans/${clan.id}/events`,
    'POST',
    {
      name: 'Giỗ kiểm thử thu tiền mặt',
      description: null,
      type: 'MEMORIAL',
      startTime: '2027-01-20T08:00:00',
      endTime: null,
      relatedMemberId: null,
      locationId: null,
    },
    owner.accessToken,
  );
  const eventId = created.id;
  await call(
    request,
    `/clans/${clan.id}/events/${eventId}/publish`,
    'POST',
    { expectedVersion: created.version },
    owner.accessToken,
    200,
  );
  // Part 1 through the API this time: an approved plan, open for collection.
  const base = `/clans/${clan.id}/events/${eventId}/finance`;
  const plan = await command(
    request,
    `${base}/plan`,
    'POST',
    {
      name: 'Kế hoạch giỗ thu tiền mặt',
      purpose: 'Dự trù chi phí lễ giỗ (dữ liệu hư cấu)',
      environment: 'LIVE',
      items: [{ name: 'Mâm cỗ', quantity: 2, unitCost: 500000 }],
    },
    owner.accessToken,
  );
  expect(plan.status()).toBe(201);
  for (const [expectedVersion, action] of [
    [0, 'APPROVE'],
    [1, 'OPEN'],
  ] as const) {
    const step = await command(
      request,
      `${base}/plan/actions`,
      'POST',
      { expectedVersion, action, reason: 'Kiểm thử thu tiền mặt' },
      owner.accessToken,
    );
    expect(step.status(), action).toBe(200);
  }
  const readCash = (id: number, token = owner.accessToken) =>
    call<Cash>(request, `${base}/cash-contributions/${id}`, 'GET', undefined, token);
  const allCash = async () =>
    (
      await call<{ content: Cash[] }>(
        request,
        `${base}/cash-contributions?page=0&size=20`,
        'GET',
        undefined,
        owner.accessToken,
      )
    ).content;
  const cashTotals = async () =>
    (
      await call<{ cash: { received: number; refunded: number } }>(
        request,
        `${base}/report`,
        'GET',
        undefined,
        owner.accessToken,
      )
    ).cash;
  const statusOf = async (path: string, token: string) =>
    (
      await request.get(`${backendOrigin}/api/v1${path}`, {
        headers: { Authorization: `Bearer ${token}` },
        maxRedirects: 0,
      })
    ).status();
  const png = (name: string) => ({ name, mimeType: 'image/png', buffer: evidence });

  // 1. A receipt for the member, the money taken in hand by the owner: it waits, it does not count.
  await uiLogin(page, emails[0], password, clanName);
  await go(page, `/events/${eventId}?tab=cash`);
  const panel = page.getByRole('tabpanel');
  await expect(panel.getByText('Chưa có phiếu tiền mặt nào', { exact: true })).toBeVisible();
  const form = page.locator('.finance-cash-form');
  const write = async (number: string, amount: string, donorId: number) => {
    await page.getByRole('button', { name: 'Ghi phiếu thu', exact: true }).click();
    await form.getByLabel('Người đóng góp *').selectOption(String(donorId));
    await form.getByLabel('Người nhận tiền *').selectOption(String(owner.user.id));
    await form.getByLabel('Số phiếu thu *').fill(number);
    await form.getByLabel('Số tiền (đồng) *').fill(amount);
    await form.getByLabel('Ghi chú *').fill('Nộp trực tiếp cho chủ họ (dữ liệu hư cấu)');
    await form.getByRole('button', { name: 'Ghi phiếu thu', exact: true }).click();
    await expect(
      page.getByText(new RegExp(`Đã ghi phiếu ${number}: đang chờ xác nhận`)),
    ).toBeVisible();
  };
  const first = `PT-${suffix}-1`;
  await write(first, '500000', donor.user.id);
  const [written] = await allCash();
  expect([
    written!.receiptNumber,
    written!.state,
    written!.amount,
    written!.donorId,
    written!.collectedById,
    written!.recordedById,
  ]).toEqual([first, 'PENDING', 500000, donor.user.id, owner.user.id, owner.user.id]);
  expect((await cashTotals()).received).toBe(0);
  const detail = page.locator('.finance-cash-detail');
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Chờ xác nhận');

  // 2. Who may read what: members never list receipts or the books; a receipt is the donor's.
  for (const path of [
    `${base}/cash-contributions?page=0&size=20`,
    `${base}/contributions?page=0&size=20`,
    `${base}/entries?page=0&size=20`,
    `${base}/history?page=0&size=20`,
  ])
    expect(await statusOf(path, donor.accessToken), path).toBe(403);
  expect(await statusOf(`${base}/cash-contributions/${written!.id}`, donor.accessToken)).toBe(200);
  expect(await statusOf(`${base}/cash-contributions/${written!.id}`, other.accessToken)).toBe(404);
  const othersOwn = await call<{ content: Cash[] }>(
    request,
    `${base}/cash-contributions/me?page=0&size=20`,
    'GET',
    undefined,
    other.accessToken,
  );
  expect(othersOwn.content).toEqual([]);

  // 3. Confirmation needs evidence.
  await detail.getByRole('button', { name: 'Xác nhận đã nhận tiền', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Xác nhận đã nhận tiền?' });
  await confirm.getByLabel('Minh chứng đã nhận tiền *').setInputFiles(png('phieu-thu.png'));
  await confirm.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  if (!storageOn) {
    // No private bucket on this backend: refused, the form stays, nothing is confirmed.
    await expect(confirm.getByRole('alert')).toContainText('Kho lưu minh chứng chưa sẵn sàng');
    await expect(confirm.locator('.finance-cash-hint')).toContainText('phieu-thu.png');
    expect((await readCash(written!.id)).state).toBe('PENDING');
    expect((await cashTotals()).received).toBe(0);
    await page.screenshot({ path: testInfo.outputPath('live-cash-storage-503-1280.png') });
    await confirm.getByRole('button', { name: 'Để sau', exact: true }).click();
    await detail.getByRole('button', { name: 'Từ chối phiếu', exact: true }).click();
    const reject = page.getByRole('dialog', { name: 'Từ chối phiếu thu?' });
    await reject.getByLabel('Lý do từ chối *').fill('Chưa có minh chứng, ghi lại sau');
    await reject.getByRole('button', { name: 'Từ chối phiếu', exact: true }).click();
    await expect(reject).toBeHidden();
    const rejected = await readCash(written!.id);
    expect([rejected.state, rejected.decisionReason]).toEqual([
      'REJECTED',
      'Chưa có minh chứng, ghi lại sau',
    ]);
  } else {
    await expect(confirm).toBeHidden();
    await expect(
      page.getByText(`Đã xác nhận phiếu ${first}: 500.000 đ được cộng vào số đã thu.`),
    ).toBeVisible();
    const confirmed = await readCash(written!.id);
    expect([confirmed.state, confirmed.proofIds.length, confirmed.confirmedById]).toEqual([
      'CONFIRMED',
      1,
      owner.user.id,
    ]);
    expect((await cashTotals()).received).toBe(500000);
    await detail.getByRole('button', { name: 'Xem minh chứng 1', exact: true }).click();
    await expect(
      detail.getByRole('img', { name: `Minh chứng 1 của phiếu ${first}` }),
    ).toBeVisible();
    // Part of it handed back, with its own evidence; the receipt stays confirmed.
    await detail.getByRole('button', { name: 'Ghi nhận hoàn tiền', exact: true }).click();
    const refund = page.getByRole('dialog', { name: 'Ghi nhận hoàn tiền mặt?' });
    await refund.getByLabel('Số tiền hoàn (đồng) *').fill('100000');
    await refund.getByLabel('Số chứng từ hoàn tiền *').fill(`PH-${suffix}-1`);
    await refund.getByLabel('Minh chứng đã trả lại tiền *').setInputFiles(png('bien-nhan.png'));
    await refund.getByRole('button', { name: 'Ghi nhận hoàn tiền', exact: true }).click();
    await expect(refund).toBeHidden();
    const refunded = await readCash(written!.id);
    expect([refunded.state, refunded.refundedAmount, refunded.proofIds.length]).toEqual([
      'CONFIRMED',
      100000,
      2,
    ]);
    expect(await cashTotals()).toMatchObject({ received: 500000, refunded: 100000 });
    await expect(page.locator('.finance-cash .finance-facts')).toContainText('100.000 đ');
    // The files went to the store from the browser; the backend checked and sealed them.
    const journal = (await (await request.get(`${store}/__journal`)).json()) as {
      method: string;
      key: string;
      status: number;
      browser: boolean;
    }[];
    expect(journal.filter((e) => e.browser && e.method === 'PUT' && e.status === 200)).toHaveLength(
      2,
    );
    expect(
      journal.filter((e) => !e.browser && e.method === 'PUT' && e.key.includes('/sealed/')),
    ).toHaveLength(2);
    expect(journal.some((e) => e.browser && e.method === 'GET' && e.status === 200)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('live-cash-confirmed-1280.png') });
  }
  // Signed links and tokens never reach browser storage.
  expect(
    await page.evaluate(() =>
      JSON.stringify({ ...localStorage, ...sessionStorage }).includes('X-Amz-'),
    ),
  ).toBe(false);

  // 4. A receipt changed elsewhere: the refusal reloads it and the owner sees what it is now.
  await detail.getByRole('button', { name: 'Danh sách phiếu' }).click();
  const second = `PT-${suffix}-2`;
  await write(second, '200000', donor.user.id);
  const pending = (await allCash()).find((item) => item.receiptNumber === second)!;
  const elsewhere = await command(
    request,
    `${base}/cash-contributions/${pending.id}/actions`,
    'POST',
    { expectedVersion: pending.version, action: 'REJECT', reason: 'Từ chối ở thiết bị khác' },
    owner.accessToken,
  );
  expect(elsewhere.status()).toBe(200);
  await detail.getByRole('button', { name: 'Từ chối phiếu', exact: true }).click();
  const reject = page.getByRole('dialog', { name: 'Từ chối phiếu thu?' });
  await reject.getByLabel('Lý do từ chối *').fill('Từ chối trên màn hình cũ');
  await reject.getByRole('button', { name: 'Từ chối phiếu', exact: true }).click();
  await expect(reject).toBeHidden();
  await expect(panel).toContainText('Phiếu vừa được cập nhật ở nơi khác nên chưa từ chối');
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Đã từ chối');
  await expect(detail.getByRole('button', { name: 'Từ chối phiếu', exact: true })).toHaveCount(0);
  expect((await readCash(pending.id)).decisionReason).toBe('Từ chối ở thiết bị khác');

  // 5. What the screen relies on: the same key and body replay one receipt; another body is refused.
  const key = randomUUID();
  const receipt = {
    expectedVersion: (
      await call<Plan>(request, `${base}/plan`, 'GET', undefined, owner.accessToken)
    ).version,
    donorId: other.user.id,
    collectedById: owner.user.id,
    receiptNumber: `PT-${suffix}-3`,
    amount: 50000,
    receivedAt: vietnamMinuteAgo(),
    note: 'Ghi từ thiết bị khác (dữ liệu hư cấu)',
  };
  const once = await command(
    request,
    `${base}/cash-contributions`,
    'POST',
    receipt,
    owner.accessToken,
    key,
  );
  const again = await command(
    request,
    `${base}/cash-contributions`,
    'POST',
    receipt,
    owner.accessToken,
    key,
  );
  expect([once.status(), again.status()]).toEqual([201, 201]);
  expect((await again.json()).data).toEqual((await once.json()).data);
  expect(
    (await allCash()).filter((item) => item.receiptNumber === receipt.receiptNumber),
  ).toHaveLength(1);
  const changed = await command(
    request,
    `${base}/cash-contributions`,
    'POST',
    { ...receipt, amount: 60000 },
    owner.accessToken,
    key,
  );
  expect([changed.status(), (await changed.json()).errorCode]).toEqual([
    409,
    'EVENT_FINANCE_COMMAND_CONFLICT',
  ]);
  await expect(page.locator('.finance-cash')).not.toContainText('undefined');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await detail.getByRole('button', { name: 'Danh sách phiếu' }).click();
  await expect(page.locator('.finance-cash-table tbody tr')).toHaveCount(3);
  await page.screenshot({ path: testInfo.outputPath('live-cash-owner-1280.png') });

  // 6. The donor sees their own receipts only, with evidence, and no owner tools.
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const donorPage = await context.newPage();
  try {
    await uiLogin(donorPage, emails[1], password, clanName);
    await go(donorPage, `/events/${eventId}?tab=cash`);
    const own = donorPage.getByRole('tabpanel');
    await expect(own.getByRole('heading', { name: 'Phiếu tiền mặt của tôi' })).toBeVisible();
    const rows = own.locator('.finance-cash-table tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(own).not.toContainText(`PT-${suffix}-3`);
    await expect(donorPage.getByRole('button', { name: 'Ghi phiếu thu', exact: true })).toHaveCount(
      0,
    );
    await own.getByRole('button', { name: `Xem phiếu ${first}`, exact: true }).click();
    const mine = donorPage.locator('.finance-cash-detail');
    await expect(mine.locator('.finance-plan-badges')).toContainText(
      storageOn ? 'Đã xác nhận' : 'Đã từ chối',
    );
    for (const name of ['Xác nhận đã nhận tiền', 'Từ chối phiếu', 'Ghi nhận hoàn tiền'])
      await expect(donorPage.getByRole('button', { name, exact: true })).toHaveCount(0);
    if (storageOn) {
      await mine.getByRole('button', { name: 'Xem minh chứng 1', exact: true }).click();
      await expect(
        mine.getByRole('img', { name: `Minh chứng 1 của phiếu ${first}` }),
      ).toBeVisible();
    }
    await donorPage.screenshot({ path: testInfo.outputPath('live-cash-donor-1280.png') });
  } finally {
    await context.close();
  }
});

test(`real HTTP: expenses — the owner drafts, submits, is refused over the budget and approves within it${
  storageOn ? ', pays with evidence and records a return' : ', but no cash is on hand'
}; a member sees approved and paid ones only, without private details`, async ({
  page,
  browser,
  request,
  baseURL,
}, testInfo) => {
  assertOwnedLoopback(baseURL);
  expect((await request.get(`${backendOrigin}/actuator/health`)).status()).toBe(200);
  const password = 'EventSpend2026!';
  const emails = [fixtureEmail(), fixtureEmail()] as const;
  const owner = await register(request, emails[0], password, 'Chủ họ kiểm thử khoản chi');
  const member = await register(request, emails[1], password, 'Thành viên xem khoản chi');
  const suffix = suffixOf(emails[0]);
  const clanName = `Dòng họ khoản chi ${suffix}`;
  const clan = await call<{ id: number }>(
    request,
    '/clans',
    'POST',
    { name: clanName, code: `SPEND-${suffix}` },
    owner.accessToken,
  );
  const invite = await call<{ inviteCode: string }>(
    request,
    '/invitations',
    'POST',
    {
      clanId: clan.id,
      inviterId: owner.user.id,
      inviteeEmail: emails[1],
      inviteeId: member.user.id,
    },
    owner.accessToken,
  );
  await call(
    request,
    `/invitations/code/${invite.inviteCode}/accept`,
    'POST',
    undefined,
    member.accessToken,
    200,
  );
  const created = await call<{ id: number; version: number }>(
    request,
    `/clans/${clan.id}/events`,
    'POST',
    {
      name: 'Giỗ kiểm thử khoản chi',
      description: null,
      type: 'MEMORIAL',
      startTime: '2027-01-20T08:00:00',
      endTime: null,
      relatedMemberId: null,
      locationId: null,
    },
    owner.accessToken,
  );
  const eventId = created.id;
  await call(
    request,
    `/clans/${clan.id}/events/${eventId}/publish`,
    'POST',
    { expectedVersion: created.version },
    owner.accessToken,
    200,
  );
  // Parts 1 and 2 through the API: an approved plan, open for collection.
  const base = `/clans/${clan.id}/events/${eventId}/finance`;
  const plan = await command(
    request,
    `${base}/plan`,
    'POST',
    {
      name: 'Kế hoạch giỗ có khoản chi',
      purpose: 'Dự trù chi phí lễ giỗ (dữ liệu hư cấu)',
      environment: 'LIVE',
      items: [
        { name: 'Mâm cỗ', quantity: 2, unitCost: 500000 },
        { name: 'Hương hoa', quantity: 1, unitCost: 200000 },
      ],
    },
    owner.accessToken,
  );
  expect(plan.status()).toBe(201);
  for (const [expectedVersion, action] of [
    [0, 'APPROVE'],
    [1, 'OPEN'],
  ] as const) {
    const step = await command(
      request,
      `${base}/plan/actions`,
      'POST',
      { expectedVersion, action, reason: 'Kiểm thử khoản chi' },
      owner.accessToken,
    );
    expect(step.status(), action).toBe(200);
  }
  const readPlan = () => call<Plan>(request, `${base}/plan`, 'GET', undefined, owner.accessToken);
  const opened = await readPlan();
  const feast = opened.items.find((item) => item.name === 'Mâm cỗ')!;
  const flowers = opened.items.find((item) => item.name === 'Hương hoa')!;
  const readExpense = (id: number, token = owner.accessToken) =>
    call<Expense>(request, `${base}/expenses/${id}`, 'GET', undefined, token);
  const allExpenses = async (token = owner.accessToken) =>
    (
      await call<{ content: Expense[] }>(
        request,
        `${base}/expenses?page=0&size=20`,
        'GET',
        undefined,
        token,
      )
    ).content;
  type Totals = { spent: number; returned: number; expenseReserved: number; available: number };
  const totals = () =>
    call<{ cash: Totals; bank: Totals }>(
      request,
      `${base}/report`,
      'GET',
      undefined,
      owner.accessToken,
    );
  const statusOf = async (path: string, token: string) =>
    (
      await request.get(`${backendOrigin}/api/v1${path}`, {
        headers: { Authorization: `Bearer ${token}` },
        maxRedirects: 0,
      })
    ).status();
  const resourceOf = async (response: Awaited<ReturnType<typeof command>>) =>
    ((await response.json()) as { data: { resourceId: number } }).data.resourceId;
  const png = (name: string) => ({ name, mimeType: 'image/png', buffer: evidence });

  if (storageOn) {
    // Cash on hand: a receipt confirmed with evidence, straight through the API and the store.
    const receipt = await command(
      request,
      `${base}/cash-contributions`,
      'POST',
      {
        expectedVersion: opened.version,
        donorId: member.user.id,
        collectedById: owner.user.id,
        receiptNumber: `PT-${suffix}-1`,
        amount: 500000,
        receivedAt: vietnamMinuteAgo(),
        note: 'Tiền mặt để chi lễ giỗ (dữ liệu hư cấu)',
      },
      owner.accessToken,
    );
    expect(receipt.status()).toBe(201);
    const cashId = await resourceOf(receipt);
    const ticket = await call<{
      proof: { id: number };
      upload: { url: string; requiredHeaders: Record<string, string> };
    }>(
      request,
      `${base}/proof-uploads`,
      'POST',
      {
        expectedVersion: 0,
        purpose: 'CASH_RECEIPT',
        cashContributionId: cashId,
        mime: 'image/png',
        sizeBytes: evidence.length,
      },
      owner.accessToken,
    );
    expect(new URL(ticket.upload.url).origin).toBe(store);
    const put = await request.fetch(ticket.upload.url, {
      method: 'PUT',
      data: evidence,
      headers: ticket.upload.requiredHeaders,
    });
    expect(put.status()).toBe(200);
    const ready = await call<{ state: string }>(
      request,
      `${base}/proof-uploads/${ticket.proof.id}/finalize`,
      'POST',
      { expectedVersion: 0 },
      owner.accessToken,
      200,
    );
    expect(ready.state).toBe('READY');
    const confirm = await command(
      request,
      `${base}/cash-contributions/${cashId}/actions`,
      'POST',
      {
        expectedVersion: 0,
        action: 'CONFIRM',
        reason: 'Đã nhận tiền mặt',
        proofId: ticket.proof.id,
      },
      owner.accessToken,
    );
    expect(confirm.status()).toBe(200);
    expect((await totals()).cash.available).toBe(500000);
  }

  // 1. A draft over its item's budget: written and submitted, then refused at approval.
  await uiLogin(page, emails[0], password, clanName);
  await go(page, `/events/${eventId}?tab=expenses`);
  const panel = page.getByRole('tabpanel');
  await expect(panel.getByText('Chưa có khoản chi nào', { exact: true })).toBeVisible();
  const form = page.locator('.finance-expense-form');
  await page.getByRole('button', { name: 'Ghi khoản chi', exact: true }).click();
  await form.getByLabel('Hạng mục dự toán *').selectOption(String(flowers.id));
  await form.getByLabel('Số tiền (đồng) *').fill('300000');
  await form.getByLabel('Nội dung chi *').fill('Mua hương hoa và nến (dữ liệu hư cấu)');
  await form.getByLabel('Người nhận tiền *').fill('Cửa hàng hoa hư cấu');
  await form.getByLabel('Tiền mặt', { exact: true }).check();
  await expect(form.locator('.finance-expense-advice')).toContainText('vượt phần dự toán còn lại');
  await form.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await expect(page.getByText(/Đã lưu bản nháp khoản chi/)).toBeVisible();
  const [draft] = await allExpenses();
  expect([draft!.state, draft!.amount, draft!.budgetItemId, draft!.method, draft!.version]).toEqual(
    ['DRAFT', 300000, flowers.id, 'CASH', 0],
  );
  expect((await totals()).cash.expenseReserved).toBe(0);
  const detail = page.locator('.finance-cash-detail');
  const submit = async () => {
    await detail.getByRole('button', { name: 'Trình duyệt', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Trình duyệt khoản chi?' })
      .getByRole('button', { name: 'Trình duyệt', exact: true })
      .click();
    await expect(detail.locator('.finance-plan-badges')).toHaveText('Chờ duyệt');
  };
  await submit();
  const approve = page.getByRole('dialog', { name: 'Duyệt khoản chi?' });
  await detail.getByRole('button', { name: 'Duyệt chi', exact: true }).click();
  await approve.getByRole('button', { name: 'Duyệt chi', exact: true }).click();
  await expect(approve).toBeHidden();
  const refusal = panel.getByRole('alert');
  await expect(refusal).toContainText('vượt phần dự toán còn lại của hạng mục');
  expect((await readExpense(draft!.id)).state).toBe('SUBMITTED');

  // 2. Sent back, corrected within the budget (a draft again), submitted and approved again.
  await detail.getByRole('button', { name: 'Từ chối', exact: true }).click();
  const reject = page.getByRole('dialog', { name: 'Từ chối khoản chi?' });
  await reject.getByLabel('Lý do từ chối *').fill('Vượt dự toán hương hoa');
  await reject.getByRole('button', { name: 'Từ chối', exact: true }).click();
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Bị từ chối');
  await detail.getByRole('button', { name: 'Sửa lại', exact: true }).click();
  await form.getByLabel('Số tiền (đồng) *').fill('150000');
  await form.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Bản nháp');
  const corrected = await readExpense(draft!.id);
  expect([corrected.state, corrected.amount, corrected.decisionReason]).toEqual([
    'DRAFT',
    150000,
    'Vượt dự toán hương hoa',
  ]);
  await submit();
  await detail.getByRole('button', { name: 'Duyệt chi', exact: true }).click();
  await approve.getByRole('button', { name: 'Duyệt chi', exact: true }).click();
  await expect(approve).toBeHidden();
  if (!storageOn) {
    // No cash was confirmed (that needs the evidence store): refused for its own source.
    await expect(refusal).toContainText('tiền mặt và chuyển khoản tính riêng');
    expect((await readExpense(draft!.id)).state).toBe('SUBMITTED');
    expect((await totals()).cash.expenseReserved).toBe(0);
    await page.screenshot({ path: testInfo.outputPath('live-expense-refused-1280.png') });
    await detail.getByRole('button', { name: 'Hủy khoản chi', exact: true }).click();
    const cancel = page.getByRole('dialog', { name: 'Hủy khoản chi?' });
    await cancel.getByLabel('Lý do hủy *').fill('Chưa có tiền mặt, ghi lại sau');
    await cancel.getByRole('button', { name: 'Hủy khoản chi', exact: true }).click();
    await expect(cancel).toBeHidden();
    await expect(detail.locator('.finance-plan-badges')).toHaveText('Đã hủy');
    expect((await readExpense(draft!.id)).state).toBe('CANCELLED');
  } else {
    await expect(detail.locator('.finance-plan-badges')).toHaveText('Đã duyệt, chờ chi');
    expect((await totals()).cash).toMatchObject({
      expenseReserved: 150000,
      available: 350000,
      spent: 0,
    });
    // The member sees it once approved, without the owner's private details.
    const seen = await readExpense(draft!.id, member.accessToken);
    expect([seen.state, seen.payee ?? null, seen.decisionReason ?? null, seen.proofIds]).toEqual([
      'APPROVED',
      null,
      null,
      [],
    ]);
    // 3. Paid with evidence: only now it counts as spent.
    await detail.getByRole('button', { name: 'Ghi nhận đã chi', exact: true }).click();
    const pay = page.getByRole('dialog', { name: 'Ghi nhận đã chi?' });
    await pay.getByLabel('Số chứng từ chi *').fill(`PC-${suffix}-1`);
    await pay.getByLabel('Minh chứng đã chi *').setInputFiles(png('hoa-don.png'));
    await pay.getByRole('button', { name: 'Ghi nhận đã chi', exact: true }).click();
    await expect(pay).toBeHidden();
    await expect(detail.locator('.finance-plan-badges')).toHaveText('Đã chi');
    const paid = await readExpense(draft!.id);
    expect([paid.state, paid.paymentReference, paid.proofIds.length]).toEqual([
      'PAID',
      `PC-${suffix}-1`,
      1,
    ]);
    expect((await totals()).cash).toMatchObject({
      spent: 150000,
      expenseReserved: 0,
      available: 350000,
    });
    await detail.getByRole('button', { name: 'Xem minh chứng 1', exact: true }).click();
    await expect(detail.getByRole('img', { name: /Minh chứng 1 của khoản chi/ })).toBeVisible();
    // 4. Part of it handed back, with its own evidence; still paid, the return counted apart.
    await detail.getByRole('button', { name: 'Ghi nhận thu hồi', exact: true }).click();
    const back = page.getByRole('dialog', { name: 'Ghi nhận thu hồi tiền chi?' });
    await back.getByLabel('Số tiền thu hồi (đồng) *').fill('50000');
    await back.getByLabel('Số chứng từ thu hồi *').fill(`TH-${suffix}-1`);
    await back.getByLabel('Minh chứng đã nhận lại tiền *').setInputFiles(png('bien-nhan.png'));
    await back.getByRole('button', { name: 'Ghi nhận thu hồi', exact: true }).click();
    await expect(back).toBeHidden();
    const returned = await readExpense(draft!.id);
    expect([returned.state, returned.returnedAmount, returned.proofIds.length]).toEqual([
      'PAID',
      50000,
      2,
    ]);
    expect((await totals()).cash).toMatchObject({
      spent: 150000,
      returned: 50000,
      available: 400000,
    });
    await expect(page.locator('.finance-expense .finance-facts')).toContainText('400.000 đ');
    // Evidence of an expense is the owner's alone.
    expect(
      await statusOf(`${base}/proofs/${returned.proofIds[0]}/download`, member.accessToken),
    ).toBe(403);
    // The browser put both files in the store; the backend checked and sealed every proof.
    const journal = (await (await request.get(`${store}/__journal`)).json()) as {
      method: string;
      key: string;
      status: number;
      browser: boolean;
    }[];
    const ofPlan = (kind: string) =>
      journal.filter((entry) => entry.key.includes(`/${kind}/${opened.id}/`));
    expect(
      ofPlan('pending').filter((e) => e.browser && e.method === 'PUT' && e.status === 200),
    ).toHaveLength(2);
    expect(ofPlan('sealed').filter((e) => !e.browser && e.method === 'PUT')).toHaveLength(3);
    expect(ofPlan('sealed').some((e) => e.browser && e.method === 'GET' && e.status === 200)).toBe(
      true,
    );
    await page.screenshot({ path: testInfo.outputPath('live-expense-paid-1280.png') });
  }

  // 5. A transfer expense with no transfer received: refused for its own source.
  const transfer = await command(
    request,
    `${base}/expenses`,
    'POST',
    {
      expectedVersion: (await readPlan()).version,
      budgetItemId: feast.id,
      description: 'Đặt cỗ chuyển khoản (dữ liệu hư cấu)',
      payee: 'Nhà hàng hư cấu',
      method: 'BANK_TRANSFER',
      amount: 400000,
    },
    owner.accessToken,
  );
  expect(transfer.status()).toBe(201);
  const transferId = await resourceOf(transfer);
  const submitted = await command(
    request,
    `${base}/expenses/${transferId}/actions`,
    'POST',
    { expectedVersion: 0, action: 'SUBMIT', reason: 'Trình duyệt từ thiết bị khác' },
    owner.accessToken,
  );
  expect(submitted.status()).toBe(200);
  await detail.getByRole('button', { name: 'Danh sách khoản chi' }).click();
  await page.getByRole('button', { name: /Xem khoản chi Đặt cỗ chuyển khoản/ }).click();
  await detail.getByRole('button', { name: 'Duyệt chi', exact: true }).click();
  await expect(approve).toContainText('chuyển khoản có thể chi 0 đ');
  await approve.getByRole('button', { name: 'Duyệt chi', exact: true }).click();
  await expect(approve).toBeHidden();
  await expect(refusal).toContainText('tiền mặt và chuyển khoản tính riêng');
  expect((await readExpense(transferId)).state).toBe('SUBMITTED');

  // 6. Changed on another device: the old screen is refused, reloaded and shows what it is now.
  const elsewhere = await command(
    request,
    `${base}/expenses/${transferId}/actions`,
    'POST',
    { expectedVersion: 1, action: 'REJECT', reason: 'Từ chối ở thiết bị khác' },
    owner.accessToken,
  );
  expect(elsewhere.status()).toBe(200);
  await detail.getByRole('button', { name: 'Từ chối', exact: true }).click();
  await reject.getByLabel('Lý do từ chối *').fill('Từ chối trên màn hình cũ');
  await reject.getByRole('button', { name: 'Từ chối', exact: true }).click();
  await expect(reject).toBeHidden();
  await expect(panel).toContainText('Khoản chi vừa được cập nhật ở nơi khác nên chưa từ chối');
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Bị từ chối');
  expect((await readExpense(transferId)).decisionReason).toBe('Từ chối ở thiết bị khác');

  // 7. What the screen relies on: the same key and body replay one expense; another is refused.
  const key = randomUUID();
  const chairs = {
    expectedVersion: (await readPlan()).version,
    budgetItemId: feast.id,
    description: 'Thuê bàn ghế (dữ liệu hư cấu)',
    payee: 'Dịch vụ hư cấu',
    method: 'CASH',
    amount: 100000,
  };
  const once = await command(request, `${base}/expenses`, 'POST', chairs, owner.accessToken, key);
  const again = await command(request, `${base}/expenses`, 'POST', chairs, owner.accessToken, key);
  expect([once.status(), again.status()]).toEqual([201, 201]);
  expect((await again.json()).data).toEqual((await once.json()).data);
  expect(
    (await allExpenses()).filter((row) => row.description === chairs.description),
  ).toHaveLength(1);
  const changed = await command(
    request,
    `${base}/expenses`,
    'POST',
    { ...chairs, amount: 120000 },
    owner.accessToken,
    key,
  );
  expect([changed.status(), (await changed.json()).errorCode]).toEqual([
    409,
    'EVENT_FINANCE_COMMAND_CONFLICT',
  ]);

  // 8. Members: approved and paid expenses only, without the owner's details; no writes.
  const memberRows = await allExpenses(member.accessToken);
  expect(memberRows.map((row) => row.state)).toEqual(storageOn ? ['PAID'] : []);
  for (const row of memberRows)
    expect([
      row.payee ?? null,
      row.paymentReference ?? null,
      row.decisionReason ?? null,
      row.proofIds,
    ]).toEqual([null, null, null, []]);
  expect(await statusOf(`${base}/expenses/${transferId}`, member.accessToken)).toBe(404);
  const memberWrite = await command(
    request,
    `${base}/expenses`,
    'POST',
    { ...chairs, description: 'Thành viên tự ghi khoản chi' },
    member.accessToken,
  );
  expect(memberWrite.status()).toBe(403);
  expect(await statusOf(`${base}/report`, member.accessToken)).toBe(200);
  await detail.getByRole('button', { name: 'Danh sách khoản chi' }).click();
  await expect(page.locator('.finance-expense-table tbody tr')).toHaveCount(3);
  await expect(page.locator('.finance-expense')).not.toContainText('undefined');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // Signed links and tokens never reach browser storage.
  expect(
    await page.evaluate(() =>
      JSON.stringify({ ...localStorage, ...sessionStorage }).includes('X-Amz-'),
    ),
  ).toBe(false);
  await page.screenshot({ path: testInfo.outputPath('live-expense-owner-1280.png') });

  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const memberPage = await context.newPage();
  try {
    await uiLogin(memberPage, emails[1], password, clanName);
    await go(memberPage, `/events/${eventId}?tab=expenses`);
    const own = memberPage.getByRole('tabpanel');
    await expect(own.getByRole('heading', { name: 'Khoản chi', exact: true })).toBeVisible();
    await expect(
      memberPage.getByRole('button', { name: 'Ghi khoản chi', exact: true }),
    ).toHaveCount(0);
    if (storageOn) {
      const rows = own.locator('.finance-expense-table tbody tr');
      await expect(rows).toHaveCount(1);
      await expect(own).not.toContainText('Cửa hàng hoa hư cấu');
      await rows
        .first()
        .getByRole('button', { name: /Xem khoản chi/ })
        .click();
      const seen = memberPage.locator('.finance-cash-detail');
      await expect(seen.locator('.finance-plan-badges')).toContainText('Đã chi');
      await expect(seen).not.toContainText(`PC-${suffix}-1`);
      await expect(seen.getByRole('heading', { name: 'Minh chứng' })).toHaveCount(0);
    } else {
      await expect(
        own.getByText('Chưa có khoản chi nào được duyệt', { exact: true }),
      ).toBeVisible();
    }
    await memberPage.screenshot({ path: testInfo.outputPath('live-expense-member-1280.png') });
  } finally {
    await context.close();
  }
});

test(`real HTTP: report and settlement — ${
  storageOn ? 'cash in and an expense paid with evidence; ' : ''
}the owner closes the campaign and collection, finishes what is open and settles; a member reads the summary only`, async ({
  page,
  browser,
  request,
  baseURL,
}, testInfo) => {
  assertOwnedLoopback(baseURL);
  expect((await request.get(`${backendOrigin}/actuator/health`)).status()).toBe(200);
  const password = 'EventSettle2026!';
  const emails = [fixtureEmail(), fixtureEmail()] as const;
  const owner = await register(request, emails[0], password, 'Chủ họ kiểm thử quyết toán');
  const member = await register(request, emails[1], password, 'Thành viên xem báo cáo');
  const suffix = suffixOf(emails[0]);
  const clanName = `Dòng họ quyết toán ${suffix}`;
  const clan = await call<{ id: number }>(
    request,
    '/clans',
    'POST',
    { name: clanName, code: `SETTLE-${suffix}` },
    owner.accessToken,
  );
  const invite = await call<{ inviteCode: string }>(
    request,
    '/invitations',
    'POST',
    {
      clanId: clan.id,
      inviterId: owner.user.id,
      inviteeEmail: emails[1],
      inviteeId: member.user.id,
    },
    owner.accessToken,
  );
  await call(
    request,
    `/invitations/code/${invite.inviteCode}/accept`,
    'POST',
    undefined,
    member.accessToken,
    200,
  );
  // The event was yesterday (Vietnam time): settlement waits only on the books.
  const yesterday = new Date(Date.now() + 7 * 3_600_000 - 86_400_000).toISOString().slice(0, 10);
  const created = await call<{ id: number; version: number }>(
    request,
    `/clans/${clan.id}/events`,
    'POST',
    {
      name: 'Giỗ kiểm thử quyết toán',
      description: null,
      type: 'MEMORIAL',
      startTime: `${yesterday}T08:00:00`,
      endTime: `${yesterday}T11:00:00`,
      relatedMemberId: null,
      locationId: null,
    },
    owner.accessToken,
  );
  const eventId = created.id;
  await call(
    request,
    `/clans/${clan.id}/events/${eventId}/publish`,
    'POST',
    { expectedVersion: created.version },
    owner.accessToken,
    200,
  );
  const base = `/clans/${clan.id}/events/${eventId}/finance`;
  const plan = await command(
    request,
    `${base}/plan`,
    'POST',
    {
      name: 'Kế hoạch giỗ cần quyết toán',
      purpose: 'Thu chi lễ giỗ rồi quyết toán (dữ liệu hư cấu)',
      environment: 'LIVE',
      items: [
        { name: 'Mâm cỗ', quantity: 2, unitCost: 500000 },
        { name: 'Hương hoa', quantity: 1, unitCost: 200000 },
      ],
    },
    owner.accessToken,
  );
  expect(plan.status()).toBe(201);
  const approve = await command(
    request,
    `${base}/plan/actions`,
    'POST',
    { expectedVersion: 0, action: 'APPROVE', reason: 'Thống nhất dự toán' },
    owner.accessToken,
  );
  expect(approve.status()).toBe(200);
  // A bank campaign of the event: opening it opens collection of the approved plan as well.
  const fund = await call<{ id: number; version: number }>(
    request,
    `/clans/${clan.id}/fund-accounts`,
    'POST',
    {
      bankSource: 'DEMO-BANK',
      accountNumber: `000-${suffix}`,
      holderName: 'Quy thu nghiem (hu cau)',
      enabled: true,
    },
    owner.accessToken,
  );
  const campaignName = `Quỹ giỗ quyết toán ${suffix}`;
  const campaign = await call<{ id: number; version: number }>(
    request,
    `/clans/${clan.id}/donation-campaigns`,
    'POST',
    {
      name: campaignName,
      purpose: 'Góp chung cho lễ giỗ (dữ liệu hư cấu)',
      cancellationRules: 'Nếu đợt bị hủy, ban liên lạc hoàn lại từng người.',
      supportContact: 'Ban liên lạc hư cấu',
      targetAmount: 1_000_000,
      eventId,
      opensAt: '2026-11-01T00:00:00',
      closesAt: '2027-12-31T00:00:00',
      fundAccountId: fund.id,
      expectedFundAccountVersion: fund.version,
      currency: 'VND',
    },
    owner.accessToken,
  );
  await call(
    request,
    `/clans/${clan.id}/donation-campaigns/${campaign.id}/open`,
    'POST',
    { expectedVersion: campaign.version },
    owner.accessToken,
    200,
  );
  const readPlan = () => call<Plan>(request, `${base}/plan`, 'GET', undefined, owner.accessToken);
  const opened = await readPlan();
  expect(opened.state).toBe('FUNDRAISING');
  const feast = opened.items.find((item) => item.name === 'Mâm cỗ')!;
  const flowers = opened.items.find((item) => item.name === 'Hương hoa')!;
  const resourceOf = async (response: Awaited<ReturnType<typeof command>>) =>
    ((await response.json()) as { data: { resourceId: number } }).data.resourceId;
  type Report = {
    state: string;
    totalReceived: number;
    totalSpent: number;
    balance: number;
    cash: { received: number; spent: number; balance: number };
    budgetItems: { id: number; actualExpense: number; remainingBudget: number }[];
    reportedAt: string;
  };
  const report = (token = owner.accessToken) =>
    call<Report>(request, `${base}/report`, 'GET', undefined, token);
  const statusOf = async (path: string, token: string) =>
    (
      await request.get(`${backendOrigin}/api/v1${path}`, {
        headers: { Authorization: `Bearer ${token}` },
        maxRedirects: 0,
      })
    ).status();
  /** Reserve, upload to the store and finalize: a ready proof for one receipt or expense. */
  const readyProof = async (target: Record<string, unknown>) => {
    const ticket = await call<{
      proof: { id: number };
      upload: { url: string; requiredHeaders: Record<string, string> };
    }>(
      request,
      `${base}/proof-uploads`,
      'POST',
      { ...target, mime: 'image/png', sizeBytes: evidence.length },
      owner.accessToken,
    );
    expect(new URL(ticket.upload.url).origin).toBe(store);
    const put = await request.fetch(ticket.upload.url, {
      method: 'PUT',
      data: evidence,
      headers: ticket.upload.requiredHeaders,
    });
    expect(put.status()).toBe(200);
    const proof = await call<{ state: string }>(
      request,
      `${base}/proof-uploads/${ticket.proof.id}/finalize`,
      'POST',
      { expectedVersion: target.expectedVersion },
      owner.accessToken,
      200,
    );
    expect(proof.state).toBe('READY');
    return ticket.proof.id;
  };
  const receipt = async (number: string, amount: number) => {
    const response = await command(
      request,
      `${base}/cash-contributions`,
      'POST',
      {
        expectedVersion: (await readPlan()).version,
        donorId: member.user.id,
        collectedById: owner.user.id,
        receiptNumber: number,
        amount,
        receivedAt: vietnamMinuteAgo(),
        note: 'Tiền mặt góp lễ giỗ (dữ liệu hư cấu)',
      },
      owner.accessToken,
    );
    expect(response.status()).toBe(201);
    return resourceOf(response);
  };
  const expense = async (itemId: number, description: string, amount: number) => {
    const response = await command(
      request,
      `${base}/expenses`,
      'POST',
      {
        expectedVersion: (await readPlan()).version,
        budgetItemId: itemId,
        description,
        payee: 'Cửa hàng hư cấu',
        method: 'CASH',
        amount,
      },
      owner.accessToken,
    );
    expect(response.status()).toBe(201);
    return resourceOf(response);
  };
  if (storageOn) {
    // Money in and out with evidence: 500.000 in cash confirmed, 150.000 of it paid for incense.
    const cashId = await receipt(`PT-${suffix}-1`, 500000);
    const receiptProof = await readyProof({
      expectedVersion: 0,
      purpose: 'CASH_RECEIPT',
      cashContributionId: cashId,
    });
    const confirm = await command(
      request,
      `${base}/cash-contributions/${cashId}/actions`,
      'POST',
      { expectedVersion: 0, action: 'CONFIRM', reason: 'Đã nhận tiền mặt', proofId: receiptProof },
      owner.accessToken,
    );
    expect(confirm.status()).toBe(200);
    const spentId = await expense(flowers.id, 'Mua hương hoa (dữ liệu hư cấu)', 150000);
    for (const [expectedVersion, action] of [
      [0, 'SUBMIT'],
      [1, 'APPROVE'],
    ] as const) {
      const step = await command(
        request,
        `${base}/expenses/${spentId}/actions`,
        'POST',
        { expectedVersion, action, reason: 'Chi theo dự toán' },
        owner.accessToken,
      );
      expect(step.status(), action).toBe(200);
    }
    const paymentProof = await readyProof({
      expectedVersion: 2,
      purpose: 'EXPENSE_PAYMENT',
      expenseId: spentId,
    });
    const pay = await command(
      request,
      `${base}/expenses/${spentId}/actions`,
      'POST',
      {
        expectedVersion: 2,
        action: 'RECORD_PAYMENT',
        reason: 'Đã thanh toán theo hóa đơn',
        proofId: paymentProof,
        reference: `PC-${suffix}-1`,
        occurredAt: vietnamMinuteAgo(),
      },
      owner.accessToken,
    );
    expect(pay.status()).toBe(200);
  }
  // Left open on purpose: a receipt waiting for confirmation and a draft expense.
  await receipt(`PT-${suffix}-2`, 150000);
  await expense(feast.id, 'Thuê bàn ghế (dữ liệu hư cấu)', 50000);
  const before = await report();
  expect([before.totalReceived, before.totalSpent, before.balance]).toEqual(
    storageOn ? [500000, 150000, 350000] : [0, 0, 0],
  );

  // 1. The report, from the server's figures.
  const commands: { key: string; body: string }[] = [];
  page.on('request', (sent) => {
    if (sent.method() === 'POST' && sent.url().endsWith(`${base}/plan/actions`))
      commands.push({ key: sent.headers()['idempotency-key'] ?? '', body: sent.postData() ?? '' });
  });
  await uiLogin(page, emails[0], password, clanName);
  if (storageOn) {
    // A cash refund under a voucher number the clan already used (the payment's): the server
    // refuses it, and the dialog keeps the file, the ready proof and the other fields.
    await go(page, `/events/${eventId}?tab=cash`);
    await page.getByRole('button', { name: `Xem phiếu PT-${suffix}-1`, exact: true }).click();
    await page
      .locator('.finance-cash-detail')
      .getByRole('button', { name: 'Ghi nhận hoàn tiền', exact: true })
      .click();
    const refund = page.getByRole('dialog', { name: 'Ghi nhận hoàn tiền mặt?' });
    await refund.getByLabel('Số tiền hoàn (đồng) *').fill('10000');
    await refund.getByLabel('Số chứng từ hoàn tiền *').fill(`PC-${suffix}-1`);
    await refund
      .getByLabel('Minh chứng đã trả lại tiền *')
      .setInputFiles({ name: 'bien-nhan.png', mimeType: 'image/png', buffer: evidence });
    await refund.getByRole('button', { name: 'Ghi nhận hoàn tiền', exact: true }).click();
    await expect(
      refund.getByText(/Số chứng từ này đã dùng cho một khoản tiền mặt khác/),
    ).toBeVisible();
    await expect(refund.getByLabel('Số chứng từ hoàn tiền *')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expect(refund.locator('.finance-cash-hint')).toContainText('bien-nhan.png');
    await page.screenshot({ path: testInfo.outputPath('live-refund-duplicate-1280.png') });
    await refund.getByRole('button', { name: 'Để sau', exact: true }).click();
    await expect(refund).toBeHidden();
    // Nothing was refunded.
    const receipts = await call<{ content: Cash[] }>(
      request,
      `${base}/cash-contributions?page=0&size=20`,
      'GET',
      undefined,
      owner.accessToken,
    );
    expect(
      receipts.content.find((row) => row.receiptNumber === `PT-${suffix}-1`)!.refundedAmount,
    ).toBe(0);
  }
  await go(page, `/events/${eventId}?tab=report`);
  const headline = (label: string) =>
    page
      .locator('.finance-report-headline > div')
      .filter({ has: page.getByText(label, { exact: true }) })
      .locator('dd');
  await expect(headline('Đã thu')).toContainText(storageOn ? '500.000 đ' : '0 đ');
  await expect(headline('Đã chi')).toContainText(storageOn ? '150.000 đ' : '0 đ');
  await expect(headline('Còn lại')).toContainText(storageOn ? '350.000 đ' : '0 đ');
  await expect(
    page
      .getByRole('table', { name: 'Dự toán và thực chi theo hạng mục' })
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: 'Hương hoa', exact: true }) })
      .getByRole('cell'),
  ).toHaveText(
    storageOn
      ? ['Chưa làm', '200.000 đ', '150.000 đ', '0 đ', '50.000 đ']
      : ['Chưa làm', '200.000 đ', '0 đ', '0 đ', '200.000 đ'],
  );
  const settle = page.locator('.finance-settle');
  const closeButton = settle.getByRole('button', { name: 'Đóng thu', exact: true });
  const settleButton = settle.getByRole('button', { name: 'Quyết toán', exact: true });
  await expect(closeButton).toBeDisabled();
  await expect(settleButton).toBeDisabled();
  await page.screenshot({ path: testInfo.outputPath('live-report-open-1280.png') });

  // 2. The campaign closes through the donation module, then collection closes. A second
  //    device changed the plan first (progress of an item): the stale close reloads.
  await settle.getByText(`Đợt “${campaignName}” đang nhận đóng góp.`).waitFor();
  await settle.getByRole('button', { name: 'Đóng đợt', exact: true }).click();
  const closeCampaign = page.getByRole('dialog', { name: 'Đóng đợt quyên góp?' });
  await closeCampaign.getByRole('button', { name: 'Đóng đợt', exact: true }).click();
  await expect(closeCampaign).toBeHidden();
  await expect(settle.getByText('Không còn đợt quyên góp nào của sự kiện đang mở.')).toBeVisible();
  const closedCampaign = await call<{ status: string }>(
    request,
    `/clans/${clan.id}/donation-campaigns/${campaign.id}`,
    'GET',
    undefined,
    owner.accessToken,
  );
  expect(closedCampaign.status).toBe('CLOSED');
  const progress = await command(
    request,
    `${base}/plan/items/${feast.id}/progress`,
    'PATCH',
    { expectedVersion: feast.version, workState: 'DONE' },
    owner.accessToken,
  );
  expect(progress.status()).toBe(200);
  await expect(closeButton).toBeEnabled();
  await closeButton.click();
  const closing = page.getByRole('dialog', { name: 'Đóng thu?' });
  await closing.getByRole('button', { name: 'Đóng thu', exact: true }).click();
  await expect(closing).toBeHidden();
  await expect(settle).toContainText(
    'Kế hoạch vừa được cập nhật ở nơi khác nên chưa đóng thu. Dữ liệu đã được tải lại',
  );
  expect((await readPlan()).state).toBe('FUNDRAISING');
  await closeButton.click();
  await closing.getByRole('button', { name: 'Đóng thu', exact: true }).click();
  await expect(closing).toBeHidden();
  await expect(settle.getByText(/Đã đóng thu\. Sự kiện không nhận thêm đóng góp/)).toBeVisible();
  expect((await readPlan()).state).toBe('CLOSED');

  // 3. What is still open blocks settlement, here and on the server.
  await expect(settleButton).toHaveAccessibleDescription(
    'Còn thiếu: xác nhận hoặc từ chối 1 phiếu tiền mặt; ghi nhận đã chi hoặc hủy 1 khoản chi.',
  );
  const early = await command(
    request,
    `${base}/plan/actions`,
    'POST',
    { expectedVersion: (await readPlan()).version, action: 'SETTLE', reason: 'Thử quyết toán sớm' },
    owner.accessToken,
  );
  expect(early.status()).toBe(409);
  expect(((await early.json()) as { errorCode?: string }).errorCode).toBe(
    'EVENT_FINANCE_STATE_CONFLICT',
  );
  await settle.getByRole('button', { name: 'Đến Thu tiền mặt' }).click();
  await page.getByRole('button', { name: `Xem phiếu PT-${suffix}-2`, exact: true }).click();
  await page
    .locator('.finance-cash-detail')
    .getByRole('button', { name: 'Từ chối phiếu', exact: true })
    .click();
  const reject = page.getByRole('dialog', { name: 'Từ chối phiếu thu?' });
  await reject.getByLabel('Lý do từ chối *').fill('Phiếu ghi trùng (dữ liệu hư cấu)');
  await reject.getByRole('button', { name: 'Từ chối phiếu', exact: true }).click();
  await expect(reject).toBeHidden();
  await page.getByRole('tab', { name: 'Báo cáo', exact: true }).click();
  await expect(settle.getByText('Không còn phiếu tiền mặt chờ xác nhận.')).toBeVisible();
  await settle.getByRole('button', { name: 'Đến Khoản chi' }).click();
  await page
    .getByRole('button', { name: 'Xem khoản chi Thuê bàn ghế (dữ liệu hư cấu)', exact: true })
    .click();
  await page
    .locator('.finance-cash-detail')
    .getByRole('button', { name: 'Hủy khoản chi', exact: true })
    .click();
  const cancel = page.getByRole('dialog', { name: 'Hủy khoản chi?' });
  await cancel.getByLabel('Lý do hủy *').fill('Không cần thuê thêm');
  await cancel.getByRole('button', { name: 'Hủy khoản chi', exact: true }).click();
  await expect(cancel).toBeHidden();
  await page.getByRole('tab', { name: 'Báo cáo', exact: true }).click();
  await expect(settle.getByText('Không còn khoản chi chưa xong.')).toBeVisible();

  // 4. Settled: the books close as they are; what is left is not moved anywhere.
  await expect(settleButton).toBeEnabled();
  await settleButton.click();
  const settling = page.getByRole('dialog', { name: 'Quyết toán tài chính sự kiện?' });
  await settling.getByRole('button', { name: 'Quyết toán', exact: true }).click();
  await expect(settling).toBeHidden();
  await expect(page.locator('.finance-settle.is-settled')).toBeVisible();
  const settledPlan = await readPlan();
  expect(settledPlan.state).toBe('SETTLED');
  const settled = await report();
  expect([settled.state, settled.totalReceived, settled.totalSpent, settled.balance]).toEqual([
    'SETTLED',
    before.totalReceived,
    before.totalSpent,
    before.balance,
  ]);
  await expect(page.locator('.finance-report .finance-plan-badges')).toContainText('Đã quyết toán');
  const books = page.locator('.finance-books');
  await books.getByText('Danh sách đóng góp', { exact: true }).click();
  await expect(
    page.getByRole('table', { name: 'Danh sách đóng góp của sự kiện' }).getByRole('row'),
  ).toHaveCount(storageOn ? 3 : 2);
  await books.getByText('Sổ thu chi kèm minh chứng', { exact: true }).click();
  if (storageOn) {
    const ledger = page.getByRole('table', { name: 'Sổ thu chi của sự kiện' });
    await expect(ledger.getByRole('row')).toHaveCount(3);
    await ledger.getByRole('button', { name: `Chi tiết chi tiền PC-${suffix}-1` }).click();
    const entry = page.locator('.finance-book-entry');
    await entry.getByRole('button', { name: 'Xem minh chứng 1', exact: true }).click();
    await expect(
      entry.getByRole('img', { name: `Minh chứng 1 của chi tiền PC-${suffix}-1` }),
    ).toBeVisible();
  } else {
    await expect(books.getByText(/Chưa có khoản nào được ghi sổ/)).toBeVisible();
  }
  await books.getByText('Lịch sử thao tác', { exact: true }).click();
  const history = page.getByRole('table', { name: 'Lịch sử thao tác tài chính của sự kiện' });
  await expect(history.getByRole('row').nth(1)).toContainText('Quyết toán');
  await expect(history.getByRole('row').nth(1)).toContainText('Đã quyết toán');
  await expect(page.locator('body')).not.toContainText('Work progress updated');
  await page.screenshot({
    path: testInfo.outputPath('live-report-settled-1280.png'),
    fullPage: true,
  });

  // 5. Nothing is written after settlement; the same key and body only replay the answer.
  for (const [path, method, data] of [
    [
      `${base}/cash-contributions`,
      'POST',
      {
        expectedVersion: settledPlan.version,
        donorId: member.user.id,
        collectedById: owner.user.id,
        receiptNumber: `PT-${suffix}-9`,
        amount: 1000,
        receivedAt: vietnamMinuteAgo(),
        note: 'Sau quyết toán',
      },
    ],
    [
      `${base}/plan/items/${flowers.id}/progress`,
      'PATCH',
      { expectedVersion: flowers.version, workState: 'DONE' },
    ],
    [
      `${base}/plan/actions`,
      'POST',
      { expectedVersion: settledPlan.version, action: 'CLOSE', reason: 'Đóng lại lần nữa' },
    ],
  ] as const) {
    const refused = await command(request, path, method, data, owner.accessToken);
    expect(refused.status(), path).toBe(409);
    expect(((await refused.json()) as { errorCode?: string }).errorCode, path).toBe(
      'EVENT_FINANCE_STATE_CONFLICT',
    );
  }
  const settleSent = commands.filter((sent) => sent.body.includes('"SETTLE"'));
  expect(settleSent).toHaveLength(1);
  const replay = await command(
    request,
    `${base}/plan/actions`,
    'POST',
    JSON.parse(settleSent[0]!.body),
    owner.accessToken,
    settleSent[0]!.key,
  );
  expect(replay.status()).toBe(200);
  expect(((await replay.json()) as { data: { state: string } }).data.state).toBe('SETTLED');
  const changed = await command(
    request,
    `${base}/plan/actions`,
    'POST',
    { ...JSON.parse(settleSent[0]!.body), reason: 'Lý do khác' },
    owner.accessToken,
    settleSent[0]!.key,
  );
  expect(changed.status()).toBe(409);
  expect(((await changed.json()) as { errorCode?: string }).errorCode).toBe(
    'EVENT_FINANCE_COMMAND_CONFLICT',
  );
  const audits = await call<{ content: { operation: string }[] }>(
    request,
    `${base}/history?page=0&size=100`,
    'GET',
    undefined,
    owner.accessToken,
  );
  expect(audits.content.filter((row) => row.operation.startsWith('PLAN_SETTLE:'))).toHaveLength(1);

  // 6. A member reads the settled summary; the owner's books are refused to them.
  expect((await report(member.accessToken)).state).toBe('SETTLED');
  for (const book of ['contributions', 'entries', 'history'])
    expect(await statusOf(`${base}/${book}?page=0&size=20`, member.accessToken), book).toBe(403);
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const memberPage = await context.newPage();
  try {
    await uiLogin(memberPage, emails[1], password, clanName);
    await go(memberPage, `/events/${eventId}?tab=report`);
    const own = memberPage.getByRole('tabpanel');
    await expect(own.locator('.finance-report-headline')).toContainText(
      storageOn ? '350.000 đ' : '0 đ',
    );
    await expect(own.locator('.finance-settle, .finance-books')).toHaveCount(0);
    await expect(own).toContainText('chỉ chủ dòng họ xem được');
    await memberPage.screenshot({ path: testInfo.outputPath('live-report-member-1280.png') });
  } finally {
    await context.close();
  }
});

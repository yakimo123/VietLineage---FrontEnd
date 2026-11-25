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
  key = randomUUID(),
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
  await expect(page.getByRole('radio', { name: 'Tiền thật', exact: true })).toBeChecked();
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

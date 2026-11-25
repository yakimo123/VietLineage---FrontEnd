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

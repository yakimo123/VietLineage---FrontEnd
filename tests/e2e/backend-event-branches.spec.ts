import { expect, test } from '@playwright/test';
import {
  answer,
  envelope,
  go,
  paged,
  recording,
  serve,
  signIn,
  expectNoSideScroll,
} from '../support/stitch-replay';
test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Intercepted API contracts.');
const rec = recording('owner');
const existing = (rec.reads['/clans/3/events/1']!.body as { data: Record<string, unknown> }).data;
const branch = {
  id: 14,
  treeId: 3,
  version: 0,
  name: 'Chi hai',
  status: 'ACTIVE',
  rootMemberId: 1,
  headUserId: 12,
  leadershipVersion: 0,
  managementEnabled: true,
};
test('owner chooses a branch, assigns its head and cannot change branch after saving', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  let saved = { ...existing, id: 91, branchId: 14, status: 'DRAFT', version: 0 };
  const traffic = await serve(page, rec, {
    'GET /family-trees/3/branches': answer(
      200,
      paged([branch, { ...branch, id: 16, name: 'Chi chưa có gốc', rootMemberId: null }], 100),
    ),
    'GET /clans/3/events/responsible-candidates': answer(
      200,
      paged([{ userId: 12, fullName: 'Nguyễn Văn Trưởng' }]),
    ),
    'POST /clans/3/events': async (route, call) => {
      saved = { ...saved, ...(call.body as object) };
      await route.fulfill({ status: 201, json: envelope(201, saved) });
    },
    'GET /clans/3/events/91': async (route) => route.fulfill({ json: envelope(200, saved) }),
    'GET /clans/3/events/91/notification-rules': answer(200, []),
    'GET /clans/3/events/91/media': answer(200, paged([])),
  });
  await signIn(page, rec);
  await go(page, '/events/new');
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill('Họp riêng chi hai');
  await page
    .getByRole('combobox', { name: 'Loại sự kiện *', exact: true })
    .selectOption('CLAN_MEETING');
  const scope = page.getByRole('combobox', { name: 'Phạm vi sự kiện', exact: true });
  await expect(scope).toBeEnabled();
  await expect(scope).toHaveValue('');
  await expect(scope.locator('option:checked')).toHaveText('Toàn dòng họ');
  await scope.selectOption('14');
  await expect(page.getByRole('option', { name: /Chi chưa có gốc/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Giao trưởng chi phụ trách', exact: true }).click();
  await expect(
    page.getByRole('combobox', { name: 'Người phụ trách tổ chức', exact: true }),
  ).toHaveValue('12');
  await expectNoSideScroll(page);
  await page.screenshot({ path: 'test-results/branch-event-form-1280.png', fullPage: true });
  await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
  await expect(page).toHaveURL(/events\/91/);
  expect(traffic.writes.find((c) => c.path === '/clans/3/events')?.body).toMatchObject({
    branchId: 14,
    responsibleUserId: 12,
  });
  await go(page, '/events/91/edit');
  await expect(page.getByRole('combobox', { name: 'Phạm vi sự kiện', exact: true })).toBeDisabled();
  await expect(page.getByRole('combobox', { name: 'Phạm vi sự kiện', exact: true })).toHaveValue(
    '14',
  );
});
test('branch announcements retain the idempotency key after network failure and show queued only', async ({
  page,
}) => {
  let tries = 0;
  const keys: string[] = [];
  page.on('dialog', (dialog) => dialog.accept());
  await serve(page, rec, {
    'GET /family-trees/3/branches': answer(200, paged([branch], 100)),
    'GET /clans/3/events/1': answer(200, { ...existing, branchId: 14, status: 'PUBLISHED' }),
    'POST /clans/3/events/1/announcements': async (route, call) => {
      const b = call.body as { idempotencyKey: string; expectedEventVersion: number };
      keys.push(b.idempotencyKey);
      if (tries++ === 0) await route.abort('failed');
      else
        await route.fulfill({
          json: envelope(200, { eventId: 1, eventVersion: b.expectedEventVersion }),
        });
    },
  });
  await signIn(page, rec);
  await go(page, '/events/1');
  await expect(page.getByText('Chi hai', { exact: true }).first()).toBeVisible();
  const send = page.getByRole('button', { name: 'Gửi thông báo', exact: true });
  await send.click();
  await expect(send).toBeEnabled();
  await send.click();
  await expect(
    page.getByRole('button', { name: 'Đã xếp hàng thông báo', exact: true }),
  ).toBeDisabled();
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
  await go(page, '/dashboard');
  await go(page, '/events/1');
  await send.click();
  await expect.poll(() => keys.length).toBe(3);
  expect(keys[2]).toBe(keys[0]);
});

for (const granted of [true, false]) {
  test(`branch head management grant ${granted}`, async ({ page }) => {
    const member = recording('member');
    await serve(page, member, {
      'GET /family-trees/3/branches': answer(
        200,
        paged(
          [
            { ...branch, headUserId: Number(member.meta.user.id), managementEnabled: granted },
            { ...branch, id: 15, name: 'Chi khác', headUserId: 999 },
          ],
          100,
        ),
      ),
    });
    await signIn(page, member);
    await go(page, '/events/new');
    if (!granted) {
      await expect(
        page.getByText('Bạn chưa có quyền quản lý sự kiện này', { exact: true }),
      ).toBeVisible();
      return;
    }
    const scope = page.getByRole('combobox', { name: 'Phạm vi sự kiện', exact: true });
    await expect(scope).toHaveValue('14');
    await expect(scope).toBeDisabled();
    await expect(scope.locator('option')).toHaveCount(1);
    await expect(scope.locator('option:checked')).toContainText('Chi hai');
    await expect(page.getByRole('button', { name: 'Giao trưởng chi phụ trách' })).toHaveCount(0);
    await expect(
      page.getByRole('combobox', { name: 'Người phụ trách tổ chức', exact: true }),
    ).toHaveCount(0);
  });
}

test('a head managing multiple branches starts in one and can switch only between granted branches', async ({
  page,
}) => {
  const member = recording('member');
  const mine = { ...branch, headUserId: Number(member.meta.user.id) };
  await serve(page, member, {
    'GET /family-trees/3/branches': answer(
      200,
      paged(
        [
          { ...mine, id: 11, managementEnabled: false },
          mine,
          { ...mine, id: 15, name: 'Chi ba' },
          { ...mine, id: 16, headUserId: 999 },
        ],
        100,
      ),
    ),
  });
  await signIn(page, member);
  await go(page, '/events/new');
  const scope = page.getByRole('combobox', { name: 'Phạm vi sự kiện' });
  await expect(scope).toHaveValue('14');
  await expect(scope.locator('option')).toHaveCount(2);
  await scope.selectOption('15');
  await expect(scope).toHaveValue('15');
  await expect(scope.locator('option[value=""]')).toHaveCount(0);
});

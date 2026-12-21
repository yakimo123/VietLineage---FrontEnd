import { expect, test } from '@playwright/test';
import { answer, envelope, go, paged, recording, serve, signIn } from '../support/stitch-replay';
test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'API contract replay only.');
const base = '/clans/3/inactivity-succession';
const empty = {
  clanId: 3,
  canManage: true,
  version: 0,
  ownerId: null,
  candidateId: null,
  inactiveDays: null,
  graceDays: null,
  status: 'NONE',
  lastActivityAt: null,
  warningAt: null,
  transferAfter: null,
  acceptedAt: null,
};
const enabled = {
  ...empty,
  version: 2,
  ownerId: 1,
  candidateId: 2,
  inactiveDays: 38,
  graceDays: 7,
  status: 'PENDING',
  lastActivityAt: '2026-12-19T00:00:00Z',
};

test('owner sets one transfer deadline, reloads, sees a warning, checks in and disables', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  let row: Record<string, unknown> = { ...empty };
  await serve(page, rec, {
    'GET /clans/3/member-candidates': answer(200, {
      userId: 2,
      fullName: 'Người nhận thử nghiệm',
      email: 'nominee@example.test',
      alreadyMember: true,
      membershipStatus: 'ACTIVE',
      roleId: null,
      roleName: null,
    }),
    ['GET ' + base]: async (route) => {
      await route.fulfill({ json: envelope(200, row) });
    },
    'GET /clans/3/succession/requests': answer(200, paged([])),
    ['PUT ' + base]: async (route, call) => {
      expect(call.body).toEqual({
        transferDays: 45,
        expectedVersion: 0,
        candidateUserId: 2,
      });
      row = { ...enabled, ownerId: rec.meta.user.id };
      await route.fulfill({ json: envelope(200, row) });
    },
    ['POST ' + base + '/check-in']: async (route) => {
      row = {
        ...row,
        version: 4,
        status: 'ACTIVE',
        warningAt: null,
        transferAfter: null,
        lastActivityAt: '2026-12-20T00:00:00Z',
      };
      await route.fulfill({ json: envelope(200, row) });
    },
    ['DELETE ' + base]: async (route, call) => {
      expect(call.query.get('expectedVersion')).toBe('4');
      row = { ...row, version: 5, status: 'DISABLED' };
      await route.fulfill({ json: envelope(200, row) });
    },
  });
  await signIn(page, rec);
  await go(page, '/succession');
  const panel = page.locator('.inactivity-succession-panel');
  await expect(panel.getByRole('button', { name: 'Gửi đề nghị kế nhiệm' })).toBeDisabled();
  await panel.getByLabel('Sau bao nhiêu ngày không hoạt động thì chuyển quyền?').fill('45');
  await expect(
    panel.getByText('cảnh báo qua ứng dụng và email trước 7 ngày.', { exact: false }),
  ).toBeVisible();
  await panel.getByLabel('Nhập email thành viên để tra cứu').fill('nominee@example.test');
  await panel.getByRole('button', { name: 'Tìm email', exact: true }).click();
  await expect(panel.getByLabel('Người nhận quyền kế nhiệm')).toHaveValue('2');
  await panel.getByRole('checkbox').check();
  await panel.getByRole('button', { name: 'Gửi đề nghị kế nhiệm' }).click();
  await expect(panel).toContainText('Chờ người kế nhiệm đồng ý');
  await go(page, '/dashboard');
  row = {
    ...row,
    version: 3,
    status: 'WAITING',
    acceptedAt: '2026-12-19T00:00:00Z',
    warningAt: '2026-12-20T00:00:00Z',
    transferAfter: '2026-12-27T00:00:00Z',
  };
  await go(page, '/succession');
  await expect(panel).toContainText('Đã cảnh báo, đang chờ chuyển giao');
  await panel.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('inactivity-1280.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
  await panel.getByRole('button', { name: 'Tôi vẫn đang quản lý' }).click();
  await expect(panel).toContainText('Đang theo dõi hoạt động');
  await panel.getByRole('button', { name: 'Tắt chuyển giao tự động' }).click();
  await expect(panel).toContainText('Đã dừng chuyển giao tự động');
});

test('nominee explicitly accepts and withdraws automatic transfer from inbox', async ({ page }) => {
  const rec = recording('member');
  let row = { ...enabled, candidateId: rec.meta.user.id, canManage: false };
  const notice = {
    id: 80,
    sourceId: 7,
    category: 'SUCCESSION',
    clanId: 3,
    canManage: true,
    clanName: 'Dòng họ thử nghiệm',
    referenceType: 'PLAN',
    referenceId: 55,
    branchId: null,
    kind: 'SUCCESSION_UPDATE',
    title: 'Cần xác nhận kế nhiệm tự động',
    status: 'READ',
    createdAt: '2026-12-19T00:00:00Z',
  };
  await serve(page, rec, {
    'GET /notifications/inbox': answer(200, { ...paged([notice]), unreadCount: 0 }),
    'GET /clans/3/succession/designation': answer(200, {
      id: 55,
      version: 3,
      revision: 2,
      clanId: 3,
      canManage: true,
      branchId: null,
      holderUserId: 1,
      primaryUserId: rec.meta.user.id,
      backupUserId: null,
      primaryAccepted: false,
      backupAccepted: false,
      revoked: false,
      requiredConfirmations: 2,
      objectionDays: 14,
    }),
    ['GET ' + base]: async (route) => {
      await route.fulfill({ json: envelope(200, row) });
    },
    ['POST ' + base + '/consent']: async (route, call) => {
      const body = call.body as { expectedVersion: number; accept: boolean };
      expect(body.expectedVersion).toBe(row.version);
      row = { ...row, version: row.version + 1, status: body.accept ? 'ACTIVE' : 'DISABLED' };
      await route.fulfill({ json: envelope(200, row) });
    },
  });
  await signIn(page, rec);
  await go(page, '/notifications');
  await page.getByRole('button', { name: 'Xem chi tiết', exact: true }).click();
  const panel = page.locator('.inactivity-succession-panel');
  await expect(panel).toContainText('45 ngày');
  await expect(page.getByRole('button', { name: 'Đồng ý chỉ định', exact: true })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Gửi đề nghị kế nhiệm' })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Đồng ý nhận quyền tự động', exact: true }).click();
  await expect(panel).toContainText('Đang theo dõi hoạt động');
  await panel
    .getByRole('button', { name: /Từ chối nhận quyền tự động|Rút đồng ý nhận quyền tự động/ })
    .click();
  await expect(panel).toContainText('Đã dừng chuyển giao tự động');
});

test('background and synthetic events do not record activity, trusted input does', async ({
  page,
}) => {
  const rec = recording('owner');
  let pulses = 0;
  await serve(page, rec, {
    'POST /users/me/activity': async (route) => {
      pulses++;
      await route.fulfill({ status: 204 });
    },
  });
  await signIn(page, rec);
  await go(page, '/dashboard');
  await page.clock.install();
  await page.clock.runFor(61000);
  const baseline = pulses;
  await page.evaluate(() => {
    document.dispatchEvent(new Event('pointerdown'));
    document.dispatchEvent(new Event('keydown'));
    window.dispatchEvent(new Event('focus'));
  });
  await page.clock.runFor(61000);
  expect(pulses).toBe(baseline);
  await page.keyboard.press('Tab');
  await expect.poll(() => pulses).toBe(baseline + 1);
  await page.keyboard.press('Tab');
  expect(pulses).toBe(baseline + 1);
});

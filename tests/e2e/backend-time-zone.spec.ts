import { expect, test } from '@playwright/test';
import { answer, go, paged, recording, serve, signIn } from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'API contract fixture');
test.use({ viewport: { width: 1280, height: 720 } });

test('clan activity filters UTC records by the Vietnam calendar and displays the shifted hour', async ({
  page,
}) => {
  const rec = recording('owner');
  await page.clock.setFixedTime(new Date('2026-12-14T18:00:00Z'));
  const entry = (id: number, createdAt: string) => ({
    id,
    createdAt,
    actorId: rec.meta.user.id,
    actionType: 'UPDATE',
    entityType: 'MEMBER',
    entityId: 9,
    oldValue: null,
    newValue: '{"version":1}',
  });
  await serve(page, rec, {
    'GET /family-trees/3/history': answer(
      200,
      paged(
        [
          entry(3, '2026-12-14T17:30:00'),
          entry(2, '2026-12-14T16:30:00'),
          entry(1, '2026-12-14T13:33:00'),
        ],
        100,
      ),
    ),
  });
  await signIn(page, rec);
  await expect(page.locator('.dashboard-recent-activity')).toContainText('14/12/2026 · 20:33');
  await go(page, '/administration/activity');
  const table = page.getByLabel('Bảng nhật ký hoạt động', { exact: true });
  await expect(table).toContainText('14/12/2026 · 20:33');
  await expect(table).toContainText('15/12/2026 · 00:30');
  await page.getByLabel('Từ ngày: ngày', { exact: true }).fill('15');
  await page.getByLabel('Từ ngày: tháng', { exact: true }).fill('12');
  await page.getByLabel('Từ ngày: năm', { exact: true }).fill('2026');
  await expect(table).toContainText('15/12/2026 · 00:30');
  await expect(table).not.toContainText('14/12/2026 · 23:30');
  for (const part of ['ngày', 'tháng', 'năm']) {
    await page.getByLabel(`Từ ngày: ${part}`, { exact: true }).clear();
  }
  await expect(table).toContainText('14/12/2026 · 23:30');
});

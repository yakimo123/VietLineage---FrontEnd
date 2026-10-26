import { expect, test, type Page } from '@playwright/test';
import {
  answer,
  envelope,
  go,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
  type Handler,
} from '../support/stitch-replay';

/** Fictional intercepted API contracts. No live backend reads or writes. */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Requires API-mode intercepted contracts.',
);
test.use({ viewport: { width: 1440, height: 900 } });

async function openRelationship(page: Page, handlers: Record<string, Handler> = {}) {
  const rec = recording('owner');
  const errors = watchConsole(page);
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    ...handlers,
  });
  // A remembered selection still goes through the normal server access probes. Avoid racing
  // the automatic entry into this recording's only readable clan with a chooser-card click.
  await page.addInitScript((userId: number) => {
    localStorage.setItem(`vietlineage.api.clan.${userId}`, '3');
  }, rec.meta.user.id);
  await signIn(page, rec);
  await go(page, '/relationships');
  return { errors, traffic };
}

test('a selected relationship picker reopens on a second click without moving focus away', async ({
  page,
}) => {
  const { errors, traffic } = await openRelationship(page);
  const picker = page.getByRole('combobox', { name: 'Người thứ nhất', exact: true });
  await picker.click();
  await picker.fill('Lê Đình Hòa');
  await page.getByRole('option', { name: /Lê Đình Hòa/ }).click();
  await expect(picker).toHaveValue('Lê Đình Hòa');
  await expect(picker).toBeFocused();
  await expect(picker).toHaveAttribute('aria-expanded', 'false');

  await picker.click();
  await expect(picker).toHaveAttribute('aria-expanded', 'true');
  await picker.fill('Lê Đình Khang');
  await page.getByRole('option', { name: /Lê Đình Khang/ }).click();
  await expect(picker).toHaveValue('Lê Đình Khang');
  await expect(picker).toBeFocused();
  if (process.env.PHASE5_CAPTURE) {
    await picker.click();
    await expect(picker).toHaveAttribute('aria-expanded', 'true');
    await page
      .getByRole('listbox', { name: 'Người thứ nhất', exact: true })
      .evaluate(async (list) => {
        await Promise.allSettled(list.getAnimations().map((animation) => animation.finished));
      });
    await page.screenshot({ path: process.env.PHASE5_CAPTURE, fullPage: true });
  }
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(traffic.writes).toEqual([]);
});

test('retry resumes a failed marriage lookup after the blood lookup found no relation', async ({
  page,
}) => {
  const asked: string[] = [];
  let available = false;
  const { errors, traffic } = await openRelationship(page, {
    'GET /family-trees/3/kinship': async (route, call) => {
      const mode = call.query.get('mode');
      asked.push(mode!);
      if (mode === 'FAMILY' && !available)
        return route.fulfill({ status: 503, json: envelope(503, null, 'TEMPORARY_FAILURE') });
      return route.fulfill({
        status: 200,
        json: envelope(200, {
          treeId: 3,
          graphVersion: 1,
          fromMemberId: 9,
          toMemberId: 18,
          mode,
          status: 'NO_RELATION',
          relations: [],
          pathNodes: [],
          limitReached: false,
        }),
      });
    },
  });
  await go(page, '/relationships?from=9&to=18');
  const problem = page.getByRole('alert').filter({ hasText: 'quan hệ giữa hai người' });
  await expect(problem).toBeVisible();
  expect(asked).toContain('BLOOD');
  expect(asked.filter((mode) => mode === 'FAMILY')).toHaveLength(1);

  available = true;
  await problem.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Chưa tìm thấy quan hệ đã ghi nhận' }),
  ).toBeVisible();
  await expect(problem).toHaveCount(0);
  expect(asked.filter((mode) => mode === 'FAMILY')).toHaveLength(2);
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(traffic.writes).toEqual([]);
});

test('Escape keeps a relationship choice and the focused picker opens again on click', async ({
  page,
}) => {
  const { errors, traffic } = await openRelationship(page);
  const picker = page.getByRole('combobox', { name: 'Người thứ hai', exact: true });
  await picker.click();
  await picker.fill('Lê Đình Hòa');
  await page.getByRole('option', { name: /Lê Đình Hòa/ }).click();
  await picker.press('ArrowDown');
  await picker.fill('Khang');
  await picker.press('Escape');
  await expect(picker).toBeFocused();
  await expect(picker).toHaveValue('Lê Đình Hòa');
  await expect(picker).toHaveAttribute('aria-expanded', 'false');

  await picker.click();
  await expect(picker).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('listbox', { name: 'Người thứ hai', exact: true })).toBeVisible();
  await expect(picker).toHaveValue('');
  await picker.press('Tab');
  await expect(picker).not.toBeFocused();
  await expect(picker).toHaveAttribute('aria-expanded', 'false');
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(traffic.writes).toEqual([]);
});

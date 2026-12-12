import { readFileSync } from 'node:fs';
import { consanguinityRead } from '../support/consanguinity-fixture';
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
    'GET /family-trees/3/consanguinity': consanguinityRead,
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

test('lookup searches all relations directly even from an old blood link and supports retry', async ({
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
  await go(page, '/relationships?from=9&to=18&mode=blood');
  const problem = page.getByRole('alert').filter({ hasText: 'quan hệ giữa hai người' });
  await expect(problem).toBeVisible();
  expect(asked).toEqual(['FAMILY']);
  await expect(page.getByRole('radiogroup', { name: 'Phạm vi liên kết' })).toHaveCount(0);

  available = true;
  await problem.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Chưa tìm thấy quan hệ đã ghi nhận' }),
  ).toBeVisible();
  await expect(problem).toHaveCount(0);
  expect(asked).toEqual(['FAMILY', 'FAMILY']);
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(traffic.writes).toEqual([]);
});

test('adoptive result is shown without labelling it a marriage', async ({ page }) => {
  const asked: string[] = [];
  const { errors, traffic } = await openRelationship(page, {
    'GET /family-trees/3/kinship': async (route, call) => {
      asked.push(call.query.get('mode')!);
      return route.fulfill({
        status: 200,
        json: envelope(200, {
          treeId: 3,
          graphVersion: 1,
          fromMemberId: 9,
          toMemberId: 18,
          mode: 'FAMILY',
          status: 'RESOLVED',
          relations: [
            {
              type: 'CHILD',
              basis: 'ADOPTIVE',
              fromCallsTo: 'con nuôi',
              toCallsFrom: 'cha nuôi',
              commonAncestorIds: [],
              paths: [],
              missingFacts: [],
              explanationsTruncated: false,
              temporalState: 'DEFINITELY_ACTIVE',
            },
          ],
          pathNodes: [],
          limitReached: false,
        }),
      });
    },
  });
  await go(page, '/relationships?from=9&to=18');
  await expect(page.getByRole('heading', { name: 'Con nuôi', exact: true })).toBeVisible();
  await expect(page.locator('.relationship-conclusion')).toContainText('cha nuôi');
  await expect(page.getByText('Có liên kết hôn phối', { exact: true })).toHaveCount(0);
  expect(asked).toEqual(['FAMILY']);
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

for (const [label, title] of [
  ['cậu họ (em họ của mẹ)', 'Cậu'],
  ['bác họ hoặc cậu họ (người nam cùng thế hệ (chưa rõ thứ bậc) họ của mẹ)', 'Bác hoặc cậu'],
]) {
  test('lookup displays the concise address ' + title + ' in both directions', async ({ page }) => {
    const { errors, traffic } = await openRelationship(page, {
      'GET /family-trees/3/kinship': answer(200, {
        treeId: 3,
        graphVersion: 1,
        fromMemberId: 9,
        toMemberId: 18,
        mode: 'FAMILY',
        status: 'RESOLVED',
        relations: [
          {
            type: 'COUSINS',
            basis: 'BIOLOGICAL',
            fromCallsTo: label,
            toCallsFrom: 'cháu họ',
            fromToDescription: 'em họ của mẹ',
            commonAncestorIds: [],
            paths: [],
            missingFacts: [],
            explanationsTruncated: false,
          },
        ],
        pathNodes: [],
        limitReached: false,
      }),
    });
    await go(page, '/relationships?from=9&to=18');
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    const conclusion = page.locator('.relationship-conclusion');
    await expect(conclusion.locator('p')).toHaveText(
      `Lê Đình Hòa gọi Lê Đình Khang là ${title.toLowerCase()}. Ngược lại, Lê Đình Khang gọi Lê Đình Hòa là cháu.`,
    );
    await expect(conclusion).not.toContainText(' họ');
    await expect(conclusion).not.toContainText('(');
    expect(errors).toEqual([]);
    expect(traffic.misses).toEqual([]);
    expect(traffic.writes).toEqual([]);
  });
}

test('a nephew addressed as “con” is never told to be the uncle’s child', async ({ page }) => {
  // Southern trees: the uncle says “con” to his nephew. It is how he addresses him, not a parentage.
  const uncle = {
    fromCallsTo: 'cậu (em trai của mẹ)',
    toCallsFrom: 'con',
    fromToDescription: 'em trai của mẹ',
    toFromDescription: 'cháu',
  };
  const { errors, traffic } = await openRelationship(page, {
    'GET /family-trees/3/kinship': async (route, call) => {
      const from = Number(call.query.get('fromMemberId'));
      const nephewAsks = from === 9;
      return route.fulfill({
        status: 200,
        json: envelope(200, {
          treeId: 3,
          graphVersion: 1,
          fromMemberId: from,
          toMemberId: nephewAsks ? 18 : 9,
          mode: 'FAMILY',
          status: 'RESOLVED',
          relations: [
            {
              type: nephewAsks ? 'UNCLE_AUNT' : 'NEPHEW_NIECE',
              basis: 'BIOLOGICAL',
              fromCallsTo: nephewAsks ? uncle.fromCallsTo : uncle.toCallsFrom,
              toCallsFrom: nephewAsks ? uncle.toCallsFrom : uncle.fromCallsTo,
              fromToDescription: nephewAsks ? uncle.fromToDescription : uncle.toFromDescription,
              toFromDescription: nephewAsks ? uncle.toFromDescription : uncle.fromToDescription,
              commonAncestorIds: [],
              paths: [],
              missingFacts: [],
              explanationsTruncated: false,
            },
          ],
          pathNodes: [],
          limitReached: false,
        }),
      });
    },
  });
  const conclusion = page.locator('.relationship-conclusion');
  await go(page, '/relationships?from=9&to=18');
  await expect(conclusion.getByRole('heading', { name: 'Cậu', exact: true })).toBeVisible();
  await expect(conclusion.locator('p')).toHaveText(
    'Lê Đình Hòa gọi Lê Đình Khang là cậu. Ngược lại, Lê Đình Khang gọi Lê Đình Hòa là con.',
  );

  await go(page, '/relationships?from=18&to=9');
  await expect(conclusion.getByRole('heading', { name: 'Con', exact: true })).toBeVisible();
  await expect(conclusion.locator('p')).toHaveText(
    'Lê Đình Khang gọi Lê Đình Hòa là con. Ngược lại, Lê Đình Hòa gọi Lê Đình Khang là cậu.',
  );
  // The saved file says it the same way.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Xuất sơ đồ quan hệ', exact: true }).click(),
  ]);
  const saved = readFileSync(await download.path(), 'utf8');
  expect(saved).toContain('Lê Đình Khang gọi Lê Đình Hòa là con.');
  expect(saved).not.toContain('là con của');
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(traffic.writes).toEqual([]);
});

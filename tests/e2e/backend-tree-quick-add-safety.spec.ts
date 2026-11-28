import { expect, test, type Page } from '@playwright/test';
import {
  answer,
  envelope,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
  type Handler,
} from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Quick-add scope/session contracts with intercepted responses; no live backend writes.',
);
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

const GRAPH = '/family-trees/3/graph?maxNodes=500&maxEdges=1500&direction=FAMILY&depth=20';
const LINKS = '/family-trees/3/relationships';
const personCard = (page: Page) =>
  page.locator('.api-tree-person').filter({ hasText: 'Lê Đình Hòa' });

function deferred() {
  let release = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

async function openChild(page: Page, extra: Record<string, Handler> = {}) {
  const rec = recording('owner');
  const profile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  const errors = watchConsole(page);
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'POST /family-members': (route, call) =>
      route.fulfill({
        status: 201,
        json: envelope(201, {
          ...profile,
          id: 77,
          version: 0,
          familyTreeId: 3,
          fullName: (call.body as { fullName: string }).fullName,
        }),
      }),
    [`POST ${LINKS}`]: (route, call) =>
      route.fulfill({
        status: 201,
        json: envelope(201, {
          ...(call.body as object),
          id: 501,
          familyTreeId: 3,
          version: 0,
          warnings: [],
        }),
      }),
    ...extra,
  });
  await signIn(page, rec);
  await page.getByRole('link', { name: 'Cây gia phả', exact: true }).click();
  await page
    .getByRole('button', { name: /^Mở cây / })
    .first()
    .click();
  await expect(personCard(page)).toBeVisible();
  await page.getByRole('button', { name: 'Thao tác với Lê Đình Hòa', exact: true }).click();
  await page
    .getByRole('menu', { name: 'Lê Đình Hòa', exact: true })
    .getByRole('menuitem', { name: 'Thêm con', exact: true })
    .click();
  const box = page.getByRole('dialog', { name: 'Thêm con', exact: true });
  await expect(box).toBeVisible();
  await box.getByLabel('Họ và tên *').fill('Lê Đình An');
  return { box, traffic, errors, rec, profile };
}

for (const includePartner of [true, false]) {
  test(`an incomplete graph with ${includePartner ? 'one visible spouse' : 'no visible spouse'} requires an explicit other-parent choice`, async ({
    page,
  }) => {
    const rec = recording('owner');
    const graph = (
      rec.reads[GRAPH]!.body as {
        data: { nodes: object[]; edges: { type: string }[] };
      }
    ).data;
    const { box, traffic, errors } = await openChild(page, {
      'GET /family-trees/3/graph': answer(200, {
        ...graph,
        edges: includePartner ? graph.edges : graph.edges.filter((edge) => edge.type !== 'SPOUSE'),
        completeness: 'LIMIT_REACHED',
        limitReached: true,
        hasMore: true,
      }),
    });
    const mother = box.getByRole('combobox', { name: 'Mẹ', exact: true });
    await expect(mother).toHaveValue('choose');
    await expect(box).toContainText('Cây chưa tải đủ thông tin vợ/chồng.');
    await box.getByRole('button', { name: 'Thêm vào gia phả' }).click();
    await expect(box.getByRole('alert')).toContainText('Hãy chọn mẹ');
    expect(traffic.writes).toEqual([]);
    // A biological child cannot have an unknown mother (BE cc80755); an adopted one can.
    await expect(mother.locator('option[value="none"]')).toHaveCount(0);
    await box.getByLabel('Là con').selectOption('ADOPTIVE');
    // A deliberate unknown-parent choice may still save the known father, never a guessed mother.
    await mother.selectOption('none');
    await box.getByRole('button', { name: 'Thêm vào gia phả' }).click();
    await expect(page).toHaveURL(/\/tree\?clanId=3&treeId=3&focus=77&saved=created$/);
    expect(traffic.writes.filter((call) => call.path === LINKS).map((call) => call.body)).toEqual([
      expect.objectContaining({ fromMemberId: 9, toMemberId: 77, parentRole: 'FATHER' }),
    ]);
    expect(errors).toEqual([]);
  });
}

async function leaveTree(page: Page) {
  // Browser navigation can unmount a busy form independently of the disabled submit controls.
  await page.evaluate(() => {
    window.history.pushState({}, '', '/dashboard');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('dialog', { name: 'Thêm con', exact: true })).toHaveCount(0);
}

test('a profile response arriving after leaving the tree cannot start relationship writes or navigate back', async ({
  page,
}) => {
  const pending = deferred();
  const entered = deferred();
  const rec = recording('owner');
  const profile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  const { box, traffic, errors } = await openChild(page, {
    'POST /family-members': async (route) => {
      entered.release();
      await pending.promise;
      await route.fulfill({
        status: 201,
        json: envelope(201, { ...profile, id: 77, version: 0, fullName: 'Lê Đình An' }),
      });
    },
  });
  try {
    await box.getByRole('button', { name: 'Thêm vào gia phả' }).click();
    await entered.promise;
    await leaveTree(page);
    const response = page.waitForResponse(
      (reply) => reply.request().method() === 'POST' && reply.url().endsWith('/family-members'),
    );
    pending.release();
    await response;
    await page.waitForLoadState('networkidle');
    expect(traffic.writes.filter((call) => call.path === LINKS)).toEqual([]);
    await expect(page).toHaveURL(/\/dashboard$/);
    expect(errors).toEqual([]);
  } finally {
    pending.release();
  }
});

for (const interruption of ['navigate', 'replace-session'] as const) {
  test(`a pending first parent link stops the remaining chain after ${interruption}`, async ({
    page,
  }) => {
    const pending = deferred();
    const entered = deferred();
    let links = 0;
    const { box, traffic, errors } = await openChild(page, {
      [`POST ${LINKS}`]: async (route, call) => {
        links += 1;
        if (links === 1) {
          entered.release();
          await pending.promise;
        }
        await route.fulfill({
          status: 201,
          json: envelope(201, {
            ...(call.body as object),
            id: 500 + links,
            familyTreeId: 3,
            version: 0,
            warnings: [],
          }),
        });
      },
    });
    // Adoptive parents are separate writes; biological parents now use a single request.
    await box.getByLabel('Là con').selectOption('ADOPTIVE');
    await expect(box.getByRole('combobox', { name: 'Mẹ', exact: true })).not.toHaveValue('choose');
    try {
      await box.getByRole('button', { name: 'Thêm vào gia phả' }).click();
      await entered.promise;
      const before = page.url();
      if (interruption === 'navigate') await leaveTree(page);
      else {
        // Replace the in-memory credential epoch while the old request is pending. No real
        // account/token is used and every API is intercepted by serve().
        await page.evaluate(async () => {
          const modulePath = '/src/shared/api/token-session.ts';
          const { beginTokenSession } = await import(modulePath);
          beginTokenSession({
            accessToken: 'replacement-contract-access',
            refreshToken: 'replacement-contract-refresh',
            tokenType: 'Bearer',
            expiresIn: 900,
          });
        });
      }
      const response = page.waitForResponse(
        (reply) => reply.request().method() === 'POST' && reply.url().endsWith(LINKS),
      );
      pending.release();
      await response;
      await page.waitForLoadState('networkidle');
      expect(links).toBe(1);
      expect(traffic.writes.filter((call) => call.path === LINKS)).toHaveLength(1);
      expect(traffic.unauthorized).toEqual([]);
      await expect(page).toHaveURL(interruption === 'navigate' ? /\/dashboard$/ : before);
      expect(errors).toEqual([]);
    } finally {
      pending.release();
    }
  });
}

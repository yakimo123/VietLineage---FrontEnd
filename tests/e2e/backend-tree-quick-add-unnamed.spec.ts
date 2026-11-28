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
  'Unnamed-parent contracts with intercepted API responses; no live backend writes.',
);
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

const GRAPH = '/family-trees/3/graph?maxNodes=500&maxEdges=1500&direction=FAMILY&depth=20';
const MEMBERS = '/family-members';
const LINKS = '/family-trees/3/relationships';
const PARENT = 'Lê Đình Hòa';
const CHILD = 'Lê Đình Khang';

async function openUnnamedChild(
  page: Page,
  options: { parentName?: string; handlers?: Record<string, Handler> } = {},
) {
  const rec = recording('owner');
  const profile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  const graph = (rec.reads[GRAPH]!.body as { data: { nodes: { id: number; fullName: string }[] } })
    .data;
  const parentName = options.parentName ?? PARENT;
  const errors = watchConsole(page);
  let nextId = 77;
  let nextLink = 501;
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /family-trees/3/graph': answer(200, {
      ...graph,
      nodes: graph.nodes.map((node) => (node.id === 9 ? { ...node, fullName: parentName } : node)),
    }),
    'GET /family-members/9': answer(200, { ...profile, fullName: parentName }),
    'GET /family-members/77': answer(200, { ...profile, id: 77, fullName: CHILD }),
    [`POST ${MEMBERS}`]: (route, call) =>
      route.fulfill({
        status: 201,
        json: envelope(201, { ...profile, ...(call.body as object), id: nextId++, version: 0 }),
      }),
    [`POST ${LINKS}`]: (route, call) =>
      route.fulfill({
        status: 201,
        json: envelope(201, {
          ...(call.body as object),
          id: nextLink++,
          familyTreeId: 3,
          version: 0,
          warnings: [],
        }),
      }),
    ...options.handlers,
  });
  await signIn(page, rec);
  await page.getByRole('link', { name: 'Cây gia phả', exact: true }).click();
  await page
    .getByRole('button', { name: /^Mở cây / })
    .first()
    .click();
  const card = page.locator('.api-tree-person').filter({ hasText: parentName });
  await expect(card).toBeVisible();
  await page.getByRole('button', { name: `Thao tác với ${parentName}`, exact: true }).click();
  await page
    .getByRole('menu', { name: parentName, exact: true })
    .getByRole('menuitem', { name: 'Thêm con', exact: true })
    .click();
  const box = page.getByRole('dialog', { name: 'Thêm con', exact: true });
  await box.getByLabel('Họ và tên *').fill(CHILD);
  await box.getByRole('combobox', { name: 'Mẹ', exact: true }).selectOption('unnamed');
  return { box, traffic, errors, profile };
}

test('an unnamed parent does not publish names from a hidden child or the known parent', async ({
  page,
}, testInfo) => {
  const { box, traffic, errors } = await openUnnamedChild(page);
  await box.getByRole('switch', { name: /Ẩn thành viên này/ }).check();
  await expect(box.locator('.tree-quick-add-hint')).toContainText(
    'Khi biết tên thật, chỉ cần sửa tên trong hồ sơ đó.',
  );
  expect(await box.evaluate((element) => element.scrollHeight <= element.clientHeight)).toBe(true);
  await box.screenshot({ path: testInfo.outputPath('unnamed-parent-box.png') });
  await box.getByRole('button', { name: 'Thêm vào gia phả' }).click();
  await expect(page).toHaveURL(/\/tree\?clanId=3&treeId=3&focus=77&saved=created$/);
  const profiles = traffic.writes.filter((call) => call.path === MEMBERS);
  expect(profiles).toHaveLength(2);
  expect(profiles[0]!.body).toMatchObject({ visibility: 'RESTRICTED' });
  expect(profiles[1]!.body).toMatchObject({ visibility: 'RESTRICTED', unknownName: true });
  const temporary = profiles[1]!.body as { fullName: string; biography: string | null };
  expect(temporary.fullName).not.toContain(PARENT);
  expect(temporary.biography).not.toContain(CHILD);
  expect(errors).toEqual([]);
});

test('a known parent with a valid 255-character name can add a child with an unnamed parent', async ({
  page,
}) => {
  const parentName = PARENT.padEnd(255, 'a');
  const { box, traffic, errors } = await openUnnamedChild(page, { parentName });
  await box.getByRole('button', { name: 'Thêm vào gia phả' }).click();
  await expect(page).toHaveURL(/\/tree\?clanId=3&treeId=3&focus=77&saved=created$/);
  const profiles = traffic.writes.filter((call) => call.path === MEMBERS);
  expect(profiles).toHaveLength(2);
  const temporary = profiles[1]!.body as { fullName: string };
  expect(temporary.fullName.length).toBeLessThanOrEqual(255);
  expect(temporary.fullName).not.toContain(parentName);
  expect(traffic.writes.filter((call) => call.path === LINKS)).toHaveLength(2);
  expect(errors).toEqual([]);
});

function deferred() {
  let release = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

for (const stage of ['placeholder', 'spouse'] as const) {
  for (const interruption of ['navigate', 'replace-session'] as const) {
    test(`an unnamed-parent chain stops after ${interruption} while ${stage} is pending`, async ({
      page,
    }) => {
      const pending = deferred();
      const entered = deferred();
      const profile = (recording('owner').reads['/family-members/9']!.body as { data: object })
        .data;
      let profiles = 0;
      let links = 0;
      const { box, traffic, errors } = await openUnnamedChild(page, {
        handlers: {
          [`POST ${MEMBERS}`]: async (route, call) => {
            profiles += 1;
            if (stage === 'placeholder' && profiles === 2) {
              entered.release();
              await pending.promise;
            }
            await route.fulfill({
              status: 201,
              json: envelope(201, {
                ...profile,
                ...(call.body as object),
                id: 76 + profiles,
                version: 0,
              }),
            });
          },
          [`POST ${LINKS}`]: async (route, call) => {
            links += 1;
            if (stage === 'spouse' && links === 1) {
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
        },
      });
      try {
        await box.getByRole('button', { name: 'Thêm vào gia phả' }).click();
        await entered.promise;
        const before = page.url();
        if (interruption === 'navigate') {
          await page.evaluate(() => {
            window.history.pushState({}, '', '/dashboard');
            window.dispatchEvent(new PopStateEvent('popstate'));
          });
          await expect(box).toHaveCount(0);
        } else {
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
          (reply) =>
            reply.request().method() === 'POST' &&
            reply.url().endsWith(stage === 'placeholder' ? MEMBERS : LINKS),
        );
        pending.release();
        await response;
        await page.waitForLoadState('networkidle');
        expect(profiles).toBe(2);
        expect(links).toBe(stage === 'placeholder' ? 0 : 1);
        expect(traffic.writes.filter((call) => call.method === 'DELETE')).toEqual([]);
        expect(traffic.unauthorized).toEqual([]);
        await expect(page).toHaveURL(interruption === 'navigate' ? /\/dashboard$/ : before);
        expect(errors).toEqual([]);
      } finally {
        pending.release();
      }
    });
  }
}

for (const stage of ['child', 'placeholder', 'spouse', 'child-link'] as const) {
  for (const status of [400, 403]) {
    test(`an unnamed-parent ${stage} rejection (${status}) reports exactly what was saved`, async ({
      page,
    }) => {
      const profile = (recording('owner').reads['/family-members/9']!.body as { data: object })
        .data;
      let profiles = 0;
      let links = 0;
      const persistedProfiles: number[] = [];
      const persistedLinks: string[] = [];
      const { box, traffic, errors } = await openUnnamedChild(page, {
        handlers: {
          [`POST ${MEMBERS}`]: async (route, call) => {
            profiles += 1;
            if (
              (stage === 'child' && profiles === 1) ||
              (stage === 'placeholder' && profiles === 2)
            )
              return answer(status, null)(route, call);
            const id = 76 + profiles;
            persistedProfiles.push(id);
            await route.fulfill({
              status: 201,
              json: envelope(201, { ...profile, ...(call.body as object), id, version: 0 }),
            });
          },
          [`POST ${LINKS}`]: async (route, call) => {
            links += 1;
            const body = call.body as { relationshipType: string };
            if (
              (stage === 'spouse' && links === 1) ||
              (stage === 'child-link' && body.relationshipType === 'PARENT_CHILD')
            )
              return answer(status, null)(route, call);
            // A refused marriage cannot satisfy the server's biological-parent precondition.
            if (stage === 'spouse' && body.relationshipType === 'PARENT_CHILD')
              return answer(400, null)(route, call);
            persistedLinks.push(body.relationshipType);
            await route.fulfill({
              status: 201,
              json: envelope(201, {
                ...body,
                id: 500 + links,
                familyTreeId: 3,
                version: 0,
                warnings: [],
              }),
            });
          },
        },
      });
      await box.getByRole('button', { name: 'Thêm vào gia phả' }).click();
      if (stage === 'child') {
        await expect(box.getByRole('alert')).toContainText(
          status === 403 ? 'Tài khoản không còn quyền' : 'Thông tin chưa hợp lệ',
        );
        expect(persistedProfiles).toEqual([]);
        expect(profiles).toBe(1);
        expect(links).toBe(0);
      } else {
        const failed = stage === 'spouse' ? 2 : 1;
        await expect(page).toHaveURL(
          new RegExp(`/members/77\\?created=1&relationIssues=${failed}$`),
        );
        await expect(page.getByRole('status').filter({ hasText: 'Đã lưu hồ sơ.' })).toContainText(
          `${failed} quan hệ gia đình chưa nối được`,
        );
        expect(persistedProfiles).toEqual(stage === 'placeholder' ? [77] : [77, 78]);
        expect(profiles).toBe(2);
        expect(links).toBe(stage === 'placeholder' ? 0 : 2);
      }
      expect(persistedLinks).toEqual(stage === 'child-link' ? ['SPOUSE'] : []);
      expect(traffic.writes.filter((call) => call.method === 'DELETE')).toEqual([]);
      expect(traffic.unauthorized).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
}

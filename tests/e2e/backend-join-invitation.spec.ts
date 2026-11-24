import { expect, test } from '@playwright/test';
import {
  answer,
  envelope,
  expectNoSideScroll,
  expectPlainWords,
  go,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
  type Call,
  type Handler,
} from '../support/stitch-replay';

/**
 * "Tham gia dòng họ" with an invitation code (/join). The invitee is the recorded member of the
 * fictional demo clan (tests/fixtures/api-stitch/member.json); the invitations, the clan they
 * lead to and every write are answered by the test, on the BE 858aeb0 contract: an invitation
 * carries only `clanId`, and a clan is 404 to anyone not yet its owner or an active member
 * (BE b6df026), so an invitee cannot read its name before joining. Intercepted contracts only:
 * not live backend evidence.
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Intercepted contract tests require API mode; not live BE evidence.',
);

type Clan = {
  id: number;
  name: string;
  code: string;
  description: string;
  avatarUrl: string | null;
  coverUrl: string | null;
};
const rec = recording('member');
const email = rec.meta.user.email;
const demo = (rec.reads['/clans/3']!.body as { data: Clan }).data;
/** A fictional clan this account has not joined. */
const invited: Clan = {
  ...demo,
  id: 7,
  name: 'Dòng họ Phạm Văn — lời mời thử',
  code: 'PHAM-VAN',
  description: 'Dòng họ hư cấu để thử lời mời.',
};
const hidden = answer(404, null, 'RESOURCE_NOT_FOUND');
const demoPosts = '/clans/3/website/content/posts?page=0&size=10';

function invitation(code: string, changes: Record<string, unknown> = {}) {
  return {
    id: 41,
    clanId: invited.id,
    inviterId: 9,
    inviteeEmail: email,
    inviteeId: null,
    inviteCode: code,
    status: 'PENDING',
    // Seven days after the pinned clock (22/10/2026 10:20 in Vietnam), in the server's wall clock.
    expiredAt: '2026-10-29T10:20:39',
    ...changes,
  };
}

const writes = (calls: Call[]) => calls.map(({ method, path, body }) => ({ method, path, body }));

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
});

test('an invitee outside the clan sees the invitation without its name, joins, then sees the name', async ({
  page,
}) => {
  const code = 'K7Q2M9X4B1T6';
  let joined = false;
  const before = (route: Parameters<Handler>[0], call: Call, after: Handler) =>
    (joined ? after : hidden)(route, call);
  const problems = watchConsole(page);
  const traffic = await serve(page, rec, {
    // The directory lists only clans this account belongs to (BE b6df026).
    'GET /clans?page=0&size=50': (route) =>
      route.fulfill({ json: envelope(200, paged(joined ? [demo, invited] : [demo], 50)) }),
    [`GET /invitations/code/${code}`]: answer(200, invitation(code)),
    'GET /clans/7': (route, call) => before(route, call, answer(200, invited)),
    'GET /family-trees?clanId=7&page=0&size=50': (route, call) =>
      before(route, call, answer(200, paged([], 50))),
    'GET /clans/7/members?page=0&size=1': answer(403, null, 'ACCESS_DENIED'),
    // The new clan's dashboard: no events and, like the demo clan, no clan page yet. The inbox
    // item names no clan, so its event (the demo clan's) is looked up here first.
    'GET /clans/7/events': answer(200, paged([], 3)),
    'GET /clans/7/events/1': hidden,
    'GET /clans/7/website/content/posts?page=0&size=10': (route) =>
      route.fulfill({ status: 404, json: rec.reads[demoPosts]!.body }),
    [`POST /invitations/code/${code}/accept`]: async (route) => {
      joined = true;
      await route.fulfill({
        json: envelope(200, invitation(code, { status: 'ACCEPTED', inviteeId: rec.meta.user.id })),
      });
    },
  });
  await signIn(page, rec);
  // A join link checks its code as soon as the page opens.
  await go(page, `/join?code=${code}`);
  const found = page.getByRole('region', { name: 'Lời mời tìm thấy' });
  await expect(
    found.getByRole('heading', { name: 'Dòng họ trên VietLineage', exact: true }),
  ).toBeVisible();
  await expect(found).toContainText(
    `Mời ${email} tham gia với tư cách thành viên · hết hạn 29/10/2026`,
  );
  await expect(found).not.toContainText(invited.name);
  // A clan hidden from non-members is not mistaken for an unknown code.
  await expect(page.getByText(/Không tìm thấy lời mời/)).toHaveCount(0);
  const asked = (path: string) => traffic.calls.filter((call) => call.path === path).length;
  expect(asked(`/invitations/code/${code}`)).toBe(1);
  expect(asked('/clans/7')).toBe(1);
  await expectPlainWords(page, 'invitation found');
  await expectNoSideScroll(page);

  await found.getByRole('button', { name: 'Tham gia dòng họ', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Xác nhận tham gia dòng họ', exact: true });
  await expect(dialog).toContainText('Bạn sẽ tham gia dòng họ với tư cách thành viên.');
  const confirm = dialog.getByRole('button', { name: 'Xác nhận tham gia', exact: true });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('checkbox').check();
  await confirm.click();
  // Once a member, the account may read the clan: the new clan opens under its own name.
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.locator('aside.desktop-sidebar').getByRole('button', { name: new RegExp(invited.name) }),
  ).toBeVisible();
  expect(writes(traffic.writes)).toEqual([
    { method: 'POST', path: `/invitations/code/${code}/accept`, body: null },
  ]);
  expect(traffic.unauthorized).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(problems).toEqual([]);
});

test('a code that is mistyped, unknown or meant for another account says what to do', async ({
  page,
}) => {
  const traffic = await serve(page, rec, {
    'GET /invitations/code/AAAAAAAAAAAA': answer(404, null, 'RESOURCE_NOT_FOUND'),
    'GET /invitations/code/BBBBBBBBBBBB': answer(403, null, 'ACCESS_DENIED'),
  });
  await signIn(page, rec);
  await go(page, '/join');
  const input = page.getByLabel('Mã mời tham gia', { exact: true });
  const check = page.getByRole('button', { name: 'Kiểm tra mã mời', exact: true });
  const problem = page.getByRole('alert');
  await check.click();
  await expect(problem).toHaveText('Hãy nhập mã mời.');
  await input.fill('ab12');
  await check.click();
  await expect(problem).toHaveText('Mã mời gồm 12 chữ và số, ví dụ 7A0B120276D3.');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  // Spaces, dashes and lowercase from a pasted code are tidied before it is checked.
  await input.fill('aaaa-aaaa aaaa');
  await check.click();
  await expect(input).toHaveValue('AAAAAAAAAAAA');
  await expect(problem).toHaveText(
    'Không tìm thấy lời mời với mã này. Kiểm tra lại từng ký tự hoặc xin mã mới từ quản trị viên dòng họ.',
  );
  await input.fill('BBBBBBBBBBBB');
  await check.click();
  await expect(problem).toHaveText(
    `Lời mời này không dành cho tài khoản ${email}. Hãy đăng nhập bằng đúng email đã được mời.`,
  );
  await expect(page.getByRole('region', { name: 'Lời mời tìm thấy' })).toHaveCount(0);
  expect(
    traffic.calls.filter((call) => call.path.startsWith('/invitations')).map((call) => call.path),
  ).toEqual(['/invitations/code/AAAAAAAAAAAA', '/invitations/code/BBBBBBBBBBBB']);
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
  await expectPlainWords(page, 'invitation problems');
});

test('a refused join keeps the invitation; declining it sends one answer and says so', async ({
  page,
}) => {
  const code = 'D3C1A2B9E8F7';
  const traffic = await serve(page, rec, {
    [`GET /invitations/code/${code}`]: answer(200, invitation(code)),
    'GET /clans/7': hidden,
    [`POST /invitations/code/${code}/accept`]: answer(400, null, 'VALIDATION_ERROR'),
    [`POST /invitations/code/${code}/decline`]: answer(
      200,
      invitation(code, { status: 'DECLINED', inviteeId: rec.meta.user.id }),
    ),
  });
  await signIn(page, rec);
  await go(page, `/join?code=${code}`);
  const found = page.getByRole('region', { name: 'Lời mời tìm thấy' });
  await found.getByRole('button', { name: 'Tham gia dòng họ', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Xác nhận tham gia dòng họ', exact: true });
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Xác nhận tham gia', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText(
    'Lời mời đã hết hạn hoặc đã được dùng. Hãy xin quản trị viên dòng họ gửi mã mới.',
  );
  await expect(page).toHaveURL(/\/join\?code=/);
  await dialog.getByRole('button', { name: 'Đóng hộp thoại', exact: true }).click();
  await expect(dialog).toHaveCount(0);

  await found.getByRole('button', { name: 'Từ chối lời mời', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã từ chối lời mời.' })).toHaveText(
    'Đã từ chối lời mời. Quản trị viên dòng họ có thể gửi lời mời mới khi cần.',
  );
  await expect(found).toHaveCount(0);
  expect(writes(traffic.writes)).toEqual([
    { method: 'POST', path: `/invitations/code/${code}/accept`, body: null },
    { method: 'POST', path: `/invitations/code/${code}/decline`, body: null },
  ]);
  expect(traffic.misses).toEqual([]);
});

test('an expired invitation offers nothing to press; one for your own clan names and opens it', async ({
  page,
}) => {
  const old = 'E1E2E3E4E5E6';
  const own = 'F1F2F3F4F5F6';
  const traffic = await serve(page, rec, {
    [`GET /invitations/code/${old}`]: answer(
      200,
      invitation(old, { expiredAt: '2026-10-21T09:00:00' }),
    ),
    'GET /clans/7': hidden,
    [`GET /invitations/code/${own}`]: answer(200, invitation(own, { clanId: demo.id })),
  });
  await signIn(page, rec);
  await go(page, `/join?code=${old}`);
  const found = page.getByRole('region', { name: 'Lời mời tìm thấy' });
  await expect(found).toContainText('Lời mời đã hết hạn. Hãy xin quản trị viên gửi mã mới.');
  await expect(found.getByRole('button')).toHaveCount(0);

  await page.getByLabel('Mã mời tham gia', { exact: true }).fill(own);
  await page.getByRole('button', { name: 'Kiểm tra mã mời', exact: true }).click();
  // A member may read their own clan (GET /clans/3), so this card names it.
  await expect(found.getByRole('heading', { name: demo.name, exact: true })).toBeVisible();
  await expect(found).toContainText('Bạn đã ở trong dòng họ này.');
  await found.getByRole('button', { name: 'Mở dòng họ', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

import { expect, test } from '@playwright/test';
import {
  assertOwnedLoopback,
  call,
  fixtureEmail,
  register,
  suffixOf,
  uiLogin,
  uiLogout,
} from '../support/live-backend';
import { expectNoSideScroll, go } from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_BACKEND_LIVE !== 'true',
  'Opt-in only: fictional records on the separately owned loopback H2 backend.',
);
test.use({ trace: 'off', video: 'off', screenshot: 'off', viewport: { width: 1280, height: 720 } });
test.setTimeout(180_000);
test.beforeAll(({ baseURL }) => assertOwnedLoopback(baseURL));

test('real relationship editing preserves partial dates, removes/restores and keeps member changes in review', async ({
  page,
  request,
}, testInfo) => {
  const password = 'RelationshipTest2026!';
  const email = fixtureEmail();
  const owner = await register(request, email, password, 'Chủ dòng họ kiểm quan hệ');
  const clan = await call<{ id: number; name: string }>(
    request,
    '/clans',
    'POST',
    { name: `Dòng họ kiểm quan hệ ${suffixOf(email)}`, code: `QH-${suffixOf(email)}` },
    owner.accessToken,
  );
  const tree = await call<{ id: number }>(
    request,
    '/family-trees',
    'POST',
    { clanId: clan.id, name: 'Gia phả kiểm quan hệ riêng' },
    owner.accessToken,
  );
  const people = [];
  for (const [fullName, gender, year] of [
    ['Nguyễn Minh kiểm thử', 'MALE', 1970],
    ['Trần Lan kiểm thử', 'FEMALE', 1972],
  ] as const) {
    people.push(
      await call<{ id: number; fullName: string }>(
        request,
        '/family-members',
        'POST',
        {
          familyTreeId: tree.id,
          fullName,
          gender,
          lifeStatus: 'ALIVE',
          visibility: 'MEMBERS_ONLY',
          birthDate: { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year },
          names: [],
        },
        owner.accessToken,
      ),
    );
  }
  const person = people[0]!;
  const partner = people[1]!;
  const validFrom = {
    calendar: 'SOLAR',
    precision: 'DAY',
    qualifier: 'EXACT',
    year: 2000,
    month: 6,
    day: 15,
  };
  const validUntil = { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year: 2000 };
  type Link = {
    id: number;
    version: number;
    status: string;
    description: string | null;
    validFrom: unknown;
    validUntil: unknown;
  };
  const link = await call<Link>(
    request,
    `/family-trees/${tree.id}/relationships`,
    'POST',
    {
      fromMemberId: person.id,
      toMemberId: partner.id,
      relationshipType: 'SPOUSE',
      partnershipState: 'DIVORCED',
      status: 'ACCEPTED',
      visibility: 'MEMBERS_ONLY',
      sourceNote: 'Nguồn hư cấu cho kiểm thử riêng',
      validFrom,
      validUntil,
    },
    owner.accessToken,
  );
  const read = () =>
    call<Link>(
      request,
      `/family-trees/${tree.id}/relationships/${link.id}`,
      'GET',
      undefined,
      owner.accessToken,
    );
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await uiLogin(page, email, password, clan.name);
  await go(page, `/family-records?member=${person.id}`);
  await page.getByRole('button', { name: `Sửa quan hệ hôn phối 1 của ${person.fullName}` }).click();
  const dialog = page.getByRole('dialog', { name: 'Sửa quan hệ hôn phối' });
  await dialog.getByLabel('Ghi chú (không bắt buộc)').fill('Đã đối chiếu nguồn kiểm thử riêng.');
  await dialog.getByRole('button', { name: 'Lưu quan hệ' }).click();
  await expect(dialog).toHaveCount(0);
  const saved = await read();
  expect(saved.description).toBe('Đã đối chiếu nguồn kiểm thử riêng.');
  expect(saved.validFrom).toMatchObject(validFrom);
  expect(saved.validUntil).toMatchObject(validUntil);
  await page.screenshot({ path: testInfo.outputPath('live-relationship-saved.png') });
  await page.getByRole('button', { name: `Sửa quan hệ hôn phối 1 của ${person.fullName}` }).click();
  await dialog.getByRole('button', { name: 'Gỡ khỏi cây' }).click();
  await page
    .getByRole('dialog', { name: 'Gỡ quan hệ hôn phối khỏi cây?' })
    .getByRole('button', { name: 'Gỡ khỏi cây' })
    .click();
  await expect.poll(async () => (await read()).status).toBe('REJECTED');
  await page.getByText('Quan hệ đã gỡ khỏi cây').click();
  await page.getByRole('button', { name: 'Đưa lại vào cây' }).click();
  await expect.poll(async () => (await read()).status).toBe('ACCEPTED');
  await expect(
    page.getByRole('button', { name: `Sửa quan hệ hôn phối 1 của ${person.fullName}` }),
  ).toBeVisible();
  await expectNoSideScroll(page);
  await uiLogout(page);

  const memberEmail = fixtureEmail();
  const member = await register(request, memberEmail, password, 'Thành viên kiểm quan hệ');
  await call(
    request,
    `/clans/${clan.id}/members`,
    'POST',
    { userId: member.user.id },
    owner.accessToken,
  );
  await uiLogin(page, memberEmail, password, clan.name);
  await go(page, `/family-records?member=${person.id}`);
  await page
    .getByRole('button', { name: `Đề xuất sửa quan hệ hôn phối 1 của ${person.fullName}` })
    .click();
  const proposal = page.getByRole('dialog', { name: 'Đề xuất sửa quan hệ hôn phối' });
  await expect(proposal.getByRole('button', { name: 'Gỡ khỏi cây' })).toHaveCount(0);
  await proposal.getByLabel('Ghi chú (không bắt buộc)').fill('Thông tin đề xuất chưa được duyệt.');
  await proposal.getByRole('button', { name: 'Gửi đề xuất' }).click();
  await expect(proposal).toHaveCount(0);
  expect((await read()).description).toBe(saved.description);
  const proposals = await call<{ content: { action: string; targetId: number; status: string }[] }>(
    request,
    `/family-trees/${tree.id}/proposals`,
    'GET',
    undefined,
    owner.accessToken,
  );
  expect(proposals.content).toContainEqual(
    expect.objectContaining({ action: 'PATCH_RELATIONSHIP', targetId: link.id, status: 'PENDING' }),
  );
  expect(errors).toEqual([]);
});

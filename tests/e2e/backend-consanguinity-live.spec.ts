import { expect, test } from '@playwright/test';
import {
  assertOwnedLoopback,
  backendOrigin,
  call,
  fixtureEmail,
  register,
  suffixOf,
  uiLogin,
} from '../support/live-backend';
import { expectNoSideScroll, go } from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_BACKEND_LIVE !== 'true',
  'Only isolated H2 with fictional records and local mailbox.',
);
test.use({ trace: 'off', video: 'off', screenshot: 'off', viewport: { width: 1280, height: 720 } });
test.setTimeout(180_000);
test.beforeAll(({ baseURL }) => assertOwnedLoopback(baseURL));

test('real BE blocks new sibling partnership; owner history persists with warnings and reattestation', async ({
  page,
  request,
}, testInfo) => {
  const email = fixtureEmail();
  const password = 'RelationshipFixture2026!';
  const owner = await register(request, email, password, 'Chủ dòng họ kiểm lịch sử');
  const token = owner.accessToken;
  const clan = await call<{ id: number; name: string }>(
    request,
    '/clans',
    'POST',
    { name: `Họ kiểm lịch sử ${suffixOf(email)}`, code: `LS-${suffixOf(email)}` },
    token,
  );
  const tree = await call<{ id: number }>(
    request,
    '/family-trees',
    'POST',
    { clanId: clan.id, name: 'Cây kiểm tra riêng' },
    token,
  );
  const people: { id: number; fullName: string }[] = [];
  for (const [fullName, gender, year] of [
    ['Cha kiểm thử', 'MALE', 1940],
    ['Mẹ kiểm thử', 'FEMALE', 1942],
    ['Anh kiểm thử', 'MALE', 1970],
    ['Em kiểm thử', 'FEMALE', 1972],
  ] as const) {
    people.push(
      await call(
        request,
        '/family-members',
        'POST',
        {
          familyTreeId: tree.id,
          fullName,
          gender,
          lifeStatus: 'ALIVE',
          visibility: 'MEMBERS_ONLY',
          names: [],
          birthDate: { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year },
        },
        token,
      ),
    );
  }
  const [father, mother, brother, sister] = people as [
    (typeof people)[number],
    (typeof people)[number],
    (typeof people)[number],
    (typeof people)[number],
  ];
  const path = `/family-trees/${tree.id}/relationships`;
  const common = {
    status: 'ACCEPTED',
    visibility: 'MEMBERS_ONLY',
    sourceNote: 'Nguồn hư cấu kiểm thử riêng',
  };
  await call(
    request,
    path,
    'POST',
    {
      ...common,
      fromMemberId: father.id,
      toMemberId: mother.id,
      relationshipType: 'SPOUSE',
      partnershipState: 'ACTIVE',
    },
    token,
  );
  for (const child of [brother, sister])
    await call(
      request,
      path,
      'POST',
      {
        ...common,
        fromMemberId: father.id,
        toMemberId: child.id,
        otherParentId: mother.id,
        relationshipType: 'PARENT_CHILD',
        parentageKind: 'BIOLOGICAL',
        parentRole: 'FATHER',
      },
      token,
    );
  const refused = await request.post(`${backendOrigin}/api/v1${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      ...common,
      fromMemberId: brother.id,
      toMemberId: sister.id,
      relationshipType: 'SPOUSE',
      partnershipState: 'ACTIVE',
    },
  });
  expect(refused.status()).toBe(409);
  expect((await refused.json()).errorCode).toBe('CONSANGUINITY_PROHIBITED');

  await uiLogin(page, email, password, clan.name);
  await go(page, `/members/${brother.id}/edit`);
  await page.getByLabel('Ghi nhận sự kiện đã xảy ra', { exact: true }).check();
  await page
    .getByLabel('Lý do ghi nhận lịch sử')
    .fill('Nguồn hư cấu: xác nhận sự kiện đã xảy ra, chỉ phục vụ kiểm thử.');
  const picker = page.getByRole('combobox', { name: 'Vợ/chồng', exact: true });
  await picker.fill(sister.fullName);
  await page.getByRole('option', { name: new RegExp(sister.fullName) }).click();
  await expect(page.getByRole('button', { name: 'Lưu thay đổi', exact: true })).toBeDisabled();
  await expect(
    page.getByText('Hai người có họ trong phạm vi ba đời.', { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel('Tôi xác nhận sự kiện đã xảy ra và đã đối chiếu nguồn', { exact: true })
    .check();
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/members/${brother.id}\\?updated=1`));
  await expect(
    page.getByText('Hai người có họ trong phạm vi ba đời.', { exact: true }),
  ).toBeVisible();
  type Relationship = {
    id: number;
    version: number;
    fromMemberId: number;
    toMemberId: number;
    relationshipType: string;
    historicalRecordReason: string | null;
    warnings: string[];
    description: string | null;
  };
  const list = await call<{ content: Relationship[] }>(request, path, 'GET', undefined, token);
  const saved = list.content.find(
    (r) => r.fromMemberId === brother.id && r.toMemberId === sister.id,
  )!;
  expect(saved.historicalRecordReason).toContain('Nguồn hư cấu');
  expect(saved.warnings).toContain('PROHIBITED_THREE_GENERATIONS');
  const read = () => call<Relationship>(request, `${path}/${saved.id}`, 'GET', undefined, token);

  await go(page, `/family-records?member=${brother.id}`);
  const edit = page.getByRole('button', { name: `Sửa quan hệ hôn phối 1 của ${brother.fullName}` });
  await edit.click();
  const dialog = page.getByRole('dialog', { name: 'Sửa quan hệ hôn phối' });
  await dialog.getByLabel('Ghi nhận sự kiện đã xảy ra', { exact: true }).uncheck();
  await dialog.getByRole('button', { name: 'Lưu quan hệ', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Chưa lưu hôn phối mới');
  expect((await read()).version).toBe(saved.version);
  await dialog.getByLabel('Ghi nhận sự kiện đã xảy ra', { exact: true }).check();
  await dialog.getByRole('combobox', { name: /^Hình thức/ }).selectOption('PARTNER');
  await dialog.getByRole('button', { name: 'Lưu quan hệ', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Chủ dòng họ cần xác nhận');
  await dialog
    .getByLabel('Tôi xác nhận sự kiện đã xảy ra và đã đối chiếu nguồn', { exact: true })
    .check();
  await expectNoSideScroll(page);
  await page.screenshot({ path: testInfo.outputPath('live-history-1280.png') });
  await dialog.getByRole('button', { name: 'Lưu quan hệ', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect((await read()).relationshipType).toBe('PARTNER');
  expect((await read()).warnings).toContain('PROHIBITED_THREE_GENERATIONS');
  await edit.click();
  await dialog.getByLabel('Ghi chú (không bắt buộc)').fill('Chỉ sửa ghi chú.');
  await dialog.getByRole('button', { name: 'Lưu quan hệ', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect((await read()).description).toBe('Chỉ sửa ghi chú.');
  expect((await read()).historicalRecordReason).toBe(saved.historicalRecordReason);
  await edit.click();
  await dialog.getByRole('button', { name: 'Gỡ khỏi cây', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Gỡ quan hệ hôn phối khỏi cây?' })
    .getByRole('button', { name: 'Gỡ khỏi cây', exact: true })
    .click();
  await page.getByText('Quan hệ đã gỡ khỏi cây', { exact: true }).click();
  const removed = page.locator('.api-records-offtree');
  await removed.getByRole('button', { name: 'Đưa lại vào cây', exact: true }).click();
  await expect(removed.getByRole('alert')).toContainText('Chưa lưu hôn phối mới');
  await removed.getByRole('button', { name: 'Xác nhận lại sự kiện lịch sử', exact: true }).click();
  await removed.getByLabel('Lý do ghi nhận lịch sử').fill('Xác nhận lại từ nguồn hư cấu kiểm thử.');
  await removed
    .getByLabel('Tôi xác nhận sự kiện đã xảy ra và đã đối chiếu nguồn', { exact: true })
    .check();
  await removed.getByRole('button', { name: 'Đưa lại vào cây', exact: true }).click();
  await expect(edit).toBeVisible();
  expect((await read()).warnings).toContain('PROHIBITED_THREE_GENERATIONS');
  expect((await read()).historicalRecordReason).toBe('Xác nhận lại từ nguồn hư cấu kiểm thử.');
});

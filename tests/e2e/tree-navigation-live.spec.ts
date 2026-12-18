import { expect, test } from '@playwright/test';
import {
  assertOwnedLoopback,
  apiLogin,
  call,
  fixtureEmail,
  register,
  suffixOf,
  uiLogin,
  uiLogout,
} from '../support/live-backend';

test.skip(
  process.env.PLAYWRIGHT_TREE_NAVIGATION_LIVE !== 'true',
  'Opt-in only for owned loopback H2 18081, test mailbox and FE 5210.',
);
test.use({
  trace: 'off',
  video: 'off',
  screenshot: 'off',
  actionTimeout: 15_000,
  viewport: { width: 1280, height: 720 },
  reducedMotion: 'reduce',
});
test.setTimeout(180_000);
const password = 'NavigationTest2026!';
const useVerifiedFixtures = process.env.PLAYWRIGHT_TREE_NAVIGATION_FIXTURE_LOGIN === 'true';
const ownerEmail = (side: string) =>
  useVerifiedFixtures ? `fe-nav-${side}@example.test` : fixtureEmail();
const ownerAccount = (request: Parameters<typeof register>[0], email: string, name: string) =>
  useVerifiedFixtures
    ? apiLogin(request, email, password)
    : register(request, email, password, name);

test.beforeAll(async ({ baseURL, request }) => {
  assertOwnedLoopback(baseURL);
  const health = await request.get('http://127.0.0.1:18081/actuator/health', { maxRedirects: 0 });
  expect(health.status()).toBe(200);
  expect((await health.json()).status).toBe('UP');
});

test('two real H2 clan owners approve a tree link, open it and revoke it', async ({
  page,
  request,
}) => {
  const sourceEmail = ownerEmail('source');
  const targetEmail = ownerEmail('target');
  const source = await ownerAccount(request, sourceEmail, 'Chủ dòng họ nguồn thử');
  const target = await ownerAccount(request, targetEmail, 'Chủ dòng họ đích thử');
  const suffix = suffixOf(fixtureEmail());
  const sourceName = `Dòng họ nguồn ${suffix}`;
  const targetName = `Dòng họ đích ${suffix}`;
  const sourceClan = await call<{ id: number }>(
    request,
    '/clans',
    'POST',
    { name: sourceName, code: `TNS-${suffix}` },
    source.accessToken,
  );
  const targetClan = await call<{ id: number }>(
    request,
    '/clans',
    'POST',
    { name: targetName, code: `TNT-${suffix}` },
    target.accessToken,
  );
  const sourceTree = await call<{ id: number }>(
    request,
    '/family-trees',
    'POST',
    { clanId: sourceClan.id, name: 'Cây nguồn thử' },
    source.accessToken,
  );
  const targetTree = await call<{ id: number }>(
    request,
    '/family-trees',
    'POST',
    { clanId: targetClan.id, name: 'Cây đích thử' },
    target.accessToken,
  );
  const person = (treeId: number, token: string, fullName: string) =>
    call<{ id: number }>(
      request,
      '/family-members',
      'POST',
      {
        familyTreeId: treeId,
        fullName,
        gender: 'UNKNOWN',
        lifeStatus: 'ALIVE',
        visibility: 'MEMBERS_ONLY',
        names: [],
      },
      token,
    );
  const sourcePoint = await person(sourceTree.id, source.accessToken, 'Người con gái nguồn');
  const targetPoint = await person(targetTree.id, target.accessToken, 'Người ở cây đích');
  const openSource = () =>
    page.goto(`/tree?clanId=${sourceClan.id}&treeId=${sourceTree.id}&focus=${sourcePoint.id}`);
  const openTarget = () =>
    page.goto(`/tree?clanId=${targetClan.id}&treeId=${targetTree.id}&focus=${targetPoint.id}`);

  await uiLogin(page, sourceEmail, password, sourceName);
  await openSource();
  await expect(page.getByRole('heading', { name: 'Gia phả liên kết' })).toBeVisible();
  await page.getByRole('button', { name: 'Liên kết với gia phả khác' }).click();
  await page.getByLabel('Nhãn ở hồ sơ Người con gái nguồn').fill('Xem gia phả bên chồng');
  await page.getByRole('button', { name: 'Tạo mã mời liên kết' }).click();
  const invitation = page.getByRole('status').filter({ hasText: 'Mã mời chỉ hiển thị' });
  await expect(invitation).toBeVisible();
  const code = (await invitation.textContent())?.match(/TNL-[A-F0-9]{32}/)?.[0];
  expect(code).toBeTruthy();
  await uiLogout(page);

  await uiLogin(page, targetEmail, password, targetName);
  await openTarget();
  await page.getByRole('button', { name: 'Liên kết với gia phả khác' }).click();
  await page.getByLabel('Mã mời từ dòng họ khác').fill(code!);
  await page.getByRole('button', { name: 'Xem mã mời' }).click();
  await expect(page.getByText('Người con gái nguồn')).toBeVisible();
  await page.getByRole('button', { name: 'Chấp nhận chia sẻ cây này' }).click();
  await expect(page.getByText(/Đã chia sẻ cây này với dòng họ/)).toBeVisible();
  await uiLogout(page);

  await uiLogin(page, sourceEmail, password, sourceName);
  await openSource();
  await page.getByRole('link', { name: 'Xem gia phả bên chồng' }).click();
  await expect(page.getByRole('heading', { name: 'Gia phả liên kết' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Người ở cây đích' })).toBeVisible();
  await uiLogout(page);

  await uiLogin(page, targetEmail, password, targetName);
  await openTarget();
  await page.getByRole('button', { name: 'Thu hồi quyền xem' }).click();
  await page
    .getByRole('dialog', { name: 'Thu hồi quyền xem cây?' })
    .getByRole('button', { name: 'Thu hồi', exact: true })
    .click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã thu hồi liên kết.' })).toBeVisible();
  await uiLogout(page);

  await uiLogin(page, sourceEmail, password, sourceName);
  await openSource();
  await expect(page.getByRole('link', { name: 'Xem gia phả bên chồng' })).toHaveCount(0);
});

test('links two trees in one clan and preserves both existing family edges', async ({
  page,
  request,
}, testInfo) => {
  const email = ownerEmail('same');
  const account = await ownerAccount(request, email, 'Chủ dòng họ thử quan hệ liên cây');
  const suffix = suffixOf(fixtureEmail());
  const clanName = `Dòng họ hai cây ${suffix}`;
  const token = account.accessToken;
  const clan = await call<{ id: number }>(
    request,
    '/clans',
    'POST',
    { name: clanName, code: `TNC-${suffix}` },
    token,
  );
  const tree = (name: string) =>
    call<{ id: number }>(request, '/family-trees', 'POST', { clanId: clan.id, name }, token);
  const first = await tree('Cây Chi trưởng');
  const second = await tree('Cây Chi thứ');
  const member = (familyTreeId: number, fullName: string) =>
    call<{ id: number }>(
      request,
      '/family-members',
      'POST',
      {
        familyTreeId,
        fullName,
        gender: 'UNKNOWN',
        lifeStatus: 'ALIVE',
        visibility: 'MEMBERS_ONLY',
        names: [],
      },
      token,
    );
  const an = await member(first.id, 'Nguyễn Văn An');
  const binh = await member(first.id, 'Nguyễn Văn Bình');
  const chi = await member(second.id, 'Nguyễn Bảo Chi');
  const dung = await member(second.id, 'Nguyễn Văn Dũng');
  const connect = (fromMemberId: number, toMemberId: number) =>
    call<{ id: number }>(
      request,
      `/clans/${clan.id}/relationships`,
      'POST',
      {
        fromMemberId,
        toMemberId,
        relationshipType: 'PARENT_CHILD',
        parentageKind: 'ADOPTIVE',
        parentRole: 'UNSPECIFIED',
        episode: 'adoption',
        sourceNote: 'Dữ liệu thử trên H2.',
        visibility: 'MEMBERS_ONLY',
      },
      token,
    );
  const left = await connect(an.id, binh.id);
  const right = await connect(chi.id, dung.id);
  const lookup = (from: number, to: number) =>
    call<{ status: string; pathNodes: { id: number }[]; pathEdges: { id: number }[] }>(
      request,
      `/clans/${clan.id}/kinship?settingsTreeId=${first.id}&fromMemberId=${from}&toMemberId=${to}&mode=FAMILY&maxDepth=20&maxPaths=5`,
      'GET',
      undefined,
      token,
    );
  expect((await lookup(an.id, dung.id)).status).not.toBe('RESOLVED');

  await uiLogin(page, email, password, clanName);
  await page.goto(`/tree?clanId=${clan.id}&treeId=${first.id}&focus=${binh.id}`);
  await page.getByRole('button', { name: 'Nối quan hệ giữa hai cây' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nối quan hệ giữa hai cây' });
  await expect(dialog).toContainText('Nguyễn Văn Bình');
  await dialog
    .getByLabel('Cây của điểm nối ở cây kia', { exact: true })
    .selectOption(String(second.id));
  await dialog
    .getByRole('combobox', { name: 'Điểm nối ở cây kia', exact: true })
    .selectOption(String(chi.id));
  await dialog.getByRole('combobox', { name: 'Quan hệ', exact: true }).selectOption('PARENT');
  await dialog.getByRole('combobox', { name: 'Loại cha mẹ – con' }).selectOption('ADOPTIVE');
  await dialog
    .getByRole('textbox', { name: 'Căn cứ xác nhận quan hệ' })
    .fill('Hồ sơ nhận nuôi mẫu để thử liên kết giữa hai cây.');
  await expect(dialog).toContainText('Nguyễn Văn Bình là cha/mẹ của Nguyễn Bảo Chi');
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await dialog.screenshot({ path: testInfo.outputPath('cross-tree-confirm-1280x720.png') });
  const saved = page.waitForResponse(
    (res) =>
      res.request().method() === 'POST' && res.url().endsWith(`/clans/${clan.id}/relationships`),
  );
  await dialog.getByRole('button', { name: 'Lưu quan hệ' }).click();
  expect((await saved).status()).toBe(201);
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Xem liên kết' })).toHaveAttribute(
    'href',
    `/members/${binh.id}#cross-tree-links`,
  );
  const after = await lookup(an.id, dung.id);
  // The seeded adoptive edges omit parent roles. The server can still return the path when
  // the vocabulary resolver cannot assign a single kinship term to it.
  expect(['RESOLVED', 'AMBIGUOUS']).toContain(after.status);
  expect(after.pathNodes.map(({ id }) => id)).toEqual(
    expect.arrayContaining([an.id, binh.id, chi.id, dung.id]),
  );
  expect(after.pathEdges.map(({ id }) => id)).toEqual(expect.arrayContaining([left.id, right.id]));
  expect(after.pathEdges).toHaveLength(3);

  const minh = await member(first.id, 'Phạm Minh An');
  const ha = await member(second.id, 'Vũ Thu Hà');
  await page.goto(`/tree?clanId=${clan.id}&treeId=${second.id}&focus=${ha.id}`);
  await page.getByRole('button', { name: 'Nối quan hệ giữa hai cây' }).click();
  await dialog
    .getByRole('combobox', { name: 'Cây của điểm nối ở cây kia' })
    .selectOption(String(first.id));
  await dialog
    .getByRole('combobox', { name: 'Điểm nối ở cây kia', exact: true })
    .selectOption(String(minh.id));
  await dialog
    .getByRole('textbox', { name: 'Căn cứ xác nhận quan hệ' })
    .fill('Hồ sơ kết hôn hư cấu để thử qua hai cây.');
  await expect(dialog).toContainText('Vũ Thu Hà và Phạm Minh An là vợ chồng.');
  await dialog.getByRole('button', { name: 'Lưu quan hệ' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Xem liên kết' })).toHaveAttribute(
    'href',
    `/members/${ha.id}#cross-tree-links`,
  );
  const spousePath = await lookup(ha.id, minh.id);
  expect(spousePath.pathEdges).toHaveLength(1);
  expect(spousePath.pathNodes.map(({ id }) => id)).toEqual(
    expect.arrayContaining([ha.id, minh.id]),
  );

  await page.getByRole('link', { name: 'Xem liên kết' }).click();
  const links = page.getByRole('region', { name: 'Liên kết với cây khác' });
  await expect(links.getByRole('link', { name: 'Phạm Minh An' })).toBeVisible();
  const status = links.getByLabel('Tình trạng hôn nhân');
  const changed = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().includes('/relationships/'),
  );
  await status.selectOption('DIVORCED');
  expect((await changed).status()).toBe(200);
  await expect(links).toContainText('Đã ly hôn');
  await links.getByRole('link', { name: 'Phạm Minh An' }).click();
  await expect(links.getByRole('link', { name: 'Vũ Thu Hà' })).toBeVisible();
  await expect(links).toContainText('Đã ly hôn');
  await links.getByRole('button', { name: 'Gỡ liên kết' }).click();
  const removed = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().includes('/relationships/'),
  );
  await page
    .getByRole('dialog', { name: 'Gỡ liên kết giữa hai cây?' })
    .getByRole('button', { name: 'Gỡ liên kết' })
    .click();
  expect((await removed).status()).toBe(200);
  await expect(links.getByRole('link', { name: 'Vũ Thu Hà' })).toHaveCount(0);
  await page.goto(`/members/${ha.id}#cross-tree-links`);
  await expect(links.getByText('Chưa ghi nhận liên kết với cây khác.')).toBeVisible();
});

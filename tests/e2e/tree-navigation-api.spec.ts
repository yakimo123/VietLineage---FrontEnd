import { expect, test } from '@playwright/test';
import { answer, expectPlainWords, go, recording, serve, signIn } from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'API contract replay only.');

test('the owner can start a same-clan relationship from the selected profile', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  await serve(page, rec);
  await signIn(page, rec);
  await go(page, '/tree?focus=9');
  await page.getByRole('button', { name: 'Nối quan hệ giữa hai cây' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nối quan hệ giữa hai cây' });
  await expect(dialog).toContainText('Lê Đình Hòa');
  await expect(dialog).toContainText('Hai cây giữ nguyên hồ sơ và quan hệ đã có.');
});

test('opens an approved other-clan tree read-only and removes the link after revocation', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  const sourceMemberId = 9;
  const linkId = 41;
  let active = true;
  const link = {
    id: linkId,
    sourceMemberId,
    sourceMemberName: 'Lê Đình Hòa',
    sourceClanName: 'Dòng họ Lê Đình',
    label: 'Xem gia phả nhà chồng',
    status: 'ACTIVE',
    targetTreeId: 88,
    targetTreeName: 'Gia phả nhà chồng',
    targetFocusMemberId: 81,
    expiresAt: '2026-12-01T00:00:00Z',
    invitationCode: null,
  };
  const graph = {
    treeId: 88,
    version: 1,
    focusMemberId: 81,
    direction: 'FAMILY',
    depth: 20,
    nodes: [
      {
        id: 81,
        fullName: 'Người bên nhà chồng',
        gender: 'UNKNOWN',
        lifeStatus: 'UNKNOWN',
        birthYear: null,
        earliestBirth: null,
        latestBirth: null,
        earliestDeath: null,
        latestDeath: null,
        archived: false,
        mergedIntoId: null,
      },
    ],
    edges: [],
    limitReached: false,
    hasMore: false,
    completeness: 'SCOPE_COMPLETE',
  };
  await serve(page, rec, {
    'GET /family-trees/3/navigation-links': (route) =>
      route.fulfill({
        status: 200,
        json: { status: 200, data: active ? [link] : [] },
      }),
    'GET /tree-navigation-links/41/graph': answer(200, {
      linkId,
      label: link.label,
      sourceTreeId: 3,
      targetTreeId: 88,
      targetTreeName: link.targetTreeName,
      targetClanName: 'Dòng họ nhà chồng',
      graph,
    }),
    'POST /clans/3/tree-navigation-links/41/revoke': (route) => {
      active = false;
      return route.fulfill({ status: 204 });
    },
  });
  await signIn(page, rec);
  await go(page, '/tree?focus=9');
  const linkButton = page.getByRole('link', { name: 'Xem gia phả nhà chồng' });
  await expect(linkButton).toBeVisible();
  await linkButton.click();
  await expect(page).toHaveURL(/\/linked-trees\/41\?from=9$/);
  await expect(page.getByRole('heading', { name: 'Gia phả liên kết' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Người bên nhà chồng' })).toBeVisible();
  await expect(page.getByText('Chỉ xem').first()).toBeVisible();
  await page.waitForTimeout(700);
  await page.screenshot({ path: testInfo.outputPath('linked-tree-1280x720.png') });
  await page.getByRole('link', { name: 'Quay lại cây của mình' }).first().click();
  await expect(page).toHaveURL(/\/tree\?focus=9$/);
  await page.getByRole('button', { name: 'Thu hồi', exact: true }).click();
  // Taking a link away is asked once: the other clan has to accept a new code to get it back.
  await page
    .getByRole('dialog', { name: 'Thu hồi liên kết?' })
    .getByRole('button', { name: 'Thu hồi', exact: true })
    .click();
  await expect(linkButton).toHaveCount(0);
  await expectPlainWords(page, 'tree links');
});

test('the owner reads in plain words what accepting a link shares, and is asked before revoking', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  const code = `TNL-${'A1'.repeat(16)}`;
  let shared = true;
  let revokes = 0;
  const offered = {
    id: 52,
    sourceMemberId: 301,
    sourceMemberName: 'Trần Thị Hạnh',
    sourceClanName: 'Dòng họ Trần',
    label: 'Xem gia phả bên ngoại',
    status: 'PENDING',
    targetTreeId: null,
    targetTreeName: null,
    targetFocusMemberId: null,
    expiresAt: '2026-12-01T00:00:00Z',
    invitationCode: null,
  };
  const incoming = {
    ...offered,
    id: 53,
    sourceMemberName: 'Trần Văn Lộc',
    status: 'ACTIVE',
    targetTreeId: 3,
    targetTreeName: 'Cây của dòng họ',
    targetFocusMemberId: 9,
  };
  await serve(page, rec, {
    [`GET /tree-navigation-links/invitations/code/${code}`]: answer(200, offered),
    'GET /clans/3/tree-navigation-links/received': (route) =>
      route.fulfill({ status: 200, json: { status: 200, data: shared ? [incoming] : [] } }),
    'POST /clans/3/tree-navigation-links/53/revoke': (route) => {
      revokes += 1;
      shared = false;
      return route.fulfill({ status: 204 });
    },
  });
  await signIn(page, rec);
  await go(page, '/tree?focus=9');
  await expect(page.getByRole('heading', { name: 'Gia phả liên kết' })).toBeVisible();
  // The invite forms wait behind one button, next to a line on what a link does.
  await expect(page.getByLabel('Mã mời từ dòng họ khác')).toHaveCount(0);
  const open = page.getByRole('button', { name: 'Liên kết với gia phả khác' });
  await open.click();
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  await page.getByLabel('Mã mời từ dòng họ khác').fill(code);
  await page.getByRole('button', { name: 'Xem mã mời', exact: true }).click();
  await expect(page.locator('.api-tree-navigation-preview')).toContainText(
    'kể cả các hồ sơ chỉ thành viên dòng họ được xem',
  );
  await expectPlainWords(page, 'tree link preview');

  await page.getByRole('button', { name: 'Thu hồi quyền xem', exact: true }).click();
  const ask = page.getByRole('dialog', { name: 'Thu hồi quyền xem cây?' });
  await expect(ask).toContainText('Dòng họ Trần sẽ không xem được');
  await ask.getByRole('button', { name: 'Để sau', exact: true }).click();
  await expect(ask).toBeHidden();
  expect(revokes).toBe(0);
  await page.getByRole('button', { name: 'Thu hồi quyền xem', exact: true }).click();
  await ask.getByRole('button', { name: 'Thu hồi', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã thu hồi liên kết.' })).toBeVisible();
  expect(revokes).toBe(1);
});

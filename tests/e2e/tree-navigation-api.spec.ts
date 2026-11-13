import { expect, test } from '@playwright/test';
import { answer, go, recording, serve, signIn } from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'API contract replay only.');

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
  await expect(linkButton).toHaveCount(0);
});

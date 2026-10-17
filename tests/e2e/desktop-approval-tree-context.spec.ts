import { expect, test } from '@playwright/test';
import { administrationFixture } from '../../src/features/administration/data';
import { signInAccount } from './auth-helpers';

for (const width of [1440, 1920]) {
  test(`tree review opens the requested non-default member at ${width}px`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'chromium', 'Desktop-first approval navigation');
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const state = structuredClone(administrationFixture);
    const source = state.proposals.find((proposal) => proposal.id === 'YC-2026-003')!;
    // The default tree selection is Hùng; an explicit different record exposes
    // navigation that merely opens the tree without carrying the review context.
    state.proposals.push({
      ...source,
      id: 'YC-TEST-TREE-CONTEXT',
      memberId: 'an',
      target: 'Nguyễn Đình An',
    });
    await page.addInitScript((fixture) => {
      localStorage.setItem('vietlineage.demo.v1.administration', JSON.stringify(fixture));
    }, state);
    await signInAccount(page);
    await page.getByRole('link', { name: 'Xem đề xuất', exact: true }).click();
    const proposal = page.locator('#proposal-YC-TEST-TREE-CONTEXT');
    await proposal.getByRole('link', { name: 'Xem cây gia phả →', exact: true }).click();
    await expect(page).toHaveURL(/\/tree\?focus=an$/);
    await expect(page.getByRole('combobox', { name: 'Tìm thành viên trên cây' })).toHaveValue('an');
    await expect(page.locator('.genealogy-context-bar')).toContainText('Đang chọn: Nguyễn Đình An');
    await expect(page.locator('.genealogy-member-panel h2')).toHaveText('Nguyễn Đình An');
    await expect(page.locator('[data-tree-member="an"]')).toHaveAttribute('aria-pressed', 'true');
  });
}

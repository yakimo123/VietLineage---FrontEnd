import { expect, test, type Page } from '@playwright/test';
import { signInAccount } from './auth-helpers';
import { administrationFixture } from '../../src/features/administration/data';

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Desktop-first review draft protection');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // A second independently submitted fixture lets the test review another
  // request without bypassing the application's no-self-review policy.
  const fixture = structuredClone(administrationFixture);
  fixture.proposals.push({
    ...fixture.proposals.find((proposal) => proposal.id === 'YC-2026-003')!,
    id: 'YC-2026-004',
  });
  await page.addInitScript((state) => {
    localStorage.setItem('vietlineage.demo.v1.administration', JSON.stringify(state));
  }, fixture);
  await signInAccount(page);
  // Keep this transition inside the SPA: Back must exercise the router blocker,
  // not a cross-document navigation whose browser warning Playwright dismisses.
  await page.getByRole('link', { name: 'Xem đề xuất', exact: true }).click();
  await expect(page).toHaveURL(/\/administration\/approvals$/);
});

async function editReason(page: Page) {
  const opener = page
    .locator('#proposal-YC-2026-003')
    .getByRole('button', { name: 'Từ chối', exact: true });
  await opener.click();
  const review = page.getByRole('dialog', { name: 'Từ chối yêu cầu', exact: true });
  await review.getByRole('textbox').fill('Cần bổ sung nguồn phả ký rõ ràng hơn.');
  return { opener, review };
}

test('cancel protects the unfinished reason; nested Escape stays, then explicit discard restores opener', async ({
  page,
}) => {
  const { opener, review } = await editReason(page);
  const cancel = review.getByRole('button', { name: 'Hủy bỏ', exact: true });
  await cancel.click();
  const confirmation = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' });
  await expect(confirmation).toBeVisible();
  await expect(confirmation.getByRole('button', { name: 'Tiếp tục chỉnh sửa' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(
    confirmation.getByRole('button', { name: 'Bỏ thay đổi', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(confirmation).not.toBeVisible();
  await expect(review).toBeVisible();
  await expect(cancel).toBeFocused();
  await expect(review.getByRole('textbox')).toHaveValue('Cần bổ sung nguồn phả ký rõ ràng hơn.');
  await cancel.click();
  await confirmation.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(review).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('Escape protects the unfinished reason rather than silently discarding it', async ({
  page,
}) => {
  const { review } = await editReason(page);
  await review.getByRole('textbox').focus();
  await page.keyboard.press('Escape');
  const confirmation = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(review.getByRole('textbox')).toHaveValue('Cần bổ sung nguồn phả ký rõ ràng hơn.');
});

test('an untouched decision closes directly; a confirmation-only draft is protected until reset', async ({
  page,
}) => {
  const opener = page
    .locator('#proposal-YC-2026-003')
    .getByRole('button', { name: 'Phê duyệt', exact: true });
  await opener.click();
  const review = page.getByRole('dialog', { name: 'Xác nhận phê duyệt thay đổi', exact: true });
  await review.getByRole('button', { name: 'Hủy bỏ', exact: true }).click();
  await expect(review).toHaveCount(0);
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
  await opener.click();
  await review.getByRole('checkbox').check();
  await review.getByRole('button', { name: 'Hủy bỏ', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(review.getByRole('checkbox')).toBeChecked();
  await review.getByRole('checkbox').uncheck();
  await review.getByRole('button', { name: 'Hủy bỏ', exact: true }).click();
  await expect(review).toHaveCount(0);
  await expect(confirmation).not.toBeVisible();
});

test('Back and reload protect the review draft, and confirmed Back leaves without a second prompt', async ({
  page,
}) => {
  const { review } = await editReason(page);
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(false);
  await page.evaluate(() => window.history.back());
  const confirmation = page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?' });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(review.getByRole('textbox')).toHaveValue('Cần bổ sung nguồn phả ký rõ ràng hơn.');
  await page.evaluate(() => window.history.back());
  await confirmation.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
});

test('review backdrop and close button ask before dropping a reason', async ({ page }) => {
  const { review } = await editReason(page);
  await page.mouse.click(5, 5);
  const confirmation = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(review.getByRole('textbox')).toHaveValue('Cần bổ sung nguồn phả ký rõ ràng hơn.');
  await review.getByRole('button', { name: 'Đóng hộp thoại' }).click();
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(review).toHaveCount(0);
});

test('paused review freezes one decision snapshot, ignores repeated submits and exits cleanly after success', async ({
  page,
  context,
}) => {
  const { review } = await editReason(page);
  await review.getByRole('checkbox').check();
  try {
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await review.locator('form').evaluate((form: HTMLFormElement) => {
      form.requestSubmit();
      form.requestSubmit();
    });
    await expect(review.getByRole('textbox')).toBeDisabled();
    await expect(review.getByRole('checkbox')).toBeDisabled();
    await expect(review.getByRole('button', { name: 'Hủy bỏ', exact: true })).toBeDisabled();
    await expect(review.getByRole('button', { name: 'Đóng hộp thoại' })).toBeDisabled();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(review).toBeVisible();
    await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
    await page.evaluate(() => window.history.back());
    const warning = page.getByRole('dialog', { name: 'Đang lưu thay đổi' });
    await expect(warning).toBeVisible();
    await expect(warning.getByRole('button', { name: 'Bỏ thay đổi', exact: true })).toHaveCount(0);
    await warning.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  } finally {
    await context.setOffline(false);
  }
  await expect(review).toHaveCount(0);
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('vietlineage.demo.v1.administration')!),
  );
  expect(
    stored.proposals.find((proposal: { id: string }) => proposal.id === 'YC-2026-003'),
  ).toMatchObject({
    status: 'rejected',
    reason: 'Cần bổ sung nguồn phả ký rõ ràng hơn.',
  });
  expect(
    stored.activity.filter(
      (activity: { proposalId?: string; category: string }) =>
        activity.proposalId === 'YC-2026-003' && activity.category === 'approval',
    ),
  ).toHaveLength(1);
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(true);
  // A completed review must not accidentally mark the next request's note clean.
  await page
    .locator('.admin-proposal')
    .getByRole('button', { name: 'Phê duyệt', exact: true })
    .and(page.locator(':enabled'))
    .first()
    .click();
  const nextReview = page.getByRole('dialog', { name: 'Xác nhận phê duyệt thay đổi' });
  await nextReview.getByRole('textbox').fill('Bản đối chiếu tiếp theo chưa lưu.');
  await nextReview.getByRole('button', { name: 'Hủy bỏ', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' })).toBeVisible();
});

test('failed persistence preserves the reason for explicit retry and successful review releases its guard', async ({
  page,
}) => {
  const { review } = await editReason(page);
  await review.getByRole('checkbox').check();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    (window as Window & { restoreReviewStorage?: () => void }).restoreReviewStorage = () => {
      Storage.prototype.setItem = original;
    };
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('.administration'))
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await review.getByRole('button', { name: 'Xác nhận từ chối', exact: true }).click();
  await expect(review.getByRole('alert')).toContainText('Không lưu được vào trình duyệt');
  await page.keyboard.press('Escape');
  const confirmation = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(review.getByRole('textbox')).toHaveValue('Cần bổ sung nguồn phả ký rõ ràng hơn.');
  await page.evaluate(() =>
    (window as Window & { restoreReviewStorage?: () => void }).restoreReviewStorage?.(),
  );
  await review.getByRole('button', { name: 'Xác nhận từ chối', exact: true }).click();
  await expect(review).toHaveCount(0);
  await page.getByRole('link', { name: 'Bảng điều khiển', exact: true }).first().click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
});

test('a refreshed external decision preserves the note and prevents reviewing a changed request', async ({
  page,
  context,
}) => {
  await page.clock.install();
  const { review } = await editReason(page);
  const changed = structuredClone(administrationFixture);
  changed.proposals.find((proposal) => proposal.id === 'YC-2026-003')!.status = 'approved';
  await page.evaluate((state) => {
    localStorage.setItem('vietlineage.demo.v1.administration', JSON.stringify(state));
  }, changed);
  try {
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await page.clock.fastForward(61_000);
  } finally {
    await context.setOffline(false);
  }
  await expect(review.getByRole('alert')).toContainText('Yêu cầu đã thay đổi');
  await expect(review.getByRole('textbox')).toHaveValue('Cần bổ sung nguồn phả ký rõ ràng hơn.');
  await review.getByRole('checkbox').check();
  await expect(
    review.getByRole('button', { name: 'Xác nhận từ chối', exact: true }),
  ).toBeDisabled();
  await review.getByRole('button', { name: 'Hủy bỏ', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' })).toBeVisible();
});

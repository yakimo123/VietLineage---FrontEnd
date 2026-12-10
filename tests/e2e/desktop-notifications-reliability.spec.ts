import { expect, test, type Page } from '@playwright/test';
import { signInAccount, submitLoginForm } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Desktop-first notification reliability');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAccount(page);
  await page.getByRole('link', { name: 'Thông báo', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Cài đặt thông báo', exact: true })).toBeVisible();
});

function eventSwitch(page: Page) {
  return page.getByRole('switch', { name: /Nhắc lịch sự kiện/ });
}

async function failStorage(page: Page, suffix: string) {
  await page.evaluate((keySuffix) => {
    const original = Storage.prototype.setItem;
    let fail = true;
    Object.assign(window, { restoreNotificationStorage: () => (fail = false) });
    Storage.prototype.setItem = function (key, value) {
      if (fail && key.endsWith(keySuffix))
        throw new DOMException('Storage full', 'QuotaExceededError');
      original.call(this, key, value);
    };
  }, suffix);
}

async function restoreStorage(page: Page) {
  await page.evaluate(() =>
    (window as Window & { restoreNotificationStorage?: () => void }).restoreNotificationStorage?.(),
  );
}

async function accountStorageKey(page: Page, suffix: string) {
  return page.evaluate((keySuffix) => {
    const session = JSON.parse(sessionStorage.getItem('vietlineage.local.session.v1') ?? '{}') as {
      accountId: string;
    };
    return `vietlineage.demo.v1.account:${session.accountId}:${keySuffix}`;
  }, suffix);
}

test('notification preferences confirm leaving and cancellation retains input', async ({
  page,
}) => {
  await eventSwitch(page).uncheck();
  const privacy = page.getByRole('link', { name: 'Quản lý quyền riêng tư', exact: true });
  await privacy.click();
  const dialog = page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?', exact: true });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/notifications$/);
  await dialog.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(eventSwitch(page)).not.toBeChecked();
  await expect(privacy).toBeFocused();
  await privacy.click();
  await dialog.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/privacy$/);
  await expect(page.getByRole('heading', { name: 'Cài đặt riêng tư', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Thông báo', exact: true }).click();
  await expect(eventSwitch(page)).toBeChecked();
});

test('opening a notification never waits for a paused read-state write', async ({
  page,
  context,
}) => {
  await page.goto('/events/gio-to-2026');
  await expect(
    page.getByRole('heading', { name: 'Lễ giỗ Tổ Nguyễn Đình', exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Thông báo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Xem sự kiện', exact: true })).toBeVisible();
  const readKey = await accountStorageKey(page, 'notifications.read');
  try {
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await page.getByRole('button', { name: 'Xem sự kiện', exact: true }).click();
    await expect(page).toHaveURL(/\/events\/gio-to-2026$/, { timeout: 3000 });
    await expect(page.locator('.notification-read-feedback')).toContainText(
      'chưa được lưu; đang chờ kết nối',
    );
    expect(await page.evaluate((key) => localStorage.getItem(key), readKey)).toBeNull();
  } finally {
    await context.setOffline(false);
  }
  await expect(page.locator('.notification-read-feedback')).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key) ?? '{}')['ceremony-reminder'],
        readKey,
      ),
    )
    .toBe(true);
});

test('failed preference save keeps draft, retries honestly and releases hard-reload protection only on success', async ({
  page,
}) => {
  await eventSwitch(page).uncheck();
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(false);
  await failStorage(page, ':preferences');
  await page.getByRole('button', { name: 'Lưu cài đặt', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Không lưu được cài đặt thông báo');
  await expect(eventSwitch(page)).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Lưu cài đặt', exact: true })).toBeEnabled();
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(false);
  await restoreStorage(page);
  await page.getByRole('button', { name: 'Lưu cài đặt', exact: true }).click();
  await expect(page.getByText('Đã lưu lựa chọn trên trình duyệt.', { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(true);
  await page.getByRole('link', { name: 'Quản lý quyền riêng tư', exact: true }).click();
  await expect(
    page.getByRole('checkbox', { name: 'Nhắc lịch sự kiện', exact: true }),
  ).not.toBeChecked();
  await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('pending preference save freezes controls and prevents discarding the submitted snapshot', async ({
  page,
  context,
}) => {
  await eventSwitch(page).uncheck();
  try {
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await page.getByRole('button', { name: 'Lưu cài đặt', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Đang lưu…', exact: true })).toBeDisabled();
    for (const toggle of await page.getByRole('switch').all()) await expect(toggle).toBeDisabled();
    await page.getByRole('link', { name: 'Quản lý quyền riêng tư', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Đang lưu thay đổi', exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Bỏ thay đổi', exact: true })).toHaveCount(0);
  } finally {
    await context.setOffline(false);
  }
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(eventSwitch(page)).not.toBeChecked();
  await page.getByRole('link', { name: 'Quản lý quyền riêng tư', exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/privacy$/);
});

test('notification opening confirms dirty preferences before marking read or navigating', async ({
  page,
}) => {
  const readKey = await accountStorageKey(page, 'notifications.read');
  await eventSwitch(page).uncheck();
  await page.getByRole('button', { name: 'Xem sự kiện', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?', exact: true });
  await expect(dialog).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), readKey)).toBeNull();
  await dialog.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(eventSwitch(page)).not.toBeChecked();
  await page.getByRole('button', { name: 'Xem sự kiện', exact: true }).click();
  await dialog.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/gio-to-2026$/);
  await expect
    .poll(() =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key) ?? '{}')['ceremony-reminder'],
        readKey,
      ),
    )
    .toBe(true);
  await page.getByRole('link', { name: 'Thông báo', exact: true }).click();
  await expect(eventSwitch(page)).toBeChecked();
});

test('read-state failure does not block content and can be retried from destination without false success', async ({
  page,
}) => {
  const readKey = await accountStorageKey(page, 'notifications.read');
  await failStorage(page, ':notifications.read');
  await page.getByRole('button', { name: 'Xem sự kiện', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/gio-to-2026$/);
  const feedback = page.locator('.notification-read-feedback');
  await expect(feedback).toHaveAttribute('role', 'alert');
  await expect(feedback).toContainText('chưa lưu được trạng thái đã đọc');
  expect(await page.evaluate((key) => localStorage.getItem(key), readKey)).toBeNull();
  await restoreStorage(page);
  await feedback.getByRole('button', { name: 'Thử lưu trạng thái đã đọc', exact: true }).click();
  await expect(feedback).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key) ?? '{}')['ceremony-reminder'],
        readKey,
      ),
    )
    .toBe(true);
  await page.getByRole('link', { name: 'Thông báo', exact: true }).click();
  await expect(
    page
      .locator('.notification-item')
      .filter({ hasText: 'Sắp diễn ra Lễ giỗ Tổ Nguyễn Đình' })
      .getByText('Chưa đọc', { exact: true }),
  ).toHaveCount(0);
  await expect(
    page
      .locator('.notification-item')
      .filter({ hasText: 'Sắp diễn ra Lễ giỗ Tổ Nguyễn Đình' })
      .getByText('Cần xử lý', { exact: true }),
  ).toBeVisible();
});

test('expired account drops queued preference writes and does not expose its draft to another account', async ({
  page,
  context,
}) => {
  const preferencesKey = await accountStorageKey(page, 'preferences');
  await eventSwitch(page).uncheck();
  try {
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await page.getByRole('button', { name: 'Lưu cài đặt', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Đang lưu…', exact: true })).toBeDisabled();
    await page.evaluate(() => {
      sessionStorage.removeItem('vietlineage.local.session.v1');
      window.dispatchEvent(new Event('vietlineage:local-auth-changed'));
    });
    await expect(page).toHaveURL(/\/login\?returnTo=/);
    await expect(page.getByRole('dialog')).not.toBeVisible();
  } finally {
    await context.setOffline(false);
  }
  await signInAccount(page, 'member@example.test');
  await page.goto('/notifications');
  await expect(eventSwitch(page)).toBeChecked();
  await expect(page.locator('.notification-read-feedback')).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), preferencesKey)).toBeNull();
});

test('same-tick preference clicks submit only one frozen snapshot', async ({ page, context }) => {
  await eventSwitch(page).uncheck();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Object.assign(window, { notificationPreferenceWrites: 0 });
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith(':preferences')) {
        const state = window as Window & { notificationPreferenceWrites?: number };
        state.notificationPreferenceWrites = (state.notificationPreferenceWrites ?? 0) + 1;
      }
      original.call(this, key, value);
    };
  });
  try {
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await page.getByRole('button', { name: 'Lưu cài đặt', exact: true }).evaluate((element) => {
      (element as HTMLButtonElement).click();
      (element as HTMLButtonElement).click();
    });
    await expect(page.getByRole('button', { name: 'Đang lưu…', exact: true })).toBeDisabled();
  } finally {
    await context.setOffline(false);
  }
  await expect(page.getByText('Đã lưu lựa chọn trên trình duyệt.', { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        (window as Window & { notificationPreferenceWrites?: number }).notificationPreferenceWrites,
    ),
  ).toBe(1);
  await expect(eventSwitch(page)).not.toBeChecked();
});

test('expired account never resumes another identity read-state write or feedback', async ({
  page,
  context,
}) => {
  const readKey = await accountStorageKey(page, 'notifications.read');
  await page.getByRole('link', { name: 'Sự kiện dòng họ', exact: true }).click();
  await page.locator('a[href="/events/gio-to-2026"]').first().click();
  await expect(
    page.getByRole('heading', { name: 'Lễ giỗ Tổ Nguyễn Đình', exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Thông báo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Xem sự kiện', exact: true })).toBeVisible();
  try {
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await page.getByRole('button', { name: 'Xem sự kiện', exact: true }).click();
    await expect(page).toHaveURL(/\/events\/gio-to-2026$/);
    await expect(page.locator('.notification-read-feedback')).toContainText(
      'chưa được lưu; đang chờ kết nối',
    );
    await page.evaluate(() => {
      sessionStorage.removeItem('vietlineage.local.session.v1');
      window.dispatchEvent(new Event('vietlineage:local-auth-changed'));
    });
    await expect(page).toHaveURL(/\/login\?returnTo=/);
  } finally {
    await context.setOffline(false);
  }
  await submitLoginForm(page, 'member@example.test');
  await expect(page).toHaveURL(/\/events\/gio-to-2026$/);
  await expect(
    page.getByRole('heading', { name: 'Lễ giỗ Tổ Nguyễn Đình', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.notification-read-feedback')).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), readKey)).toBeNull();
  await page.goto('/notifications');
  await expect(
    page
      .locator('.notification-item')
      .filter({ hasText: 'Sắp diễn ra Lễ giỗ Tổ Nguyễn Đình' })
      .getByText('Chưa đọc', { exact: true }),
  ).toBeVisible();
});

test('opening another notification successfully does not hide a previous read-state failure', async ({
  page,
}) => {
  const readKey = await accountStorageKey(page, 'notifications.read');
  await failStorage(page, ':notifications.read');
  await page.getByRole('button', { name: 'Xem sự kiện', exact: true }).click();
  const feedback = page.locator('.notification-read-feedback');
  await expect(feedback).toHaveAttribute('role', 'alert');
  await restoreStorage(page);
  await page.getByRole('link', { name: 'Thông báo', exact: true }).click();
  await page.getByRole('button', { name: 'Xem đề xuất', exact: true }).click();
  await expect(page).toHaveURL(/\/administration\/approvals/);
  await expect
    .poll(() =>
      page.evaluate(
        (key) =>
          Object.values(JSON.parse(localStorage.getItem(key) ?? '{}')).filter(Boolean).length,
        readKey,
      ),
    )
    .toBe(1);
  await expect(feedback).toHaveAttribute('role', 'alert');
  await feedback.getByRole('button', { name: 'Thử lưu trạng thái đã đọc', exact: true }).click();
  await expect(feedback).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key) ?? '{}')['ceremony-reminder'],
        readKey,
      ),
    )
    .toBe(true);
});

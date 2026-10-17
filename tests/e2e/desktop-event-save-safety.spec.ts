import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });
test.skip(({ isMobile }) => isMobile, 'Desktop event transaction and unsaved-change safety.');

test('a paused event creation enqueues one save even when submit is dispatched again', async ({
  page,
  context,
}) => {
  await signInAccount(page);
  await page.goto('/events/new');
  const title = 'Sự kiện không được tạo trùng';
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill(title);
  await page.getByLabel('Tên địa điểm *', { exact: true }).fill('Nhà thờ họ mẫu');
  try {
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await page.getByRole('button', { name: 'Tạo sự kiện', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Đang lưu…', exact: true })).toBeDisabled();
    await page.evaluate(() => {
      const form = document.querySelector<HTMLFormElement>('.event-form-page form')!;
      form.requestSubmit();
      form.requestSubmit();
    });
  } finally {
    await context.setOffline(false);
  }
  await expect(page).toHaveURL(/\/events\/event-[^/]+$/);
  await expect
    .poll(() =>
      page.evaluate((name) => {
        const state = JSON.parse(
          localStorage.getItem('vietlineage.demo.v1.events.state') ?? 'null',
        );
        return state.records.filter((event: { title: string }) => event.title === name).length;
      }, title),
    )
    .toBe(1);
});

test('a paused event save freezes its complete snapshot and rejects repeated form submits', async ({
  page,
  context,
}) => {
  await signInAccount(page);
  await page.goto('/events/new');
  const title = 'Gặp mặt gia đình chỉ lưu một lần';
  const form = page.locator('.event-form-page form');
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill(title);
  await page.getByLabel('Tên địa điểm *', { exact: true }).fill('Nhà thờ họ mẫu');
  await page.getByRole('button', { name: 'Thêm hoạt động', exact: true }).click();
  await page.getByPlaceholder('Tên hoạt động', { exact: true }).fill('Đón tiếp gia đình');
  await page
    .getByLabel('Chọn tư liệu sự kiện từ thiết bị', { exact: true })
    .setInputFiles('public/assets/stitch-logo.png');
  const remove = page.getByRole('button', { name: 'Bỏ tệp stitch-logo.png', exact: true });
  await expect(remove).toBeVisible();
  try {
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await page.getByRole('button', { name: 'Tạo sự kiện', exact: true }).click();
    await expect(page.getByLabel('Tên sự kiện *', { exact: true })).toBeDisabled();
    await expect(form).toHaveAttribute('aria-busy', 'true');
    for (const field of await form.locator('input, select, textarea, button').all()) {
      await expect(field).toBeDisabled();
    }
    await expect(remove).toBeDisabled();
    await page.getByRole('link', { name: 'Hủy', exact: true }).click();
    const pendingNotice = page.getByRole('dialog', { name: 'Đang lưu thay đổi', exact: true });
    await expect(pendingNotice).toBeVisible();
    await expect(
      pendingNotice.getByRole('button', { name: 'Bỏ thay đổi', exact: true }),
    ).toHaveCount(0);
    await pendingNotice.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
    await expect(page).toHaveURL(/\/events\/new$/);
    await page.evaluate(() => {
      const form = document.querySelector<HTMLFormElement>('.event-form-page form')!;
      form.requestSubmit();
      form.requestSubmit();
    });
    await expect(page.getByLabel('Tên sự kiện *', { exact: true })).toHaveValue(title);
    await expect(page.getByPlaceholder('Tên hoạt động', { exact: true })).toHaveValue(
      'Đón tiếp gia đình',
    );
  } finally {
    await context.setOffline(false);
  }
  await expect(page).toHaveURL(/\/events\/event-[^/]+$/);
  await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
  const saved = await page.evaluate((name) => {
    const state = JSON.parse(localStorage.getItem('vietlineage.demo.v1.events.state') ?? 'null');
    return state.records.filter((event: { title: string }) => event.title === name);
  }, title);
  expect(saved).toHaveLength(1);
  expect(saved[0].agenda).toEqual([{ time: '08:00', title: 'Đón tiếp gia đình', description: '' }]);
  expect(saved[0].materials).toHaveLength(1);
  await page.reload();
  const materials = page.locator('.event-materials-section');
  await expect(materials.getByRole('link', { name: 'Tải xuống', exact: true })).toBeVisible();
});

test('saving an existing draft resets its complete snapshot and later edits rearm protection', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/events/gio-to-2026/edit');
  const title = page.getByLabel('Tên sự kiện *', { exact: true });
  await title.fill('Lễ giỗ Tổ bản nháp đã sửa');
  await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
  await expect(page.locator('.event-feedback[role="status"]')).toHaveText(
    'Đã lưu bản nháp trên trình duyệt. Chưa công bố hoặc gửi lời mời.',
  );
  const cancel = page.getByRole('link', { name: 'Hủy', exact: true });
  await cancel.click();
  await expect(page).toHaveURL(/\/events\/gio-to-2026$/);
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.goto('/events/gio-to-2026/edit');
  await expect(title).toHaveValue('Lễ giỗ Tổ bản nháp đã sửa');
  await title.fill('Lễ giỗ Tổ bản sửa chưa lưu tiếp theo');
  await cancel.click();
  const confirmation = page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?', exact: true });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/gio-to-2026$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lễ giỗ Tổ bản nháp đã sửa');
});

test('failed event save retains its data and temporary attachment for a clean retry', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/events/new');
  const title = 'Gặp mặt được giữ lại để thử lưu';
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill(title);
  await page.getByLabel('Tên địa điểm *', { exact: true }).fill('Nhà thờ họ mẫu');
  await page
    .getByLabel('Chọn tư liệu sự kiện từ thiết bị', { exact: true })
    .setInputFiles('public/assets/stitch-logo.png');
  await expect(
    page.getByRole('button', { name: 'Bỏ tệp stitch-logo.png', exact: true }),
  ).toBeVisible();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'vietlineage.demo.v1.events.state') {
        Storage.prototype.setItem = original;
        throw new DOMException('Storage full', 'QuotaExceededError');
      }
      original.call(this, key, value);
    };
  });
  await page.getByRole('button', { name: 'Tạo sự kiện', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Không lưu được dữ liệu sự kiện');
  await expect(page.getByLabel('Tên sự kiện *', { exact: true })).toBeEnabled();
  await expect(page.getByLabel('Tên sự kiện *', { exact: true })).toHaveValue(title);
  await expect(
    page.getByRole('button', { name: 'Bỏ tệp stitch-logo.png', exact: true }),
  ).toBeEnabled();
  await page.getByRole('link', { name: 'Hủy', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?', exact: true });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
  await page.getByRole('button', { name: 'Tạo sự kiện', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/event-[^/]+$/);
  await expect(confirmation).not.toBeVisible();
  await page.reload();
  await expect(
    page.locator('.event-materials-section').getByRole('link', { name: 'Tải xuống', exact: true }),
  ).toBeVisible();
});

test('event agenda and material edits are guarded and restoring the original snapshot is clean', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/events/gio-to-2026/edit');
  const heading = page.getByRole('heading', { name: 'Chỉnh sửa sự kiện', exact: true });
  await expect(heading).toBeVisible();
  const activity = page.getByPlaceholder('Tên hoạt động', { exact: true }).first();
  const original = await activity.inputValue();
  await activity.fill('Chương trình chưa lưu');
  const cancel = page.getByRole('link', { name: 'Hủy', exact: true });
  await cancel.click();
  const confirmation = page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?', exact: true });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
  await expect(activity).toHaveValue('Chương trình chưa lưu');
  await activity.fill(original);
  await cancel.click();
  await expect(page).toHaveURL(/\/events\/gio-to-2026$/);
  await expect(confirmation).not.toBeVisible();

  await page.goto('/events/gio-to-2026/edit');
  await page
    .getByLabel('Chọn tư liệu sự kiện từ thiết bị', { exact: true })
    .setInputFiles('public/assets/stitch-logo.png');
  await expect(
    page.getByRole('button', { name: 'Bỏ tệp stitch-logo.png', exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Hủy', exact: true }).click();
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/gio-to-2026$/);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number>((resolve, reject) => {
            const request = indexedDB.open('vietlineage-local-files', 1);
            request.onsuccess = () => {
              const database = request.result;
              const count = database
                .transaction('files')
                .objectStore('files')
                .index('scope')
                .count('event-materials');
              count.onsuccess = () => {
                database.close();
                resolve(count.result);
              };
              count.onerror = () => {
                database.close();
                reject(count.error);
              };
            };
            request.onerror = () => reject(request.error);
          }),
      ),
    )
    .toBe(0);
});

test('participant edits are guarded, saved navigation is clean and later edits rearm the guard', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/events/gio-to-2026/participants');
  await page.getByLabel('Thành viên cần mời', { exact: true }).selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Thêm người được mời', exact: true }).click();
  const back = page.getByRole('link', { name: 'Về chi tiết sự kiện', exact: true });
  await back.click();
  const confirmation = page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?', exact: true });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
  await page.getByRole('button', { name: 'Lưu danh sách', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Đã lưu danh sách tham dự.');
  await back.click();
  await expect(page).toHaveURL(/\/events\/gio-to-2026$/);
  await expect(confirmation).not.toBeVisible();
  await page.goto('/events/gio-to-2026/participants');
  const response = page.getByRole('combobox', { name: /^Phản hồi của / }).first();
  await response.selectOption('attending');
  await page.getByRole('button', { name: 'Lưu danh sách', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Đã lưu danh sách tham dự.');
  await response.selectOption('declining');
  await page.getByRole('link', { name: 'Về chi tiết sự kiện', exact: true }).click();
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/gio-to-2026$/);
  await page.goto('/events/gio-to-2026/participants');
  await expect(page.getByRole('combobox', { name: /^Phản hồi của / }).first()).toHaveValue(
    'attending',
  );
});

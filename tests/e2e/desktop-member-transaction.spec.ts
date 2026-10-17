import { expect, test, type Locator, type Page } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 }, timezoneId: 'Asia/Bangkok' });
test.skip(({ isMobile }) => isMobile, 'Desktop transaction regression.');

async function submitThreeTimes(form: Locator) {
  // Native form events in one browser task reproduce rapid Enter/duplicate submit before React paints.
  await form.evaluate((element) => {
    const form = element as HTMLFormElement;
    form.requestSubmit();
    form.requestSubmit();
    form.requestSubmit();
  });
}

async function failNextWrite(page: Page, suffix: string) {
  await page.evaluate((keySuffix) => {
    const write = Storage.prototype.setItem;
    let failed = false;
    Storage.prototype.setItem = function (key, value) {
      if (!failed && key === `vietlineage.demo.v1.${keySuffix}`) {
        failed = true;
        throw new DOMException('Test one failed write', 'QuotaExceededError');
      }
      write.call(this, key, value);
    };
  }, suffix);
}

test('three same-task create submissions persist exactly one member after reconnect', async ({
  page,
  context,
}) => {
  await signInAccount(page);
  await page.goto('/members/new');
  const form = page.locator('.member-create-form');
  await form.getByRole('textbox', { name: 'Họ và tên *', exact: true }).fill('Nguyễn Đình Một Lần');
  await form.locator('input[name="birthDate"]').fill('2000-01-01');
  await form.getByRole('switch').uncheck();
  await form.locator('textarea[name="biography"]').fill('Câu chuyện được lưu đúng bản nhập.');
  try {
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await submitThreeTimes(form);
    await expect(form).toHaveAttribute('aria-busy', 'true');
    await expect(form.getByRole('textbox', { name: 'Họ và tên *', exact: true })).toBeDisabled();
  } finally {
    await context.setOffline(false);
  }
  await expect(page).toHaveURL(/\/members\/demo-.+\?created=1$/);
  const additions = await page.evaluate(
    () => JSON.parse(localStorage.getItem('vietlineage.demo.v1.members') ?? '[]') as unknown[],
  );
  expect(additions).toHaveLength(1);
  expect(additions[0]).toMatchObject({
    fullName: 'Nguyễn Đình Một Lần',
    familyVisibility: 'private',
    biography: 'Câu chuyện được lưu đúng bản nhập.',
  });
});

for (const personal of [false, true]) {
  test(`three same-task ${personal ? 'personal' : 'edit'} submissions leave one successful proposal without a duplicate error`, async ({
    page,
    context,
  }) => {
    await signInAccount(page, 'member@example.test');
    await page.goto(personal ? '/members/hung' : '/members/hung/edit');
    const form = page.locator(personal ? '.member-personal-form' : '.member-create-form');
    const name = form.getByRole('textbox', { name: 'Họ và tên *', exact: true });
    const reason = form.getByRole('textbox', {
      name: personal ? 'Lý do cập nhật *' : 'Lý do chỉnh sửa *',
      exact: true,
    });
    await name.fill('Nguyễn Đình Hùng Một Lần');
    await reason.fill('Đối chiếu họ tên với bản ghi gia đình chính xác.');
    try {
      await context.setOffline(true);
      await page.waitForFunction(() => !navigator.onLine);
      await submitThreeTimes(form);
      await expect(form).toHaveAttribute('aria-busy', 'true');
      await expect(name).toBeDisabled();
      await expect(reason).toBeDisabled();
    } finally {
      await context.setOffline(false);
    }
    await expect(form.getByRole('status')).toContainText('chưa thay đổi');
    await expect(name).toBeEnabled();
    await expect(reason).toBeEnabled();
    await expect(form.getByRole('alert')).toHaveCount(0);
    expect(
      await page.evaluate(() =>
        window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
      ),
    ).toBe(true);
    const state = await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('vietlineage.demo.v1.member-state') ?? '{}') as {
          proposals?: unknown[];
        },
    );
    expect(state.proposals).toHaveLength(1);
    expect(state.proposals?.[0]).toMatchObject({
      input: { fullName: 'Nguyễn Đình Hùng Một Lần' },
      reason: 'Đối chiếu họ tên với bản ghi gia đình chính xác.',
    });
  });
}

test('a create storage failure retains the full draft and releases the lock for retry', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/members/new');
  const form = page.locator('.member-create-form');
  const name = form.getByRole('textbox', { name: 'Họ và tên *', exact: true });
  await name.fill('Nguyễn Đình Thử Lại');
  await form.locator('input[name="birthDate"]').fill('2000-01-01');
  await form.getByRole('switch').uncheck();
  await failNextWrite(page, 'members');
  await submitThreeTimes(form);
  await expect(form.getByRole('alert')).toContainText('kiểm tra bộ nhớ');
  await expect(name).toBeEnabled();
  await expect(name).toHaveValue('Nguyễn Đình Thử Lại');
  await expect(form.getByRole('switch')).not.toBeChecked();
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(false);
  await form.getByRole('button', { name: 'Lưu thành viên', exact: true }).click();
  await expect(page).toHaveURL(/\/members\/demo-.+\?created=1$/);
  const records = await page.evaluate(
    () => JSON.parse(localStorage.getItem('vietlineage.demo.v1.members') ?? '[]') as unknown[],
  );
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({
    fullName: 'Nguyễn Đình Thử Lại',
    familyVisibility: 'private',
  });
});

for (const personal of [false, true]) {
  test(`${personal ? 'personal' : 'edit'} proposal storage failure keeps inputs and allows one retry`, async ({
    page,
  }) => {
    await signInAccount(page, 'member@example.test');
    await page.goto(personal ? '/members/hung' : '/members/hung/edit');
    const form = page.locator(personal ? '.member-personal-form' : '.member-create-form');
    const name = form.getByRole('textbox', { name: 'Họ và tên *', exact: true });
    const reason = form.getByRole('textbox', {
      name: personal ? 'Lý do cập nhật *' : 'Lý do chỉnh sửa *',
      exact: true,
    });
    await name.fill('Nguyễn Đình Hùng Thử Lại');
    await reason.fill('Kiểm tra lại bản ghi gốc trong gia đình.');
    if (!personal) {
      await form.getByRole('switch').uncheck();
      await form.getByLabel('Tài liệu minh chứng').setInputFiles({
        name: 'gia-pha.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4\n%%EOF'),
      });
    }
    await failNextWrite(page, 'member-state');
    await submitThreeTimes(form);
    await expect(form.getByRole('alert')).toContainText('kiểm tra bộ nhớ');
    await expect(name).toBeEnabled();
    await expect(reason).toBeEnabled();
    await expect(name).toHaveValue('Nguyễn Đình Hùng Thử Lại');
    await expect(reason).toHaveValue('Kiểm tra lại bản ghi gốc trong gia đình.');
    if (!personal) {
      await expect(form.getByRole('switch')).not.toBeChecked();
      await expect(
        form.getByText('Tên minh chứng đã lưu: gia-pha.pdf', { exact: true }),
      ).toBeVisible();
    }
    expect(
      await page.evaluate(() =>
        window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
      ),
    ).toBe(false);
    await form
      .getByRole('button', {
        name: personal ? 'Gửi đề xuất cập nhật' : 'Gửi đề xuất chỉnh sửa',
        exact: true,
      })
      .click();
    await expect(form.getByRole('status')).toContainText('chưa thay đổi');
    await expect(form.getByRole('alert')).toHaveCount(0);
    const state = await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('vietlineage.demo.v1.member-state') ?? '{}') as {
          proposals?: unknown[];
        },
    );
    expect(state.proposals).toHaveLength(1);
    expect(state.proposals?.[0]).toMatchObject({
      input: {
        fullName: 'Nguyễn Đình Hùng Thử Lại',
        ...(personal ? {} : { familyVisibility: 'private' }),
      },
      reason: personal
        ? 'Kiểm tra lại bản ghi gốc trong gia đình.'
        : 'Kiểm tra lại bản ghi gốc trong gia đình.\nMinh chứng đã chọn: gia-pha.pdf (chưa tải lên máy chủ).',
    });
  });
}

test('session expiry clears a paused member form and cannot resume its data under a new account', async ({
  page,
  context,
}) => {
  await signInAccount(page, 'member@example.test');
  await page.goto('/members/hung');
  const form = page.locator('.member-personal-form');
  await form
    .getByRole('textbox', { name: 'Họ và tên *', exact: true })
    .fill('Bản Nhập Riêng Tư Cũ');
  await form
    .getByRole('textbox', { name: 'Lý do cập nhật *', exact: true })
    .fill('Không chuyển dữ liệu này sang tài khoản khác.');
  try {
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await submitThreeTimes(form);
    await expect(form).toHaveAttribute('aria-busy', 'true');
    await page.evaluate(() => {
      sessionStorage.removeItem('vietlineage.local.session.v1');
      localStorage.removeItem('vietlineage.local.session.v1');
      window.dispatchEvent(new Event('vietlineage:local-auth-changed'));
    });
    await expect(page).toHaveURL(/\/login\?returnTo=/);
    await expect(form).toHaveCount(0);
    await expect(page.getByRole('dialog')).not.toBeVisible();
  } finally {
    await context.setOffline(false);
  }
  await signInAccount(page);
  const state = await page.evaluate(
    () =>
      JSON.parse(
        localStorage.getItem('vietlineage.demo.v1.member-state') ?? '{"proposals":[]}',
      ) as {
        proposals?: unknown[];
      },
  );
  expect(state.proposals).toHaveLength(0);
  await page.goto('/members/hung');
  await expect(page.getByText('Bản Nhập Riêng Tư Cũ', { exact: true })).toHaveCount(0);
});

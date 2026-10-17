import { expect, test, type Page } from '@playwright/test';
import { signInAccount } from './auth-helpers';

type CredentialGate = {
  entered: boolean;
  finished: boolean;
  release: () => void;
};

/** Hold only this page's asynchronous credential verifier, without replacing its result. */
async function holdCredentialCompletion(page: Page) {
  await page.addInitScript(() => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const state = { entered: false, finished: false, release };
    Object.defineProperty(window, '__authCompletionGate', { value: state });
    const derive = SubtleCrypto.prototype.deriveBits;
    SubtleCrypto.prototype.deriveBits = async function (...arguments_) {
      state.entered = true;
      await held;
      try {
        return await derive.apply(this, arguments_);
      } finally {
        state.finished = true;
      }
    };
  });
}

async function waitForHeldCredentials(page: Page) {
  await page.waitForFunction(
    () =>
      (window as unknown as { __authCompletionGate: CredentialGate }).__authCompletionGate.entered,
  );
}

async function releaseCredentials(page: Page) {
  await page.evaluate(() =>
    (window as unknown as { __authCompletionGate: CredentialGate }).__authCompletionGate.release(),
  );
  await page.waitForFunction(
    () =>
      (window as unknown as { __authCompletionGate: CredentialGate }).__authCompletionGate.finished,
  );
  // Let completed mutation callbacks and the resulting React effects settle before negative checks.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

test('rời form đăng nhập không cho completion cũ tự đăng nhập hoặc chiếm lại trang Home', async ({
  page,
}) => {
  await holdCredentialCompletion(page);
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill('member@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('VietLineage2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await waitForHeldCredentials(page);
  await page.getByRole('link', { name: 'Về trang chủ', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Mỗi gia đình là một câu chuyện/ })).toBeVisible();
  await releaseCredentials(page);
  await expect(page).toHaveURL(/\/$/);
  const active = await page.evaluate(() => ({
    local: localStorage.getItem('vietlineage.local.session.v1'),
    tab: sessionStorage.getItem('vietlineage.local.session.v1'),
  }));
  expect(active).toEqual({ local: null, tab: null });
});

test('đăng nhập cũ không ghi đè account vừa đăng nhập ở tab khác hoặc xóa phiên ghi nhớ', async ({
  page,
  context,
}) => {
  await holdCredentialCompletion(page);
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill('admin@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('VietLineage2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await waitForHeldCredentials(page);
  const other = await context.newPage();
  await signInAccount(other, 'member@example.test', true);
  await expect(other.getByRole('heading', { name: 'Chào bạn, Nguyễn Đình Hùng' })).toBeVisible();
  await releaseCredentials(page);
  await expect(other).toHaveURL(/\/dashboard$/);
  await expect(other.getByRole('heading', { name: 'Chào bạn, Nguyễn Đình Hùng' })).toBeVisible();
  const active = await page.evaluate(() => ({
    local: JSON.parse(localStorage.getItem('vietlineage.local.session.v1') ?? 'null'),
    tab: sessionStorage.getItem('vietlineage.local.session.v1'),
  }));
  expect(active.local?.accountId).toBe('local-member');
  expect(active.tab).toBeNull();
  await other.close();
});

test('rời form đăng ký không cho completion cũ tự tạo phiên hoặc chuyển khỏi form đăng nhập', async ({
  page,
}) => {
  await holdCredentialCompletion(page);
  await page.goto('/register');
  await page.getByLabel('Họ và tên', { exact: true }).fill('Tài khoản hoàn tất muộn');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill('late-completion@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('OnlyTestPass123');
  await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill('OnlyTestPass123');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  await waitForHeldCredentials(page);
  await page.getByRole('link', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Chào mừng trở về' })).toBeVisible();
  await releaseCredentials(page);
  await expect(page).toHaveURL(/\/login$/);
  const active = await page.evaluate(() => ({
    local: localStorage.getItem('vietlineage.local.session.v1'),
    tab: sessionStorage.getItem('vietlineage.local.session.v1'),
  }));
  expect(active).toEqual({ local: null, tab: null });
});

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { backendAccountRepository as repository } from './repository';
import type { BackendAccount } from './model';
import {
  ActionFeedback,
  BackendError,
  BackendPending,
  useBackendAction,
  useUnsavedDraft,
} from './ui';
const value = (form: HTMLFormElement, name: string) => String(new FormData(form).get(name) ?? '');
export function BackendAccountPanel({ identity }: { identity: string }) {
  const me = useQuery({
    queryKey: ['backend-account', identity],
    queryFn: ({ signal }) => repository.me(signal),
    retry: false,
  });
  return (
    <div className="bc-panel">
      {me.isPending && <BackendPending />}
      {me.isError && (
        <>
          <BackendError error={me.error} />
          <button
            type="button"
            className="button button-secondary"
            onClick={() => void me.refetch()}
          >
            Tải lại tài khoản
          </button>
        </>
      )}
      {me.isSuccess && me.data && (
        <AccountForms key={identity} account={me.data} refresh={() => void me.refetch()} />
      )}
    </div>
  );
}
function AccountForms({ account, refresh }: { account: BackendAccount; refresh: () => void }) {
  const profile = useBackendAction(),
    password = useBackendAction(),
    phone = useBackendAction();
  const [dirty, setDirty] = useState(false),
    [passwordDirty, setPasswordDirty] = useState(false),
    [sent, setSent] = useState(false);
  const session = useSession();
  useUnsavedDraft(dirty || passwordDirty);
  return (
    <>
      <section className="bc-card">
        <h3>Hồ sơ tài khoản</h3>
        <p className="bc-meta">
          {account.email} · #{account.id} · Email{' '}
          {account.emailVerified ? 'đã xác minh' : 'chưa xác minh'}
        </p>
        <form
          className="bc-form"
          onChange={() => setDirty(true)}
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            profile.mutate(async () => {
              await repository.profile(value(form, 'name'), value(form, 'avatar'));
              setDirty(false);
              await session.refreshSession();
              refresh();
            });
          }}
        >
          <label>
            Họ tên
            <input
              name="name"
              defaultValue={account.fullName}
              minLength={2}
              maxLength={100}
              required
              disabled={profile.isPending}
            />
          </label>
          <label>
            URL ảnh đại diện (để trống để xóa)
            <input
              type="url"
              name="avatar"
              defaultValue={account.avatarUrl ?? ''}
              maxLength={255}
              disabled={profile.isPending}
            />
          </label>
          <button
            className="button button-primary"
            type="submit"
            disabled={profile.isPending || !dirty}
          >
            Lưu hồ sơ tài khoản
          </button>
        </form>
        <ActionFeedback action={profile} success="Hồ sơ tài khoản đã được máy chủ lưu." />
      </section>
      <div className="bc-grid">
        <section className="bc-card">
          <h3>Đổi mật khẩu</h3>
          <p className="bc-help">
            Sau khi đổi mật khẩu thành công, phiên đăng nhập trên các thiết bị sẽ được đăng xuất để
            bảo vệ tài khoản.
          </p>
          <form
            className="bc-form"
            onChange={() => setPasswordDirty(true)}
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              password.mutate(async () => {
                if (value(form, 'new') !== value(form, 'confirm'))
                  throw new Error('Xác nhận mật khẩu chưa khớp.');
                await repository.password({
                  currentPassword: value(form, 'current'),
                  newPassword: value(form, 'new'),
                });
                form.reset();
                setPasswordDirty(false);
                await session.signOut();
              });
            }}
          >
            <label>
              Mật khẩu hiện tại
              <input
                name="current"
                type="password"
                autoComplete="current-password"
                required
                disabled={password.isPending}
              />
            </label>
            <label>
              Mật khẩu mới
              <input
                name="new"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={100}
                pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).{8,100}"
                disabled={password.isPending}
                required
              />
            </label>
            <label>
              Nhập lại mật khẩu mới
              <input
                name="confirm"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={100}
                disabled={password.isPending}
                required
              />
            </label>
            <button
              className="button button-primary"
              type="submit"
              disabled={password.isPending || dirty}
            >
              Đổi mật khẩu và đăng xuất
            </button>
          </form>
          {dirty && (
            <p className="bc-help">
              Lưu hồ sơ tài khoản đang sửa trước khi đổi mật khẩu và đăng xuất.
            </p>
          )}
          <ActionFeedback action={password} />
        </section>
        <section className="bc-card">
          <h3>Xác minh số điện thoại</h3>
          <p className="bc-help">
            Số hiện tại: {account.phone || 'chưa có'} ·{' '}
            {account.phoneVerified ? 'Đã xác minh' : 'Chưa xác minh'}. Mã xác minh được gửi trực
            tiếp qua tin nhắn SMS khi dịch vụ SMS được bật.
          </p>
          <form
            className="bc-form"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              setSent(false);
              phone.mutate(async () => {
                await repository.phoneOtp(value(form, 'phone'));
                setSent(true);
              });
            }}
          >
            <label>
              Số điện thoại
              <input
                type="tel"
                name="phone"
                autoComplete="tel"
                maxLength={40}
                required
                disabled={phone.isPending}
              />
            </label>
            <button className="button button-secondary" type="submit" disabled={phone.isPending}>
              Yêu cầu mã SMS
            </button>
          </form>
          {sent && (
            <p className="bc-success">
              Máy chủ đã chấp nhận yêu cầu SMS; kiểm tra điện thoại của bạn.
            </p>
          )}
          <form
            className="bc-form"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              phone.mutate(async () => {
                await repository.phoneVerify(value(form, 'code'));
                form.reset();
                setSent(false);
                refresh();
              });
            }}
          >
            <label>
              Mã xác minh
              <input
                name="code"
                autoComplete="one-time-code"
                minLength={4}
                maxLength={10}
                required
                disabled={phone.isPending}
              />
            </label>
            <button className="button button-primary" type="submit" disabled={phone.isPending}>
              Xác minh mã SMS
            </button>
          </form>
          <ActionFeedback action={phone} />
        </section>
      </div>
    </>
  );
}

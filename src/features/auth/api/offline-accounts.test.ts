import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createOfflineAccountRepository,
  OFFLINE_ACCOUNTS_KEY,
  OFFLINE_SESSION_KEY,
} from './offline-accounts';
import type { AuthUser, RegisterInput } from '../schemas';

function storage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
}

describe('offline account repository', () => {
  let local = storage();
  let session = storage();
  let timestamp = new Date('2026-10-11T10:00:00Z').getTime();
  let repository = createOfflineAccountRepository(
    () => ({ local, session }),
    () => timestamp,
  );
  const login = (identifier = 'admin@example.test', password = 'VietLineage2026!') =>
    repository.login({ identifier, password, remember: false });
  const signup: RegisterInput = {
    fullName: 'Thành Viên Thử',
    email: 'new@example.test',
    password: 'DifferentPass123!',
    confirmPassword: 'DifferentPass123!',
    terms: true,
  };

  beforeEach(() => {
    local = storage();
    session = storage();
    timestamp = new Date('2026-10-11T10:00:00Z').getTime();
    repository = createOfflineAccountRepository(
      () => ({ local, session }),
      () => timestamp,
    );
  });

  it('verifies each fictional seed identity and never stores the fixture password', async () => {
    const identities = [
      ['admin@example.test', 'clan-admin', 'an'],
      ['member@example.test', 'member', 'hung'],
      ['contributor@example.test', 'contributor', 'ha'],
    ];
    for (const [email, role, memberId] of identities) {
      const user = await login(email);
      expect(user).toMatchObject({ email, role, memberId, clanId: 'nguyen-dinh' });
      repository.startSession(user);
      expect(repository.activeUser()?.id).toBe(user.id);
      repository.logout();
    }
    const stored = local.getItem(OFFLINE_ACCOUNTS_KEY)!;
    expect(stored).not.toContain('VietLineage2026!');
    expect(stored).toContain('PBKDF2-SHA256');
    expect(stored).toContain('600000');
  });

  it('rejects incorrect credentials and does not grant a shared administrator session', async () => {
    await expect(login('admin@example.test', 'WrongPass123!')).rejects.toThrow(
      'Email hoặc mật khẩu chưa đúng',
    );
    await expect(login('missing@example.test')).rejects.toThrow('Email hoặc mật khẩu chưa đúng');
    expect(repository.activeUser()).toBeNull();
    expect(session.getItem(OFFLINE_SESSION_KEY)).toBeNull();
    const fake: AuthUser = {
      id: 'local-admin',
      fullName: 'Fake',
      email: 'fake@example.test',
      role: 'clan-admin',
    };
    expect(() => repository.startSession(fake)).toThrow('Vui lòng đăng nhập');
  });

  it('registers a persistent account without clan, profile impersonation or elevated permissions', async () => {
    const user = await repository.register(signup);
    expect(user).toMatchObject({ fullName: signup.fullName, email: signup.email, role: 'member' });
    expect(user.clanId).toBeUndefined();
    expect(user.memberId).toBeUndefined();
    repository.startSession(user);
    const stored = local.getItem(OFFLINE_ACCOUNTS_KEY)!;
    expect(stored).not.toContain(signup.password);
    const reloaded = createOfflineAccountRepository(
      () => ({ local, session }),
      () => timestamp,
    );
    expect(reloaded.activeUser()).toEqual(user);
    reloaded.logout();
    expect(
      await reloaded.login({
        identifier: signup.email.toUpperCase(),
        password: signup.password,
        remember: false,
      }),
    ).toEqual(user);
  });

  it('uses unique random salts for accounts with equal passwords', async () => {
    await repository.register(signup);
    await repository.register({ ...signup, email: 'second@example.test' });
    const database = JSON.parse(local.getItem(OFFLINE_ACCOUNTS_KEY)!) as {
      accounts: Array<{ credential: { salt: string; hash: string } }>;
    };
    expect(database.accounts[3].credential.salt).not.toBe(database.accounts[4].credential.salt);
    expect(database.accounts[3].credential.hash).not.toBe(database.accounts[4].credential.hash);
  });

  it('normalizes email and rejects duplicate accounts without overwriting the original', async () => {
    await repository.register(signup);
    await expect(repository.register({ ...signup, email: ' NEW@EXAMPLE.TEST ' })).rejects.toThrow(
      'đã được đăng ký',
    );
    expect(JSON.parse(local.getItem(OFFLINE_ACCOUNTS_KEY)!).accounts).toHaveLength(4);
  });

  it('keeps an unchecked remember session in tab storage and expires it after 12 hours', async () => {
    const user = await login();
    repository.startSession(user, false);
    expect(session.getItem(OFFLINE_SESSION_KEY)).not.toBeNull();
    expect(local.getItem(OFFLINE_SESSION_KEY)).toBeNull();
    timestamp += 12 * 60 * 60 * 1000;
    expect(repository.activeUser()).toBeNull();
    expect(session.getItem(OFFLINE_SESSION_KEY)).toBeNull();
  });

  it('remembers the verified account for up to 30 days and removes both session locations on logout', async () => {
    const user = await login('member@example.test');
    repository.startSession(user, true);
    expect(local.getItem(OFFLINE_SESSION_KEY)).not.toBeNull();
    expect(session.getItem(OFFLINE_SESSION_KEY)).toBeNull();
    timestamp += 29 * 24 * 60 * 60 * 1000;
    expect(repository.activeUser()).toEqual(user);
    timestamp += 24 * 60 * 60 * 1000;
    expect(repository.activeUser()).toBeNull();
    const verifiedAgain = await login('member@example.test');
    repository.startSession(verifiedAgain, true);
    repository.logout();
    expect(repository.activeUser()).toBeNull();
    expect(local.getItem(OFFLINE_SESSION_KEY)).toBeNull();
    expect(session.getItem(OFFLINE_SESSION_KEY)).toBeNull();
  });

  it('replaces a remembered identity without publishing an empty session to other tabs', async () => {
    repository.startSession(await login(), true);
    const removals = vi.spyOn(local, 'removeItem');
    const user = await login('member@example.test');
    repository.startSession(user, true);
    expect(removals).not.toHaveBeenCalledWith(OFFLINE_SESSION_KEY);
    expect(repository.activeUser()).toEqual(user);
  });

  it('does not resurrect the legacy one-click demo session or accept malformed records', () => {
    session.setItem('vietlineage.demo.session', JSON.stringify({ mode: 'demo' }));
    expect(repository.activeUser()).toBeNull();
    session.setItem(
      OFFLINE_SESSION_KEY,
      JSON.stringify({ accountId: 'local-admin', expiresAt: timestamp + 1_000 }),
    );
    expect(repository.activeUser()).toBeNull();
  });

  it('allows own-account onboarding, but rejects another identity and role escalation', async () => {
    const user = await repository.register(signup);
    repository.startSession(user);
    expect(() => repository.updateUser('local-admin', { fullName: 'Changed' })).toThrow(
      'tài khoản đang đăng nhập',
    );
    expect(() =>
      repository.updateUser(user.id, { role: 'clan-admin', clanId: 'local-clan-test' }),
    ).toThrow('thay đổi quyền');
    const updated = repository.updateUser(user.id, { clanId: 'nguyen-dinh', role: 'member' });
    expect(updated.memberId).toBeUndefined();
    expect(repository.activeUser()).toEqual(updated);
  });

  it('preserves corrupted account storage instead of silently replacing it with seeds', async () => {
    local.setItem(OFFLINE_ACCOUNTS_KEY, '{invalid');
    await expect(login()).rejects.toThrow('chưa bị ghi đè');
    expect(local.getItem(OFFLINE_ACCOUNTS_KEY)).toBe('{invalid');
  });

  it('reports a blocked storage write instead of claiming an account was saved', async () => {
    const blocked = createOfflineAccountRepository(() => ({
      local: {
        ...local,
        setItem: () => {
          throw new Error('QuotaExceededError');
        },
      },
      session,
    }));
    await expect(blocked.register(signup)).rejects.toThrow('Không thể lưu tài khoản');
    expect(blocked.activeUser()).toBeNull();
  });
});

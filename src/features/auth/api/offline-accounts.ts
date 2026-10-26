import { z } from 'zod';
import { isMockMode } from '@/shared/config/env';
import { authUserSchema, loginSchema, registerSchema } from '../schemas';
import type { AuthUser, LoginInput, RegisterInput } from '../schemas';
import { offlineSeedAccounts } from './offline-seeds';

import { OFFLINE_ACCOUNTS_KEY, OFFLINE_SESSION_KEY } from './offline-keys';
export { OFFLINE_ACCOUNTS_KEY, OFFLINE_SESSION_KEY, OFFLINE_AUTH_EVENT } from './offline-keys';
const LEGACY_DEMO_SESSION_KEY = 'vietlineage.demo.session';
const SESSION_LIFETIME = 12 * 60 * 60 * 1000;
const REMEMBER_LIFETIME = 30 * 24 * 60 * 60 * 1000;
const ITERATIONS = 600_000;
type StoragePort = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type StorageProvider = () => { local: StoragePort; session: StoragePort };

function browserStorage() {
  try {
    return { local: localStorage, session: sessionStorage };
  } catch {
    throw new Error(
      'Không thể truy cập bộ nhớ trình duyệt. Cho phép lưu trữ để sử dụng tài khoản trên thiết bị này.',
    );
  }
}

function asHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string) {
  return Uint8Array.from(hex.match(/.{2}/g) ?? [], (byte) => Number.parseInt(byte, 16));
}

async function passwordVerifier(password: string, salt: string) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Trình duyệt cần Web Crypto. Hãy mở VietLineage qua HTTPS hoặc localhost.');
  }
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromHex(salt), iterations: ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  );
  return asHex(new Uint8Array(bits));
}

function equalVerifier(actual: string, expected: string) {
  let difference = actual.length ^ expected.length;
  for (let index = 0; index < expected.length; index += 1) {
    difference |= (actual.charCodeAt(index) || 0) ^ expected.charCodeAt(index);
  }
  return difference === 0;
}

/**
 * Browser-only FE adapter, NOT a production security boundary. Anyone controlling this browser
 * can edit local storage. Production accounts must use the BE session/cookie adapter instead.
 */
export function createOfflineAccountRepository(
  storageProvider: StorageProvider = browserStorage,
  now = Date.now,
) {
  const credentialSchema = z.object({
    algorithm: z.literal('PBKDF2-SHA256'),
    iterations: z.literal(ITERATIONS),
    salt: z.string().regex(/^[a-f0-9]{32}$/),
    hash: z.string().regex(/^[a-f0-9]{64}$/),
  });
  const databaseSchema = z.object({
    version: z.literal(1),
    accounts: z.array(z.object({ user: authUserSchema, credential: credentialSchema })).max(500),
  });
  const sessionSchema = z.object({
    accountId: z.string().min(1),
    nonce: z.string().regex(/^[a-f0-9]{64}$/),
    createdAt: z.number().finite().positive(),
    expiresAt: z.number().finite().positive(),
  });
  type AccountDatabase = z.infer<typeof databaseSchema>;

  let verifiedIdentity: { id: string; validUntil: number } | null = null;

  function readDatabase(): AccountDatabase {
    const { local } = storageProvider();
    const raw = local.getItem(OFFLINE_ACCOUNTS_KEY);
    if (!raw) {
      const database: AccountDatabase = {
        version: 1,
        accounts: offlineSeedAccounts.map(({ user, salt, hash }) => ({
          user: { ...user },
          credential: { algorithm: 'PBKDF2-SHA256', iterations: ITERATIONS, salt, hash },
        })),
      };
      writeDatabase(database);
      return database;
    }
    let database: AccountDatabase;
    try {
      database = databaseSchema.parse(JSON.parse(raw));
      const ids = new Set(database.accounts.map(({ user }) => user.id));
      const emails = new Set(database.accounts.map(({ user }) => user.email.toLowerCase()));
      if (ids.size !== database.accounts.length || emails.size !== database.accounts.length)
        throw new Error();
    } catch {
      throw new Error(
        'Dữ liệu tài khoản trên thiết bị không hợp lệ. Hãy khôi phục bản lưu hoặc dùng trình duyệt khác; dữ liệu chưa bị ghi đè.',
      );
    }
    // Add newly shipped fictional test accounts without replacing locally registered users,
    // edited seed profiles or credentials. Email/ID collisions always preserve existing data.
    const ids = new Set(database.accounts.map(({ user }) => user.id));
    const emails = new Set(database.accounts.map(({ user }) => user.email.toLowerCase()));
    const missingSeeds = offlineSeedAccounts.filter(
      ({ user }) => !ids.has(user.id) && !emails.has(user.email.toLowerCase()),
    );
    const availableSlots = Math.max(0, 500 - database.accounts.length);
    if (missingSeeds.length && availableSlots) {
      database.accounts.push(
        ...missingSeeds.slice(0, availableSlots).map(({ user, salt, hash }) => ({
          user: { ...user },
          credential: {
            algorithm: 'PBKDF2-SHA256' as const,
            iterations: 600_000 as const,
            salt,
            hash,
          },
        })),
      );
      writeDatabase(database);
    }
    return database;
  }

  function writeDatabase(database: AccountDatabase) {
    try {
      storageProvider().local.setItem(OFFLINE_ACCOUNTS_KEY, JSON.stringify(database));
    } catch {
      throw new Error(
        'Không thể lưu tài khoản. Bộ nhớ trình duyệt có thể đã đầy hoặc đang bị chặn.',
      );
    }
  }

  function readSession() {
    const { local, session } = storageProvider();
    const candidates = [session, local].flatMap((storage) => {
      try {
        const raw = storage.getItem(OFFLINE_SESSION_KEY);
        if (!raw) return [];
        const result = sessionSchema.safeParse(JSON.parse(raw));
        if (
          !result.success ||
          result.data.expiresAt <= now() ||
          result.data.createdAt > now() ||
          result.data.expiresAt - result.data.createdAt > REMEMBER_LIFETIME
        ) {
          storage.removeItem(OFFLINE_SESSION_KEY);
          return [];
        }
        return [result.data];
      } catch {
        return [];
      }
    });
    return candidates.sort((first, second) => second.createdAt - first.createdAt)[0] ?? null;
  }

  function activeUser(): AuthUser | null {
    try {
      const session = readSession();
      if (!session) return null;
      return (
        readDatabase().accounts.find(({ user }) => user.id === session.accountId)?.user ?? null
      );
    } catch {
      return null;
    }
  }

  return {
    async login(input: LoginInput): Promise<AuthUser> {
      const values = loginSchema.parse(input);
      const identifier = values.identifier.trim().toLowerCase();
      const account = readDatabase().accounts.find(
        ({ user }) => user.email.toLowerCase() === identifier,
      );
      // Run the same expensive verifier for an unknown email to avoid an instant identity oracle.
      const credential = account?.credential ?? {
        salt: offlineSeedAccounts[0].salt,
        hash: offlineSeedAccounts[0].hash,
      };
      const actual = await passwordVerifier(values.password, credential.salt);
      if (!account || !equalVerifier(actual, credential.hash)) {
        verifiedIdentity = null;
        throw new Error('Email hoặc mật khẩu chưa đúng. Vui lòng kiểm tra và thử lại.');
      }
      verifiedIdentity = { id: account.user.id, validUntil: now() + 60_000 };
      return { ...account.user };
    },

    async register(input: RegisterInput): Promise<AuthUser> {
      const values = registerSchema.parse(input);
      const email = values.email.trim().toLowerCase();
      if (readDatabase().accounts.some(({ user }) => user.email.toLowerCase() === email)) {
        throw new Error(
          'Email này đã được đăng ký trên thiết bị. Hãy đăng nhập hoặc dùng email khác.',
        );
      }
      const salt = asHex(crypto.getRandomValues(new Uint8Array(16)));
      const hash = await passwordVerifier(values.password, salt);
      // Re-read after asynchronous hashing so simultaneous registrations do not overwrite one another.
      const database = readDatabase();
      if (database.accounts.some(({ user }) => user.email.toLowerCase() === email)) {
        throw new Error(
          'Email này đã được đăng ký trên thiết bị. Hãy đăng nhập hoặc dùng email khác.',
        );
      }
      if (database.accounts.length >= 500)
        throw new Error('Thiết bị đã đạt giới hạn tài khoản thử nghiệm.');
      const user: AuthUser = {
        id: `local-${crypto.randomUUID()}`,
        fullName: values.fullName,
        email,
        role: 'member',
      };
      database.accounts.push({
        user,
        credential: { algorithm: 'PBKDF2-SHA256', iterations: ITERATIONS, salt, hash },
      });
      writeDatabase(database);
      verifiedIdentity = { id: user.id, validUntil: now() + 60_000 };
      return { ...user };
    },

    startSession(user: AuthUser, remember = false) {
      if (
        !verifiedIdentity ||
        verifiedIdentity.id !== user.id ||
        verifiedIdentity.validUntil <= now()
      ) {
        throw new Error('Vui lòng đăng nhập để tạo phiên tài khoản.');
      }
      const actualUser = readDatabase().accounts.find(
        (account) => account.user.id === user.id,
      )?.user;
      if (!actualUser) throw new Error('Không tìm thấy tài khoản đã đăng nhập.');
      const { local, session } = storageProvider();
      const createdAt = now();
      const record = {
        accountId: actualUser.id,
        nonce: asHex(crypto.getRandomValues(new Uint8Array(32))),
        createdAt,
        expiresAt: createdAt + (remember ? REMEMBER_LIFETIME : SESSION_LIFETIME),
      };
      try {
        session.removeItem(LEGACY_DEMO_SESSION_KEY);
        // Replace the remembered record atomically: a remove/set pair briefly logs other tabs out.
        // Write first so a quota failure also preserves the previous valid session.
        if (remember) {
          local.setItem(OFFLINE_SESSION_KEY, JSON.stringify(record));
          session.removeItem(OFFLINE_SESSION_KEY);
        } else {
          session.setItem(OFFLINE_SESSION_KEY, JSON.stringify(record));
          local.removeItem(OFFLINE_SESSION_KEY);
        }
      } catch {
        throw new Error('Không thể lưu phiên đăng nhập. Hãy cho phép trình duyệt lưu dữ liệu.');
      }
      verifiedIdentity = null;
      return { ...actualUser };
    },

    activeUser,

    logout() {
      const { local, session } = storageProvider();
      local.removeItem(OFFLINE_SESSION_KEY);
      session.removeItem(OFFLINE_SESSION_KEY);
      session.removeItem(LEGACY_DEMO_SESSION_KEY);
      verifiedIdentity = null;
    },

    updateUser(
      userId: string,
      patch: Partial<Pick<AuthUser, 'fullName' | 'clanId' | 'memberId' | 'role'>>,
    ) {
      const current = activeUser();
      if (!current || current.id !== userId)
        throw new Error('Bạn chỉ có thể cập nhật tài khoản đang đăng nhập.');
      if (current.clanId && patch.clanId && current.clanId !== patch.clanId) {
        throw new Error('Tài khoản đã liên kết với một dòng họ.');
      }
      if (patch.role && patch.role !== current.role) {
        throw new Error('Không thể thay đổi quyền tài khoản trong bước tham gia dòng họ.');
      }
      const database = readDatabase();
      const account = database.accounts.find(({ user }) => user.id === userId);
      if (!account) throw new Error('Không tìm thấy tài khoản.');
      account.user = authUserSchema.parse({ ...account.user, ...patch });
      writeDatabase(database);
      return { ...account.user };
    },
  };
}

export const offlineAccounts = /* @__PURE__ */ createOfflineAccountRepository();
/** Synchronous identity projection for account-scoped FE repositories; never enables mock identity in API mode. */
export function getActiveLocalUser() {
  return isMockMode ? offlineAccounts.activeUser() : null;
}
export function updateOfflineUser(
  userId: string,
  patch: Partial<Pick<AuthUser, 'fullName' | 'clanId' | 'memberId' | 'role'>>,
) {
  if (!isMockMode) throw new Error('Cập nhật tài khoản thật cần API của nhóm backend.');
  return offlineAccounts.updateUser(userId, patch);
}

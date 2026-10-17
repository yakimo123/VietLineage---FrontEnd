import type { AuthUser } from '../schemas';

/** Public, fictional fixtures. Password verifiers only; never use these accounts in production. */
export const offlineSeedAccounts: Array<{
  user: AuthUser;
  salt: string;
  hash: string;
}> = [
  {
    user: {
      id: 'local-admin',
      fullName: 'Nguyễn Đình An',
      email: 'admin@example.test',
      role: 'clan-admin',
      memberId: 'an',
      clanId: 'nguyen-dinh',
    },
    salt: 'aa1fc0a3507c95fa62acba3f676a3351',
    hash: '71fbb1bf2ccf5882beec634b2f04a58f0c8448d4310bc49db8d0a155655e9cc5',
  },
  {
    user: {
      id: 'local-member',
      fullName: 'Nguyễn Đình Hùng',
      email: 'member@example.test',
      role: 'member',
      memberId: 'hung',
      clanId: 'nguyen-dinh',
    },
    salt: '72bd54097d303ba2b157caa5f253b81d',
    hash: '00341fa1b7b28fde19e1fe368504836809042bf29f69d45fc98574b25ec61e00',
  },
  {
    user: {
      id: 'local-contributor',
      fullName: 'Nguyễn Thị Hà',
      email: 'contributor@example.test',
      role: 'contributor',
      memberId: 'ha',
      clanId: 'nguyen-dinh',
    },
    salt: 'ba7788f11283585ff50eb4fd5953d8ae',
    hash: '648e7065bc8a1e4d4d13f4f3da9907acb91e0895fcda1770b51334b849b7a00c',
  },
  {
    user: {
      id: 'local-manager',
      fullName: 'Nguyễn Đình Linh',
      email: 'manager@example.test',
      role: 'manager',
      memberId: 'linh',
      clanId: 'nguyen-dinh',
    },
    salt: 'aa1fc0a3507c95fa62acba3f676a3351',
    hash: '71fbb1bf2ccf5882beec634b2f04a58f0c8448d4310bc49db8d0a155655e9cc5',
  },
  {
    user: {
      id: 'local-platform',
      fullName: 'Lê Minh Khôi',
      email: 'platform@example.test',
      role: 'platform-admin',
    },
    salt: 'aa1fc0a3507c95fa62acba3f676a3351',
    hash: '71fbb1bf2ccf5882beec634b2f04a58f0c8448d4310bc49db8d0a155655e9cc5',
  },
];

import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getActiveLocalUser } from '@/features/auth/api/offline-accounts';
import { useSession } from '@/features/auth/session';
import type { AuthUser } from '@/features/auth/schemas';
import { appConfig } from '@/shared/config/env';
import {
  billingCycleSchema,
  initialSubscription,
  placeOrder,
  planIdSchema,
  planPrice,
  resolveOrder,
  subscriptionStateSchema,
} from './model';
import type { BillingCycle, PlanId, SubscriptionState } from './model';

type Scope = { accountId: string; clanId: string };
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
export const subscriptionStorageKey = (clanId: string) =>
  `vietlineage.demo.v1.subscription:clan:${encodeURIComponent(clanId)}`;
export const subscriptionQueryKey = ['subscription', appConfig.dataMode] as const;

/** Local-only prototype. Browser state is neither proof of payment nor production authorization. */
export function createSubscriptionRepository(options: {
  storage: () => StoragePort;
  actor: () => AuthUser | null;
  now?: () => Date;
  id?: () => string;
}) {
  const now = options.now ?? (() => new Date());
  const id = options.id ?? (() => crypto.randomUUID());
  function actorFor(scope: Scope, mutate = false) {
    const actor = options.actor();
    if (!actor || actor.id !== scope.accountId || !actor.clanId || actor.clanId !== scope.clanId)
      throw new Error(
        'Phiên tài khoản hoặc dòng họ đã thay đổi. Vui lòng mở lại trang gói dịch vụ.',
      );
    if (mutate && actor.role !== 'clan-admin')
      throw new Error('Chỉ Quản trị dòng họ được quản lý gói của dòng họ này.');
    return actor;
  }
  function read(scope: Scope): SubscriptionState {
    actorFor(scope);
    let raw: string | null;
    try {
      raw = options.storage().getItem(subscriptionStorageKey(scope.clanId));
    } catch {
      throw new Error('Không đọc được bộ nhớ trình duyệt. Dữ liệu chưa bị thay đổi.');
    }
    if (!raw) return initialSubscription(scope.clanId, now());
    try {
      const state = subscriptionStateSchema.parse(JSON.parse(raw));
      if (
        state.clanId !== scope.clanId ||
        state.orders.some((order) => order.clanId !== scope.clanId)
      )
        throw new Error();
      if (new Set(state.orders.map((order) => order.id)).size !== state.orders.length)
        throw new Error();
      return state;
    } catch {
      throw new Error(
        'Bản lưu gói dịch vụ không hợp lệ. Dữ liệu được giữ nguyên, không tự ghi đè.',
      );
    }
  }
  function write(scope: Scope, state: SubscriptionState) {
    actorFor(scope, true);
    try {
      options
        .storage()
        .setItem(
          subscriptionStorageKey(scope.clanId),
          JSON.stringify(subscriptionStateSchema.parse(state)),
        );
    } catch {
      throw new Error(
        'Không lưu được đơn trên thiết bị. Kiểm tra dung lượng bộ nhớ và thử lại; chưa có thanh toán nào được thực hiện.',
      );
    }
    return state;
  }
  return {
    read(scope: Scope) {
      const actor = actorFor(scope);
      const state = read(scope);
      return {
        ...state,
        orders: state.orders.filter(
          (order) => actor.role === 'clan-admin' || order.createdBy === actor.id,
        ),
      };
    },
    create(scope: Scope, input: { planId: PlanId; cycle: BillingCycle }) {
      const actor = actorFor(scope, true);
      const planId = planIdSchema.parse(input.planId);
      const cycle = billingCycleSchema.parse(input.cycle);
      const state = read(scope);
      return write(
        scope,
        placeOrder(state, {
          id: `VL-${id()}`,
          clanId: scope.clanId,
          createdBy: actor.id,
          createdByName: actor.fullName,
          planId,
          cycle,
          amount: planPrice(planId, cycle),
          status: 'pending',
          createdAt: now().toISOString(),
        }),
      );
    },
    resolve(scope: Scope, input: { orderId: string; action: 'activate' | 'cancel' }) {
      const actor = actorFor(scope, true);
      if (input.action !== 'activate' && input.action !== 'cancel')
        throw new Error('Thao tác xử lý đơn không hợp lệ.');
      const state = read(scope);
      const order = state.orders.find((entry) => entry.id === input.orderId);
      if (!order || order.createdBy !== actor.id)
        throw new Error('Chỉ tài khoản tạo đơn được xác nhận hoặc hủy đơn mô phỏng này.');
      return write(scope, resolveOrder(state, input.orderId, input.action, now()));
    },
  };
}

const localRepository = createSubscriptionRepository({
  storage: () => localStorage,
  actor: getActiveLocalUser,
});
export function useSubscription() {
  const { session } = useSession();
  const client = useQueryClient();
  const scope = { accountId: session?.user.id ?? '', clanId: session?.user.clanId ?? '' };
  useEffect(() => {
    if (!scope.accountId || !scope.clanId || appConfig.dataMode !== 'mock') return;
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === subscriptionStorageKey(scope.clanId))
        void client.invalidateQueries({ queryKey: [...subscriptionQueryKey, scope.clanId] });
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [client, scope.accountId, scope.clanId]);
  return useQuery({
    queryKey: [...subscriptionQueryKey, scope.clanId, scope.accountId, session?.user.role],
    enabled: Boolean(scope.accountId && scope.clanId),
    queryFn: () => {
      if (appConfig.dataMode !== 'mock')
        throw new Error(
          'API gói dịch vụ chưa được kết nối. Không tải hoặc kích hoạt quyền sử dụng thật từ trình duyệt.',
        );
      return localRepository.read(scope);
    },
    refetchOnWindowFocus: true,
    refetchInterval: 30000,
  });
}
export function useSubscriptionAction() {
  const { session } = useSession();
  const client = useQueryClient();
  const scope = { accountId: session?.user.id ?? '', clanId: session?.user.clanId ?? '' };
  const role = session?.user.role;
  function isCurrentScope() {
    const current = getActiveLocalUser();
    return (
      current?.id === scope.accountId && current?.clanId === scope.clanId && current?.role === role
    );
  }
  return useMutation({
    mutationFn: async (
      input:
        | { kind: 'create'; planId: PlanId; cycle: BillingCycle }
        | { kind: 'activate' | 'cancel'; orderId: string },
    ) => {
      if (appConfig.dataMode !== 'mock')
        throw new Error(
          'Chưa có API thanh toán. Không có giao dịch hoặc quyền sử dụng thật nào được tạo.',
        );
      return input.kind === 'create'
        ? localRepository.create(scope, input)
        : localRepository.resolve(scope, { orderId: input.orderId, action: input.kind });
    },
    onSuccess: (state) => {
      if (!isCurrentScope()) return;
      // Publish the committed snapshot before the create dialog adopts its new order ID.
      // Never resurrect a former account's cache after a session switch.
      client.setQueryData([...subscriptionQueryKey, scope.clanId, scope.accountId, role], state);
      return client.invalidateQueries({ queryKey: [...subscriptionQueryKey, scope.clanId] });
    },
    onError: () => {
      if (isCurrentScope())
        void client.invalidateQueries({ queryKey: [...subscriptionQueryKey, scope.clanId] });
    },
  });
}

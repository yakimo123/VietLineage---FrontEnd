import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { useLocation, useNavigate } from 'react-router-dom';
import { ApiError, apiDataRequest } from '@/shared/api/client';
import { useSession } from '@/features/auth/session';
import { clanSchema, pageSchema, treeSchema } from './model';
import type { BackendClan, BackendTree } from './model';

/**
 * API-mode clan scope. `/users/me` carries no memberships, so access is learned only from
 * server answers: reading a clan's trees succeeds for its owner/active members, and the
 * owner-only member list succeeds only for the owner. Nothing is inferred from role names.
 */
export type ClanAccess = { readable: boolean; trees: BackendTree[]; treeTotal: number };
export type ClanState = 'none' | 'loading' | 'ready' | 'denied' | 'missing' | 'error';

type ApiClanContextValue = {
  userId: string;
  clanId: number | null;
  clan: BackendClan | undefined;
  state: ClanState;
  error: unknown;
  trees: BackendTree[];
  treeTotal: number;
  tree: BackendTree | undefined;
  setTreeId: (treeId: number) => void;
  /** `undefined` while the server has not answered yet. */
  isOwner: boolean | undefined;
  canManageMemberProfiles: boolean | undefined;
  canManageEvents: boolean | undefined;
  canManagePosts: boolean | undefined;
  choose: (clanId: number) => void;
  forget: () => void;
  chooserOpen: boolean;
  openChooser: () => void;
  closeChooser: () => void;
  refresh: () => void;
};

const Context = createContext<ApiClanContextValue | null>(null);
const clanKey = (userId: string) => `vietlineage.api.clan.${userId}`;
const treeKey = (userId: string, clanId: number) => `vietlineage.api.tree.${userId}.${clanId}`;

function readId(key: string) {
  try {
    const value = Number(window.localStorage.getItem(key));
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}
function writeId(key: string, value: number | null) {
  try {
    if (value) window.localStorage.setItem(key, String(value));
    else window.localStorage.removeItem(key);
  } catch {
    // Storage may be unavailable (private mode); the selection then lasts for this page only.
  }
}

export const apiKeys = {
  root: (userId: string) => ['api', userId] as const,
  catalog: (userId: string) => ['api', userId, 'clan-catalog'] as const,
  clan: (userId: string, clanId: number | null) => ['api', userId, 'clan', clanId] as const,
  access: (userId: string, clanId: number | null) =>
    ['api', userId, 'clan-access', clanId] as const,
  owner: (userId: string, clanId: number | null) => ['api', userId, 'clan-owner', clanId] as const,
};

function positiveId(id: number) {
  if (!Number.isSafeInteger(id) || id < 1) throw new Error('Mã dòng họ không hợp lệ.');
  return String(id);
}

/** Trees of a clan, or `readable: false` when the server refuses this account. */
export async function probeClanAccess(clanId: number, signal?: AbortSignal): Promise<ClanAccess> {
  try {
    const path = `/family-trees?clanId=${positiveId(clanId)}`;
    const schema = pageSchema(treeSchema);
    const first = await apiDataRequest(`${path}&page=0&size=50`, schema, { signal });
    const trees = new Map<number, BackendTree>();
    let page = first;
    for (let number = 0; ; number += 1) {
      if (page.pageNumber !== number || page.content.some((tree) => tree.clanId !== clanId))
        throw new Error('Chưa nhận được đúng danh sách cây của dòng họ đang chọn.');
      for (const tree of page.content) trees.set(tree.id, tree);
      if (page.last || number + 1 >= first.totalPages) break;
      page = await apiDataRequest(`${path}&page=${number + 1}&size=50`, schema, { signal });
    }
    return { readable: true, trees: [...trees.values()], treeTotal: page.totalElements };
  } catch (error) {
    if (error instanceof ApiError && (error.status === 403 || error.status === 404))
      return { readable: false, trees: [], treeTotal: 0 };
    throw error;
  }
}
/** The member list is owner-only on the server, so a successful read proves ownership. */
export async function probeClanOwner(clanId: number, signal?: AbortSignal) {
  try {
    await apiDataRequest(`/clans/${positiveId(clanId)}/members?page=0&size=1`, z.unknown(), {
      signal,
    });
    return true;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 403 || error.status === 404)) return false;
    throw error;
  }
}
async function readClan(clanId: number, signal?: AbortSignal) {
  const clan = await apiDataRequest(`/clans/${positiveId(clanId)}`, clanSchema, { signal });
  if (clan.id !== clanId)
    throw new Error('Thông tin nhận về không khớp dòng họ đang chọn. Hãy thử lại.');
  return clan;
}
async function readCatalog(signal?: AbortSignal) {
  const clans: BackendClan[] = [];
  for (let page = 0; page < 4; page += 1) {
    const result = await apiDataRequest(`/clans?page=${page}&size=50`, pageSchema(clanSchema), {
      signal,
    });
    clans.push(...result.content);
    if (result.last) break;
  }
  return clans;
}

export function ApiClanProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const userId = session?.user.id ?? 'anonymous';
  return (
    <ScopedProvider key={userId} userId={userId}>
      {children}
    </ScopedProvider>
  );
}

function ScopedProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const memberLink = /^\/members\/[1-9]\d*$/.test(location.pathname);
  const treeLink = location.pathname === '/tree';
  const branchesLink = location.pathname === '/branches';
  const genealogyImportLink = location.pathname === '/genealogy-imports';
  const donationLink = location.pathname === '/donations';
  const successionLink = location.pathname === '/succession';
  const requestedId =
    memberLink || treeLink || branchesLink || genealogyImportLink || donationLink || successionLink
      ? Number(new URLSearchParams(location.search).get('clanId'))
      : 0;
  const requestedClan = Number.isSafeInteger(requestedId) && requestedId > 0 ? requestedId : null;
  const client = useQueryClient();
  const [clanId, setClanId] = useState<number | null>(
    () => requestedClan ?? readId(clanKey(userId)),
  );
  const [chosenTree, setChosenTree] = useState<number | null>(() =>
    clanId ? readId(treeKey(userId, clanId)) : null,
  );
  const [chooserOpen, setChooserOpen] = useState(false);
  const clan = useQuery({
    queryKey: apiKeys.clan(userId, clanId),
    queryFn: ({ signal }) => readClan(clanId!, signal),
    enabled: clanId !== null,
    retry: false,
    staleTime: 60_000,
  });
  const access = useQuery({
    queryKey: apiKeys.access(userId, clanId),
    queryFn: ({ signal }) => probeClanAccess(clanId!, signal),
    enabled: clanId !== null,
    retry: false,
    staleTime: 60_000,
  });
  const owner = useQuery({
    queryKey: apiKeys.owner(userId, clanId),
    queryFn: ({ signal }) => probeClanOwner(clanId!, signal),
    enabled: clanId !== null && access.data?.readable === true,
    retry: false,
    staleTime: 60_000,
  });
  const directory = useClanDirectoryQuery(userId, clanId === null);
  const choose = useCallback(
    (next: number) => {
      writeId(clanKey(userId), next);
      setChooserOpen(false);
      const open = () => {
        setClanId(next);
        setChosenTree(readId(treeKey(userId, next)));
      };
      // Moving from one clan to another is a React transition, so the screen being left fades
      // out under the next clan's (view transitions). The first clan opens at once.
      if (clanId === null) open();
      else startTransition(open);
    },
    [clanId, userId],
  );
  useEffect(() => {
    if (requestedClan === null) return;
    if (requestedClan !== clanId) {
      choose(requestedClan);
      return;
    }
    if (!memberLink) return;
    const params = new URLSearchParams(location.search);
    params.delete('clanId');
    writeId(clanKey(userId), requestedClan);
    navigate({ pathname: location.pathname, search: params.toString() }, { replace: true });
  }, [
    location.pathname,
    location.search,
    clanId,
    choose,
    navigate,
    userId,
    memberLink,
    requestedClan,
  ]);

  // With no stored choice, open the only clan this account can read.
  useEffect(() => {
    if (requestedClan === null && clanId === null && directory.ready && directory.mine.length === 1)
      choose(directory.mine[0]!.id);
  }, [choose, clanId, directory.mine, directory.ready, requestedClan]);

  const trees = useMemo(
    () => [...(access.data?.trees ?? [])].sort((a, b) => a.id - b.id),
    [access.data],
  );
  const tree = trees.find((item) => item.id === chosenTree) ?? trees[0];
  const missing = clan.error instanceof ApiError && clan.error.status === 404;
  const state: ClanState =
    (treeLink || branchesLink || donationLink || successionLink) &&
    requestedClan !== null &&
    requestedClan !== clanId
      ? 'loading'
      : clanId === null
        ? 'none'
        : missing
          ? 'missing'
          : clan.isError || access.isError
            ? 'error'
            : access.data && !access.data.readable
              ? 'denied'
              : clan.isSuccess && access.isSuccess
                ? 'ready'
                : 'loading';
  const value = useMemo<ApiClanContextValue>(
    () => ({
      userId,
      clanId,
      clan: clan.data,
      state,
      error: clan.error ?? access.error,
      trees,
      treeTotal: access.data?.treeTotal ?? 0,
      tree,
      setTreeId: (treeId: number) => {
        if (!clanId) return;
        writeId(treeKey(userId, clanId), treeId);
        setChosenTree(treeId);
      },
      isOwner: owner.data,
      canManageMemberProfiles: clan.data?.canManageMemberProfiles ?? owner.data,
      canManageEvents: clan.data?.canManageEvents ?? owner.data,
      canManagePosts: clan.data?.canManagePosts ?? owner.data,
      choose: (id) => {
        if (treeLink && requestedClan !== null && id !== clanId) void navigate('/tree');
        if (donationLink && requestedClan !== null && id !== clanId) void navigate('/donations');
        choose(id);
      },
      forget: () => {
        if (treeLink && requestedClan !== null) void navigate('/tree', { replace: true });
        if (donationLink && requestedClan !== null) void navigate('/donations', { replace: true });
        writeId(clanKey(userId), null);
        setClanId(null);
        setChosenTree(null);
      },
      chooserOpen,
      openChooser: () => setChooserOpen(true),
      closeChooser: () => setChooserOpen(false),
      refresh: () => {
        void client.invalidateQueries({ queryKey: apiKeys.root(userId) });
      },
    }),
    [
      access.data,
      access.error,
      choose,
      chooserOpen,
      clan.data,
      clan.error,
      clanId,
      client,
      navigate,
      requestedClan,
      treeLink,
      donationLink,
      owner.data,
      state,
      tree,
      trees,
      userId,
    ],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useApiClan() {
  const value = useContext(Context);
  if (!value) throw new Error('useApiClan must be used inside ApiClanProvider.');
  return value;
}
/** For pages rendered only once the clan scope is ready. */
export function useActiveClan() {
  const value = useApiClan();
  if (!value.clan || value.clanId === null) throw new Error('Chưa chọn dòng họ.');
  return { ...value, clan: value.clan, clanId: value.clanId };
}

function useClanDirectoryQuery(userId: string, enabled: boolean) {
  const catalog = useQuery({
    queryKey: apiKeys.catalog(userId),
    queryFn: ({ signal }) => readCatalog(signal),
    enabled,
    retry: false,
    staleTime: 30_000,
  });
  const probes = useQueries({
    queries: (catalog.data ?? []).map((clan) => ({
      queryKey: apiKeys.access(userId, clan.id),
      queryFn: ({ signal }: { signal: AbortSignal }) => probeClanAccess(clan.id, signal),
      retry: false,
      staleTime: 60_000,
      enabled,
    })),
  });
  const clans = catalog.data ?? [];
  const mine = clans.filter((_, index) => probes[index]?.data?.readable === true);
  const others = clans.filter((_, index) => probes[index]?.data?.readable === false);
  const probing = probes.some((probe) => probe.isPending && probe.fetchStatus !== 'idle');
  return {
    clans,
    mine,
    others,
    ready: catalog.isSuccess && !probing,
    pending: catalog.isPending || probing,
    error: catalog.error ?? probes.find((probe) => probe.isError)?.error ?? null,
    refetch: () => void catalog.refetch(),
  };
}
/** Clans this account can open (server-confirmed) and the rest of the platform catalogue. */
export function useClanDirectory(enabled = true) {
  const { userId } = useApiClan();
  return useClanDirectoryQuery(userId, enabled);
}

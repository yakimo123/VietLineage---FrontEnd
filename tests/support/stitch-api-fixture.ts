import { emptyPresentation } from './tree-presentation';
import { expect, type Page, type Route } from '@playwright/test';

/** Fictional intercepted contracts only: no request reaches a live backend. */
export const apiUser = {
  id: 42,
  email: 'stitch-contract@example.test',
  fullName: 'Tài khoản kiểm tra API',
  status: 'ACTIVE',
  emailVerified: true,
  phoneVerified: false,
};
export const accessToken = 'stitch-access-test-only';
export const refreshToken = 'stitch-refresh-test-only';
export const pagination = (content: unknown[], size = 20) => ({
  content,
  pageNumber: 0,
  pageSize: size,
  totalElements: content.length,
  totalPages: content.length ? 1 : 0,
  last: true,
});
const node = (id: number, fullName: string, extra = {}) => ({
  id,
  fullName,
  gender: 'UNKNOWN',
  lifeStatus: 'UNKNOWN',
  birthYear: null,
  earliestBirth: null,
  latestBirth: null,
  earliestDeath: null,
  latestDeath: null,
  archived: false,
  mergedIntoId: null,
  ...extra,
});
const bounds = (year: number) => ({
  calendar: 'SOLAR',
  precision: 'YEAR',
  qualifier: 'EXACT',
  earliest: `${year}-01-01`,
  latest: `${year}-12-31`,
});
const edge = (id: number, fromMemberId: number, toMemberId: number, type: string, extra = {}) => ({
  id,
  version: 0,
  fromMemberId,
  toMemberId,
  type,
  kind: null,
  role: null,
  partnershipState: null,
  episode: null,
  assertedGenerations: null,
  validFrom: null,
  validUntil: null,
  ...extra,
});
export const people = [
  node(1, 'Nguyễn Văn Khải', {
    gender: 'MALE',
    lifeStatus: 'ALIVE',
    birthYear: 1940,
    earliestBirth: '1940-01-01',
    latestBirth: '1940-12-31',
  }),
  node(2, 'Trần Thị Ngọc', {
    gender: 'FEMALE',
    lifeStatus: 'DECEASED',
    birthYear: 1945,
    earliestDeath: '2000-01-01',
    latestDeath: '2000-12-31',
  }),
  node(3, 'Lê Thị Lan', { gender: 'FEMALE', lifeStatus: 'ALIVE' }),
  node(4, 'Nguyễn Minh Quân', { gender: 'MALE', lifeStatus: 'ALIVE', birthYear: 1970 }),
  node(5, 'Nguyễn Gia Bảo', { gender: 'MALE', lifeStatus: 'ALIVE' }),
  node(6, 'Nguyễn Hoài Nhi'),
];
export const edges = [
  edge(101, 1, 2, 'SPOUSE', {
    partnershipState: 'DIVORCED',
    episode: 'Hôn phối trước',
    validUntil: bounds(1990),
  }),
  edge(102, 1, 3, 'SPOUSE', {
    partnershipState: 'ACTIVE',
    episode: 'Hôn phối hiện tại',
    validFrom: bounds(1992),
  }),
  edge(103, 1, 4, 'PARENT_CHILD', { kind: 'BIOLOGICAL', role: 'FATHER' }),
  edge(104, 2, 4, 'PARENT_CHILD', { kind: 'BIOLOGICAL', role: 'MOTHER' }),
  edge(105, 1, 5, 'PARENT_CHILD', { kind: 'BIOLOGICAL', role: 'FATHER' }),
  edge(106, 3, 5, 'PARENT_CHILD', { kind: 'BIOLOGICAL', role: 'MOTHER' }),
  edge(107, 4, 6, 'GUARDIAN'),
];
export function mainGraph(treeId = 11) {
  return {
    treeId,
    version: 7,
    focusMemberId: null,
    direction: 'FAMILY',
    depth: 20,
    nodes: people,
    edges,
    limitReached: false,
    hasMore: false,
    completeness: 'SCOPE_COMPLETE',
  };
}
const secondaryPerson = node(71, 'Trần Văn Phúc');
const otherClanPerson = node(81, 'Trần Văn Hùng');
const clanFixtures = [
  { id: 1, name: 'Dòng họ Nguyễn Đình', code: 'NGUYEN-DINH', description: 'Tư liệu gia đình thử.' },
  { id: 4, name: 'Dòng họ Trần', code: 'TRAN', description: 'Một dòng họ khác được cấp quyền.' },
  { id: 2, name: 'Dòng họ chưa được cấp quyền', code: 'DENIED-404', description: '' },
  { id: 3, name: 'Dòng họ hạn chế quyền', code: 'DENIED-403', description: '' },
];
export const roles = [
  { id: 11, clanId: 1, code: 'CLAN_ADMINISTRATOR', name: 'Clan Administrator' },
  { id: 12, clanId: 1, code: 'CLAN_MEMBER', name: 'Clan Member' },
  { id: 13, clanId: 1, code: 'CLAN_MANAGER', name: 'Clan Manager' },
];
type RequestRecord = { method: string; path: string; query: string; body?: unknown };
export type StitchFixture = {
  requests: RequestRecord[];
  unknown: string[];
  access: Map<number, number>;
  owner: boolean;
  graphOverride?: (route: Route, treeId: number) => Promise<void>;
};

export async function stitchContracts(page: Page, owner = false): Promise<StitchFixture> {
  const state: StitchFixture = {
    requests: [],
    unknown: [],
    access: new Map([
      [1, 200],
      [4, 200],
      [2, 404],
      [3, 403],
    ]),
    owner,
  };
  const clans = [...clanFixtures];
  const trees = new Map([
    [
      1,
      [
        { id: 11, version: 7, clanId: 1, name: 'Gia phả chính' },
        { id: 12, version: 1, clanId: 1, name: 'Gia phả nhánh ngoại' },
      ],
    ],
    [4, [{ id: 41, version: 1, clanId: 4, name: 'Gia phả Trần' }]],
  ]);
  let membership = {
    id: 21,
    clanId: 1,
    userId: 99,
    roleId: 12,
    roleName: 'Clan Member',
    status: 'ACTIVE',
  };
  const committeeTerms: Array<Record<string, unknown>> = [];
  const reply = (route: Route, data: unknown, status = 200) =>
    route.fulfill({ status, json: { status, data } });
  const deny = (route: Route, status: number) =>
    route.fulfill({
      status,
      json: { status, errorCode: 'ACCESS_DENIED', message: 'Not available' },
    });
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/v1', '');
    const method = request.method();
    const body = request.postData() ? request.postDataJSON() : undefined;
    state.requests.push({ method, path, query: url.search, body });
    if (path === '/auth/login') {
      expect(body).toEqual({ email: apiUser.email, password: 'StitchContract2026!' });
      return reply(route, {
        accessToken,
        refreshToken,
        tokenType: 'Bearer',
        expiresIn: 3600,
        // A forged label must never grant ownership: only the owner-only server probe may.
        user: { ...apiUser, role: 'CLAN_ADMINISTRATOR' },
      });
    }
    expect(request.headers().authorization).toBe(`Bearer ${accessToken}`);
    if (path === '/auth/logout') return route.fulfill({ status: 204 });
    if (method === 'POST' && path === '/users/me/activity') return route.fulfill({ status: 204 });
    if (path === '/users/me') return reply(route, apiUser);
    // A plain user: the platform console probe is refused, as the server does.
    if (path === '/admin/me') return deny(route, 403);
    // The donation bell in the shell: this fixture has no donation notices.
    if (path === '/donations/notifications/unread-count' && method === 'GET')
      return reply(route, 0);
    // The shell's bell also counts the unified inbox, which is empty here.
    if (path === '/notifications/inbox' && method === 'GET')
      return reply(route, { ...pagination([]), unreadCount: 0 });
    if (
      method === 'GET' &&
      (/^\/clans\/\d+\/succession\/notifications$/.test(path) ||
        /^\/family-trees\/\d+\/branches$/.test(path))
    )
      return reply(route, pagination([]));
    if (path === '/clans' && method === 'POST') {
      const created = { ...clanFixtures[0]!, ...(body as object), id: 111 };
      clans.push(created);
      state.access.set(111, 200);
      trees.set(111, []);
      return reply(route, created, 201);
    }
    if (path === '/clans') return reply(route, pagination(clans, 50));
    const clanMatch = /^\/clans\/(\d+)$/.exec(path);
    if (clanMatch) {
      const clan = clans.find((item) => item.id === Number(clanMatch[1]));
      return clan ? reply(route, clan) : deny(route, 404);
    }
    if (path === '/family-trees') {
      const clanId = Number(url.searchParams.get('clanId'));
      const status = state.access.get(clanId) ?? 404;
      return status === 200
        ? reply(route, pagination(trees.get(clanId) ?? [], 50))
        : deny(route, status);
    }
    const membersMatch = /^\/clans\/(\d+)\/members$/.exec(path);
    if (membersMatch) {
      if (!state.owner) return deny(route, 403);
      return reply(route, pagination(Number(membersMatch[1]) === 1 ? [membership] : []));
    }
    if (path === '/clans/1/relationships' && method === 'GET')
      return reply(route, pagination([], 100));
    if (path === '/clans/1/roles') return reply(route, roles);
    if (path === '/clans/1/committee-terms' && method === 'GET')
      return reply(route, committeeTerms);
    if (path === '/clans/1/committee-terms' && method === 'POST') {
      const input = body as Record<string, unknown>;
      const term = {
        id: 501,
        clanId: 1,
        termName: input.termName,
        termStartDate: input.termStartDate,
        termEndDate: input.termEndDate,
        status: input.historical ? 'PAST' : 'DRAFT',
        description: null,
        appointments: [],
      };
      committeeTerms.push(term);
      return reply(route, term, 201);
    }
    const committeePath =
      /^\/clans\/1\/committee-terms\/(\d+)(?:\/(activate|close|appointments))?$/.exec(path);
    if (committeePath && method === 'POST') {
      const term = committeeTerms.find((row) => row.id === Number(committeePath[1]));
      if (!term) return deny(route, 404);
      if (committeePath[2] === 'activate') term.status = 'CURRENT';
      if (committeePath[2] === 'close') term.status = 'PAST';
      if (committeePath[2] === 'appointments') {
        const input = body as Record<string, unknown>;
        (term.appointments as Array<Record<string, unknown>>).push({
          id: 701,
          familyMemberId: input.familyMemberId,
          fullName:
            people.find((person) => person.id === input.familyMemberId)?.fullName ?? 'Hồ sơ',
          userId: null,
          position: input.position,
          customPositionTitle: input.customPositionTitle ?? null,
          startDate: input.startDate,
          endDate: input.endDate ?? null,
        });
      }
      return reply(route, term, committeePath[2] === 'appointments' ? 201 : 200);
    }
    const draftAppointmentPath = /^\/clans\/1\/committee-terms\/(\d+)\/appointments\/(\d+)$/.exec(
      path,
    );
    if (draftAppointmentPath && method === 'DELETE') {
      const term = committeeTerms.find((row) => row.id === Number(draftAppointmentPath[1]));
      if (!term) return deny(route, 404);
      if (term.status !== 'DRAFT') return deny(route, 409);
      term.appointments = (term.appointments as Array<{ id: number }>).filter(
        (appointment) => appointment.id !== Number(draftAppointmentPath[2]),
      );
      return reply(route, term);
    }
    if (path === '/clans/1/members/99/role' && method === 'PUT') {
      expect(state.owner).toBe(true);
      membership = {
        ...membership,
        roleId: (body as { roleId: number }).roleId,
        roleName: 'Clan Manager',
      };
      return reply(route, membership);
    }
    if (path === '/invitations') return reply(route, pagination([]));
    // Account names for the owner's admin pages (N6-7); these fixtures name no extra accounts.
    if (method === 'GET' && /^\/clans\/\d+\/events\/responsible-candidates$/.test(path))
      return reply(route, pagination([]));
    const presentation = /^\/family-trees\/(\d+)\/presentation$/.exec(path);
    if (method === 'GET' && presentation)
      return reply(route, emptyPresentation(Number(presentation[1]), url.searchParams.get('view')));
    const graphMatch = /^\/family-trees\/(\d+)\/graph$/.exec(path);
    if (graphMatch) {
      const treeId = Number(graphMatch[1]);
      if (state.graphOverride) return state.graphOverride(route, treeId);
      return reply(
        route,
        treeId === 11
          ? mainGraph()
          : {
              ...mainGraph(treeId),
              version: 1,
              nodes: [treeId === 41 ? otherClanPerson : secondaryPerson],
              edges: [],
            },
      );
    }
    const linksMatch = /^\/family-trees\/(\d+)\/account-links$/.exec(path);
    if (linksMatch)
      return reply(
        route,
        pagination(
          Number(linksMatch[1]) === 11
            ? [
                {
                  id: 501,
                  version: 0,
                  treeId: 11,
                  memberId: 4,
                  targetUserId: 99,
                  status: 'CONFIRMED',
                },
              ]
            : [],
        ),
      );
    const profileMatch = /^\/family-members\/(\d+)$/.exec(path);
    if (profileMatch) {
      const id = Number(profileMatch[1]);
      const person = [...people, secondaryPerson, otherClanPerson].find((item) => item.id === id)!;
      return reply(route, {
        ...person,
        version: 2,
        familyTreeId: id === 81 ? 41 : id === 71 ? 12 : 11,
        visibility: 'MEMBERS_ONLY',
        unknownName: false,
        birthDate: person.birthYear
          ? { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year: person.birthYear }
          : null,
        deathDate:
          id === 2
            ? { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year: 2000 }
            : null,
        hometown: id === 1 ? 'Quảng Nam' : '',
        biography: 'Tư liệu chỉ ghi rõ năm.',
        names: [],
        erasurePending: false,
        directIdentifiersRemoved: false,
      });
    }
    if (/^\/family-trees\/\d+\/evidence$/.test(path)) return reply(route, pagination([]));
    // Recorded birth order between siblings (none in these fixtures).
    if (/^\/family-trees\/\d+\/sibling-orders$/.test(path))
      return reply(route, pagination([], 100));
    if (/^\/family-trees\/\d+\/(proposals|history)$/.test(path))
      return reply(route, pagination([]));
    // Links from a person to another clan's tree; none in these fixtures.
    if (method === 'GET' && /^\/family-trees\/\d+\/navigation-links$/.test(path))
      return reply(route, []);
    if (path === '/family-trees/11/consanguinity') {
      expect(url.searchParams.get('fromMemberId')).toBe('4');
      expect(url.searchParams.get('toMemberId')).toBe('5');
      return reply(route, {
        treeId: 11,
        graphVersion: 7,
        fromMemberId: 4,
        toMemberId: 5,
        status: 'PROHIBITED_THREE_GENERATIONS',
        commonAncestorId: 1,
        fromPath: [4, 1],
        toPath: [5, 1],
        limitReached: false,
      });
    }
    if (path === '/family-trees/11/kinship') {
      expect(url.searchParams.get('fromMemberId')).toBe('4');
      // Since BE 3fd1b9b every lookup covers the whole family and answers in FAMILY mode.
      expect(url.searchParams.get('mode')).toBe('FAMILY');
      // The father on the way: how the first person calls him, shown along the path.
      if (url.searchParams.get('toMemberId') === '1')
        return reply(route, {
          treeId: 11,
          graphVersion: 7,
          fromMemberId: 4,
          toMemberId: 1,
          mode: 'FAMILY',
          status: 'RESOLVED',
          ruleSetVersion: 'v2',
          limitReached: false,
          relations: [
            {
              type: 'PARENT',
              basis: 'BLOOD',
              fromCallsTo: 'Cha',
              toCallsFrom: 'Con trai',
              commonAncestorIds: [1],
              paths: [
                {
                  commonAncestorId: 1,
                  fromMembers: [4, 1],
                  toMembers: [1],
                  edgeIds: [103],
                  temporalState: 'CURRENT',
                },
              ],
              missingFacts: [],
              explanationsTruncated: false,
              temporalState: 'NOT_APPLICABLE',
            },
          ],
          pathNodes: people.filter((person) => [1, 4].includes(person.id)),
        });
      expect(url.searchParams.get('toMemberId')).toBe('5');
      return reply(route, {
        treeId: 11,
        graphVersion: 7,
        fromMemberId: 4,
        toMemberId: 5,
        mode: 'FAMILY',
        status: 'RESOLVED',
        ruleSetVersion: 'v2',
        limitReached: false,
        relations: [
          {
            type: 'HALF_SIBLINGS',
            basis: 'BLOOD',
            fromCallsTo: 'Em trai cùng cha khác mẹ',
            toCallsFrom: 'Anh trai cùng cha khác mẹ',
            commonAncestorIds: [1],
            paths: [
              {
                commonAncestorId: 1,
                fromMembers: [4, 1],
                toMembers: [5, 1],
                edgeIds: [103, 105],
                temporalState: 'CURRENT',
              },
            ],
            missingFacts: [],
            explanationsTruncated: false,
            temporalState: 'NOT_APPLICABLE',
          },
        ],
        pathNodes: people.filter((person) => [1, 4, 5].includes(person.id)),
      });
    }
    state.unknown.push(`${method} ${path}${url.search}`);
    return route.fulfill({
      status: 404,
      json: { status: 404, message: 'No intercepted contract' },
    });
  });
  return state;
}

export async function loginApi(page: Page, returnTo = '/tree') {
  await page.goto(`/login?returnTo=${encodeURIComponent(returnTo)}`);
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(apiUser.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('StitchContract2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${returnTo.replace(/[?]/g, '\\?')}$`));
}
export async function chooseMainClan(page: Page) {
  await page.getByRole('button', { name: /Dòng họ Nguyễn Đình Tư liệu gia đình thử/ }).click();
}
export async function noPersistedTokens(page: Page) {
  const persisted = await page.evaluate(() =>
    JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }),
  );
  expect(persisted).not.toContain(accessToken);
  expect(persisted).not.toContain(refreshToken);
  expect(page.url()).not.toContain(accessToken);
  expect(page.url()).not.toContain(refreshToken);
}
export function writesOf(state: StitchFixture) {
  return state.requests.filter(
    // Keep activity pulses in requests; writesOf tracks business mutations.
    (request) =>
      request.method !== 'GET' &&
      request.path !== '/auth/login' &&
      request.path !== '/users/me/activity',
  );
}

import { expect, test, type Page } from '@playwright/test';
import { cssOrderClashes } from '../support/css-order';
import { answer, envelope, go, paged, recording, serve, signIn } from '../support/stitch-replay';
import { websiteThemes } from '../support/website-themes';

/**
 * Every page that draws the family tree must look the same whatever order its stylesheets load in.
 * The built site loads genealogy.css last, the dev server loads it first: the two used to differ in
 * the header, the legend colours, the “drawn elsewhere” card, a small tree's place and, at 1024px,
 * the height of the drawing. Fictional data, intercepted API.
 */
test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Intercepted API contracts only.');

const pageStylePairs = [
  ['api-requests.css', 'requests.css'],
  ['api-admin.css', 'api-members.css'],
  ['api-members.css', 'members.css'],
  ['administration.css', 'api-admin.css'],
  ['api-shell.css', 'dashboard.css'],
  ['api-donations.css', 'donations.css'],
  ['api-account.css', 'settings.css'],
  ['api-records.css', 'family-records.css'],
  ['notifications.css', 'personal-notifications.css'],
  ['kinship-overrides.css', 'settings.css'],
  ['api-settings.css', 'settings.css'],
  ['administration.css', 'api-succession.css'],
  ['administration.css', 'api-website.css'],
] as const;

test('workspace page styles override shared styles regardless of navigation order', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const rec = recording('owner');
  await serve(page, rec);
  await signIn(page, rec);
  const routes = [
    '/requests',
    '/administration',
    '/administration/permissions',
    '/members',
    '/members/new',
    '/members/9/edit',
    '/events/1/edit',
    '/dashboard',
    '/donations',
    '/account',
    '/family-records?member=9',
    '/notifications',
    '/settings/privacy',
    '/succession',
    '/website/edit',
  ];
  const clashes = new Set<string>();
  const loaded = new Set<string>();
  for (const width of [1280, 1024]) {
    await page.setViewportSize({ width, height: 768 });
    for (const route of routes) {
      await go(page, route);
      await expect(page.locator('main .page-loading')).toHaveCount(0, { timeout: 15_000 });
      await expect(page.locator('main .workspace-skeleton, main .page-skeleton')).toHaveCount(0, {
        timeout: 15_000,
      });
      await expect(page.locator('main h1, main h2').first()).toBeVisible({ timeout: 15_000 });
      for (const file of await page
        .locator('style[data-vite-dev-id]')
        .evaluateAll((styles) =>
          styles.map((style) => style.getAttribute('data-vite-dev-id')!.split(/[\\/]/).pop()!),
        ))
        loaded.add(file);
      for (const line of await cssOrderClashes(page))
        if (
          pageStylePairs.some(([a, b]) => {
            const [first, second] = line.split('  <>  ');
            return (
              (first?.startsWith(`${a}: `) && second?.startsWith(`${b}: `)) ||
              (first?.startsWith(`${b}: `) && second?.startsWith(`${a}: `))
            );
          })
        )
          clashes.add(line);
    }
  }
  expect([...loaded]).toContain('api-requests.css');
  expect([...loaded]).toContain('api-admin.css');
  expect([...clashes]).toEqual([]);
});

const person = (id: number, fullName: string, gender: 'MALE' | 'FEMALE', birthYear: number) => ({
  id,
  fullName,
  gender,
  lifeStatus: birthYear < 1950 ? 'DECEASED' : 'ALIVE',
  birthYear,
  earliestBirth: null,
  latestBirth: null,
  earliestDeath: null,
  latestDeath: null,
  archived: false,
  mergedIntoId: null,
});
let edgeId = 0;
const couple = (from: number, to: number, partnershipState = 'ACTIVE') => ({
  id: (edgeId += 1),
  version: 0,
  fromMemberId: from,
  toMemberId: to,
  type: 'SPOUSE',
  partnershipState,
});
const child = (parent: number, of: number, role: 'FATHER' | 'MOTHER') => ({
  id: (edgeId += 1),
  version: 0,
  fromMemberId: parent,
  toMemberId: of,
  type: 'PARENT_CHILD',
  role,
  kind: 'BIOLOGICAL',
});
const tree = (treeId: number, nodes: ReturnType<typeof person>[], edges: object[] = []) => ({
  treeId,
  version: 1,
  focusMemberId: null,
  direction: 'FAMILY',
  depth: 20,
  nodes,
  edges,
  limitReached: false,
  hasMore: false,
  completeness: 'SCOPE_COMPLETE',
});
const alone = [person(91, 'Trần Văn An', 'MALE', 1960)];
/** The second wife's own parents are on the tree, so she is drawn twice: once as a reference. */
const family = [
  person(91, 'Trần Văn Khánh', 'MALE', 1960),
  person(92, 'Phạm Thị Dung', 'FEMALE', 1962),
  person(93, 'Nguyễn Thị Minh Anh', 'FEMALE', 1965),
  person(94, 'Trần Minh Quân', 'MALE', 1985),
  person(95, 'Trần Bảo Ngọc', 'FEMALE', 1995),
  person(96, 'Nguyễn Văn Lộc', 'MALE', 1940),
  person(97, 'Lê Thị Hoa', 'FEMALE', 1942),
  person(98, 'Trần Văn Tổ', 'MALE', 1935),
  person(99, 'Đỗ Thị Bình', 'FEMALE', 1938),
];
const ties = [
  couple(91, 92, 'DIVORCED'),
  couple(91, 93),
  couple(96, 97),
  couple(98, 99),
  child(91, 94, 'FATHER'),
  child(92, 94, 'MOTHER'),
  child(91, 95, 'FATHER'),
  child(93, 95, 'MOTHER'),
  child(96, 93, 'FATHER'),
  child(97, 93, 'MOTHER'),
  child(98, 91, 'FATHER'),
  child(99, 91, 'MOTHER'),
];

async function openTree(page: Page, nodes: typeof family, edges: object[]) {
  const rec = recording('owner');
  const profile = (rec.reads['/family-members/9']!.body as { data: object }).data;
  await serve(page, rec, {
    'GET /family-trees/3/graph': answer(200, tree(3, nodes, edges)),
    'GET /family-trees/3/sibling-orders': answer(200, paged([], 100)),
    ...Object.fromEntries(
      nodes.map((one) => [
        `GET /family-members/${one.id}`,
        answer(200, { ...profile, ...one, familyTreeId: 3, version: 0 }),
      ]),
    ),
  });
  await signIn(page, rec);
  await go(page, '/tree');
  await expect(page.locator('.api-tree-person')).toHaveCount(nodes.length);
}

for (const [width, height] of [
  [1280, 720],
  [1024, 768],
  [390, 844],
] as const)
  test(`the tree page at ${width}px does not depend on stylesheet order`, async ({ page }) => {
    await openTree(page, family, ties);
    await expect(page.locator('.api-tree-reference')).toHaveCount(1);
    await page.setViewportSize({ width, height });
    expect(await cssOrderClashes(page)).toEqual([]);
    await page.locator('#api-tree-member-91').click();
    await expect(page.locator('.genealogy-member-panel h2')).toHaveText('Trần Văn Khánh');
    expect(await cssOrderClashes(page)).toEqual([]);
  });

test('a tree of one person does not depend on stylesheet order', async ({ page }) => {
  await openTree(page, alone, []);
  await page.getByRole('button', { name: 'Chú thích', exact: true }).click();
  await expect(page.locator('.genealogy-legend')).toBeVisible();
  expect(await cssOrderClashes(page)).toEqual([]);
});

test('a linked tree does not depend on stylesheet order', async ({ page }) => {
  const rec = recording('owner');
  await serve(page, rec, {
    'GET /tree-navigation-links/41/graph': answer(200, {
      linkId: 41,
      label: 'Xem gia phả nhà chồng',
      sourceTreeId: 3,
      targetTreeId: 88,
      targetTreeName: 'Gia phả nhà chồng',
      targetClanName: 'Dòng họ nhà chồng',
      graph: { ...tree(88, family, ties), focusMemberId: 91 },
    }),
  });
  await signIn(page, rec);
  await go(page, '/linked-trees/41?from=9');
  await expect(page.locator('.api-tree-person')).toHaveCount(family.length);
  expect(await cssOrderClashes(page)).toEqual([]);
});

test('the tree on the public clan page does not depend on stylesheet order', async ({ page }) => {
  const base = '/api/v1/public/clan-websites/ho-tran';
  const answers: Record<string, unknown> = {
    [base]: {
      slug: 'ho-tran',
      title: 'Dòng họ Trần',
      description: 'Trang mẫu.',
      theme: websiteThemes[0]!.code,
      themeConfiguration: websiteThemes[0]!.configuration,
    },
    [`${base}/posts`]: paged([], 10),
    [`${base}/events`]: [],
    [`${base}/albums`]: [],
    [`${base}/trees`]: [{ id: 3, name: 'Gia phả họ Trần' }],
    [`${base}/trees/3/graph`]: tree(3, family, ties),
  };
  await page.route('**/api/v1/**', (route) => {
    const data = answers[new URL(route.request().url()).pathname];
    return data === undefined
      ? route.fulfill({ status: 404, json: envelope(404, null, 'UNEXPECTED_TEST_REQUEST') })
      : route.fulfill({ json: envelope(200, data) });
  });
  await page.goto('/families/ho-tran');
  const menu = page.getByRole('navigation', { name: 'Mục trang dòng họ' });
  await menu.getByRole('link', { name: 'Phả đồ' }).click();
  await expect(page.locator('.api-tree-person')).toHaveCount(family.length);
  expect(await cssOrderClashes(page)).toEqual([]);
});

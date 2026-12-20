import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  answer,
  go,
  paged,
  recording,
  serve,
  signIn,
  type Handler,
} from '../support/stitch-replay';
import { chooseMainClan, loginApi, stitchContracts } from '../support/stitch-api-fixture';

/**
 * Changing screens (đợt 5): every route change is a view transition — the screen being left
 * fades out under the new one — and a person's portrait and name, an event's or a post's title
 * travel from the card to their place on the next screen and back. With reduced motion the
 * change is instant; a browser without view transitions changes screens as before.
 * Replayed over the recorded clan.
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Isolated API-mode contract tests replayed from recorded fixtures, not live backend evidence.',
);
test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });

type Seen = {
  animations: { pseudo: string; name: string; duration: number }[];
  error?: string;
  finished?: boolean;
};

/** Notes every view transition the page starts: what moved, with which animation, and how it ended. */
const watchTransitions = (page: Page) =>
  page.addInitScript(() => {
    const seen: Seen[] = [];
    (window as unknown as { __vt: Seen[] }).__vt = seen;
    const start = Document.prototype.startViewTransition;
    if (!start) return;
    Document.prototype.startViewTransition = function (this: Document, ...args) {
      const transition = start.apply(this, args as never);
      const entry: Seen = { animations: [] };
      seen.push(entry);
      transition.ready.then(
        () => {
          entry.animations = document
            .getAnimations()
            .filter((item) =>
              ((item.effect as KeyframeEffect).pseudoElement ?? '').startsWith('::view-transition'),
            )
            .map((item) => ({
              pseudo: (item.effect as KeyframeEffect).pseudoElement ?? '',
              name: (item as CSSAnimation).animationName ?? '',
              duration: Number((item.effect as KeyframeEffect).getTiming().duration) || 0,
            }));
        },
        (error: unknown) => (entry.error = String(error)),
      );
      transition.finished.then(
        () => (entry.finished = true),
        () => undefined,
      );
      return transition;
    };
  });
const seenSoFar = (page: Page) => page.evaluate(() => (window as unknown as { __vt: Seen[] }).__vt);
/** Waits until every view transition started so far has played through. */
async function settled(page: Page) {
  await expect
    .poll(async () => (await seenSoFar(page)).every((seen) => seen.finished || seen.error))
    .toBe(true);
  return (await seenSoFar(page)).length;
}
/**
 * The view transition an action starts, once the browser has set it up and played it through.
 * Transitions still running from earlier steps are let finish first, so they are never mistaken
 * for this one.
 */
async function transitionOf(page: Page, action: () => Promise<void>) {
  const before = await settled(page);
  await action();
  let entry: Seen | undefined;
  await expect
    .poll(async () => {
      entry = (await seenSoFar(page))[before];
      return Boolean(entry && (entry.finished || entry.error));
    })
    .toBe(true);
  return entry!;
}
const groups = (entry: Seen) =>
  entry.animations
    .filter((item) => item.pseudo.startsWith('::view-transition-group('))
    .map((item) => item.pseudo.slice('::view-transition-group('.length, -1));

/**
 * Points at a link the way a person does before clicking, and waits until what it warmed (the
 * next screen's code, its data) has arrived and settled.
 */
async function pointAt(page: Page, link: Locator) {
  let pending = 0;
  let changed = Date.now();
  const begin = () => ((pending += 1), (changed = Date.now()));
  const end = () => ((pending -= 1), (changed = Date.now()));
  page.on('request', begin);
  page.on('requestfinished', end);
  page.on('requestfailed', end);
  await link.hover();
  changed = Date.now();
  await expect
    .poll(() => pending <= 0 && Date.now() - changed > 250, { intervals: [50] })
    .toBe(true);
  page.off('request', begin);
  page.off('requestfinished', end);
  page.off('requestfailed', end);
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}

async function open(
  page: Page,
  handlers: Record<string, Handler> = {},
  role: 'owner' | 'member' = 'owner',
) {
  await watchTransitions(page);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const rec = recording(role);
  const traffic = await serve(page, rec, handlers);
  await signIn(page, rec);
  return { traffic, errors };
}

test('a portrait and a name travel from the list to the profile and back', async ({ page }) => {
  const { traffic, errors } = await open(page);
  await go(page, '/members');
  const person = page.locator('a.members-table-person[href="/members/9"]');
  // Pointing at a person warms their profile, so it opens ready to receive the portrait.
  expect(traffic.calls.some((call) => call.path === '/family-members/9')).toBe(false);
  await pointAt(page, person);
  expect(traffic.calls.some((call) => call.path === '/family-members/9')).toBe(true);
  let entry = await transitionOf(page, () => person.click());
  expect(entry.error).toBeUndefined();
  expect(groups(entry)).toEqual(expect.arrayContaining(['vl-portrait-9', 'vl-person-9']));
  const morph = entry.animations.find(
    (item) => item.pseudo === '::view-transition-group(vl-portrait-9)',
  );
  expect(morph?.duration).toBe(420);
  // The list being left fades out under the profile.
  expect(entry.animations.map((item) => item.name)).toContain('vl-fade-out');
  const profile = page.locator('.member-profile');
  await expect(profile.getByRole('heading', { level: 1 })).toHaveText('Lê Đình Hòa');
  await expect(profile.locator('.avatar')).toBeVisible();
  // Back to the list: the portrait goes home.
  const back = page.getByRole('link', { name: 'Tất cả thành viên' });
  await pointAt(page, back);
  entry = await transitionOf(page, () => back.click());
  expect(entry.error).toBeUndefined();
  expect(groups(entry)).toEqual(expect.arrayContaining(['vl-portrait-9', 'vl-person-9']));
  await expect(person).toBeVisible();
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

test('an event title travels from the dashboard to the event page', async ({ page }) => {
  const { traffic, errors } = await open(page);
  const upcoming = page.locator('.dashboard-events a[href="/events/1"]');
  await pointAt(page, upcoming);
  expect(traffic.calls.some((call) => call.path === '/clans/3/events/1')).toBe(true);
  const entry = await transitionOf(page, () => upcoming.click());
  expect(entry.error).toBeUndefined();
  expect(groups(entry)).toContain('vl-event-1');
  await expect(page.getByRole('heading', { level: 1, name: 'Giỗ cụ Lê Đình Thuận' })).toBeVisible();
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

/** A published clan page with one post (the recorded clan had not published its page). */
const post = {
  slug: 'thu-ngo-ban-lien-lac',
  title: 'Thư ngỏ của Ban liên lạc họ Lê Đình',
  excerpt: 'Kính gửi bà con trong họ.',
  publishedAt: '2026-10-22T03:19:34.025342Z',
};
const publishedSite: Record<string, Handler> = {
  'GET /clans/3/website/content': answer(200, {
    slug: 'ho-le-dinh-trinh-dien',
    title: 'Họ Lê Đình — Tiên Điền',
    description: 'Trang nội bộ của dòng họ.',
    theme: 'DEFAULT',
  }),
  'GET /clans/3/website/content/posts': answer(200, paged([post], 10)),
  [`GET /clans/3/website/content/posts/${post.slug}`]: answer(200, {
    ...post,
    content: 'Ban liên lạc xin thông báo lịch họp họ đầu xuân.',
  }),
};

test('a post title travels from the clan page to the article', async ({ page }) => {
  const { traffic, errors } = await open(page, publishedSite);
  await go(page, '/website');
  const card = page.getByRole('link', { name: new RegExp(post.title) });
  await pointAt(page, card);
  expect(traffic.calls.some((call) => call.path.endsWith(`/posts/${post.slug}`))).toBe(true);
  const entry = await transitionOf(page, () => card.click());
  expect(entry.error).toBeUndefined();
  expect(groups(entry)).toContain(`vl-post-${post.slug}`);
  // The clan page and the article change like two screens: the page fades out under it.
  expect(entry.animations.map((item) => item.name)).toContain('vl-fade-out');
  await expect(page.getByRole('heading', { level: 1, name: post.title })).toBeVisible();
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

test('a member’s dashboard post opens with its title travelling to the article', async ({
  page,
}) => {
  const { traffic, errors } = await open(page, publishedSite, 'member');
  const link = page.locator(`.dashboard-activity a[href="/website?post=${post.slug}"]`);
  // Pointing at the post warms the clan page it opens in, and the post itself.
  await pointAt(page, link);
  expect(traffic.calls.some((call) => call.path === '/clans/3/website/content')).toBe(true);
  expect(traffic.calls.some((call) => call.path.endsWith(`/posts/${post.slug}`))).toBe(true);
  const entry = await transitionOf(page, () => link.click());
  expect(entry.error).toBeUndefined();
  expect(groups(entry)).toContain(`vl-post-${post.slug}`);
  await expect(page.getByRole('heading', { level: 1, name: post.title })).toBeVisible();
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

test('moving to another clan fades out the screen being left; the first clan opens at once', async ({
  page,
}) => {
  await watchTransitions(page);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const state = await stitchContracts(page);
  await loginApi(page);
  await chooseMainClan(page);
  await expect(page.locator('.api-tree-person')).toHaveCount(6);
  await page.getByRole('button', { name: /^Dòng họ đang xem Dòng họ Nguyễn Đình$/ }).click();
  const chooser = page.getByRole('dialog', { name: 'Chọn dòng họ', exact: true });
  const entry = await transitionOf(page, () =>
    chooser.getByRole('button', { name: /Dòng họ Trần Một dòng họ khác/ }).click(),
  );
  expect(entry.error).toBeUndefined();
  expect(entry.animations.map((item) => item.name)).toContain('vl-fade-out');
  await expect(chooser).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Dòng họ đang xem Dòng họ Trần$/ })).toBeVisible();
  await expect(page.locator('.api-tree-person')).toContainText('Trần Văn Hùng');
  expect(errors).toEqual([]);
  expect(state.unknown).toEqual([]);
});

test('every change of screen is a transition; asking for reduced motion stills it at once', async ({
  page,
}) => {
  const { traffic, errors } = await open(page);
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
  const entry = await transitionOf(page, () =>
    nav.getByRole('link', { name: 'Thành viên gia phả' }).click(),
  );
  expect(entry.error).toBeUndefined();
  expect(entry.animations.map((item) => item.name)).toContain('vl-fade-out');
  await expect(page.getByRole('heading', { name: 'Danh sách thành viên' })).toBeVisible();
  // The preference changes while the list is open: leaving it moves nothing.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const before = await settled(page);
  await nav.getByRole('link', { name: 'Bảng điều khiển' }).click();
  await expect(page.getByRole('heading', { name: /Chào bạn/ })).toBeVisible();
  await settled(page);
  for (const seen of (await seenSoFar(page)).slice(before)) {
    expect(seen.error).toBeUndefined();
    expect(seen.animations.filter((item) => item.duration > 0)).toEqual([]);
  }
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

test('with reduced motion no view transition is started at all', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { traffic, errors } = await open(page);
  await go(page, '/members');
  const person = page.locator('a.members-table-person[href="/members/9"]');
  await pointAt(page, person);
  await person.click();
  await expect(page.locator('.member-profile').getByRole('heading', { level: 1 })).toHaveText(
    'Lê Đình Hòa',
  );
  await page.getByRole('link', { name: 'Tất cả thành viên' }).click();
  await expect(person).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('button', { name: 'Hoạt động dòng họ' })
    .click();
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Sự kiện dòng họ' })
    .click();
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  // The screens simply change; nothing is pictured or moved.
  expect(await seenSoFar(page)).toEqual([]);
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('main *')].some(
        (element) => element.style.viewTransitionName,
      ),
    ),
  ).toBe(false);
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

test('without view transitions the screens change as before', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Document.prototype as { startViewTransition?: unknown }).startViewTransition;
  });
  const { traffic, errors } = await open(page);
  expect(await page.evaluate(() => 'startViewTransition' in document)).toBe(false);
  await go(page, '/members');
  await page.locator('a.members-table-person[href="/members/9"]').click();
  await expect(page.locator('.member-profile').getByRole('heading', { level: 1 })).toHaveText(
    'Lê Đình Hòa',
  );
  await page.getByRole('link', { name: 'Tất cả thành viên' }).click();
  await expect(page.getByRole('heading', { name: 'Danh sách thành viên' })).toBeVisible();
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

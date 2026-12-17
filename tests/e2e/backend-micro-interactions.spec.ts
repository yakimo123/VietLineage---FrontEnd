import { expect, test, type Locator, type Page } from '@playwright/test';
import { answer, go, paged, recording, serve, signIn } from '../support/stitch-replay';

/**
 * Micro-interactions (đợt 7): the highlight of a tab or filter group glides to the new choice;
 * buttons give under the pointer and spring back; a checkbox draws its tick; a switch knob has
 * some weight; showcase cards catch a warm light under the mouse. At rest every control looks as
 * before, and with reduced motion none of it moves. Replayed over the recorded clan.
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Isolated API-mode contract tests replayed from recorded fixtures, not live backend evidence.',
);
test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });

const GREEN = 'rgb(1, 45, 29)';
const GOLD = 'rgb(198, 146, 46)';
const SOFT_GREEN = 'rgb(237, 242, 233)';
const CLEAR = 'rgba(0, 0, 0, 0)';

async function open(page: Page, path: string) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const rec = recording('owner');
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
  });
  await signIn(page, rec);
  if (path !== '/dashboard') await go(page, path);
  return { traffic, errors };
}

type Frame = {
  x: number;
  width: number;
  opacity: number;
  background: string;
  underline: string;
  gliding: boolean;
  /** The chosen option's own background and underline in that frame. */
  own: string;
  ownUnderline: string;
};

/** Records every frame of a group from now on: where its pill is and what the options paint. */
async function filmGroup(group: Locator) {
  await group.evaluate((element) => {
    const pill = element.querySelector<HTMLElement>(':scope > .vl-glide');
    const frames: Frame[] = [];
    (window as unknown as { frames_: Frame[] }).frames_ = frames;
    const shoot = () => {
      if (!pill) return;
      const box = pill.getBoundingClientRect();
      const look = getComputedStyle(pill);
      const chosen = element.querySelector<HTMLElement>(
        ':scope > [aria-pressed="true"], :scope > [aria-checked="true"], :scope > [aria-selected="true"]',
      );
      const own = chosen ? getComputedStyle(chosen) : null;
      frames.push({
        x: box.x,
        width: box.width,
        opacity: Number(look.opacity),
        background: look.backgroundColor,
        underline: `${look.borderBottomWidth} ${look.borderBottomColor}`,
        gliding: element.hasAttribute('data-gliding'),
        own: own?.backgroundColor ?? '',
        ownUnderline: own ? `${own.borderBottomWidth} ${own.borderBottomColor}` : '',
      });
      if (frames.length < 90) requestAnimationFrame(shoot);
    };
    requestAnimationFrame(shoot);
  });
  return async () => {
    await expect
      .poll(() =>
        group.page().evaluate(() => (window as unknown as { frames_: Frame[] }).frames_.length),
      )
      .toBeGreaterThanOrEqual(90);
    return group.page().evaluate(() => (window as unknown as { frames_: Frame[] }).frames_);
  };
}

const left = async (option: Locator) => (await option.boundingBox())!.x;

test('the highlight of a segmented choice glides to the new option and hands back at rest', async ({
  page,
}) => {
  const { errors, traffic } = await open(page, '/relationships');
  const group = page.locator('.relationship-view-tabs');
  const pill = group.locator('.vl-glide');
  const people = group.getByRole('button', { name: 'Quan hệ giữa hai người' });
  const generations = group.getByRole('button', { name: 'Tra cứu Đời & Thế hệ' });
  // At rest the pill is not seen and the chosen option paints its own highlight.
  await expect(group).toHaveAttribute('data-glide', '');
  await expect(pill).toHaveAttribute('aria-hidden', 'true');
  await expect(pill).toHaveCSS('opacity', '0');
  await expect(people).toHaveCSS('background-color', GREEN);
  const from = await left(people);
  const film = await filmGroup(group);
  await generations.click();
  const frames = await film();
  const to = await left(generations);
  const flight = frames.filter((frame) => frame.gliding);
  expect(flight.length).toBeGreaterThan(5);
  for (const frame of flight) {
    // In flight the pill carries the chosen option's own look; the option itself stays clear.
    expect(frame.opacity).toBe(1);
    expect(frame.background).toBe(GREEN);
    expect(frame.own).toBe(CLEAR);
  }
  // It travels through the space between the two options and reaches (a spring: slightly
  // passes) the new one.
  expect(flight.some((frame) => frame.x > from + 10 && frame.x < to - 10)).toBe(true);
  expect(Math.max(...flight.map((frame) => frame.x))).toBeGreaterThanOrEqual(to - 0.5);
  // Then the option takes its highlight back and the pill steps away.
  await expect(group).not.toHaveAttribute('data-gliding');
  await expect(generations).toHaveCSS('background-color', GREEN);
  await expect(pill).toHaveCSS('opacity', '0');
  await expect(page).toHaveURL(/view=generations/);
  expect(errors).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

test('an underlined tab row slides its underline (and soft background) to the new tab', async ({
  page,
}) => {
  const { errors } = await open(page, '/members/9');
  const group = page.locator('.member-detail-tabs');
  const overview = group.getByRole('tab', { name: 'Hồ sơ' });
  const timeline = group.getByRole('tab', { name: 'Dòng thời gian' });
  await expect(overview).toHaveAttribute('aria-selected', 'true');
  await expect(overview).toHaveCSS('border-bottom-color', GOLD);
  const film = await filmGroup(group);
  await timeline.click();
  const frames = await film();
  const flight = frames.filter((frame) => frame.gliding);
  expect(flight.length).toBeGreaterThan(5);
  for (const frame of flight) {
    expect(frame.background).toBe(SOFT_GREEN);
    expect(frame.underline).toBe(`3px ${GOLD}`);
    expect(frame.ownUnderline).toBe(`3px ${CLEAR}`);
  }
  // The pill grows from the short label to the long one while it moves.
  const widths = flight.map((frame) => Math.round(frame.width));
  expect(Math.max(...widths)).toBeGreaterThan(Math.min(...widths) + 20);
  await expect(group).not.toHaveAttribute('data-gliding');
  await expect(timeline).toHaveCSS('border-bottom-color', GOLD);
  await expect(timeline).toHaveCSS('background-color', SOFT_GREEN);
  await expect(page.getByRole('tabpanel')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a moving choice settles immediately when reduced motion is enabled and stays still afterwards', async ({
  page,
}) => {
  const { errors } = await open(page, '/relationships');
  const group = page.locator('.relationship-view-tabs');
  const generations = group.getByRole('button', { name: 'Tra cứu Đời & Thế hệ' });
  const people = group.getByRole('button', { name: 'Quan hệ giữa hai người' });
  // Hold a genuine WAAPI flight in its middle so this checks cancellation, rather than relying
  // on the machine completing the preference change within the normal 360 ms flight.
  await group.evaluate((element) => {
    const pill = element.querySelector<HTMLElement>('.vl-glide')!;
    const animate = pill.animate.bind(pill);
    pill.animate = (...args: Parameters<HTMLElement['animate']>) => {
      const animation = animate(...args);
      animation.pause();
      animation.currentTime = 100;
      return animation;
    };
  });
  await generations.click();
  await expect(group).toHaveAttribute('data-gliding');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(group).not.toHaveAttribute('data-gliding');
  await expect(generations).toHaveCSS('background-color', GREEN);
  await expect
    .poll(() => group.locator('.vl-glide').evaluate((pill) => pill.getAnimations().length))
    .toBe(0);
  await people.click();
  await expect(people).toHaveAttribute('aria-pressed', 'true');
  await expect(group).not.toHaveAttribute('data-gliding');
  await expect
    .poll(() => group.locator('.vl-glide').evaluate((pill) => pill.getAnimations().length))
    .toBe(0);
  await expect(people).toHaveCSS('background-color', GREEN);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await generations.click();
  await expect(generations).toHaveAttribute('aria-pressed', 'true');
  await expect(group).toHaveAttribute('data-gliding');
  expect(errors).toEqual([]);
});

test('resizing a group during a flight restores the selected option instead of leaving an offset pill', async ({
  page,
}) => {
  const { errors } = await open(page, '/relationships');
  const group = page.locator('.relationship-view-tabs');
  await group.evaluate((element) => {
    const pill = element.querySelector<HTMLElement>('.vl-glide')!;
    const animate = pill.animate.bind(pill);
    pill.animate = (...args: Parameters<HTMLElement['animate']>) => {
      const animation = animate(...args);
      animation.pause();
      animation.currentTime = 100;
      return animation;
    };
  });
  const generations = group.getByRole('button', { name: 'Tra cứu Đời & Thế hệ' });
  await generations.click();
  await expect(group).toHaveAttribute('data-gliding');
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect(group).not.toHaveAttribute('data-gliding');
  await expect(generations).toHaveCSS('background-color', GREEN);
  await expect
    .poll(() => group.locator('.vl-glide').evaluate((pill) => pill.getAnimations().length))
    .toBe(0);
  expect(errors).toEqual([]);
});

test('buttons give under the pointer and spring back when let go', async ({ page }) => {
  await open(page, '/members');
  const add = page.locator('main').getByRole('link', { name: 'Thêm thành viên' }).first();
  await expect(add).toHaveClass(/button/);
  await expect(add).toHaveCSS('scale', 'none');
  await expect
    .poll(() => add.evaluate((element) => getComputedStyle(element).transitionTimingFunction))
    .toMatch(/linear\(/);
  await add.hover();
  await page.mouse.down();
  await expect(add).toHaveCSS('scale', '0.97');
  // Every frame from now on: how big the button is.
  await add.evaluate((element) => {
    const sizes: number[] = [];
    (window as unknown as { sizes_: number[] }).sizes_ = sizes;
    const measure = () => {
      const scale = getComputedStyle(element).scale;
      sizes.push(scale === 'none' ? 1 : Number(scale));
      if (sizes.length < 120) requestAnimationFrame(measure);
    };
    requestAnimationFrame(measure);
  });
  // Let go somewhere else, so nothing is opened.
  await page.mouse.move(5, 450);
  await page.mouse.up();
  const sizes = () => page.evaluate(() => (window as unknown as { sizes_: number[] }).sizes_);
  await expect.poll(async () => (await sizes()).length).toBeGreaterThanOrEqual(120);
  // On the way back it passes its size a little before settling.
  expect(Math.max(...(await sizes()))).toBeGreaterThan(1);
  await expect(add).toHaveCSS('scale', 'none');
  await expect(page).toHaveURL(/\/members$/);
});

test('a pressed button still answers over its whole resting box, so an edge press counts', async ({
  page,
}) => {
  await open(page, '/members');
  const add = page
    .locator('.members-page .page-heading')
    .getByRole('link', { name: 'Thêm thành viên' });
  const rest = (await add.boundingBox())!;
  const edges = [
    [rest.x + rest.width / 2, rest.y + 0.6],
    [rest.x + rest.width / 2, rest.y + rest.height - 0.6],
    [rest.x + 0.6, rest.y + rest.height / 2],
    [rest.x + rest.width - 0.6, rest.y + rest.height / 2],
  ] as const;
  await page.mouse.move(rest.x + rest.width - 1, rest.y + rest.height / 2);
  await page.mouse.down();
  await expect(add).toHaveCSS('scale', '0.97');
  // It looks smaller…
  expect((await add.boundingBox())!.width).toBeLessThan(rest.width - 4);
  // …but every edge of where it was still belongs to it.
  for (const [x, y] of edges)
    expect(
      await add.evaluate(
        (element, [px, py]) => element.contains(document.elementFromPoint(px, py)),
        [x, y] as const,
      ),
    ).toBe(true);
  await page.mouse.up();
  await expect(page).toHaveURL(/\/members\/new$/);
});

test('member visibility explains who can see a profile on a shared tree', async ({ page }) => {
  await open(page, '/members/9/edit');
  await expect(page.getByRole('switch', { name: /Hiển thị với thành viên dòng họ/ })).toBeVisible();
  await expect(
    page.getByText(
      'Tắt để chỉ quản trị viên dòng họ xem được hồ sơ này. Khi bật, khách cũng xem được nếu cây này được mở cho khách trên trang dòng họ.',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByText(/Không liên quan tới việc công khai trên Internet/)).toHaveCount(0);
});

test('a checkbox draws its tick once it is checked, at the size it always had', async ({
  page,
}) => {
  await open(page, '/members/9/edit');
  const visible = page.getByRole('switch', { name: /Hiển thị với thành viên dòng họ/ });
  await expect(visible).toHaveCSS('appearance', 'none');
  await expect(visible).toHaveCSS('width', '22px');
  await expect(visible).toHaveCSS('height', '22px');
  const checked = await visible.isChecked();
  if (checked) {
    await expect(visible).toHaveCSS('background-size', '100% 100%');
    await visible.click();
    // Unchecking clears the tick at once.
    await expect(visible).toHaveCSS('background-size', '0% 100%');
    await expect(visible).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  }
  // Which properties start moving when it is checked (told by the browser, however busy it is).
  await visible.evaluate((element) => {
    const moved: string[] = [];
    (window as unknown as { moved_: string[] }).moved_ = moved;
    element.addEventListener('transitionrun', (event) =>
      moved.push((event as TransitionEvent).propertyName),
    );
  });
  await visible.click();
  await expect(visible).toBeChecked();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { moved_: string[] }).moved_))
    .toContain('background-size');
  await expect(visible).toHaveCSS('background-size', '100% 100%');
  await expect(visible).toHaveCSS('background-color', GREEN);
});

test('a notification switch knob stretches under the finger and slides with a little give', async ({
  page,
}) => {
  await open(page, '/notifications');
  await page.getByRole('button', { name: 'Cài đặt nhắc lịch', exact: true }).click();
  const toggle = page.locator('.notification-preference input[role="switch"]').first();
  const knob = (property: string) =>
    toggle.evaluate(
      (element, name) => getComputedStyle(element, '::after').getPropertyValue(name),
      property,
    );
  await expect(toggle).toBeVisible();
  expect(await knob('transition-timing-function')).toMatch(/linear\(/);
  const on = await toggle.isChecked();
  await toggle.hover();
  await page.mouse.down();
  await expect.poll(() => knob('width')).toBe('19px');
  await page.mouse.up();
  await expect(toggle).toBeChecked({ checked: !on });
  await expect.poll(() => knob('width')).toBe('15px');
  await expect.poll(() => knob('transform')).toBe(on ? 'none' : 'matrix(1, 0, 0, 1, 15, 0)');
});

test('a dashboard figure catches a warm light that follows the mouse', async ({ page }) => {
  await open(page, '/dashboard');
  const card = page.locator('.dashboard-stat[data-spotlight]').first();
  await expect(card).toBeVisible();
  const light = () => card.evaluate((element) => getComputedStyle(element, '::after').opacity);
  // Signing in may leave the pointer over a card: start away from them.
  await page.mouse.move(5, 5);
  await expect.poll(light).toBe('0');
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 30);
  await page.mouse.move(box.x + 60, box.y + 50, { steps: 3 });
  await expect
    .poll(() => card.evaluate((element) => element.style.getPropertyValue('--spot-x')))
    .toBe('60px');
  expect(await card.evaluate((element) => element.style.getPropertyValue('--spot-y'))).toBe('50px');
  await expect.poll(light).toBe('1');
  await page.mouse.move(5, 5);
  await expect.poll(light).toBe('0');
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('choices change in place, without a pill, a press or a light', async ({ page }) => {
    await open(page, '/relationships');
    const group = page.locator('.relationship-view-tabs');
    await expect(group.locator('.vl-glide')).toHaveCount(0);
    await expect(group).not.toHaveAttribute('data-glide');
    const generations = group.getByRole('button', { name: 'Tra cứu Đời & Thế hệ' });
    await generations.click();
    await expect(generations).toHaveCSS('background-color', GREEN);
    await go(page, '/dashboard');
    const card = page.locator('.dashboard-stat[data-spotlight]').first();
    const box = (await card.boundingBox())!;
    await page.mouse.move(box.x + 40, box.y + 30, { steps: 3 });
    expect(await card.evaluate((element) => element.style.getPropertyValue('--spot-x'))).toBe('');
    expect(await card.evaluate((element) => getComputedStyle(element, '::after').content)).toBe(
      'none',
    );
    const button = page.locator('main a.button').first();
    await button.hover();
    await page.mouse.down();
    await page.waitForTimeout(120);
    await expect(button).toHaveCSS('scale', 'none');
    await page.mouse.move(5, 450);
    await page.mouse.up();
  });
});

test.describe('on a touch screen', () => {
  // A touch screen cannot hover and points coarsely; the page keeps its desktop layout here.
  test.use({ hasTouch: true });

  test('cards stay as they are', async ({ page }) => {
    await open(page, '/dashboard');
    const card = page.locator('.dashboard-stat[data-spotlight]').first();
    await card.scrollIntoViewIfNeeded();
    await card.tap();
    expect(await card.evaluate((element) => element.style.getPropertyValue('--spot-x'))).toBe('');
    expect(await card.evaluate((element) => getComputedStyle(element, '::after').content)).toBe(
      'none',
    );
  });
});

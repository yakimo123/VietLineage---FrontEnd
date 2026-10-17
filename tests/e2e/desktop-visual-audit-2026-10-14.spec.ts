import { writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { signInAccount } from './auth-helpers';

// Evidence-only desktop baseline. Size/contrast/clipping candidates require visual review;
// they deliberately do not enforce new product styles or count as accessibility findings.
test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    browserName !== 'chromium' || testInfo.project.name !== 'chromium',
    'Explicit desktop evidence matrix',
  );
});

async function collectLayoutEvidence(page: Page) {
  return page.evaluate(() => {
    const rounded = (value: number) => Math.round(value * 100) / 100;
    const color = (value: string) => {
      const numbers = value.match(/[\d.]+/g)?.map(Number);
      return numbers && numbers.length >= 3
        ? [numbers[0], numbers[1], numbers[2], numbers[3] ?? 1]
        : null;
    };
    const blend = (foreground: number[], background: number[]) =>
      foreground
        .slice(0, 3)
        .map((channel, index) => channel * foreground[3] + background[index] * (1 - foreground[3]));
    const luminance = (channels: number[]) => {
      const [red, green, blue] = channels.map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return red * 0.2126 + green * 0.7152 + blue * 0.0722;
    };
    const descriptor = (element: Element) =>
      `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}${
        element.classList.length ? `.${[...element.classList].join('.')}` : ''
      }`;
    const candidates: Array<{
      selector: string;
      text: string;
      fontSize: number;
      lineHeight: string;
      contrast: number | null;
      backgroundImage: boolean;
      clipped: boolean;
      width: number;
      scrollWidth: number;
    }> = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const element = node.parentElement;
      const text = node.textContent?.replace(/\s+/g, ' ').trim();
      if (
        !element ||
        !text ||
        seen.has(element) ||
        element.closest('[aria-hidden="true"], script, style, option')
      )
        continue;
      const style = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      if (
        !box.width ||
        !box.height ||
        style.visibility !== 'visible' ||
        element.getClientRects().length === 0
      )
        continue;
      seen.add(element);
      const ancestors: Element[] = [];
      for (let ancestor: Element | null = element; ancestor; ancestor = ancestor.parentElement)
        ancestors.unshift(ancestor);
      let background = [255, 255, 255];
      let backgroundImage = false;
      let opacity = 1;
      for (const ancestor of ancestors) {
        const ancestorStyle = getComputedStyle(ancestor);
        backgroundImage ||= ancestorStyle.backgroundImage !== 'none';
        opacity *= Number(ancestorStyle.opacity);
        const paint = color(ancestorStyle.backgroundColor);
        if (paint) background = blend(paint, background);
      }
      if (!opacity) continue;
      const foreground = color(style.color);
      let contrast: number | null = null;
      if (foreground && !backgroundImage && opacity === 1) {
        const foregroundLuminance = luminance(blend(foreground, background));
        const backgroundLuminance = luminance(background);
        contrast = rounded(
          (Math.max(foregroundLuminance, backgroundLuminance) + 0.05) /
            (Math.min(foregroundLuminance, backgroundLuminance) + 0.05),
        );
      }
      const fontSize = Number.parseFloat(style.fontSize);
      const clipped =
        ['hidden', 'clip'].includes(style.overflowX) &&
        element.scrollWidth > element.clientWidth + 1;
      if (fontSize < 14 || clipped || (contrast !== null && contrast < 4.5))
        candidates.push({
          selector: descriptor(element),
          text: text.slice(0, 180),
          fontSize,
          lineHeight: style.lineHeight,
          contrast,
          backgroundImage,
          clipped,
          width: rounded(box.width),
          scrollWidth: element.scrollWidth,
        });
    }
    const overflowContainers = [...document.querySelectorAll<HTMLElement>('main *')]
      .filter((element) => {
        const style = getComputedStyle(element);
        return (
          element.clientWidth > 0 &&
          element.scrollWidth > element.clientWidth + 1 &&
          ['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX)
        );
      })
      .map((element) => ({
        selector: descriptor(element),
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        overflowX: getComputedStyle(element).overflowX,
        text: element.textContent?.replace(/\s+/g, ' ').trim().slice(0, 180),
      }));
    return {
      url: location.pathname,
      viewport: { width: innerWidth, height: innerHeight },
      document: {
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight,
      },
      fontFamily: getComputedStyle(document.body).fontFamily,
      localFontsLoaded: [400, 500, 600, 700].every((weight) =>
        document.fonts.check(`${weight} 16px "Be Vietnam Pro"`),
      ),
      images: [...document.images].map((element) => ({
        alt: element.alt,
        complete: element.complete,
        naturalWidth: element.naturalWidth,
      })),
      candidates,
      overflowContainers,
      motion: {
        reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
        scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
        activeAnimations: document.getAnimations().filter((item) => item.playState === 'running')
          .length,
      },
    };
  });
}

const screens = [
  { name: 'home', path: '/', heading: 'Mỗi gia đình là một câu chuyện đáng được lưu truyền' },
  { name: 'public-clan', path: '/families/nguyen-dinh', heading: 'Dòng họ Nguyễn Đình' },
  { name: 'dashboard', path: '/dashboard', heading: 'Chào bạn, Nguyễn Đình An' },
  { name: 'events', path: '/events', heading: 'Sự kiện dòng họ' },
  {
    name: 'admin-permissions',
    path: '/administration/permissions',
    heading: 'Ban liên lạc & phân quyền',
  },
];

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]) {
  test(`desktop visual baseline ${viewport.width}x${viewport.height}`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(90_000);
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.setFixedTime(new Date('2026-10-14T05:00:00Z'));
    const runtimeErrors: string[] = [];
    page.on('pageerror', (error) => runtimeErrors.push(error.message));
    const evidence = [];
    // Playwright provides a fresh context. Login writes only isolated fictional fixture state;
    // this pass neither clears storage nor touches the user's existing browser tab.
    for (const screen of screens) {
      if (screen.name === 'dashboard') await signInAccount(page);
      await page.goto(screen.path);
      await expect(page).toHaveURL((url) => url.pathname === screen.path);
      await expect(
        page.getByRole('heading', { name: screen.heading, level: 1, exact: true }),
      ).toBeVisible();
      await page.evaluate(async () => {
        await Promise.all(
          [400, 500, 600, 700].map((weight) =>
            document.fonts.load(`${weight} 16px "Be Vietnam Pro"`),
          ),
        );
        await document.fonts.ready;
      });
      for (const image of await page.locator('img').all()) {
        if (await image.isVisible()) await image.scrollIntoViewIfNeeded();
      }
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.screenshot({
        path: testInfo.outputPath(`${screen.name}-${viewport.width}-top.png`),
        animations: 'disabled',
      });
      await page.screenshot({
        path: testInfo.outputPath(`${screen.name}-${viewport.width}-full.png`),
        fullPage: true,
        animations: 'disabled',
      });
      evidence.push({ name: screen.name, ...(await collectLayoutEvidence(page)) });
    }
    const metadataPath = testInfo.outputPath(`layout-evidence-${viewport.width}.json`);
    await writeFile(metadataPath, JSON.stringify({ runtimeErrors, evidence }, null, 2));
    await testInfo.attach('desktop-layout-evidence', {
      path: metadataPath,
      contentType: 'application/json',
    });
    expect(runtimeErrors).toEqual([]);
  });
}

import { expect, test, type Locator, type Page, type Route, type TestInfo } from '@playwright/test';
import { answer, envelope, go, paged, recording, serve, signIn } from '../support/stitch-replay';
import { websiteThemes } from '../support/website-themes';

/**
 * Every theme the server offers must keep the clan page readable, and look on the page like its
 * preview in the theme picker. A theme still on its catalogue colours keeps its look's own
 * painting; colours a platform administrator changed replace the painted background (ec2b8da), so
 * text that a look coloured for its dark lacquer must not end up light-on-cream either. Contract
 * fixture for intercepted tests: the colours are BE V28 / dev seed values, not live backend
 * evidence.
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Intercepted contract tests require API mode; not live BE evidence.',
);

const themes = [
  ...websiteThemes.map(({ code, name, configuration }) => ({ code, name, configuration })),
  {
    code: 'CO_TRANG',
    name: 'Cổ trang sơn son',
    configuration: {
      layout: 'CO_TRANG',
      font: 'BE_VIETNAM_PRO',
      primaryColor: '#8C231F',
      backgroundColor: '#FFF5DD',
      textColor: '#172D24',
      accentColor: '#C5973D',
      backgroundImageUrl: null,
    },
  },
];
/** Cổ trang after a platform administrator changed one colour: the whole saved palette applies. */
const recoloured = {
  code: 'CO_TRANG',
  name: 'Cổ trang sơn son đã đổi màu',
  configuration: { ...themes[5]!.configuration, primaryColor: '#7A1E1A' },
};

const slug = 'ho-le';
const shareToken = 'A'.repeat(43);
/** How a shared link names the look of the page it was made on. */
const lookOf = (code: string) => code.toLowerCase().replaceAll('_', '-');
const base = `/api/v1/public/clan-websites/${slug}`;
const postTitle = 'Thư mời dự lễ giỗ cụ tổ năm 2026';
const postPhoto = 'Con cháu dâng hương tại nhà thờ họ';
const postFile = 'Chương trình lễ giỗ.pdf';
const albumPhoto = 'Cổng nhà thờ họ sau khi sửa';

async function serveGuestSite(page: Page, theme: (typeof themes)[number]) {
  await page.route('https://album.test/**', (route) =>
    route.fulfill({ path: 'public/assets/ceremony-01.jpg' }),
  );
  await page.route('**/api/v1/**', (route) => {
    const { pathname } = new URL(route.request().url());
    const json = (data: unknown) => route.fulfill({ json: envelope(200, data) });
    if (pathname === base)
      return json({
        slug,
        title: 'Dòng họ Lê',
        description: 'Nơi lưu giữ nguồn cội, hoạt động và những câu chuyện của Dòng họ Lê.',
        theme: theme.code,
        themeConfiguration: theme.configuration,
      });
    if (pathname === `${base}/posts`)
      return json(
        paged(
          [
            {
              slug: 'le-gio-to-2026',
              title: postTitle,
              excerpt: 'Kính mời bà con con cháu về nhà thờ họ dâng hương tưởng niệm.',
              publishedAt: '2026-11-20T08:00:00Z',
            },
          ],
          10,
        ),
      );
    if (pathname === `${base}/posts/le-gio-to-2026`)
      return json({
        slug: 'le-gio-to-2026',
        title: postTitle,
        excerpt: 'Kính mời bà con con cháu về nhà thờ họ dâng hương tưởng niệm.',
        content: 'Kính gửi toàn thể con cháu nội ngoại dòng họ Lê.',
        publishedAt: '2026-11-20T08:00:00Z',
        coverAssetId: 30,
        blocks: [
          { type: 'TEXT', text: 'Kính gửi toàn thể con cháu nội ngoại dòng họ Lê.' },
          { type: 'IMAGE', assetId: 31, caption: postPhoto },
          { type: 'FILE', assetId: 32, fileName: postFile, fileSize: 240_000 },
        ],
      });
    if (pathname === `${base}/events`)
      return json([
        {
          id: 4,
          name: 'Ngày họp họ',
          description: 'Họp tại nhà thờ',
          type: 'CLAN_MEETING',
          startTime: '2026-12-20T09:00:00',
          endTime: null,
          timeZone: 'Asia/Ho_Chi_Minh',
        },
      ]);
    if (pathname === `${base}/albums`)
      return json([
        { id: 7, name: 'Lễ giỗ tổ 2025', description: 'Ảnh lễ giỗ năm trước' },
        { id: 8, name: 'Nhà thờ họ', description: null },
      ]);
    if (pathname === `${base}/albums/8`)
      return json({
        id: 8,
        name: 'Nhà thờ họ',
        description: null,
        images: {
          content: [{ id: 9, caption: albumPhoto, url: 'https://album.test/cong-nha-tho.jpg' }],
          last: true,
        },
      });
    if (pathname === `${base}/albums/7`)
      return json({
        id: 7,
        name: 'Lễ giỗ tổ 2025',
        description: 'Ảnh lễ giỗ năm trước',
        images: { content: [], last: true },
      });
    if (pathname === `${base}/trees`) return json([{ id: 3, name: 'Gia phả họ Lê' }]);
    if (pathname === `${base}/trees/3/members/9`)
      return json({
        id: 9,
        fullName: 'Lê Văn A',
        gender: 'MALE',
        lifeStatus: 'ALIVE',
        birthDate: null,
        deathDate: null,
        deathAnniversary: null,
        dateOfBirth: '1950-03-02',
        dateOfDeath: null,
        biography:
          'Tiêu đề: Người giữ gia phả\n\n1. Tuổi thơ bên sông (1950 – 1968)\nLớn lên ở quê ngoại.\n\n2. Trưởng chi thứ hai (1968 – nay)\nGiữ gia phả của họ.',
        hometown: 'Thanh Hóa',
        avatarUrl: null,
        generationLevel: 1,
        otherNames: [],
        sharePath: `/shared/profiles/${shareToken}`,
      });
    if (pathname === `${base}/trees/3/graph`)
      return json({
        treeId: 3,
        version: 1,
        focusMemberId: null,
        direction: 'FAMILY',
        depth: 0,
        nodes: [
          {
            id: 9,
            fullName: 'Lê Văn A',
            gender: 'MALE',
            lifeStatus: 'ALIVE',
            birthYear: 1950,
            earliestBirth: null,
            latestBirth: null,
            earliestDeath: null,
            latestDeath: null,
            archived: false,
            mergedIntoId: null,
          },
        ],
        edges: [],
        limitReached: false,
        hasMore: false,
        completeness: 'SCOPE_COMPLETE',
      });
    return route.fulfill({ status: 404, json: envelope(404, null, 'UNEXPECTED_TEST_REQUEST') });
  });
}

/**
 * Text whose WCAG contrast against the colour behind it is too low (4.5:1, or 3:1 for large
 * text). Over a colour-only gradient every stop is measured and the worst one counts. Text over a
 * picture is measured against the solid colour declared under that picture: it stands for the
 * picture's own tone, and it is what shows while the picture loads. Text over a picture with no
 * such colour, or over two gradients, is skipped: its contrast cannot be computed here.
 */
const unreadableText = (page: Page) =>
  page.evaluate(() => {
    type Rgba = [number, number, number, number];
    const parse = (value: string): Rgba | null => {
      const rgb = /^rgba?\(([^)]+)\)$/.exec(value);
      if (rgb) {
        const [r = 0, g = 0, b = 0, a = 1] = rgb[1]!
          .split(/[\s,/]+/)
          .filter(Boolean)
          .map(Number);
        return [r, g, b, a];
      }
      const srgb = /^color\(srgb ([^)]+)\)$/.exec(value);
      if (srgb) {
        const [r = 0, g = 0, b = 0, a = 1] = srgb[1]!
          .split(/[\s/]+/)
          .filter(Boolean)
          .map(Number);
        return [r * 255, g * 255, b * 255, a];
      }
      return null;
    };
    const over = (top: Rgba, bottom: Rgba): Rgba => [
      top[0] * top[3] + bottom[0] * (1 - top[3]),
      top[1] * top[3] + bottom[1] * (1 - top[3]),
      top[2] * top[3] + bottom[2] * (1 - top[3]),
      1,
    ];
    const luminance = ([r, g, b]: Rgba) => {
      const linear = (c: number) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
    };
    const root = document.querySelector('.api-clan-site');
    if (!root) return [{ text: 'no clan page', ratio: 0 }];
    const problems: Array<{ text: string; ratio: number; color?: string; background?: string }> =
      [];
    const checked = new Set<Element>();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const element = walker.currentNode.parentElement;
      const text = walker.currentNode.textContent?.trim();
      if (!element || !text || checked.has(element)) continue;
      checked.add(element);
      if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const box = element.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) continue;
      const style = getComputedStyle(element);
      if (style.backgroundClip === 'text') continue;
      const ink = parse(style.webkitTextFillColor || style.color);
      if (!ink) continue;
      // Fills nearest the text first; a gradient paints above its own element's fill.
      const layers: Rgba[] = [];
      let stops: Rgba[] | null = null;
      let stopsAt = 0;
      let painted = false;
      for (let node: Element | null = element; node; node = node.parentElement) {
        const own = getComputedStyle(node);
        const under = parse(own.backgroundColor);
        if (own.backgroundImage.includes('url(') && under && under[3] >= 1) {
          layers.push(under);
          break;
        }
        if (own.backgroundImage !== 'none') {
          const colours = [
            ...own.backgroundImage.matchAll(/rgba?\([^)]*\)|color\(srgb [^)]*\)/g),
          ].map((match) => parse(match[0]));
          if (
            stops ||
            own.backgroundImage.includes('url(') ||
            !colours.length ||
            colours.includes(null)
          ) {
            painted = true;
            break;
          }
          stops = colours as Rgba[];
          stopsAt = layers.length;
          // An opaque gradient hides whatever is painted under it.
          if (stops.every((stop) => stop[3] >= 1)) break;
        }
        const fill = parse(own.backgroundColor);
        if (fill && fill[3] > 0) {
          layers.push(fill);
          if (fill[3] >= 1) break;
        }
      }
      if (painted) continue;
      const stack = (fills: Rgba[], base: Rgba) =>
        [...fills].reverse().reduce<Rgba>((under, fill) => over(fill, under), base);
      const below = stack(layers.slice(stopsAt), [255, 255, 255, 1]);
      const backgrounds = (stops ?? [null]).map((stop) =>
        stack(layers.slice(0, stopsAt), stop ? over(stop, below) : below),
      );
      const measured = backgrounds.map((background) => {
        const front = ink[3] < 1 ? over(ink, background) : ink;
        const [light, dark] = [luminance(front), luminance(background)].sort((a, b) => b - a);
        return { ratio: (light! + 0.05) / (dark! + 0.05), background };
      });
      const { ratio, background } = measured.reduce((worst, next) =>
        next.ratio < worst.ratio ? next : worst,
      );
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (Number(style.fontWeight) >= 700 && size >= 18.66);
      if (ratio < (large ? 3 : 4.5))
        problems.push({
          text: text.slice(0, 60),
          ratio: Math.round(ratio * 100) / 100,
          color: style.color,
          background: `rgb(${background.slice(0, 3).map(Math.round).join(', ')})`,
        });
    }
    return problems;
  });

/** Checks the clan page as it stands, keeping a full-page picture of it as evidence. */
function readingChecks(page: Page, testInfo: TestInfo, code: string) {
  const found: Record<string, Awaited<ReturnType<typeof unreadableText>>> = {};
  const record = async (view: string) => {
    await page.waitForTimeout(250);
    const problems = await unreadableText(page);
    if (problems.length) found[view] = problems;
    await page.screenshot({ path: testInfo.outputPath(`${code}-${view}.png`), fullPage: true });
  };
  const openTab = async (label: string) => {
    const menu = page.getByRole('navigation', { name: 'Mục trang dòng họ' });
    await menu.getByRole('link', { name: label, exact: true }).click();
    await expect(menu.getByRole('link', { name: label, exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
  };
  return { found, record, openTab };
}

/** At 1280×720 the five menu pills sit on one line, also beside the app sidebar. */
async function expectMenuOnOneLine(page: Page) {
  const tops = await page
    .getByRole('navigation', { name: 'Mục trang dòng họ' })
    .getByRole('link')
    .evaluateAll((links) => links.map((link) => Math.round(link.getBoundingClientRect().top)));
  expect(tops).toHaveLength(5);
  expect(new Set(tops).size).toBe(1);
}

/** What the share dialog's heading borrows from each look's own banner. */
const shareOrnaments: Record<string, string> = {
  HERITAGE: 'stitch-hero-temple.jpg',
  RONG_PHUONG: 'rong-phuong/cuon-thu.svg',
  RONG_MAY: 'rong-may/cuon-thu-do.svg',
  CO_TRANG: 'co-trang/mai-dinh.webp',
};

/**
 * Sharing a profile opens a dialog over the page, not a section under the profile, and the dialog
 * wears the look: its banner's ornament on top, and the code in the look's own dark colour.
 */
async function expectThemedShareDialog(
  page: Page,
  site: Locator,
  code: string,
  record: (view: string) => Promise<void>,
) {
  const opener = site.getByRole('button', { name: 'Chia sẻ hồ sơ Lê Văn A' });
  // The button wears the look's chip colours, not the app's white button on dark lacquer.
  const [painted, chip] = await opener.evaluate((button) => {
    const probe = document.createElement('i');
    probe.style.backgroundColor = 'var(--tree-chip)';
    button.parentElement!.append(probe);
    const colours = [button, probe].map((node) => getComputedStyle(node).backgroundColor);
    probe.remove();
    return colours;
  });
  expect(painted).toBe(chip);
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Chia sẻ hồ sơ' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Dòng họ Lê')).toBeVisible();
  await expect(dialog.getByText('Lê Văn A', { exact: true })).toBeVisible();
  const qr = dialog.getByRole('img', { name: 'Mã QR mở hồ sơ Lê Văn A' });
  await expect(qr).toBeVisible();
  await expect(dialog.getByLabel('Đường dẫn hồ sơ')).toHaveValue(
    new RegExp(`/shared/profiles/${shareToken}\\?mau=${lookOf(code)}&ho=${slug}$`),
  );
  const heading = await dialog.locator('.api-panel-dialog-head').evaluate((head) => {
    const title = getComputedStyle(head.querySelector('h2')!);
    return `${getComputedStyle(head).backgroundImage} ${title.borderImageSource}`;
  });
  expect(heading).toContain(shareOrnaments[code] ?? 'gradient');
  // A phone camera needs plain white under the code, whatever the look's paper is.
  await expect(qr.locator('..')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  const modules = await qr.evaluate((image: HTMLImageElement) => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [image.naturalWidth, image.naturalHeight];
    const paint = canvas.getContext('2d')!;
    paint.drawImage(image, 0, 0);
    const { data } = paint.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < data.length; i += 4)
      if (data[i]! + data[i + 1]! + data[i + 2]! < 380)
        return '#' + [0, 1, 2].map((n) => data[i + n]!.toString(16).padStart(2, '0')).join('');
    return '';
  });
  expect(modules).toBe(
    await site
      .locator('.api-clan-tree-section')
      .evaluate((section) => getComputedStyle(section).getPropertyValue('--tree-focus-bg').trim()),
  );
  await record('share');
  for (const size of [
    { width: 360, height: 740 },
    { width: 390, height: 844 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(size);
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    // Nothing is cut off: the code, the link and the buttons are seen without scrolling.
    expect(
      await dialog
        .locator('.api-panel-dialog-body')
        .evaluate((body) =>
          Math.max(body.scrollHeight - body.clientHeight, body.scrollWidth - body.clientWidth),
        ),
    ).toBeLessThanOrEqual(1);
    // The title and the code sit on the card's middle line.
    for (const part of [dialog.getByRole('heading', { name: 'Chia sẻ hồ sơ' }), qr]) {
      const inner = (await part.boundingBox())!;
      expect(Math.abs(inner.x + inner.width / 2 - (box.x + box.width / 2))).toBeLessThan(2);
    }
    if (size.width === 390) await record('share-390');
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
}

/** The profile under the public tree is the shared sheet: portrait, name, facts, dated chapters. */
async function expectSheetUnderTree(
  page: Page,
  site: Locator,
  record: (view: string) => Promise<void>,
) {
  const panel = site.locator('.api-guest-tree-member');
  await expect(panel.locator('.shared-profile-portrait')).toHaveText('VA');
  await expect(panel.getByRole('heading', { level: 3 })).toHaveCount(1);
  await expect(panel.getByText('Người giữ gia phả', { exact: true })).toBeVisible();
  await expect(panel.getByText('Tiêu đề:')).toHaveCount(0);
  await expect(panel.getByRole('heading', { level: 5 })).toHaveText([
    '1950 – 1968 Tuổi thơ bên sông',
    '1968 – nay Trưởng chi thứ hai',
  ]);
  // Cổ trang's petals (z-index 3) fall behind the words.
  expect(Number(await panel.evaluate((node) => getComputedStyle(node).zIndex))).toBeGreaterThan(3);
  for (const size of [
    { width: 360, height: 740 },
    { width: 390, height: 844 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(size);
    const [overflow, sheet, face] = await panel.evaluate(async (root) => {
      await document.fonts.ready;
      const box = (part: string) => root.querySelector(part)!.getBoundingClientRect();
      const [paper, portrait] = [box('.shared-sheet'), box('.shared-profile-portrait')];
      return [
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
        { middle: paper.x + paper.width / 2, width: paper.width },
        portrait.x + portrait.width / 2,
      ] as const;
    });
    expect(overflow).toBeLessThanOrEqual(0);
    // A line of a life story stays short enough to read on a wide screen.
    expect(sheet.width).toBeLessThanOrEqual(780);
    expect(Math.abs(sheet.middle - face)).toBeLessThan(2);
    await record(`tree-member-${size.width}`);
  }
}

/** The profile a shared code opens; `gone` answers like a link that was withdrawn. */
async function serveSharedProfile(page: Page, gone = false) {
  const asked: string[] = [];
  await page.route('**/api/v1/**', (route) => {
    const { pathname } = new URL(route.request().url());
    asked.push(pathname);
    if (gone || pathname !== `/api/v1/public/profiles/${shareToken}`)
      return route.fulfill({ status: 404, json: envelope(404, null, 'RESOURCE_NOT_FOUND') });
    return route.fulfill({
      json: envelope(200, {
        kind: 'MEMBER',
        fields: {
          fullName: 'Công Tằng Tôn Nữ Nguyễn Thị Hoàng Minh Khai',
          gender: 'FEMALE',
          birthDate: {
            calendar: 'SOLAR',
            precision: 'DAY',
            qualifier: 'EXACT',
            year: 1950,
            month: 3,
            day: 2,
          },
          hometown: 'Xã Vĩnh Lộc, huyện Vĩnh Lộc, tỉnh Thanh Hóa',
          biography:
            'Tiêu đề: Một đời giữ nếp nhà\n\n1. Tuổi thơ bên sông (1950 – 1968)\nLớn lên ở quê ngoại.\n\n2. Về làm dâu họ Lê (1968 – nay)\nGiữ gia phả của họ và dạy con cháu nếp nhà.',
        },
      }),
    });
  });
  return asked;
}

for (const theme of themes) {
  test(`the profile a ${theme.name} code opens wears that theme`, async ({ page }, testInfo) => {
    const asked = await serveSharedProfile(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const { found, record } = readingChecks(page, testInfo, `shared-${theme.code}`);
    await page.goto(`/shared/profiles/${shareToken}?mau=${lookOf(theme.code)}`);
    const site = page.locator(`.api-clan-site[data-theme="${theme.code}"]`);
    // The banner carries the person's name, as the clan page's banner carries the clan's.
    const name = site.locator('.api-clan-site-banner h1');
    const sheet = site.locator('.shared-sheet');
    const portrait = sheet.locator('.shared-profile-portrait');
    for (const size of [
      { width: 360, height: 740 },
      { width: 390, height: 844 },
      { width: 1280, height: 720 },
    ]) {
      await page.setViewportSize(size);
      await expect(name).toHaveText('Công Tằng Tôn Nữ Nguyễn Thị Hoàng Minh Khai');
      await expect(portrait).toHaveText('MK');
      // The reader sees whose profile it is without scrolling past the banner.
      // Measured in one go once the fonts are in: a late font can still rewrap a long name.
      const [box, face, paper] = await site.evaluate(async (root) => {
        await document.fonts.ready;
        return ['.api-clan-site-banner h1', '.shared-profile-portrait', '.shared-sheet'].map(
          (part) => root.querySelector(part)!.getBoundingClientRect().toJSON() as DOMRect,
        ) as [DOMRect, DOMRect, DOMRect];
      });
      expect(face.y + face.height).toBeLessThan(size.height);
      // The portrait sits on the sheet's upper edge, on its middle line, clear of the name.
      expect(Math.abs(face.x + face.width / 2 - (paper.x + paper.width / 2))).toBeLessThan(2);
      expect(Math.abs(face.y + face.height / 2 - paper.y)).toBeLessThan(4);
      expect(face.y).toBeGreaterThan(box.y + box.height);
      // The facts keep one line beside each other, or one line each on a phone: none is orphaned.
      const rows = await sheet
        .locator('.shared-profile-facts > div')
        .evaluateAll((facts) => facts.map((fact) => Math.round(fact.getBoundingClientRect().top)));
      expect(new Set(rows).size).toBe(size.width > 480 ? 1 : 3);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0);
      await record(`profile-${size.width}`);
    }
    // The sheet is painted with the look's own paper and ink, in front of the falling petals.
    const colours = await sheet.evaluate((paper) => {
      const probe = document.createElement('i');
      probe.style.color = 'var(--tree-card-ink)';
      probe.style.backgroundColor = 'var(--tree-card)';
      paper.append(probe);
      const own = getComputedStyle(probe);
      const pairs = [
        [getComputedStyle(paper).backgroundColor, own.backgroundColor],
        [getComputedStyle(paper.querySelector('dd')!).color, own.color],
      ];
      probe.remove();
      return pairs;
    });
    for (const [painted, look] of colours) expect(painted).toBe(look);
    // The life story reads as a title and dated chapters, not as one block of text.
    await expect(sheet.getByText('Một đời giữ nếp nhà', { exact: true })).toBeVisible();
    await expect(sheet.getByText('Tiêu đề:')).toHaveCount(0);
    await expect(sheet.getByRole('heading', { level: 3 })).toHaveText([
      '1950 – 1968 Tuổi thơ bên sông',
      '1968 – nay Về làm dâu họ Lê',
    ]);
    // The link names a look, never the clan: nothing but the profile itself is asked for.
    expect(new Set(asked)).toEqual(new Set([`/api/v1/public/profiles/${shareToken}`]));

    await page.unroute('**/api/v1/**');
    await serveSharedProfile(page, true);
    await page.reload();
    await expect(site.getByRole('heading', { name: 'Liên kết không còn khả dụng' })).toBeVisible();
    await record('gone');
    expect(found).toEqual({});
  });
}

test('a printed code follows the clan to its new look, and keeps its own once the site is closed', async ({
  page,
}) => {
  await serveSharedProfile(page);
  let answerWith: (typeof themes)[number] | null = themes.find(({ code }) => code === 'CO_TRANG')!;
  await page.route(`**${base}`, (route) =>
    answerWith
      ? route.fulfill({
          json: envelope(200, {
            slug,
            title: 'Dòng họ Lê',
            description: 'Lời giới thiệu',
            theme: answerWith.code,
            themeConfiguration: answerWith.configuration,
          }),
        })
      : route.fulfill({ status: 404, json: envelope(404, null, 'RESOURCE_NOT_FOUND') }),
  );
  const link = `/shared/profiles/${shareToken}?mau=rong-may&ho=${slug}`;
  const site = page.locator('.api-clan-site');
  const name = page.getByRole('heading', { level: 1, name: /Minh Khai/ });
  await page.goto(link);
  await expect(name).toBeVisible();
  await expect(site).toHaveAttribute('data-theme', 'CO_TRANG');
  await expect(site).toHaveClass(/is-look-co-trang/);

  answerWith = themes.find(({ code }) => code === 'GARDEN')!;
  await page.reload();
  await expect(name).toBeVisible();
  await expect(site).toHaveAttribute('data-theme', 'GARDEN');

  answerWith = null;
  await page.reload();
  await expect(name).toBeVisible();
  await expect(site).toHaveAttribute('data-theme', 'RONG_MAY');
});

test('a code made on a site opened with an access code does not name that site', async ({
  page,
}) => {
  await serveGuestSite(page, themes[0]!);
  await page.route('**/api/v1/**', (route) => {
    const request = route.request();
    if (request.method() === 'POST' && new URL(request.url()).pathname === `${base}/access`)
      return route.fulfill({
        json: envelope(200, {
          accessToken: 'reading-window-1',
          expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
        }),
      });
    return request.headers()['x-website-access-token']
      ? route.fallback()
      : route.fulfill({ status: 404, json: envelope(404, null, 'RESOURCE_NOT_FOUND') });
  });
  await page.goto(`/families/${slug}?tab=tree&member=9`);
  await page.getByLabel('Mã truy cập').fill('B'.repeat(43));
  await page.getByRole('button', { name: 'Mở trang', exact: true }).click();
  await page.getByRole('button', { name: 'Chia sẻ hồ sơ Lê Văn A' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Chia sẻ hồ sơ' }).getByLabel('Đường dẫn hồ sơ'),
  ).toHaveValue(new RegExp(`/shared/profiles/${shareToken}\\?mau=${lookOf(themes[0]!.code)}$`));
});

test('a profile opened after switching tabs still stands in front of the falling petals', async ({
  page,
}) => {
  await serveGuestSite(
    page,
    themes.find(({ code }) => code === 'CO_TRANG')!,
  );
  await page.goto(`/families/${slug}`);
  const site = page.locator('.api-clan-site');
  await page
    .getByRole('navigation', { name: 'Mục trang dòng họ' })
    .getByRole('link', { name: 'Phả đồ', exact: true })
    .click();
  await site
    .getByRole('button', { name: /Lê Văn A/ })
    .first()
    .click();
  await expect(site.locator('.api-guest-tree-member h3')).toHaveText('Lê Văn A');
  // A transform left over from the tab's entrance would hold the profile in a layer below them.
  const stage = site.locator('.api-guest-tab-stage');
  await expect(stage).toHaveClass(/is-animated/);
  await expect(stage).toHaveCSS('transform', 'none');
});

test('a shared link with no look, or one this app does not draw, opens the common page', async ({
  page,
}) => {
  await serveSharedProfile(page);
  for (const query of ['', '?mau=khong-co', '?mau=constructor']) {
    await page.goto(`/shared/profiles/${shareToken}${query}`);
    await expect(page.getByRole('heading', { level: 1, name: /Minh Khai/ })).toBeVisible();
    await expect(page.locator('.api-clan-site')).toHaveCount(0);
  }
});

for (const theme of [...themes, recoloured]) {
  test(`the ${theme.name} theme keeps every clan page text readable with its saved colours`, async ({
    page,
  }, testInfo) => {
    await serveGuestSite(page, theme);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(`/families/${slug}`);
    const site = page.locator(`.api-clan-site[data-theme="${theme.code}"]`);
    await expect(site).toBeVisible();
    await expect(site.getByRole('heading', { name: 'Lời nói đầu' })).toBeVisible();
    const { found, record, openTab } = readingChecks(page, testInfo, `guest-${theme.code}`);

    await record('home');
    await expectMenuOnOneLine(page);
    await openTab('Phả đồ');
    await expect(site.getByRole('heading', { name: 'Gia phả họ Lê' })).toBeVisible();
    // A small tree opens in the middle of its frame, not near its top-left corner.
    const frame = site.getByRole('region', { name: 'Sơ đồ gia phả công khai' });
    const card = site.getByRole('button', { name: /Lê Văn A/ }).first();
    await expect(card).toBeVisible();
    await page.waitForTimeout(250);
    const [frameBox, cardBox] = [await frame.boundingBox(), await card.boundingBox()];
    expect(
      Math.abs(frameBox!.x + frameBox!.width / 2 - (cardBox!.x + cardBox!.width / 2)),
    ).toBeLessThan(24);
    await record('tree');
    await card.click();
    await expect(site.locator('.api-guest-tree-member h3')).toHaveText('Lê Văn A');
    // The guest profile is a label | value table, like the member profile.
    await expect(
      site
        .locator('.api-guest-tree-member dl > div')
        .filter({ hasText: 'Ngày sinh' })
        .locator('dd'),
    ).toHaveText('02/03/1950');
    await record('tree-member');
    await expectSheetUnderTree(page, site, record);
    await expectThemedShareDialog(page, site, theme.code, record);
    await openTab('Sự kiện');
    await record('events');
    await openTab('Album');
    await record('albums');
    await site.getByRole('button', { name: /Lễ giỗ tổ 2025/ }).click();
    await expect(site.getByText('Album chưa có ảnh có thể chia sẻ.')).toBeVisible();
    await record('album');
    await site.getByRole('button', { name: 'Tất cả album' }).click();
    await site.getByRole('button', { name: /Nhà thờ họ/ }).click();
    await expect(site.getByText(albumPhoto)).toBeVisible();
    await record('album-photos');
    await openTab('Bài viết');
    await record('posts');
    // The cover is still on its way, then fails: its box stands on a light board in every look.
    const cover: Route[] = [];
    await page.route(`**${base}/posts/le-gio-to-2026/media/30/**`, (route) => {
      cover.push(route);
    });
    await site.getByRole('link', { name: postTitle }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: postTitle })).toBeVisible();
    const article = site.locator('.api-site-article');
    await expect(article.getByText(postPhoto)).toBeVisible();
    await expect(article.getByText('Chưa tải được ảnh này.')).toBeVisible();
    await expect(article.getByText(postFile)).toBeVisible();
    await expect(article.getByText('Đang tải ảnh…')).toBeVisible();
    await record('article');
    await Promise.all(
      cover.map((route) =>
        route.fulfill({ status: 404, json: envelope(404, null, 'RESOURCE_NOT_FOUND') }),
      ),
    );
    await expect(article.getByText('Chưa tải được ảnh này.')).toHaveCount(2);
    await record('article-cover-failed');

    expect(found).toEqual({});
  });

  test(`a member reads the ${theme.name} clan page with its saved colours too`, async ({
    page,
  }, testInfo) => {
    const member = recording('member');
    const upcoming = Object.entries(member.reads).find(([key]) =>
      key.startsWith('/clans/3/events?page=0&size=3&status=PUBLISHED'),
    )![1].body;
    await serve(page, member, {
      'GET /clans/3/website/content': answer(200, {
        slug,
        title: 'Dòng họ Lê',
        description: 'Nơi lưu giữ nguồn cội, hoạt động và những câu chuyện của Dòng họ Lê.',
        theme: theme.code,
        themeConfiguration: theme.configuration,
      }),
      'GET /clans/3/website/content/posts': answer(
        200,
        paged([{ slug: 'le-gio-to-2026', title: postTitle, publishedAt: '2026-11-20T08:00:00Z' }]),
      ),
      'GET /clans/3/events': (route) => route.fulfill({ json: upcoming }),
    });
    await signIn(page, member);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 720 });
    await go(page, '/website');
    const site = page.locator(`.api-clan-site[data-theme="${theme.code}"]`);
    await expect(site.getByRole('heading', { name: 'Lời nói đầu' })).toBeVisible();
    const { found, record, openTab } = readingChecks(page, testInfo, `member-${theme.code}`);

    await record('home');
    await expectMenuOnOneLine(page);
    const [homeMenu, homeBanner] = [await menuPills(page), await bannerDrawing(site)];
    await openTab('Phả đồ');
    const person = site.locator('.api-clan-tree-section .api-tree-person').first();
    await expect(person).toBeVisible();
    // The slim header of a sub-tab has no room for the palace roof: it covered the clan name.
    const slimHeader = site.locator('.api-clan-site-banner.is-compact');
    await expect(slimHeader).toBeVisible();
    await expect(slimHeader).not.toHaveCSS('background-image', /mai-dinh/);
    // What the slim header is for: the founders and their children's families, eight cards, are
    // whole on a 1280×720 screen before any scrolling.
    await expect
      .poll(() =>
        site
          .locator('.api-clan-tree-section .api-tree-person')
          .evaluateAll(
            (cards) =>
              cards.filter(
                (card) => card.getBoundingClientRect().bottom + window.scrollY <= innerHeight,
              ).length,
          ),
      )
      .toBeGreaterThanOrEqual(8);
    // Departed members are on the canvas, so the reading check below covers their cards.
    await expect(
      site.locator('.api-clan-tree-section .tree-person.is-deceased').first(),
    ).toBeVisible();
    await record('tree');
    await person.click();
    await expect(site.locator('.api-clan-member-head h2')).toBeVisible();
    // The facts repeat the header's years, not “Chưa rõ”, and skip an unrecorded death day.
    await expect(site.locator('.api-clan-member-head p')).toHaveText('1918 – 1989');
    const facts = site.locator('.api-clan-member-dl > div');
    await expect(facts.filter({ hasText: 'Ngày sinh' }).locator('dd')).toHaveText('Năm 1918');
    await expect(facts.filter({ hasText: 'Ngày mất' }).locator('dd')).toHaveText('Năm 1989');
    await expect(facts.filter({ hasText: 'Ngày giỗ' })).toHaveCount(0);
    await record('tree-member');
    await openTab('Sự kiện');
    await record('events');
    await openTab('Bài viết');
    await record('posts');
    // The banner is lower on the other tabs; the rest of the header is the home page's.
    expect(await menuPills(page)).toEqual(homeMenu);
    expect(await bannerDrawing(site)).toEqual(homeBanner);

    expect(found).toEqual({});
  });
}

/** Each menu pill as drawn: lettering, size and sideways place. */
const menuPills = (page: Page) =>
  page
    .getByRole('navigation', { name: 'Mục trang dòng họ' })
    .getByRole('link')
    .evaluateAll((links) =>
      links.map((link) => {
        const box = link.getBoundingClientRect();
        return {
          label: link.textContent,
          font: getComputedStyle(link).fontSize,
          width: Math.round(box.width),
          height: Math.round(box.height),
          left: Math.round(box.left),
        };
      }),
    );

/**
 * The header banner as drawn: how far it stays from each side of the clan page, whether it touches
 * the menu, which way its two dragons face (-1: the picture is mirrored) and where the fret along
 * its edge runs.
 */
const bannerDrawing = (site: Locator) =>
  site.evaluate((page) => {
    const banner = page.querySelector('.api-clan-site-banner')!;
    const [outer, inner, menu] = [page, banner, page.querySelector('.api-clan-site-menu')!].map(
      (node) => node.getBoundingClientRect(),
    );
    const own = getComputedStyle(banner);
    return {
      insets: [Math.round(inner!.left - outer!.left), Math.round(outer!.right - inner!.right)],
      touchesMenu: Math.max(menu!.top - inner!.bottom, inner!.top - menu!.bottom) < 1,
      dragons: ['::before', '::after'].map((side) => {
        const { display, transform } = getComputedStyle(banner, side);
        if (display === 'none') return null;
        return transform === 'none' ? 1 : Math.sign(new DOMMatrix(transform).a);
      }),
      fret: own.backgroundImage.includes('hoi-van') ? own.backgroundPosition.split(',')[0] : null,
    };
  });

type LookFacts = { pictures: string[]; menuFont: string; darkPage: boolean };
/**
 * What a drawn page shows: every theme picture it paints (backgrounds, border images, ::before and
 * ::after, <img>), the lettering of its menu, and whether it is a dark page (light lettering).
 */
const lookFacts = (root: Locator, page: string, menu: string): Promise<LookFacts> =>
  root.evaluate(
    (top, [pageSelector, menuSelector]) => {
      const pictures = new Set<string>();
      const add = (value: string) => {
        for (const [, url] of value.matchAll(/url\("([^"]+)"\)/g)) {
          const path = new URL(url!, location.href).pathname;
          if (path.startsWith('/assets/website-themes/')) pictures.add(path);
        }
      };
      for (const element of [top, ...top.querySelectorAll('*')]) {
        if (!element.checkVisibility()) continue;
        const own = getComputedStyle(element);
        add(own.backgroundImage);
        add(own.borderImageSource);
        for (const pseudo of ['::before', '::after']) {
          const drawn = getComputedStyle(element, pseudo);
          if (['none', 'normal'].includes(drawn.content) || drawn.display === 'none') continue;
          add(drawn.backgroundImage);
          add(drawn.borderImageSource);
        }
        if (element instanceof HTMLImageElement) add(`url("${element.currentSrc}")`);
      }
      const sheet = top.matches(pageSelector!) ? top : top.querySelector(pageSelector!)!;
      const [r = 0, g = 0, b = 0] = getComputedStyle(sheet)
        .color.match(/[\d.]+/g)!
        .map(Number);
      return {
        pictures: [...pictures].sort(),
        menuFont: getComputedStyle(top.querySelector(menuSelector!)!)
          .fontFamily.split(',')[0]!
          .replace(/["']/g, '')
          .trim(),
        darkPage: 0.2126 * r + 0.7152 * g + 0.0722 * b > 128,
      };
    },
    [page, menu],
  );

test('every theme looks on the clan page like its preview in the theme picker', async ({
  page,
}) => {
  const owner = recording('owner');
  const ownSite = (owner.reads['/clans/3/website']!.body as { data: unknown }).data;
  await serve(page, owner, {
    'GET /clans/3/website': answer(200, ownSite),
    'GET /website-themes': answer(200, paged(websiteThemes, 50)),
  });
  await signIn(page, owner);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 720 });
  await go(page, '/website/edit');
  await page.getByRole('button', { name: 'Xem thử giao diện', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Xem thử giao diện website' });
  const picker = dialog.getByRole('group', { name: 'Mẫu giao diện' });
  const preview = dialog.locator('.api-site-appearance-layout .api-site-appearance-canvas');
  const previews = new Map<string, LookFacts>();
  for (const theme of themes) {
    await picker.getByText(theme.name, { exact: true }).click();
    const look = theme.code.toLowerCase().replace('_', '-');
    await expect(preview).toHaveClass(new RegExp(`\\bis-${look}\\b`));
    previews.set(
      theme.code,
      await lookFacts(preview, '.api-site-preview', '.api-site-preview-menu > span'),
    );
  }

  // The clan page a guest opens once the theme is applied, with the catalogue colours it carries.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  for (const theme of themes) {
    await serveGuestSite(page, theme);
    await page.goto(`/families/${slug}`);
    const site = page.locator(`.api-clan-site[data-theme="${theme.code}"]`);
    await expect(site.getByRole('heading', { name: 'Lời nói đầu' })).toBeVisible();
    await expect(site.getByRole('link', { name: postTitle }).first()).toBeVisible();
    const live = await lookFacts(site, '.api-clan-site', '.api-clan-site-menu a');
    const shown = previews.get(theme.code)!;
    expect
      .soft(
        shown.pictures.filter((picture) => !live.pictures.includes(picture)),
        `${theme.name}: pictures of the preview that the clan page does not draw`,
      )
      .toEqual([]);
    expect.soft(live.menuFont, `${theme.name}: menu lettering`).toBe(shown.menuFont);
    expect.soft(live.darkPage, `${theme.name}: dark page`).toBe(shown.darkPage);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
});

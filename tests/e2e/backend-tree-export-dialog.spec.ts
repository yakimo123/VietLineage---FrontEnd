import { expect, test } from '@playwright/test';

// A React component harness on Vite verifies async lifecycle independently of API fixtures.
test.skip(process.env.PLAYWRIGHT_TREE_EXPORT_ENCODER !== 'true', 'Opt-in Vite component proof.');

async function mountDialog(page: import('@playwright/test').Page, changeContent: boolean) {
  await page.goto('/');
  await page.evaluate(async (changeContent) => {
    const componentPath = '/src/features/backend-genealogy/tree-export/TreeExportDialog.tsx';
    const appearancePath = '/src/features/backend-genealogy/tree-editor/tree-appearance.ts';
    const reactPath = '/node_modules/.vite/deps/react.js';
    const domPath = '/node_modules/.vite/deps/react-dom_client.js';
    const [{ TreeExportDialog }, { DEFAULT_TREE_APPEARANCE }, reactModule, domModule] =
      await Promise.all([
        import(componentPath),
        import(appearancePath),
        import(reactPath),
        import(domPath),
      ]);
    const React = reactModule.default ?? reactModule;
    const dom = domModule.default ?? domModule;
    const host = document.createElement('div');
    document.body.append(host);
    const root = dom.createRoot(host);
    const layout = {
      width: 400,
      height: 240,
      people: [
        {
          node: {
            id: 1,
            fullName: 'Nguyễn Ánh Hồng',
            lifeStatus: 'ALIVE',
            archived: false,
            birthYear: 1940,
          },
          x: 40,
          y: 40,
          depth: 0,
        },
      ],
      references: [],
      families: [],
      partners: [],
      coParents: [],
      generations: 1,
      otherRelations: 0,
    };
    let generation = 0;
    const render = () =>
      root.render(
        React.createElement(TreeExportDialog, {
          layout: structuredClone(layout),
          appearance: { ...DEFAULT_TREE_APPEARANCE },
          title: 'Gia phả — thử component',
          scopeLabel: 'Dữ liệu đã tải',
          partial: false,
          scopeKey: 'component-proof',
          generations: new Map([[1, 1]]),
          viewport: { x: 0, y: 0, width: 400, height: 240 },
          onClose: () => {
            root.unmount();
            host.remove();
          },
          validateAccess: () =>
            new Promise<boolean>((resolve) =>
              window.setTimeout(() => {
                generation++;
                if (changeContent && generation === 1)
                  layout.people[0]!.node.fullName = 'Đã đổi nội dung';
                render();
                resolve(true);
              }, 80),
            ),
        }),
      );
    render();
  }, changeContent);
  await expect(page.getByRole('dialog', { name: 'Xuất sơ đồ gia phả' })).toBeVisible();
}

test('equivalent refetch objects do not abort or lock the export', async ({ page }) => {
  await mountDialog(page, false);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Tải ảnh PNG', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('VietLineage-gia-pha.png');
  await expect(page.getByText('Đã chuẩn bị tệp tải xuống.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tải ảnh PNG', exact: true })).toBeEnabled();
});

test('an actual content change cancels and hides the stale dialog', async ({ page }) => {
  await mountDialog(page, true);
  const downloads: string[] = [];
  page.on('download', (download) => downloads.push(download.suggestedFilename()));
  await page.getByRole('button', { name: 'Tải ảnh PNG', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Xuất sơ đồ gia phả' })).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(downloads).toEqual([]);
});

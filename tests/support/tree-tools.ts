import type { Page } from '@playwright/test';

/** The less frequent tree tools wait under “Công cụ” at the end of the toolbar. */
export async function openTreeTool(
  page: Page,
  name: 'Sắp xếp bố cục' | 'Giao diện cây' | 'Xuất sơ đồ',
) {
  await page.getByRole('button', { name: 'Công cụ', exact: true }).click();
  await page.getByRole('button', { name, exact: true }).click();
}

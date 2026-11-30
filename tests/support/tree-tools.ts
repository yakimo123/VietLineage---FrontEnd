import type { Page } from '@playwright/test';

/** The less frequent tree tools wait under “Công cụ” at the end of the toolbar. */
export async function openTreeTool(
  page: Page,
  name: 'Sắp xếp bố cục' | 'Giao diện cây' | 'Xuất sơ đồ',
) {
  await page.getByRole('button', { name: 'Công cụ', exact: true }).click();
  await page.getByRole('button', { name, exact: true }).click();
}

/**
 * “Tìm thành viên trên cây”: type the name into the type-ahead box and pick the suggestion
 * (P1-9 replaced the long list of every name).
 */
export async function findOnTree(page: Page, name: string) {
  await page.getByRole('combobox', { name: 'Tìm thành viên trên cây', exact: true }).fill(name);
  await page
    .getByRole('listbox', { name: 'Tìm thành viên trên cây', exact: true })
    .getByRole('option')
    .filter({ has: page.getByText(name, { exact: true }) })
    .click();
}

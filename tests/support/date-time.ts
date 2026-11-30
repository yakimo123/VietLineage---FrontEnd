import { expect, type Locator, type Page } from '@playwright/test';

type Scope = Page | Locator;

/**
 * P1-10: days are typed dd / mm / yyyy in three boxes named “<field>: ngày|tháng|năm”, and times
 * are picked from a 24-hour list (“<field>: giờ” when no label wraps it). Values stay ISO.
 */
export async function fillDay(scope: Scope, field: string, iso: string) {
  const [year, month, day] = iso.split('-');
  await scope.getByLabel(`${field}: ngày`, { exact: true }).fill(day!);
  await scope.getByLabel(`${field}: tháng`, { exact: true }).fill(month!);
  await scope.getByLabel(`${field}: năm`, { exact: true }).fill(year!);
}

/** A `yyyy-MM-ddTHH:mm` value into the day boxes and the time list of one field. */
export async function fillDateTime(scope: Scope, field: string, value: string) {
  await fillDay(scope, field, value.slice(0, 10));
  await scope.getByLabel(`${field}: giờ`, { exact: true }).selectOption(value.slice(11));
}

export async function expectDateTime(scope: Scope, field: string, value: string) {
  const [year, month, day] = value.slice(0, 10).split('-');
  await expect(scope.getByLabel(`${field}: ngày`, { exact: true })).toHaveValue(day!);
  await expect(scope.getByLabel(`${field}: tháng`, { exact: true })).toHaveValue(month!);
  await expect(scope.getByLabel(`${field}: năm`, { exact: true })).toHaveValue(year!);
  await expect(scope.getByLabel(`${field}: giờ`, { exact: true })).toHaveValue(value.slice(11));
}

/** 24 giờ in steps of 15 minutes, never AM/PM. */
export async function expectVietnameseTime(time: Locator) {
  for (const value of ['00:00', '00:15', '13:45', '23:45'])
    await expect(time.locator(`option[value="${value}"]`)).toHaveText(value);
  await expect(time.locator('option[value="00:10"]')).toHaveCount(0);
  await expect(time.locator('option', { hasText: /AM|PM|SA|CH/ })).toHaveCount(0);
}

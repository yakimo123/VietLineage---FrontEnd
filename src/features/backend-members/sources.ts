/** Kinds of genealogy sources offered in forms; anything else typed earlier is shown as written. */
export const sourceTypes = [
  { code: 'GIA_PHA', label: 'Gia phả, tộc phả' },
  { code: 'VAN_BIA', label: 'Văn bia, sắc phong, câu đối' },
  { code: 'HO_TICH', label: 'Giấy tờ hộ tịch' },
  { code: 'LOI_KE', label: 'Lời kể của người thân' },
  { code: 'ANH_TU_LIEU', label: 'Ảnh tư liệu' },
  { code: 'KHAC', label: 'Nguồn khác' },
] as const;

/**
 * A known kind by name; a kind typed in words is shown as written, while a bare code from other
 * tools or sample data (“DEMO”) reads as “Nguồn khác” instead of a technical word.
 */
export function sourceTypeLabel(code: string) {
  const known = sourceTypes.find((type) => type.code === code)?.label;
  if (known) return known;
  return /^[A-Z0-9_]+$/.test(code.trim()) ? 'Nguồn khác' : code;
}

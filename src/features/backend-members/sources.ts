/** Kinds of genealogy sources offered in forms; anything else typed earlier is shown as written. */
export const sourceTypes = [
  { code: 'GIA_PHA', label: 'Gia phả, tộc phả' },
  { code: 'VAN_BIA', label: 'Văn bia, sắc phong, câu đối' },
  { code: 'HO_TICH', label: 'Giấy tờ hộ tịch' },
  { code: 'LOI_KE', label: 'Lời kể của người thân' },
  { code: 'ANH_TU_LIEU', label: 'Ảnh tư liệu' },
  { code: 'KHAC', label: 'Nguồn khác' },
] as const;

export function sourceTypeLabel(code: string) {
  return sourceTypes.find((type) => type.code === code)?.label ?? code;
}

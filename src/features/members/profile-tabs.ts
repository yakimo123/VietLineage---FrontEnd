export const memberProfileTabs = [
  { key: 'overview', label: 'Hồ sơ' },
  { key: 'story', label: 'Tiểu sử' },
  { key: 'photos', label: 'Thư viện ảnh' },
  { key: 'timeline', label: 'Dòng thời gian' },
] as const;
export type MemberProfileTab = (typeof memberProfileTabs)[number]['key'];

export function resolveProfileTab(requested: string | null, deceased: boolean): MemberProfileTab {
  return (
    memberProfileTabs.find((item) => item.key === requested)?.key ??
    (deceased ? 'story' : 'overview')
  );
}

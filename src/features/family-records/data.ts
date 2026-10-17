import { membersFixture } from '@/features/members/data';
import type { FamilySnapshot, RecordedDate } from './model';

export const unknownDate: RecordedDate = { precision: 'unknown', value: '' };
const year = (value: string): RecordedDate => ({ precision: 'year', value });

/** Fictional extended records. They deliberately do not rewrite the legacy tree adapter. */
export function initialFamilyRecords(): FamilySnapshot[] {
  const main: FamilySnapshot = {
    treeId: 'nguyen-main',
    version: 1,
    people: [
      ...membersFixture.map((person) => ({
        id: person.id,
        name: person.fullName,
        birth: { precision: 'exact' as const, value: person.birthDate },
        deceased: Boolean(person.deathDate),
        death: person.deathDate
          ? { precision: 'exact' as const, value: person.deathDate }
          : unknownDate,
        note: person.biography,
      })),
      {
        id: 'extended-huong',
        name: 'Võ Thị Hương',
        birth: year('1938'),
        deceased: true,
        death: year('1962'),
        supplemental: true,
        note: 'Hồ sơ bổ sung giả định để minh họa hôn phối trước; không phải người trong cây hiện tại.',
      },
      {
        id: 'extended-bao',
        name: 'Nguyễn Đình Bảo',
        birth: year('1961'),
        deceased: false,
        death: unknownDate,
        supplemental: true,
        note: 'Hồ sơ con của quan hệ hôn phối đầu trong dữ liệu minh họa mở rộng.',
      },
    ],
    unions: [
      {
        id: 'union-minh-huong',
        partners: ['minh', 'extended-huong'],
        start: year('1960'),
        end: year('1962'),
        status: 'ended',
        note: 'Quan hệ kết thúc khi bà Hương qua đời. Năm ghi theo sổ tay minh họa, chưa biết ngày/tháng.',
        source: 'Sổ tay gia đình giả định · trang 12',
      },
      {
        id: 'union-minh-lan',
        partners: ['minh', 'lan'],
        start: year('1963'),
        end: { precision: 'exact', value: '2021-09-18' },
        status: 'ended',
        note: 'Quan hệ tiếp theo được ghi riêng, không thay thế người mẹ của các con ở quan hệ trước.',
        source: 'Sổ tay gia đình giả định · trang 15',
      },
      {
        id: 'union-hung-mai',
        partners: ['hung', 'mai'],
        start: year('1990'),
        end: unknownDate,
        status: 'ongoing',
        note: 'Quan hệ cha–mẹ của An và Linh trong gia đình mẫu.',
        source: 'Hồ sơ gia đình giả định · bản 01',
      },
      {
        id: 'union-ha-duc',
        partners: ['duc', 'ha'],
        start: unknownDate,
        end: unknownDate,
        status: 'ongoing',
        note: 'Chưa rõ năm bắt đầu; không tự gán ngày 01/01 để lấp dữ liệu thiếu.',
        source: 'Lời kể gia đình giả định · bản 02',
      },
    ],
    parentage: [
      {
        childId: 'extended-bao',
        fatherId: 'minh',
        motherId: 'extended-huong',
        unionId: 'union-minh-huong',
      },
      { childId: 'hung', fatherId: 'minh', motherId: 'lan', unionId: 'union-minh-lan' },
      { childId: 'ha', fatherId: 'minh', motherId: 'lan', unionId: 'union-minh-lan' },
      { childId: 'an', fatherId: 'hung', motherId: 'mai', unionId: 'union-hung-mai' },
      { childId: 'linh', fatherId: 'hung', motherId: 'mai', unionId: 'union-hung-mai' },
      { childId: 'nam', fatherId: 'duc', motherId: 'ha', unionId: 'union-ha-duc' },
    ],
    events: [
      {
        id: 'event-minh-study',
        personId: 'minh',
        kind: 'education',
        title: 'Hoàn thành chương trình sư phạm',
        date: year('1958'),
        place: 'Quảng Nam',
        description:
          'Cột mốc học tập trong câu chuyện gia đình mẫu. Chỉ có năm, không có ngày và tháng.',
        source: 'Ghi chép gia đình giả định · trang 08',
      },
      {
        id: 'event-minh-work',
        personId: 'minh',
        kind: 'career',
        title: 'Bắt đầu công việc dạy học',
        date: year('1959'),
        place: 'Hội An',
        description:
          'Ông bắt đầu công việc nhà giáo và lưu lại những kỷ niệm về các lớp học đầu tiên.',
        source: 'Sổ tay gia đình giả định · trang 09',
      },
      {
        id: 'event-minh-book',
        personId: 'minh',
        kind: 'memory',
        title: 'Ghi chép những trang gia phả đầu tiên',
        date: unknownDate,
        place: 'Nhà gia đình',
        description:
          'Chưa rõ thời điểm bắt đầu. Bản ghi giữ nguyên độ không chắc chắn của nguồn tư liệu.',
        source: 'Lời kể gia đình giả định · bản 03',
      },
    ],
  };
  const lan = main.people.find((person) => person.id === 'lan')!;
  return [
    main,
    {
      treeId: 'tran-public',
      version: 1,
      people: [
        {
          ...lan,
          birth: year('1940'),
          note: 'Nghệ nhân may trong câu chuyện gia đình giả định. Bản công khai chỉ có năm sinh và giới thiệu đã cho phép.',
        },
      ],
      unions: [],
      parentage: [],
      events: [],
    },
    {
      treeId: 'maternal-private',
      version: 1,
      people: [
        {
          ...lan,
          note: 'Ghi chép nhánh ngoại minh họa, được chia sẻ riêng cho tài khoản member@example.test. Quyền này độc lập với quyền quản trị cây Nguyễn Đình.',
        },
      ],
      unions: [],
      parentage: [],
      events: [],
    },
  ];
}

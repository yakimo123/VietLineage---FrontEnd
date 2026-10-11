import type { Member } from './types';

/** Fictional demonstration family. These records do not describe real people. */
export const membersFixture: Member[] = [
  {
    id: 'minh',
    fullName: 'Nguyễn Đình Minh',
    gender: 'male',
    birthDate: '1937-03-12',
    deathDate: '2021-09-18',
    generation: 1,
    hometown: 'Hội An, Quảng Nam',
    occupation: 'Nhà giáo',
    spouseId: 'lan',
    biography:
      'Người thầy yêu những câu chuyện quê nhà. Trong gia đình mẫu này, ông bắt đầu ghi chép gia phả từ những cuốn sổ tay, để con cháu hiểu và gìn giữ ký ức của gia đình.',
  },
  {
    id: 'lan',
    fullName: 'Trần Thị Lan',
    gender: 'female',
    birthDate: '1940-06-20',
    generation: 1,
    hometown: 'Hội An, Quảng Nam',
    occupation: 'Nghệ nhân may',
    spouseId: 'minh',
    biography:
      'Bà yêu công việc may vá và những bữa cơm sum họp. Những câu chuyện bà kể là một phần ký ức của ba thế hệ trong gia đình mẫu.',
  },
  {
    id: 'hung',
    fullName: 'Nguyễn Đình Hùng',
    gender: 'male',
    birthDate: '1965-02-15',
    generation: 2,
    hometown: 'Đà Nẵng',
    occupation: 'Kỹ sư xây dựng',
    fatherId: 'minh',
    motherId: 'lan',
    spouseId: 'mai',
    biography:
      'Ông Hùng nối tiếp việc ghi chép gia phả của cha. Ông thường dành thời gian sắp xếp ảnh cũ và ghi lại những cột mốc đáng nhớ của gia đình.',
  },
  {
    id: 'mai',
    fullName: 'Lê Thị Mai',
    gender: 'female',
    birthDate: '1967-11-08',
    generation: 2,
    hometown: 'Huế',
    occupation: 'Giáo viên',
    spouseId: 'hung',
    biography:
      'Bà Mai yêu văn học và trân trọng truyền thống hiếu học. Bà cùng gia đình gìn giữ những bức ảnh và kỷ vật qua nhiều năm.',
  },
  {
    id: 'ha',
    fullName: 'Nguyễn Đình Hà',
    gender: 'female',
    birthDate: '1968-08-24',
    generation: 2,
    hometown: 'Hội An, Quảng Nam',
    occupation: 'Thủ thư',
    fatherId: 'minh',
    motherId: 'lan',
    spouseId: 'duc',
    biography:
      'Bà Hà yêu sách và những câu chuyện lịch sử địa phương. Bà muốn con cháu hiểu rằng ký ức gia đình được tạo nên từ những điều bình dị.',
  },
  {
    id: 'duc',
    fullName: 'Phạm Văn Đức',
    gender: 'male',
    birthDate: '1966-04-03',
    generation: 2,
    hometown: 'Đà Nẵng',
    occupation: 'Kiến trúc sư',
    spouseId: 'ha',
    biography:
      'Ông Đức yêu kiến trúc truyền thống. Ông thường vẽ lại những góc nhà xưa để lưu giữ hình ảnh quen thuộc cho các thế hệ sau.',
  },
  {
    id: 'an',
    fullName: 'Nguyễn Đình An',
    gender: 'male',
    birthDate: '1992-05-16',
    generation: 3,
    hometown: 'Đà Nẵng',
    occupation: 'Kỹ sư phần mềm',
    fatherId: 'hung',
    motherId: 'mai',
    biography:
      'An thích công nghệ và những chuyến về quê. Anh góp phần số hóa những trang gia phả cũ, giúp ký ức gia đình dễ dàng được tiếp nối.',
  },
  {
    id: 'linh',
    fullName: 'Nguyễn Đình Linh',
    gender: 'female',
    birthDate: '1996-10-09',
    generation: 3,
    hometown: 'Đà Nẵng',
    occupation: 'Nhà thiết kế',
    fatherId: 'hung',
    motherId: 'mai',
    biography:
      'Linh lưu giữ câu chuyện gia đình qua tranh vẽ và những bức ảnh. Cô quan tâm đến cách thế hệ trẻ kết nối với cội nguồn bằng ngôn ngữ sáng tạo.',
  },
  {
    id: 'nam',
    fullName: 'Phạm Hoài Nam',
    gender: 'male',
    birthDate: '1994-12-01',
    generation: 3,
    hometown: 'Hội An, Quảng Nam',
    occupation: 'Nhiếp ảnh gia',
    fatherId: 'duc',
    motherId: 'ha',
    biography:
      'Nam thích chụp ảnh những lần gia đình đoàn tụ. Những bức ảnh của anh ghi lại các khoảnh khắc gần gũi giữa ông bà, cha mẹ và con cháu.',
  },
];

export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();
}

export function formatLifeYears(member: Member): string {
  return `${member.birthDate.slice(0, 4)} – ${member.deathDate ? member.deathDate.slice(0, 4) : 'nay'}`;
}

export function matchesMemberSearch(member: Member, query: string) {
  return normalizeSearch(`${member.fullName} VL-${member.id} ${member.hometown}`).includes(
    normalizeSearch(query),
  );
}

export function formatMemberDate(value: string): string {
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

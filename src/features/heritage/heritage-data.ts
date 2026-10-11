export type HeritageCategory = 'Nghi lễ' | 'Không gian' | 'Trang phục';

export interface HeritageItem {
  id: string;
  title: string;
  description: string;
  image: string;
  alt: string;
  category: HeritageCategory | 'Ảnh xem thử';
  preview?: boolean;
  album?: string;
  kind?: 'image' | 'document';
  mimeType?: string;
  fileName?: string;
  historicalDate?: string;
  visibility?: 'private' | 'family' | 'public';
}

/** Local illustrative photographs, not verified records of the demo family. */
export const heritageItems: HeritageItem[] = [
  {
    id: 'nghi-thuc-dang-le',
    title: 'Khoảnh khắc dâng lễ',
    description:
      'Những người tham gia trong trang phục lễ truyền thống, cùng thực hiện một nghi thức tưởng nhớ tổ tiên.',
    image: '/assets/ceremony-01.jpg',
    alt: 'Những người mặc áo lễ xanh tham gia nghi thức trong nhà thờ họ',
    category: 'Nghi lễ',
  },
  {
    id: 'khong-gian-tho-tu',
    title: 'Không gian thờ tự',
    description: 'Bàn thờ và các đồ thờ truyền thống tạo nên không gian trang nghiêm cho buổi lễ.',
    image: '/assets/ceremony-02.jpg',
    alt: 'Những người làm lễ trước bàn thờ trong không gian thờ tự',
    category: 'Không gian',
  },
  {
    id: 'sac-mau-ao-le',
    title: 'Sắc màu áo lễ',
    description: 'Sắc xanh và đỏ của áo lễ gợi nhắc một nét đẹp trong sinh hoạt văn hóa dòng họ.',
    image: '/assets/ceremony-03.jpg',
    alt: 'Ba người mặc áo lễ xanh và đỏ trong một nghi thức truyền thống',
    category: 'Trang phục',
  },
];

import type { FamilyEvent } from './types';

/** Fictional events for the frontend demo; no production API or actual invitations. */
export const events: FamilyEvent[] = [
  {
    id: 'hop-mat-thang-10',
    title: 'Gặp mặt đầu tháng',
    date: '2026-10-01',
    startTime: '09:00',
    endTime: '11:00',
    location: 'Nhà sinh hoạt gia đình',
    address: 'Địa điểm minh họa, Hà Nội',
    category: 'Cuộc họp',
    description:
      'Cùng điểm lại những hoạt động đã qua, chia sẻ câu chuyện gia đình và chuẩn bị cho các dịp sum họp cuối năm.',
    attendeeCount: 18,
    agenda: [
      { time: '09:00', title: 'Đón tiếp', description: 'Gặp gỡ và trò chuyện đầu buổi.' },
      {
        time: '09:30',
        title: 'Chia sẻ hoạt động',
        description: 'Điểm lại tư liệu và các hoạt động gìn giữ gia phả.',
      },
      {
        time: '10:30',
        title: 'Thống nhất kế hoạch',
        description: 'Trao đổi về lịch sinh hoạt trong những tháng tiếp theo.',
      },
    ],
  },
  {
    id: 'gio-to-2026',
    title: 'Lễ giỗ Tổ Nguyễn Đình',
    date: '2026-10-18',
    startTime: '08:00',
    endTime: '13:00',
    location: 'Nhà thờ họ Nguyễn Đình',
    address: 'Địa điểm minh họa, Hà Nội',
    category: 'Ngày giỗ',
    description:
      'Một dịp để các thế hệ cùng trở về, dâng hương tưởng nhớ tổ tiên và kể lại những câu chuyện về cội nguồn. Sau phần nghi lễ, gia đình cùng dùng bữa và gặp gỡ con cháu xa quê.',
    attendeeCount: 42,
    image: '/assets/ceremony-01.jpg',
    photos: [
      {
        src: '/assets/ceremony-01.jpg',
        title: 'Nghi thức dâng lễ',
        caption: 'Ảnh tư liệu minh họa',
      },
      {
        src: '/assets/ceremony-02.jpg',
        title: 'Không gian thờ tự',
        caption: 'Ảnh tư liệu minh họa',
      },
      {
        src: '/assets/ceremony-03.jpg',
        title: 'Trang phục tế lễ truyền thống',
        caption: 'Ảnh tư liệu minh họa',
      },
    ],
    agenda: [
      {
        time: '08:00',
        title: 'Đón tiếp con cháu',
        description: 'Gặp gỡ người thân tại sân nhà thờ họ.',
      },
      {
        time: '09:00',
        title: 'Dâng hương tưởng niệm',
        description: 'Cùng tưởng nhớ công đức tổ tiên và gìn giữ nét đẹp truyền thống.',
      },
      {
        time: '10:00',
        title: 'Câu chuyện cội nguồn',
        description: 'Lắng nghe ký ức gia đình qua lời kể của các bậc cao niên.',
      },
      {
        time: '11:30',
        title: 'Bữa cơm sum họp',
        description: 'Dùng bữa thân mật và ghi lại những khoảnh khắc đáng nhớ.',
      },
    ],
  },
  {
    id: 'khuyen-hoc-2026',
    title: 'Ngày hội khuyến học',
    date: '2026-10-25',
    startTime: '08:30',
    endTime: '11:30',
    location: 'Nhà sinh hoạt gia đình',
    address: 'Địa điểm minh họa, Hà Nội',
    category: 'Khuyến học',
    description:
      'Gặp gỡ, động viên các con cháu trong năm học mới. Một buổi sáng cùng chia sẻ kinh nghiệm học tập, đọc sách và ước mơ tương lai.',
    attendeeCount: 26,
    agenda: [
      {
        time: '08:30',
        title: 'Chào đón các gia đình',
        description: 'Làm quen và chia sẻ câu chuyện năm học mới.',
      },
      {
        time: '09:00',
        title: 'Góc học tập',
        description: 'Các thế hệ trao đổi những thói quen học tập hữu ích.',
      },
      {
        time: '10:00',
        title: 'Gửi lời động viên',
        description: 'Ghi nhận những nỗ lực và ước mơ của con cháu.',
      },
    ],
  },
  {
    id: 'sum-hop-thang-11',
    title: 'Một ngày về với gia đình',
    date: '2026-11-15',
    startTime: '09:00',
    endTime: '15:00',
    location: 'Nhà thờ họ Nguyễn Đình',
    address: 'Địa điểm minh họa, Hà Nội',
    category: 'Sum họp',
    description:
      'Dành một ngày chậm lại bên người thân: cùng xem ảnh cũ, bổ sung câu chuyện vào gia phả và lưu giữ kỷ niệm mới cho những thế hệ sau.',
    attendeeCount: 34,
    agenda: [
      {
        time: '09:00',
        title: 'Chào buổi sáng',
        description: 'Cùng chuẩn bị không gian sinh hoạt chung.',
      },
      {
        time: '10:00',
        title: 'Ký ức qua những bức ảnh',
        description: 'Xem lại tư liệu và kể chuyện gia đình.',
      },
      {
        time: '12:00',
        title: 'Bữa cơm gia đình',
        description: 'Gặp gỡ, trò chuyện và chụp ảnh lưu niệm.',
      },
    ],
  },
];

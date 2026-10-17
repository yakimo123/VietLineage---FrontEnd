import type { DonationCampaign, DonationDatabase, DonationRecord } from './schema';

/** Fictional examples only: no bank details, real transfers, or real receipts. */
export const donationCampaigns: DonationCampaign[] = [
  {
    id: 'heritage-2026',
    clanId: 'nguyen-dinh',
    title: 'Gìn giữ từ đường',
    description:
      'Chung tay bảo tồn không gian thờ tự, số hóa tài liệu và gìn giữ ký ức của dòng họ.',
    goal: 50_000_000,
    status: 'open',
    category: 'heritage',
    endLabel: 'Đợt vận động minh họa 2026',
  },
  {
    id: 'education-2026',
    clanId: 'nguyen-dinh',
    title: 'Tiếp bước con cháu',
    description: 'Quỹ khuyến học minh họa, động viên những nỗ lực học tập của thế hệ tiếp nối.',
    goal: 30_000_000,
    status: 'open',
    category: 'education',
    endLabel: 'Năm học 2026–2027 · minh họa',
  },
  {
    id: 'gathering-2026',
    clanId: 'nguyen-dinh',
    title: 'Một ngày sum họp',
    description: 'Cùng chuẩn bị những hoạt động gặp gỡ, kết nối các thế hệ trong dòng họ.',
    goal: 20_000_000,
    status: 'open',
    category: 'gathering',
    endLabel: 'Chương trình sum họp · minh họa',
  },
];

function seedRecord(
  id: string,
  campaignId: string,
  ownerId: string,
  donorName: string,
  amount: number,
  status: DonationRecord['status'],
  privacy: DonationRecord['privacy'] = 'named',
): DonationRecord {
  const at = '2026-10-10T08:00:00.000Z';
  return {
    id,
    clanId: 'nguyen-dinh',
    campaignId,
    ownerId,
    donorName,
    amount,
    status,
    privacy,
    note: 'Bản ghi giả để kiểm tra giao diện. Không có giao dịch thực.',
    reference: `MINHHOA-${id}`,
    createdAt: at,
    updatedAt: at,
    revision: status === 'confirmed' ? 2 : 1,
    submissionId: `seed-${id}`,
    audit: [
      {
        id: `${id}-created`,
        actorId: ownerId,
        actorName: donorName,
        at,
        action: 'created',
        reason: 'Dữ liệu minh họa được tạo sẵn.',
        previousStatus: null,
        nextStatus: status === 'confirmed' ? 'reported' : status,
      },
      ...(status === 'confirmed'
        ? [
            {
              id: `${id}-confirmed`,
              actorId: 'local-admin',
              actorName: 'Nguyễn Đình An',
              at: '2026-10-11T09:30:00.000Z',
              action: 'confirmed' as const,
              reason: 'Xác nhận mô phỏng để kiểm tra tổng hợp. Không phải biên nhận.',
              previousStatus: 'reported' as const,
              nextStatus: 'confirmed' as const,
            },
          ]
        : []),
    ],
  };
}

export function seedDonations(clanId: string): DonationDatabase {
  return {
    version: 1,
    clanId,
    records:
      clanId === 'nguyen-dinh'
        ? [
            seedRecord(
              'sample-001',
              'heritage-2026',
              'fixture-hoang',
              'Nguyễn Đình Hoàng',
              12_000_000,
              'confirmed',
            ),
            seedRecord(
              'sample-002',
              'heritage-2026',
              'fixture-lan',
              'Nguyễn Thị Lan',
              5_000_000,
              'confirmed',
              'anonymous',
            ),
            seedRecord(
              'sample-003',
              'education-2026',
              'fixture-minh',
              'Nguyễn Đình Minh',
              8_000_000,
              'confirmed',
            ),
            seedRecord(
              'sample-004',
              'gathering-2026',
              'fixture-tam',
              'Nguyễn Thị Tâm',
              3_000_000,
              'confirmed',
            ),
            seedRecord(
              'sample-005',
              'heritage-2026',
              'local-member',
              'Nguyễn Đình Hùng',
              500_000,
              'reported',
            ),
            seedRecord(
              'sample-006',
              'education-2026',
              'local-contributor',
              'Nguyễn Thị Hà',
              300_000,
              'pledged',
            ),
          ]
        : [],
  };
}

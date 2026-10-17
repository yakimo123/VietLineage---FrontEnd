import { getActiveLocalUser } from '@/features/auth/api/offline-accounts';
import type { AuthUser } from '@/features/auth/schemas';
import { isMockMode } from '@/shared/config/env';
import { donationCampaigns, seedDonations } from './fixtures';
import {
  donationDatabaseSchema,
  donationInputSchema,
  type DonationAudit,
  type DonationDatabase,
  type DonationInput,
  type DonationRecord,
} from './schema';

export const DONATIONS_STORAGE_PREFIX = 'vietlineage.local.donations.v1.';
export const DONATIONS_CHANGED_EVENT = 'vietlineage:donations-changed';
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
type Dependencies = {
  activeUser?: () => AuthUser | null;
  storage?: () => StoragePort;
  mockEnabled?: () => boolean;
  now?: () => string;
  newId?: () => string;
};

export function canReviewDonations(user: AuthUser | null | undefined) {
  // Platform administration does not imply membership or custody of a clan's funds.
  return Boolean(user?.clanId && user.role === 'clan-admin');
}

/** Replace this adapter with BE endpoints later. localStorage is not a security/financial boundary. */
export function createDonationRepository(dependencies: Dependencies = {}) {
  const activeUser = dependencies.activeUser ?? getActiveLocalUser;
  const storage = dependencies.storage ?? (() => localStorage);
  const mockEnabled = dependencies.mockEnabled ?? (() => isMockMode);
  const now = dependencies.now ?? (() => new Date().toISOString());
  const newId = dependencies.newId ?? (() => crypto.randomUUID());

  function requireUser(expectedUserId?: string) {
    if (!mockEnabled())
      throw new Error(
        'Module đóng góp chưa được kết nối API. Không có yêu cầu chuyển tiền nào được gửi.',
      );
    const user = activeUser();
    if (!user?.clanId || user.role === 'platform-admin')
      throw new Error(
        'Chỉ thành viên của dòng họ đang chọn mới được xem và ghi nhận đóng góp. Quản trị nền tảng không mặc nhiên có quyền này.',
      );
    if (expectedUserId && user.id !== expectedUserId)
      throw new Error('Phiên tài khoản đã thay đổi. Đóng biểu mẫu và mở lại; chưa lưu thay đổi.');
    return user as AuthUser & { clanId: string };
  }

  function read(clanId: string): DonationDatabase {
    let raw: string | null;
    try {
      raw = storage().getItem(`${DONATIONS_STORAGE_PREFIX}${clanId}`);
    } catch {
      throw new Error(
        'Không thể đọc sổ đóng góp trên thiết bị. Cho phép trình duyệt lưu trữ và thử lại.',
      );
    }
    if (!raw) return seedDonations(clanId);
    try {
      const database = donationDatabaseSchema.parse(JSON.parse(raw));
      if (
        database.clanId !== clanId ||
        database.records.some((record) => record.clanId !== clanId) ||
        new Set(database.records.map((record) => record.id)).size !== database.records.length
      )
        throw new Error();
      return database;
    } catch {
      throw new Error(
        'Sổ đóng góp trên thiết bị không hợp lệ. Dữ liệu gốc được giữ nguyên, chưa bị ghi đè.',
      );
    }
  }

  function save(database: DonationDatabase, expected: AuthUser & { clanId: string }) {
    const latest = requireUser(expected.id);
    if (latest.clanId !== expected.clanId || latest.role !== expected.role)
      throw new Error('Dòng họ hoặc quyền của bạn đã thay đổi. Chưa lưu bản ghi.');
    const values = donationDatabaseSchema.parse(database);
    try {
      storage().setItem(`${DONATIONS_STORAGE_PREFIX}${expected.clanId}`, JSON.stringify(values));
    } catch {
      throw new Error('Không thể lưu sổ đóng góp. Bộ nhớ có thể đã đầy; chưa ghi nhận thành công.');
    }
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(DONATIONS_CHANGED_EVENT));
  }

  function openCampaign(campaignId: string, clanId: string) {
    const campaign = donationCampaigns.find(
      (item) => item.id === campaignId && item.clanId === clanId,
    );
    if (!campaign || campaign.status !== 'open')
      throw new Error('Đợt đóng góp không còn mở hoặc không thuộc dòng họ của bạn.');
    return campaign;
  }

  function audit(
    user: AuthUser,
    action: DonationAudit['action'],
    previousStatus: DonationRecord['status'] | null,
    nextStatus: DonationRecord['status'],
    reason: string,
  ): DonationAudit {
    return {
      id: newId(),
      actorId: user.id,
      actorName: user.fullName,
      at: now(),
      action,
      previousStatus,
      nextStatus,
      reason,
    };
  }

  function getRecord(database: DonationDatabase, id: string, expectedRevision: number) {
    const record = database.records.find((item) => item.id === id);
    if (!record) throw new Error('Không tìm thấy bản ghi trong dòng họ đang chọn.');
    if (record.revision !== expectedRevision)
      throw new Error('Bản ghi vừa được thay đổi. Tải lại sổ đóng góp trước khi tiếp tục.');
    return record;
  }

  return {
    snapshot(expectedUserId?: string) {
      const user = requireUser(expectedUserId);
      const database = read(user.clanId);
      const campaigns = donationCampaigns
        .filter((item) => item.clanId === user.clanId)
        .map((campaign) => {
          const confirmed = database.records.filter(
            (record) => record.campaignId === campaign.id && record.status === 'confirmed',
          );
          return {
            ...campaign,
            confirmedAmount: confirmed.reduce((sum, record) => sum + record.amount, 0),
            confirmedCount: confirmed.length,
          };
        });
      const manager = canReviewDonations(user);
      return {
        campaigns,
        records: database.records
          .filter((record) => manager || record.ownerId === user.id)
          .sort((first, second) => second.updatedAt.localeCompare(first.updatedAt)),
        canReview: manager,
      };
    },

    create(expectedUserId: string, input: DonationInput, submissionId: string) {
      const user = requireUser(expectedUserId);
      const values = donationInputSchema.parse(input);
      if (!submissionId.trim() || submissionId.length > 150)
        throw new Error('Mã yêu cầu không hợp lệ. Mở lại biểu mẫu.');
      openCampaign(values.campaignId, user.clanId);
      const database = read(user.clanId);
      const existing = database.records.find(
        (item) => item.ownerId === user.id && item.submissionId === submissionId,
      );
      if (existing) {
        if (
          existing.campaignId !== values.campaignId ||
          existing.amount !== values.amount ||
          existing.privacy !== values.privacy ||
          existing.note !== values.note ||
          existing.reference !== (values.submission === 'report' ? values.reference : '')
        )
          throw new Error(
            'Yêu cầu này đã được ghi nhận với nội dung khác. Mở biểu mẫu mới để tạo một đăng ký khác.',
          );
        return existing; // Retry/double-click cannot create another contribution.
      }
      if (database.records.length >= 2000)
        throw new Error(
          'Sổ minh họa trên thiết bị đã đạt giới hạn 2.000 bản ghi. Chưa tạo thêm dữ liệu.',
        );
      const at = now();
      const status = values.submission === 'report' ? 'reported' : 'pledged';
      const record: DonationRecord = {
        id: newId(),
        clanId: user.clanId,
        campaignId: values.campaignId,
        ownerId: user.id,
        donorName: user.fullName,
        amount: values.amount,
        privacy: values.privacy,
        note: values.note,
        reference: values.submission === 'report' ? values.reference : '',
        status,
        createdAt: at,
        updatedAt: at,
        revision: 1,
        submissionId,
        audit: [
          audit(
            user,
            'created',
            null,
            status,
            'Người dùng tạo bản ghi minh họa. Chưa phải khoản tiền đã nhận.',
          ),
        ],
      };
      save({ ...database, records: [...database.records, record] }, user);
      return record;
    },

    report(expectedUserId: string, recordId: string, revision: number, input: DonationInput) {
      const user = requireUser(expectedUserId);
      const values = donationInputSchema.parse({ ...input, submission: 'report' });
      const database = read(user.clanId);
      const record = getRecord(database, recordId, revision);
      if (record.ownerId !== user.id) throw new Error('Bạn chỉ được bổ sung bản ghi do mình tạo.');
      if (!['pledged', 'rejected'].includes(record.status))
        throw new Error('Chỉ bản đăng ký hoặc bản cần bổ sung mới được gửi đối chiếu.');
      if (values.campaignId !== record.campaignId)
        throw new Error('Không thể chuyển mục đích của một bản ghi đã tạo.');
      openCampaign(record.campaignId, user.clanId);
      const next: DonationRecord = {
        ...record,
        amount: values.amount,
        privacy: values.privacy,
        note: values.note,
        reference: values.reference,
        status: 'reported',
        updatedAt: now(),
        revision: record.revision + 1,
        audit: [
          ...record.audit,
          audit(
            user,
            record.status === 'rejected' ? 'resubmitted' : 'reported',
            record.status,
            'reported',
            'Bổ sung thông tin đối chiếu minh họa; chờ quản trị dòng họ kiểm tra.',
          ),
        ],
      };
      save(
        {
          ...database,
          records: database.records.map((item) => (item.id === record.id ? next : item)),
        },
        user,
      );
      return next;
    },

    cancel(expectedUserId: string, recordId: string, revision: number, reason: string) {
      const user = requireUser(expectedUserId);
      const database = read(user.clanId);
      const record = getRecord(database, recordId, revision);
      if (
        record.ownerId !== user.id ||
        !['pledged', 'reported', 'rejected'].includes(record.status)
      )
        throw new Error(
          'Chỉ người tạo được hủy bản ghi chưa xác nhận. Không xóa hay hoàn tiền qua hệ thống.',
        );
      const explanation = reason.trim();
      if (explanation.length < 5 || explanation.length > 500)
        throw new Error('Nhập lý do từ 5 đến 500 ký tự.');
      const next: DonationRecord = {
        ...record,
        status: 'cancelled',
        updatedAt: now(),
        revision: record.revision + 1,
        audit: [...record.audit, audit(user, 'cancelled', record.status, 'cancelled', explanation)],
      };
      save(
        {
          ...database,
          records: database.records.map((item) => (item.id === record.id ? next : item)),
        },
        user,
      );
      return next;
    },

    review(
      expectedUserId: string,
      recordId: string,
      revision: number,
      decision: 'confirm' | 'reject' | 'reopen',
      reason: string,
    ) {
      const user = requireUser(expectedUserId);
      if (!canReviewDonations(user))
        throw new Error('Chỉ quản trị dòng họ được đối chiếu bản ghi.');
      const database = read(user.clanId);
      const record = getRecord(database, recordId, revision);
      if (record.ownerId === user.id)
        throw new Error('Không được tự xác nhận hoặc đối chiếu lại bản ghi của chính mình.');
      if (
        (decision === 'reopen' && record.status !== 'confirmed') ||
        (decision !== 'reopen' && record.status !== 'reported')
      )
        throw new Error('Trạng thái bản ghi không còn phù hợp. Tải lại để kiểm tra.');
      const explanation = reason.trim();
      if (explanation.length < 5 || explanation.length > 500)
        throw new Error('Nhập ghi chú đối chiếu từ 5 đến 500 ký tự.');
      const status =
        decision === 'confirm' ? 'confirmed' : decision === 'reject' ? 'rejected' : 'reported';
      const action =
        decision === 'confirm' ? 'confirmed' : decision === 'reject' ? 'rejected' : 'reopened';
      const next: DonationRecord = {
        ...record,
        status,
        updatedAt: now(),
        revision: record.revision + 1,
        audit: [...record.audit, audit(user, action, record.status, status, explanation)],
      };
      save(
        {
          ...database,
          records: database.records.map((item) => (item.id === record.id ? next : item)),
        },
        user,
      );
      return next;
    },
  };
}

export const donationRepository = createDonationRepository();
export type DonationSnapshot = ReturnType<typeof donationRepository.snapshot>;

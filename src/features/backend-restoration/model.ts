import { z } from 'zod';
import { pageSchema } from '@/features/backend-workspace/model';

/**
 * Phục hồi ảnh AI (BE `module/restoration`). Active clan members with verified email use shared
 * credits for their own private requests. The server answers 503 while the AI service, the private
 * store or new requests are switched off. Nothing here imitates a result.
 */
const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const version = z.number().int().nonnegative();
const count = z.number().int().nonnegative();
const instant = z.string().max(64).nullish();

export const MAX_BYTES = 10 * 1024 * 1024;
export const MAX_PIXELS = 20_000_000;
export const acceptedTypes = ['image/jpeg', 'image/png'] as const;

export const signedFileSchema = z.object({
  url: z.string().max(4096),
  httpMethod: z.string(),
  expiresAt: z.string(),
  requiredHeaders: z.record(z.string(), z.string()).nullish(),
});

export const uploadSchema = z.object({
  uploadId: id,
  version,
  status: z.string(),
  expiresAt: instant,
  file: signedFileSchema.nullish(),
});
export type RestorationUpload = z.infer<typeof uploadSchema>;

export const modes = ['RESTORE', 'RESTORE_AND_COLORIZE'] as const;
export type RestorationMode = (typeof modes)[number];

export const statuses = [
  'PENDING',
  'PROCESSING',
  'SAVING',
  'DONE',
  'FAILED',
  'REJECTED',
  'CANCELLED',
  'UNKNOWN',
] as const;
export type RestorationStatus = (typeof statuses)[number];

export const uploadStatusLabels: Record<string, string> = {
  PENDING: 'Chờ xác nhận tệp',
  VERIFYING: 'Đang kiểm tra tệp ảnh',
  VERIFIED: 'Ảnh hợp lệ, sẵn sàng gửi',
};

export const statusFilters: { value: '' | RestorationStatus; label: string }[] = [
  { value: '', label: 'Tất cả' },
  { value: 'PENDING', label: 'Đang chờ' },
  { value: 'PROCESSING', label: 'Đang xử lý' },
  { value: 'DONE', label: 'Đã xong' },
  { value: 'FAILED', label: 'Không thành công' },
  { value: 'CANCELLED', label: 'Đã hủy' },
];

export const requestSchema = z.object({
  requestId: id,
  clanId: id,
  periodId: id.nullish(),
  version,
  status: z.string(),
  quotaState: z.string().nullish(),
  mode: z.string().nullish(),
  queuedAt: instant,
  completedAt: instant,
  errorCode: z.string().max(80).nullish(),
  hasResult: z.boolean(),
  aiAssisted: z.boolean(),
  savedAlbumId: id.nullish(),
  savedMediaAssetId: id.nullish(),
});
export type RestorationRequest = z.infer<typeof requestSchema>;
export const requestPageSchema = pageSchema(requestSchema);

export const usageSchema = z.object({
  periodId: id.nullish(),
  limit: count,
  consumed: count,
  reserved: count,
  remaining: count,
  startsAt: instant,
  endsAt: instant,
});
export type RestorationUsage = z.infer<typeof usageSchema>;

export const modeChoices: { value: RestorationMode; label: string; note: string }[] = [
  {
    value: 'RESTORE',
    label: 'Phục hồi',
    note: 'Làm rõ ảnh, bớt nhiễu và vết xước, giữ bố cục và nét mặt.',
  },
  {
    value: 'RESTORE_AND_COLORIZE',
    label: 'Phục hồi và tô màu',
    note: 'Như trên, thêm màu cho ảnh đen trắng.',
  },
];
export const modeLabels: Record<string, string> = {
  RESTORE: 'Phục hồi',
  RESTORE_AND_COLORIZE: 'Phục hồi và tô màu',
};
export const statusLabels: Record<string, string> = {
  PENDING: 'Đang chờ xử lý',
  PROCESSING: 'Đang xử lý',
  SAVING: 'Đang lưu kết quả',
  DONE: 'Đã xong',
  FAILED: 'Không thành công',
  REJECTED: 'Bị từ chối xử lý',
  CANCELLED: 'Đã hủy',
  UNKNOWN: 'Chưa rõ kết quả',
};
export const quotaLabels: Record<string, string> = {
  RESERVED: 'Đang giữ 1 lượt',
  CONSUMED: 'Đã dùng 1 lượt',
  RELEASED: 'Đã hoàn lượt',
};
/** Why a request ended without a picture, for the reasons the server records. */
export const failureLabels: Record<string, string> = {
  PROVIDER_503_RETRIES_EXHAUSTED:
    'dịch vụ AI vẫn tạm không sẵn sàng sau 3 lần thử lại. Lượt đã được hoàn; bạn có thể thử lại sau.',
  PROVIDER_NO_IMAGE: 'dịch vụ AI không trả về ảnh.',
  PROVIDER_INVALID_IMAGE: 'dịch vụ AI trả về ảnh không dùng được.',
  PROVIDER_UNAVAILABLE: 'dịch vụ AI không nhận xử lý lúc này.',
  PROVIDER_OUTCOME_UNKNOWN: 'dịch vụ AI phản hồi chưa rõ kết quả nên hệ thống đang đối chiếu.',
  OWNER_ACCESS_CHANGED: 'quyền chủ dòng họ đã thay đổi trước khi xử lý.',
  MEMBER_ACCESS_CHANGED: 'tài khoản hoặc quyền thành viên đã thay đổi trước khi xử lý.',
  PREPARATION_EXHAUSTED: 'hệ thống không chuẩn bị được ảnh để gửi đi.',
};
export function failureLabel(errorCode?: string | null) {
  if (!errorCode) return undefined;
  if (failureLabels[errorCode]) return failureLabels[errorCode];
  if (/^PROVIDER_HTTP_\d{3}$/.test(errorCode))
    return `dịch vụ AI trả lỗi phản hồi (${errorCode.slice('PROVIDER_HTTP_'.length)}).`;
  return undefined;
}
/** Statuses the server may still move on its own; the list is read again while one is shown. */
export const movingStatuses = new Set(['PENDING', 'PROCESSING', 'SAVING']);

export function shouldPollRestoration(request: Pick<RestorationRequest, 'status' | 'errorCode'>) {
  return (
    movingStatuses.has(request.status) ||
    (request.status === 'UNKNOWN' && request.errorCode === 'PROVIDER_HTTP_503')
  );
}

export function label(labels: Record<string, string>, code?: string | null) {
  if (!code) return 'Chưa rõ';
  return labels[code] ?? 'Khác';
}

/** What the person is told about a request, in a sentence. */
export function statusNote(request: RestorationRequest) {
  switch (request.status) {
    case 'PENDING':
      if (request.errorCode === 'PROVIDER_HTTP_503')
        return 'Dịch vụ AI tạm không sẵn sàng. Hệ thống sẽ tự thử lại và vẫn chỉ giữ 1 lượt. Bạn có thể hủy khi đang chờ để hoàn lượt.';
      return 'Hệ thống đã nhận ảnh và giữ 1 lượt. Bạn có thể hủy trước khi ảnh được gửi đi xử lý; hủy thì hoàn lượt.';
    case 'PROCESSING':
    case 'SAVING':
      return 'Ảnh đang được xử lý. Trang tự cập nhật khi có kết quả.';
    case 'DONE':
      return 'Đã có bản phục hồi. Đây là ảnh do AI xử lý, có thể khác chi tiết so với ảnh gốc.';
    case 'FAILED':
      return 'Không phục hồi được ảnh này; lượt đã được hoàn.';
    case 'REJECTED':
      return 'Dịch vụ AI từ chối xử lý ảnh này; lượt đã được hoàn.';
    case 'CANCELLED':
      return 'Yêu cầu đã hủy trước khi xử lý; lượt đã được hoàn.';
    case 'UNKNOWN':
      return 'Hệ thống chưa xác định được kết quả lần xử lý này nên vẫn giữ lượt cho tới khi đối chiếu xong.';
    default:
      return 'Trạng thái này chưa có mô tả.';
  }
}

/** Type and size checks done before anything leaves the device. */
export function fileProblem(file: File) {
  if (!(acceptedTypes as readonly string[]).includes(file.type))
    return 'Chỉ nhận ảnh JPG hoặc PNG.';
  if (file.size === 0) return 'Tệp ảnh rỗng. Hãy chọn ảnh khác.';
  if (file.size > MAX_BYTES) return 'Ảnh lớn hơn 10 MB. Hãy chọn ảnh nhỏ hơn.';
  return null;
}
export function pixelProblem(width: number, height: number) {
  return width * height > MAX_PIXELS
    ? `Ảnh ${width}×${height} vượt 20 megapixel. Hãy thu nhỏ ảnh rồi chọn lại.`
    : null;
}

/** A fresh key for one admission; reused only to repeat the same upload and mode. */
export function newRequestKey() {
  return crypto.randomUUID();
}

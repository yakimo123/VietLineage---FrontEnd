import { currentApiBaseUrl } from '@/shared/config/api-base';
import { z } from 'zod';
import {
  endTokenSession,
  readTokenSession,
  rotateTokenSession,
  tokenPairSchema,
  tokenSessionEpoch,
} from './token-session';
import {
  accessTokenSubject,
  sessionAccountHint,
  setSessionAccountHint,
  withSessionCookie,
} from './session-cookie';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly errorCode?: string,
    /** Validation field names only; server-written messages are never echoed (PII/English). */
    public readonly fields: readonly string[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
/** Features the server keeps closed until the team approves a policy or provider. */
export const unavailableFeatureCodes = new Set([
  'WEBSITE_SHARING_UNAVAILABLE',
  'REPORT_POLICY_UNAVAILABLE',
  'REPORT_STORE_UNAVAILABLE',
  'REPORT_INTAKE_UNAVAILABLE',
  'DONATION_PROOF_UNAVAILABLE',
  'DONATION_BANK_POLICY_UNAPPROVED',
  'DONATION_BANK_UNAVAILABLE',
  'DONATION_SEPAY_UNAVAILABLE',
  'RECOVERY_UNAVAILABLE',
  'GOONG_UNAVAILABLE',
  'GOONG_NOT_CONFIGURED',
  'SUBSCRIPTION_PAYMENT_UNAVAILABLE',
  'RESTORATION_UNAVAILABLE',
]);
export function isUnavailableFeature(error: unknown) {
  return error instanceof ApiError && unavailableFeatureCodes.has(error.errorCode ?? '');
}
/**
 * A 503 with the generic code or none: the server, or a service it needs (mail, SMS, file
 * storage), is down for now and nothing was saved. Never shown as an unfinished feature
 * (round 7, P1-10).
 */
export function isServiceOutage(error: unknown) {
  return (
    error instanceof ApiError &&
    error.status === 503 &&
    (!error.errorCode || error.errorCode === 'SERVICE_UNAVAILABLE')
  );
}
const outageMessage =
  'Máy chủ đang tạm gián đoạn nên chưa có dữ liệu nào được lưu. Vui lòng thử lại sau ít phút.';
const codeMessages: Record<string, string> = {
  DONATION_BANK_LINK_REQUIRED:
    'Quản trị viên cần liên kết và cấp quyền cho tài khoản ngân hàng trước khi nhận đóng góp.',
  DONATION_BANK_LINK_CONFLICT:
    'Thông tin liên kết ngân hàng vừa thay đổi hoặc đang có yêu cầu khác. Tải lại và kiểm tra trước khi gửi lại.',
  DONATION_BANK_UNAVAILABLE: 'Kết nối ngân hàng chưa sẵn sàng. Vui lòng thử lại sau.',
  DONATION_SEPAY_UNAVAILABLE:
    'SePay chưa sẵn sàng. Vui lòng thử lại sau; chưa xác nhận giao dịch thành công.',
  WEBSITE_SHARING_UNAVAILABLE:
    'Hệ thống chưa bật việc chia sẻ trang dòng họ theo cách này, nên thao tác chưa được thực hiện.',
  WEBSITE_ACCESS_LIMIT:
    'Trang dòng họ đang nhận nhiều lượt mở cùng lúc. Hãy chờ khoảng một phút rồi thử lại.',
  REPORT_POLICY_UNAVAILABLE:
    'Kênh tiếp nhận phản ánh đang được hoàn thiện. Phản ánh của bạn chưa được gửi.',
  REPORT_STORE_UNAVAILABLE: 'Kho lưu phản ánh đang được hoàn thiện. Chưa có dữ liệu nào được ghi.',
  REPORT_INTAKE_UNAVAILABLE:
    'Kênh tiếp nhận phản ánh đang được hoàn thiện. Phản ánh của bạn chưa được gửi.',
  DONATION_PROOF_UNAVAILABLE:
    'Kho chứng từ đóng góp đang được hoàn thiện. Chưa có chứng từ nào được tải lên hoặc xác nhận.',
  DONATION_BANK_POLICY_UNAPPROVED:
    'Ngân hàng nhận đóng góp chưa được phê duyệt. Chưa có tài khoản nhận nào được tạo hoặc xác minh.',
  SERVICE_UNAVAILABLE: outageMessage,
  GOONG_UNAVAILABLE:
    'Dịch vụ tìm địa chỉ trên bản đồ chưa sẵn sàng. Bạn vẫn có thể nhập địa chỉ thủ công.',
  GOONG_NOT_CONFIGURED:
    'Tìm địa chỉ trên bản đồ đang được hoàn thiện. Bạn vẫn có thể nhập địa chỉ thủ công.',
  GOONG_RATE_LIMIT: 'Bạn tìm địa chỉ hơi nhanh. Hãy chờ một lát rồi thử lại.',
  RECOVERY_UNAVAILABLE: 'Khôi phục tài khoản qua email đang tạm gián đoạn. Vui lòng thử lại sau.',
  CLAN_DELETE_BLOCKED:
    'Chưa thể xóa dòng họ khi còn cây gia phả, sự kiện hoặc website liên quan. Dữ liệu được giữ nguyên.',
  COMMITTEE_TERM_CONFLICT:
    'Nhiệm kỳ hoặc chức vụ đang trùng thời gian, chưa đủ điều kiện kích hoạt, hoặc đã được thay đổi. Hãy tải lại và kiểm tra.',
  ALREADY_MEMBER: 'Tài khoản này đã là thành viên của dòng họ.',
  MEMBERSHIP_PENDING: 'Tài khoản này đang chờ xác nhận tham gia dòng họ.',
  MEMBERSHIP_BANNED: 'Tài khoản này đang bị chặn khỏi dòng họ.',
  MEMBERSHIP_REMOVED: 'Tài khoản này đã rời dòng họ trước đó.',
  MEMBERSHIP_INACTIVE: 'Tư cách thành viên của tài khoản này đang tạm ngưng.',
  DUPLICATE_RESOURCE:
    'Thông tin này đã tồn tại (ví dụ mã hoặc tên bị trùng). Hãy chọn giá trị khác.',
  WEBSITE_ALREADY_EXISTS: 'Dòng họ đã có website. Hãy tải lại để chỉnh sửa website hiện có.',
  WEBSITE_SLUG_CONFLICT: 'Đường dẫn website đã được dùng. Hãy chọn đường dẫn khác.',
  POST_SLUG_CONFLICT: 'Đường dẫn bài viết đã được dùng. Hãy chọn đường dẫn khác.',
  PROPOSAL_NOT_PENDING: 'Đề xuất này đã được xử lý trước đó. Hãy tải lại danh sách.',
  TREE_IN_USE:
    'Cây gia phả còn dữ liệu liên quan nên chưa thể xóa (bao gồm cả trường hợp cây còn bản ghi chi đang hoạt động hoặc đã lưu trữ). Dữ liệu được giữ nguyên.',
  MEMBER_IN_USE: 'Hồ sơ đang được dùng trong quan hệ hoặc tư liệu khác nên chưa thể xóa.',
  LINK_EXISTS: 'Hồ sơ hoặc tài khoản này đã được liên kết trước đó.',
  PRIVACY_REQUEST_EXISTS: 'Đã có một yêu cầu riêng tư đang mở cho hồ sơ này.',
  UNSUPPORTED_NOTIFICATION_CHANNEL: 'Hiện chỉ hỗ trợ thông báo trong ứng dụng.',
  RATE_LIMITED: 'Bạn thao tác quá nhanh. Vui lòng chờ một lát rồi thử lại.',
  REPORT_QUOTA_EXCEEDED: 'Bạn đã gửi nhiều phản ánh trong thời gian ngắn. Vui lòng thử lại sau.',
  REPORT_TARGET_CHANGED:
    'Nội dung được phản ánh vừa thay đổi nên thao tác chưa được lưu. Phản ánh đã được tải lại; phần bạn đã viết vẫn được giữ.',
  REPORT_TARGET_UNAVAILABLE:
    'Nội dung được phản ánh không còn hiển thị (có thể đã được ẩn hoặc xóa) nên chưa thể xử lý.',
  REPORT_ALREADY_OPEN:
    'Đã có một phản ánh đang chờ cho nội dung này. Hãy đợi kết quả trước khi gửi thêm.',
  EVENT_PRIVACY_HOLD: 'Sự kiện đang tạm giữ vì yêu cầu riêng tư của hồ sơ liên quan.',
  SUBSCRIPTION_PAYMENT_UNAVAILABLE:
    'Thanh toán chưa được bật trên hệ thống này nên chưa tạo đơn nào. Hãy báo người quản lý hệ thống.',
  SUBSCRIPTION_QUOTA_EXCEEDED:
    'Dòng họ đã dùng hết hạn mức của gói hiện tại (số cây gia phả hoặc hồ sơ) nên chưa thêm được. Xem mục Gói dịch vụ.',
  SUBSCRIPTION_PLAN_UNAVAILABLE: 'Gói này hiện không còn bán. Hãy tải lại danh sách gói.',
  SUBSCRIPTION_VERSION_CONFLICT:
    'Bảng gói hoặc đơn vừa được cập nhật. Hãy xem lại giá và quyền lợi rồi thử lại; chưa có đơn mới nào được tạo.',
  SUBSCRIPTION_ORDER_STATE_CONFLICT:
    'Dòng họ đang có đơn chờ thanh toán, đơn đã hết hạn, hoặc đang dùng một gói khác chưa hết hạn, nên thao tác chưa áp dụng. Hãy tải lại để xem trạng thái mới nhất.',
  SUBSCRIPTION_IDEMPOTENCY_CONFLICT:
    'Yêu cầu mua gói trùng mã với một yêu cầu khác. Hãy tải lại trang rồi thử lại.',
  SUBSCRIPTION_ORDER_NOT_FOUND: 'Không tìm thấy đơn này trong lịch sử của bạn.',
  SUBSCRIPTION_INVALID_REQUEST:
    'Yêu cầu gói dịch vụ chưa hợp lệ nên chưa được ghi nhận. Hãy tải lại trang rồi thử lại.',
  DUPLICATE_ALBUM_NAME: 'Dòng họ đã có album trùng tên này. Hãy đặt tên khác.',
  ALBUM_NOT_EMPTY:
    'Album vẫn còn tư liệu nên chưa xóa. Hãy chọn xóa cả tư liệu bên trong nếu chắc chắn.',
  MEDIA_ASSET_IN_USE:
    'Tư liệu đang gắn với hồ sơ thành viên, sự kiện hoặc yêu cầu phục hồi ảnh nên chưa xóa được. Hãy gỡ ra trước rồi thử lại.',
  INVALID_MEDIA_REQUEST:
    'Tệp hoặc thông tin tư liệu chưa hợp lệ (đúng loại tệp, tối đa 20 MB) nên chưa được lưu.',
  CONSANGUINITY_PROHIBITED:
    'Chưa lưu hôn phối mới: dữ liệu quan hệ gia đình cho thấy hai người thuộc trường hợp bị cấm. Hãy đối chiếu hồ sơ; sự kiện đã xảy ra cần chủ dòng họ xác nhận ghi nhận lịch sử.',
  CONSANGUINITY_REVIEW_REQUIRED:
    'Chưa xác nhận hôn phối: cần đối chiếu thêm dữ kiện quan hệ gia đình của hai người.',
  CONSANGUINITY_CHECK_INCOMPLETE:
    'Chưa kiểm tra hết dữ liệu quan hệ. Hôn phối chưa được xác nhận; cần chủ dòng họ xem xét thêm.',
  ANCESTRY_CYCLE:
    'Quan hệ này sẽ khiến một người thành tổ tiên của chính mình nên chưa được lưu. Hãy kiểm tra lại chiều cha mẹ – con.',
  DUPLICATE_RELATIONSHIP: 'Hai người này đã có đúng quan hệ đó trong cây nên không ghi thêm.',
  PARENT_CONFLICT:
    'Người con đã có cha hoặc mẹ ruột với vai trò này. Hãy sửa hoặc gỡ liên kết cũ trước.',
  PARENT_GENDER_CONFLICT:
    'Giới tính của hồ sơ không phù hợp với vai trò cha hoặc mẹ. Hãy kiểm tra lại giới tính trước khi nối quan hệ.',
  PARENT_DATE_CONFLICT: 'Cha hoặc mẹ ruột phải sinh trước người con. Hãy kiểm tra lại ngày sinh.',
  SOLE_CLAN_OWNER:
    'Bạn đang là chủ quản trị duy nhất của dòng họ. Hãy chuyển quyền chủ dòng họ trước khi vô hiệu hóa tài khoản.',
  MEMBER_ARCHIVED: 'Hồ sơ liên quan đang được lưu trữ. Hãy khôi phục hồ sơ trước khi thay đổi.',
  MEMBER_MERGED: 'Hồ sơ đã được hợp nhất vào hồ sơ khác nên không thể khôi phục riêng.',
  PRIVACY_REMOVAL_CANNOT_RESTORE:
    'Hồ sơ đang trong quy trình loại định danh hoặc đã được loại định danh nên không thể khôi phục. Hãy kiểm tra yêu cầu riêng tư của hồ sơ.',
  RESTORATION_UNAVAILABLE:
    'Hệ thống chưa sẵn sàng phục hồi ảnh: chưa cấu hình dịch vụ AI hoặc kho ảnh riêng, hoặc đang tạm dừng nhận yêu cầu mới.',
  RESTORATION_QUOTA_EXCEEDED:
    'Dòng họ đã dùng hết lượt phục hồi ảnh của kỳ gói hiện tại, nên yêu cầu chưa được nhận.',
  RESTORATION_UPLOAD_LIMIT: 'Đang có 3 ảnh tải lên chưa xong. Hãy đợi khoảng 5 phút rồi thử lại.',
  RESTORATION_ACCESS_DENIED:
    'Chỉ chủ dòng họ (tài khoản đang hoạt động, đã xác minh email) dùng được phục hồi ảnh.',
  RESTORATION_INVALID_REQUEST:
    'Hệ thống không nhận ảnh hoặc yêu cầu này. Chỉ nhận một ảnh JPG hoặc PNG tĩnh, tối đa 10 MB và 20 megapixel.',
  RESTORATION_NOT_FOUND: 'Không tìm thấy ảnh hoặc yêu cầu phục hồi này trong dòng họ đang xem.',
  RESTORATION_UPLOAD_STATE:
    'Ảnh vừa tải lên đã hết hạn hoặc đang được kiểm tra. Hãy chọn lại ảnh rồi gửi.',
  RESTORATION_SOURCE_VERSION:
    'Ảnh vừa tải lên đã đổi trạng thái. Hãy gửi lại; ảnh sẽ được tải lên lại.',
  RESTORATION_IDEMPOTENCY:
    'Yêu cầu này đã được gửi với lựa chọn khác. Hãy tải lại trang rồi gửi lại.',
  RESTORATION_STATE: 'Yêu cầu đã được gửi đi xử lý hoặc đã kết thúc nên không hủy được nữa.',
  RESTORATION_VERSION:
    'Yêu cầu vừa đổi trạng thái. Danh sách đã được tải lại; hãy xem rồi thử lại.',
  RESTORATION_RESULT_NOT_READY: 'Bản phục hồi chưa sẵn sàng.',
  BRANCH_HEAD_REQUIRED:
    'Chi này chưa có người giữ chức danh đứng đầu. Chủ dòng họ cần bổ nhiệm chức danh cho chi trước khi thiết lập người kế nhiệm.',
  SUCCESSION_PLAN_STALE:
    'Bản chỉ định kế nhiệm này không còn hiệu lực hoặc người giữ quyền đã thay đổi. Hãy tải lại dữ liệu mới nhất.',
  SUCCESSION_REQUEST_ALREADY_OPEN:
    'Phạm vi này đang có một hồ sơ chuyển giao chưa kết thúc. Mỗi phạm vi chỉ mở một hồ sơ tại một thời điểm.',
  SUCCESSOR_HAS_NOT_ACCEPTED:
    'Người được chỉ định chưa xác nhận chấp nhận bản chỉ định hiện hành nên chưa thể mở hồ sơ theo chỉ định này.',
  SUCCESSION_DESIGNATION_REQUIRED:
    'Phạm vi này đang có bản chỉ định kế nhiệm đã được chấp nhận. Hồ sơ chuyển giao bắt buộc dẫn chiếu bản chỉ định đó.',
  SUCCESSION_TERMINAL:
    'Hồ sơ chuyển giao đã kết thúc nên không thể chỉnh sửa hoặc thực hiện thao tác này.',
  SUCCESSION_AUTHORITY_CHANGED:
    'Người đang giữ quyền hoặc bản chỉ định gốc đã thay đổi nên hồ sơ này không còn tiếp tục chuyển giao được.',
  SUCCESSION_OBJECTION_WINDOW_ENDED:
    'Thời hạn phản đối 14 ngày đã kết thúc nên không thể gửi phản đối mới.',
  SUCCESSION_NOT_DISPUTED: 'Hồ sơ hiện không ở trạng thái tranh chấp.',
  SUCCESSION_EVIDENCE_REQUIRED:
    'Cần có ít nhất một tệp minh chứng đã hoàn tất tải lên trước khi thành viên hội đồng xác nhận hồ sơ.',
  SUCCESSION_WAITING_PERIOD:
    'Chưa hết đủ 14 × 24 giờ chờ phản đối nên chưa thể thực hiện bước nhận chuyển giao cuối cùng.',
  SUCCESSION_CONFIRMATIONS_STALE:
    'Thành phần hội đồng, liên kết tài khoản hoặc lượt tiếp nhận đã thay đổi. Hồ sơ cần được xác nhận lại và chờ đủ 14 ngày mới.',
  SUCCESSION_EVIDENCE_LIMIT:
    'Hồ sơ đã đạt tối đa 10 tệp minh chứng hoặc lượt tải đang chờ. Nếu có lượt tải dở dang, hãy chờ quá 10 phút rồi thử lại.',
  SUCCESSION_UPLOAD_STALE:
    'Lượt tải minh chứng đã quá 10 phút hoặc hồ sơ vừa sang lượt thẩm tra khác. Hãy chọn tệp và tải lại.',
  BRANCH_CYCLE:
    'Chi không được tự làm chi cha hoặc tạo vòng lặp phân cấp với chi con. Hãy chọn lại chi cha.',
  BRANCH_ROOT_ALREADY_USED:
    'Hồ sơ người gốc này đã neo một chi khác trong cây (kể cả chi đã lưu trữ). Hãy chọn người gốc khác hoặc bỏ điểm neo.',
  BRANCH_ROOT_NOT_DESCENDANT:
    'Người gốc của chi con chưa có đường quan hệ cha mẹ – con đã xác nhận nối từ người gốc của chi cha. Hãy kiểm tra lại dữ kiện hoặc bỏ chọn chi cha.',
  BRANCH_PARENT_ARCHIVED:
    'Cần lưu trữ các chi con đang hoạt động trước khi lưu trữ chi cha, và khôi phục chi cha trước khi khôi phục chi con.',
  BRANCH_NOT_EXPANDABLE:
    'Chi này hiện đã lưu trữ hoặc chưa có điểm neo khả dụng nên không mở rộng được trên sơ đồ.',
  BRANCH_LIMIT_REACHED:
    'Cây gia phả đã đạt giới hạn tối đa 1.000 bản ghi chi (tính cả chi đã lưu trữ và chi chưa neo).',
  BRANCH_GRAPH_LIMIT_REACHED:
    'Dữ liệu cây vượt giới hạn kiểm tra cấu trúc phân cấp chi của hệ thống nên thao tác chưa thể lưu.',
  BRANCH_ROOT_IN_USE:
    'Một trong hai hồ sơ đang làm điểm neo cho một chi trên phả đồ. Chủ dòng họ cần đổi hoặc gỡ điểm neo chi trước khi gộp hồ sơ.',
  HERITAGE_FOUNDER_IN_USE:
    'Hồ sơ này đang được tham chiếu làm thủy tổ trong hồ sơ dòng họ. Chủ dòng họ cần cập nhật tham chiếu thủy tổ trước khi gộp.',
};
const fieldLabels: Record<string, string> = {
  name: 'Tên',
  code: 'Mã',
  title: 'Tiêu đề',
  slug: 'Đường dẫn',
  description: 'Mô tả',
  content: 'Nội dung',
  email: 'Email',
  inviteeEmail: 'Email người được mời',
  password: 'Mật khẩu',
  newPassword: 'Mật khẩu mới',
  currentPassword: 'Mật khẩu hiện tại',
  fullName: 'Họ và tên',
  phone: 'Số điện thoại',
  otp: 'Mã OTP',
  avatarUrl: 'Ảnh đại diện',
  coverUrl: 'Ảnh bìa',
  startTime: 'Thời gian bắt đầu',
  endTime: 'Thời gian kết thúc',
  amount: 'Số tiền',
  reason: 'Lý do',
  message: 'Lời nhắn',
  gender: 'Giới tính',
  birthDate: 'Ngày sinh',
  deathDate: 'Ngày mất',
  address: 'Địa chỉ',
  type: 'Loại',
  sourceNote: 'Ghi chú nguồn',
};
function fieldsFrom(data: unknown) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
  return Object.keys(data)
    .filter((key) => /^[A-Za-z][A-Za-z0-9_.[\]]{0,63}$/.test(key))
    .slice(0, 12);
}
function fieldSummary(fields: readonly string[]) {
  const labels = [...new Set(fields.map((field) => fieldLabels[field.split(/[.[]/)[0]!]))].filter(
    Boolean,
  );
  if (!labels.length) return '';
  const others = fields.length - labels.length;
  return ` Kiểm tra: ${labels.join(', ')}${others > 0 ? ` và ${others} trường khác` : ''}.`;
}
function errorMessage(status: number, errorCode?: string, fields: readonly string[] = []) {
  if (errorCode && codeMessages[errorCode]) return codeMessages[errorCode];
  if (errorCode?.endsWith('VERSION_CONFLICT'))
    return 'Dữ liệu vừa được cập nhật ở nơi khác. Hãy tải lại, đối chiếu rồi lưu lại; nội dung bạn nhập được giữ nguyên.';
  if (errorCode?.endsWith('STATE_CONFLICT'))
    return 'Trạng thái đã thay đổi nên thao tác chưa thể áp dụng. Hãy tải lại để xem trạng thái mới nhất.';
  if (status === 400) return `${statusMessage(400)}${fieldSummary(fields)}`;
  return statusMessage(status);
}
export type ApiRequestOptions = RequestInit & {
  auth?: 'none' | 'required';
  refreshOnUnauthorized?: boolean;
  sessionCookie?: boolean;
};
const staleMessage = 'Phiên tài khoản đã thay đổi. Kết quả yêu cầu trước không được áp dụng.';
const envelope = <T>(schema: z.ZodType<T>) => z.object({ status: z.number().int(), data: schema });
let refreshTask: { epoch: number; promise: Promise<void> } | undefined;

function endpoint(path: string) {
  const base = currentApiBaseUrl();
  if (!base) throw new ApiError('Chưa cấu hình địa chỉ API.', 0);
  if (
    !path.startsWith('/') ||
    path.startsWith('//') ||
    path.includes('://') ||
    /[\\#\r\n]/.test(path)
  )
    throw new ApiError('Đường dẫn API không hợp lệ.', 0);
  const url = new URL(
    base,
    typeof window === 'undefined' ? 'http://localhost' : window.location.origin,
  );
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new ApiError('Địa chỉ API không hợp lệ.', 0);
  return `${base.replace(/\/$/, '')}${path}`;
}
function statusMessage(status: number) {
  return status === 400
    ? 'Thông tin chưa hợp lệ. Hãy kiểm tra các trường đã nhập.'
    : status === 401
      ? 'Thông tin đăng nhập không hợp lệ hoặc phiên đã hết hạn. Vui lòng đăng nhập lại.'
      : status === 403
        ? 'Bạn chưa có quyền thực hiện thao tác này.'
        : status === 404
          ? 'Không tìm thấy dữ liệu hoặc bạn chưa được cấp quyền xem.'
          : status === 409
            ? 'Dữ liệu đã thay đổi hoặc xung đột. Hãy tải lại trước khi lưu.'
            : status === 429
              ? 'Bạn thao tác quá nhanh. Vui lòng thử lại sau.'
              : status === 503
                ? outageMessage
                : 'Có lỗi xảy ra nên thao tác chưa hoàn tất. Vui lòng thử lại sau ít phút.';
}
async function transport(path: string, options: ApiRequestOptions, accessToken?: string) {
  const { auth: _auth, refreshOnUnauthorized: _refresh, sessionCookie, ...init } = options;
  void _auth;
  void _refresh;
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  headers.delete('Authorization');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !(init.body instanceof FormData))
    headers.set('Content-Type', 'application/json');
  const url = endpoint(path);
  try {
    return await fetch(url, {
      ...init,
      headers,
      credentials: sessionCookie ? 'same-origin' : 'omit',
      redirect: 'error',
      signal: init.signal
        ? AbortSignal.any([init.signal, AbortSignal.timeout(15_000)])
        : AbortSignal.timeout(15_000),
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new ApiError(
      'Chưa kết nối được VietLineage hoặc mạng đang chậm. Hãy kiểm tra kết nối rồi thử lại.',
      0,
    );
  }
}
async function decode<T>(response: Response, schema: z.ZodType<T>): Promise<T> {
  let data: unknown;
  try {
    data = response.status === 204 ? undefined : await response.json();
  } catch {
    if (!response.ok) throw new ApiError(statusMessage(response.status), response.status);
    throw new ApiError(
      'Hệ thống đang bận, chưa nhận được dữ liệu. Vui lòng thử lại sau ít phút.',
      response.status,
    );
  }
  if (!response.ok) {
    const detail = z
      .object({ errorCode: z.string().max(100).optional(), data: z.unknown().optional() })
      .safeParse(data);
    const errorCode = detail.success ? detail.data.errorCode : undefined;
    const fields = response.status === 400 && detail.success ? fieldsFrom(detail.data.data) : [];
    throw new ApiError(
      errorMessage(response.status, errorCode, fields),
      response.status,
      errorCode,
      fields,
    );
  }
  const result = schema.safeParse(data);
  if (!result.success)
    throw new ApiError('Dữ liệu nhận về chưa đầy đủ. Vui lòng thử lại sau.', response.status);
  return result.data;
}
async function refresh(expectedEpoch: number, failedToken: string) {
  const session = readTokenSession();
  if (!session || session.epoch !== expectedEpoch) throw new ApiError(staleMessage, 401);
  if (session.accessToken !== failedToken) return;
  if (refreshTask?.epoch === expectedEpoch) return refreshTask.promise;
  const task = {
    epoch: expectedEpoch,
    promise: (async () => {
      try {
        const exchange = async () => {
          if (tokenSessionEpoch() !== expectedEpoch) throw new ApiError(staleMessage, 401);
          if (session.cookieAccount && sessionAccountHint() !== session.cookieAccount)
            throw new ApiError(staleMessage, 401);
          const tokens = await apiDataRequest('/auth/refresh', tokenPairSchema, {
            auth: 'none',
            method: 'POST',
            sessionCookie: Boolean(session.cookieAccount),
            body: session.cookieAccount
              ? undefined
              : JSON.stringify({ refreshToken: session.refreshToken }),
          });
          if (
            session.cookieAccount &&
            (sessionAccountHint() !== session.cookieAccount ||
              accessTokenSubject(tokens.accessToken) !== session.cookieAccount)
          )
            throw new ApiError(staleMessage, 401);
          if (!rotateTokenSession(expectedEpoch, tokens)) throw new ApiError(staleMessage, 401);
        };
        if (session.cookieAccount) await withSessionCookie(exchange);
        else await exchange();
      } catch (error) {
        if (
          error instanceof ApiError &&
          ([401, 403].includes(error.status) || (session.cookieAccount && error.status === 400))
        ) {
          if (tokenSessionEpoch() !== expectedEpoch) throw error;
          const sessionReplaced =
            session.cookieAccount && sessionAccountHint() !== session.cookieAccount;
          if (session.cookieAccount && !sessionReplaced) setSessionAccountHint(null);
          endTokenSession(expectedEpoch, sessionReplaced ? 'cleared' : 'expired');
        }
        throw error;
      }
    })(),
  };
  refreshTask = task;
  try {
    await task.promise;
  } finally {
    if (refreshTask === task) refreshTask = undefined;
  }
}

/** Raw boundary for adapters that do not use the standard BE response wrapper. */
export async function apiRequest<T>(
  path: string,
  schema: z.ZodType<T>,
  options: ApiRequestOptions = {},
): Promise<T> {
  const session = options.auth === 'none' ? null : readTokenSession();
  if (options.auth === 'required' && !session)
    throw new ApiError('Vui lòng đăng nhập để tiếp tục.', 401);
  const startingEpoch = tokenSessionEpoch();
  let response = await transport(path, options, session?.accessToken);
  if (session && response.status === 401 && options.refreshOnUnauthorized !== false) {
    await refresh(session.epoch, session.accessToken);
    options.signal?.throwIfAborted();
    const retrySession = readTokenSession();
    if (!retrySession || retrySession.epoch !== startingEpoch)
      throw new ApiError(staleMessage, 401);
    response = await transport(path, options, retrySession.accessToken);
    if (response.status === 401) endTokenSession(startingEpoch, 'expired');
  }
  if (session && tokenSessionEpoch() !== startingEpoch) throw new ApiError(staleMessage, 401);
  const result = await decode(response, schema);
  if (session && tokenSessionEpoch() !== startingEpoch) throw new ApiError(staleMessage, 401);
  return result;
}

/** Actual Spring ApiResponse<T>: paths relative to VITE_API_BASE_URL=/api/v1. */
export async function apiDataRequest<T>(
  path: string,
  schema: z.ZodType<T>,
  options: ApiRequestOptions = {},
): Promise<T> {
  const result = await apiRequest(path, envelope(schema), { auth: 'required', ...options });
  if (result.status < 200 || result.status >= 300)
    throw new ApiError(statusMessage(result.status), result.status);
  return result.data;
}
/** @JsonInclude(NON_NULL) omits data for void operations; both encodings are valid. */
export async function apiVoidRequest(path: string, options: ApiRequestOptions = {}) {
  const result = await apiRequest(path, z.union([z.undefined(), envelope(z.null().optional())]), {
    auth: 'required',
    ...options,
  });
  if (result && (result.status < 200 || result.status >= 300))
    throw new ApiError(statusMessage(result.status), result.status);
}

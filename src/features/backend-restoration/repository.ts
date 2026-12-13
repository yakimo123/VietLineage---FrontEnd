import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import { downloadSignedFile, uploadSignedFile } from '@/shared/api/signed-transfer';
import {
  fileProblem,
  modes,
  requestPageSchema,
  requestSchema,
  signedFileSchema,
  statuses,
  uploadSchema,
  usageSchema,
  type RestorationMode,
  type RestorationRequest,
  type RestorationStatus,
  type RestorationUpload,
} from './model';

export const REQUEST_PAGE = 10;
const pathId = (value: number) =>
  String(z.number().int().positive().max(Number.MAX_SAFE_INTEGER).parse(value));
const pageIndex = (value: number) => String(z.number().int().min(0).max(9999).parse(value));
const versionValue = z.number().int().nonnegative();

function inClan(request: RestorationRequest, clanId: number) {
  if (request.clanId !== clanId) throw new Error('Phản hồi không thuộc dòng họ đang xem.');
  return request;
}
function sameRequest(request: RestorationRequest, clanId: number, requestId: number) {
  if (inClan(request, clanId).requestId !== requestId)
    throw new Error('Phản hồi không đúng yêu cầu vừa chọn.');
  return request;
}

export const restorationRepository = {
  /** Save the completed result once; the original stays private and no AI credit is used. */
  async saveToAlbum(clanId: number, requestId: number, albumId: number) {
    const result = await apiDataRequest(
      `/clans/${pathId(clanId)}/restoration-requests/${pathId(requestId)}/album`,
      requestSchema,
      { method: 'POST', body: JSON.stringify({ albumId: Number(pathId(albumId)) }) },
    );
    sameRequest(result, clanId, requestId);
    if (result.savedAlbumId !== albumId || !result.savedMediaAssetId)
      throw new Error('Chưa xác nhận được ảnh trong album. Hãy tải lại yêu cầu để kiểm tra.');
    return result;
  },
  /** Lượt của kỳ gói đang hiệu lực (hoặc theo kỳ đã chọn); dòng họ chưa có kỳ trả về 0 lượt. */
  usage(clanId: number, signal?: AbortSignal, periodId?: number) {
    const query = periodId !== undefined ? `?periodId=${pathId(periodId)}` : '';
    return apiDataRequest(`/clans/${pathId(clanId)}/restoration-usage${query}`, usageSchema, {
      signal,
    });
  },
  async requests(
    clanId: number,
    page: number,
    signal?: AbortSignal,
    status: '' | RestorationStatus = '',
  ) {
    const params = new URLSearchParams({
      page: pageIndex(page),
      size: String(REQUEST_PAGE),
    });
    if (status) params.set('status', z.enum(statuses).parse(status));
    const result = await apiDataRequest(
      `/clans/${pathId(clanId)}/restoration-requests?${params}`,
      requestPageSchema,
      { signal },
    );
    result.content.forEach((request) => inClan(request, clanId));
    return result;
  },
  /** Đọc chi tiết mới nhất của một yêu cầu phục hồi để đồng bộ trạng thái và lượt. */
  async requestDetail(clanId: number, requestId: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `/clans/${pathId(clanId)}/restoration-requests/${pathId(requestId)}`,
      requestSchema,
      { signal },
    );
    return sameRequest(result, clanId, requestId);
  },
  /** Kiểm tra lại trạng thái vé tải ảnh lên khi cần đối chiếu hoặc thử lại bước xác nhận. */
  async uploadStatus(clanId: number, uploadId: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `/clans/${pathId(clanId)}/restoration-uploads/${pathId(uploadId)}`,
      uploadSchema,
      { signal },
    );
    if (result.uploadId !== uploadId)
      throw new Error('Phản hồi không đúng vé tải ảnh đang kiểm tra.');
    return result;
  },
  /** Hoàn tất bước niêm phong và kiểm tra ảnh cho một vé đã tải tệp lên kho. */
  async finalize(
    clanId: number,
    upload: Pick<RestorationUpload, 'uploadId' | 'version'>,
    signal?: AbortSignal,
  ) {
    const verified = await apiDataRequest(
      `/clans/${pathId(clanId)}/restoration-uploads/${pathId(upload.uploadId)}/finalize`,
      uploadSchema,
      {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: versionValue.parse(upload.version) }),
        signal,
      },
    );
    if (verified.uploadId !== upload.uploadId || verified.status !== 'VERIFIED')
      throw new Error('Hệ thống chưa xác nhận ảnh vừa tải lên. Hãy thử lại.');
    return verified;
  },
  /**
   * Gửi ảnh vào kho riêng của hệ thống: xin vé tải lên, tải thẳng lên kho (không kèm phiên đăng
   * nhập), rồi để hệ thống niêm phong và kiểm ảnh. Chưa gửi ảnh cho dịch vụ AI và chưa trừ lượt.
   */
  async prepare(
    clanId: number,
    file: File,
    signal?: AbortSignal,
    onTicket?: (ticket: RestorationUpload) => void,
  ): Promise<RestorationUpload> {
    const problem = fileProblem(file);
    if (problem) throw new Error(problem);
    const clan = pathId(clanId);
    const ticket = await apiDataRequest(`/clans/${clan}/restoration-uploads`, uploadSchema, {
      method: 'POST',
      body: JSON.stringify({ contentType: file.type, fileSize: file.size }),
      signal,
    });
    if (!ticket.file || ticket.status !== 'PENDING')
      throw new Error('Hệ thống chưa cấp chỗ tải ảnh lên. Chưa có ảnh nào được gửi.');
    onTicket?.(ticket);
    await uploadSignedFile(ticket.file, file, signal);
    return this.finalize(clanId, ticket, signal);
  },
  /** Giữ 1 lượt và xếp ảnh đã kiểm vào hàng chờ; cùng mã gửi lại không tạo yêu cầu thứ hai. */
  async create(
    clanId: number,
    upload: Pick<RestorationUpload, 'uploadId' | 'version'>,
    mode: RestorationMode,
    key: string,
  ) {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(key))
      throw new Error('Mã chống gửi trùng không hợp lệ. Chưa gửi yêu cầu.');
    const body = {
      uploadId: Number(pathId(upload.uploadId)),
      uploadVersion: versionValue.parse(upload.version),
      mode: z.enum(modes).parse(mode),
    };
    return inClan(
      await apiDataRequest(`/clans/${pathId(clanId)}/restoration-requests`, requestSchema, {
        method: 'POST',
        headers: { 'Idempotency-Key': key },
        body: JSON.stringify(body),
      }),
      clanId,
    );
  },
  /** A definitive failure can be requeued from its already verified source with a fresh key. */
  async retry(clanId: number, requestId: number, key: string) {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(key))
      throw new Error('Mã chống gửi trùng không hợp lệ. Chưa gửi yêu cầu chạy lại.');
    return inClan(
      await apiDataRequest(
        `/clans/${pathId(clanId)}/restoration-requests/${pathId(requestId)}/retry`,
        requestSchema,
        { method: 'POST', headers: { 'Idempotency-Key': key } },
      ),
      clanId,
    );
  },
  /** Chỉ hủy được yêu cầu còn chờ, đúng phiên bản đang xem; hệ thống hoàn lượt. */
  async cancel(clanId: number, request: Pick<RestorationRequest, 'requestId' | 'version'>) {
    const result = await apiDataRequest(
      `/clans/${pathId(clanId)}/restoration-requests/${pathId(request.requestId)}/cancel`,
      requestSchema,
      {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: versionValue.parse(request.version) }),
      },
    );
    return sameRequest(result, clanId, request.requestId);
  },
  /** Ảnh gốc hoặc bản phục hồi, tải về máy làm tệp tạm; đường dẫn ngắn hạn không hiện ra. */
  async image(
    clanId: number,
    requestId: number,
    which: 'original' | 'result',
    signal?: AbortSignal,
  ) {
    const ticket = await apiDataRequest(
      `/clans/${pathId(clanId)}/restoration-requests/${pathId(requestId)}/${which}`,
      signedFileSchema,
      { signal },
    );
    const blob = await downloadSignedFile(ticket, signal);
    if (blob.type && !blob.type.startsWith('image/'))
      throw new Error('Tệp nhận về không phải ảnh. Hãy thử lại sau.');
    return blob;
  },
};

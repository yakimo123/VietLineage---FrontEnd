import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import { downloadSignedFile, uploadSignedFile } from '@/shared/api/signed-transfer';
import {
  fileProblem,
  modes,
  requestPageSchema,
  requestSchema,
  signedFileSchema,
  uploadSchema,
  usageSchema,
  type RestorationMode,
  type RestorationRequest,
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
  /** Lượt của kỳ gói đang hiệu lực; dòng họ chưa có kỳ trả về 0 lượt. */
  usage(clanId: number, signal?: AbortSignal) {
    return apiDataRequest(`/clans/${pathId(clanId)}/restoration-usage`, usageSchema, { signal });
  },
  async requests(clanId: number, page: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `/clans/${pathId(clanId)}/restoration-requests?page=${pageIndex(page)}&size=${REQUEST_PAGE}`,
      requestPageSchema,
      { signal },
    );
    result.content.forEach((request) => inClan(request, clanId));
    return result;
  },
  /**
   * Gửi ảnh vào kho riêng của hệ thống: xin vé tải lên, tải thẳng lên kho (không kèm phiên đăng
   * nhập), rồi để hệ thống niêm phong và kiểm ảnh. Chưa gửi ảnh cho dịch vụ AI và chưa trừ lượt.
   */
  async prepare(clanId: number, file: File, signal?: AbortSignal): Promise<RestorationUpload> {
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
    await uploadSignedFile(ticket.file, file, signal);
    const verified = await apiDataRequest(
      `/clans/${clan}/restoration-uploads/${pathId(ticket.uploadId)}/finalize`,
      uploadSchema,
      {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: versionValue.parse(ticket.version) }),
        signal,
      },
    );
    if (verified.uploadId !== ticket.uploadId || verified.status !== 'VERIFIED')
      throw new Error('Hệ thống chưa xác nhận ảnh vừa tải lên. Hãy thử lại.');
    return verified;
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

import { ApiError } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { uploadSignedFile } from '@/shared/api/signed-transfer';
import { donationApi } from './repository';
import { apiId, apiVersion, type ProofTicket } from './model';

type Proof = Awaited<ReturnType<typeof donationApi.finalizeProof>>;
export type ProofAttempt = {
  donationId: number;
  kind: 'receipt' | 'proof';
  expectedVersion: number;
  file: Blob;
  body: Record<string, unknown>;
  epoch: number;
  stage: 'ready' | 'reserve-unknown' | 'reserved' | 'uploaded' | 'complete';
  ticket?: ProofTicket;
  result?: Proof;
};
type Dependencies = {
  reserve: typeof donationApi.reserveProof;
  upload: typeof uploadSignedFile;
  finalize: typeof donationApi.finalizeProof;
};
const defaults: Dependencies = {
  reserve: (...args) => donationApi.reserveProof(...args),
  upload: uploadSignedFile,
  finalize: (...args) => donationApi.finalizeProof(...args),
};
export function createProofAttempt(input: {
  donationId: number;
  kind: 'receipt' | 'proof';
  expectedVersion: number;
  file: Blob;
  purpose?: string;
  refundRequestId?: number;
}): ProofAttempt {
  apiId.parse(input.donationId);
  apiVersion.parse(input.expectedVersion);
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(input.file.type) ||
    input.file.size < 1 ||
    input.file.size > 5242880
  )
    throw new Error('Chọn ảnh JPEG, PNG hoặc WebP không quá 5 MiB.');
  const body: Record<string, unknown> = {
    expectedVersion: input.expectedVersion,
    mime: input.file.type,
    sizeBytes: input.file.size,
  };
  if (input.kind === 'proof') {
    if (!['REVIEW', 'REFUND_TRANSFER', 'ADJUSTMENT'].includes(input.purpose ?? ''))
      throw new Error('Mục đích chứng từ không hợp lệ.');
    body.purpose = input.purpose;
    if (input.purpose === 'REFUND_TRANSFER')
      body.refundRequestId = apiId.parse(input.refundRequestId);
    else if (input.refundRequestId != null)
      throw new Error('Chỉ chứng từ hoàn tiền được gắn đề nghị hoàn.');
  }
  return { ...input, body, epoch: tokenSessionEpoch(), stage: 'ready' };
}
/** Ticket URLs stay only in component memory, never storage/logs. Reserve has NO BE
 * idempotency contract: an ambiguous reserve cannot be automatically repeated. PUT
 * retry reuses its ticket; finalize retry skips PUT and uses reserve-time version. */
export async function continueProofUpload(
  attempt: ProofAttempt,
  signal: AbortSignal,
  changed: () => void = () => {},
  dependencies = defaults,
): Promise<Proof> {
  const active = () => {
    if (signal.aborted || tokenSessionEpoch() !== attempt.epoch)
      throw new Error('Phiên tài khoản hoặc thao tác đã thay đổi. Không tiếp tục gửi chứng từ.');
  };
  active();
  if (attempt.stage === 'reserve-unknown')
    throw new Error(
      'Chưa rõ máy chủ đã cấp phiếu hay chưa. Không tự xin thêm phiếu. Hãy đối chiếu và bắt đầu lượt mới nếu cần; phiếu cũ sẽ hết hạn.',
    );
  if (attempt.stage === 'complete') return attempt.result!;
  if (attempt.stage === 'ready') {
    attempt.stage = 'reserve-unknown';
    changed();
    try {
      const ticket = await dependencies.reserve(attempt.donationId, attempt.kind, attempt.body);
      active();
      attempt.ticket = ticket;
      attempt.stage = 'reserved';
      changed();
    } catch (error) {
      if (
        error instanceof ApiError &&
        ([400, 403, 404, 409, 415, 422].includes(error.status) ||
          error.errorCode === 'DONATION_PROOF_UNAVAILABLE')
      ) {
        attempt.stage = 'ready';
        changed();
      }
      throw error;
    }
  }
  active();
  if (attempt.stage === 'reserved') {
    await dependencies.upload(attempt.ticket!, attempt.file, signal);
    active();
    attempt.stage = 'uploaded';
    changed();
  }
  active();
  const result = await dependencies.finalize(
    attempt.donationId,
    attempt.kind,
    attempt.ticket!.ticketId,
    attempt.expectedVersion,
  );
  active();
  attempt.result = result;
  attempt.stage = 'complete';
  // Remove the signed capability as soon as it is no longer needed.
  delete attempt.ticket;
  changed();
  return result;
}

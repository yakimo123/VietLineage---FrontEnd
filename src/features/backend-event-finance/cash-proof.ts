import { ApiError } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { uploadSignedFile } from '@/shared/api/signed-transfer';
import { serverId, serverVersion } from '@/features/backend-events/model';
import { proofFileProblem, type Proof, type ProofUpload } from './model';
import { eventFinanceRepository, type ProofRequest } from './repository';

/**
 * One evidence file on its way to a READY proof for one receipt at one version. Memory only:
 * the signed upload link is dropped once the proof is ready, and a reload signs out anyway.
 */
export type ProofAttempt = {
  clanId: number;
  eventId: number;
  request: ProofRequest;
  file: Blob;
  epoch: number;
  ticket?: ProofUpload;
  uploaded?: boolean;
  proof?: Proof;
  running?: Promise<Proof>;
};
type Steps = {
  reserve: typeof eventFinanceRepository.reserveProof;
  upload: typeof uploadSignedFile;
  finalize: typeof eventFinanceRepository.finalizeProof;
};
const steps: Steps = {
  reserve: (...args) => eventFinanceRepository.reserveProof(...args),
  upload: uploadSignedFile,
  finalize: (...args) => eventFinanceRepository.finalizeProof(...args),
};

export function startProof(input: {
  clanId: number;
  eventId: number;
  cashId: number;
  cashVersion: number;
  purpose: ProofRequest['purpose'];
  file: Blob;
}): ProofAttempt {
  const problem = proofFileProblem(input.file);
  if (problem) throw new Error(problem);
  return {
    clanId: input.clanId,
    eventId: input.eventId,
    file: input.file,
    epoch: tokenSessionEpoch(),
    request: {
      expectedVersion: serverVersion.parse(input.cashVersion),
      purpose: input.purpose,
      cashContributionId: serverId.parse(input.cashId),
      mime: input.file.type,
      sizeBytes: input.file.size,
    },
  };
}

const changedSession = () =>
  new ApiError('Phiên tài khoản đã thay đổi nên minh chứng không được gửi tiếp.', 401);

/**
 * Brings the file to a READY proof, picking up where an earlier press stopped: a reserved ticket
 * is uploaded again while it lasts, an uploaded file is finalized again (a ready proof answers
 * as itself), and a ready proof is reused for the next command press. A second press while this
 * runs joins it. Reserve is never repeated on its own; a refused finalize spends the ticket.
 */
export function readyProof(
  attempt: ProofAttempt,
  using: Steps = steps,
  now = Date.now,
): Promise<Proof> {
  if (attempt.proof) return Promise.resolve(attempt.proof);
  if (attempt.running) return attempt.running;
  const active = () => {
    if (tokenSessionEpoch() !== attempt.epoch) throw changedSession();
  };
  const running = (async () => {
    active();
    const lasts = attempt.ticket
      ? Math.min(
          Date.parse(attempt.ticket.upload.expiresAt),
          Date.parse(attempt.ticket.proof.expiresAt),
        )
      : NaN;
    if (attempt.ticket && !(lasts > now())) {
      attempt.ticket = undefined;
      attempt.uploaded = false;
    }
    if (!attempt.ticket) {
      attempt.ticket = await using.reserve(attempt.clanId, attempt.eventId, attempt.request);
      attempt.uploaded = false;
      active();
    }
    const ticket = attempt.ticket;
    if (!attempt.uploaded) {
      await using.upload(ticket.upload, attempt.file);
      attempt.uploaded = true;
      active();
    }
    let proof: Proof;
    try {
      proof = await using.finalize(
        attempt.clanId,
        attempt.eventId,
        ticket.proof.id,
        attempt.request.expectedVersion,
      );
    } catch (error) {
      // The server answered: the ticket failed or expired and cannot be finished any more.
      if (error instanceof ApiError && error.status >= 400) attempt.ticket = undefined;
      throw error;
    }
    attempt.ticket = undefined;
    if (proof.state !== 'READY')
      throw new Error('Kho lưu chưa xác nhận tệp minh chứng. Hãy thử lại sau ít phút.');
    active();
    attempt.proof = proof;
    return proof;
  })();
  attempt.running = running;
  return running.finally(() => {
    if (attempt.running === running) attempt.running = undefined;
  });
}

import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import { apiId, apiVersion, pathId, proofSchema, proofTicketSchema } from './model';

export const receiptState = z.enum([
  'AWAITING_CONFIRMATION',
  'RECEIVED',
  'NOT_RECEIVED',
  'UNDER_REVIEW',
  'AWAITING_RECONFIRMATION',
]);
export type ReceiptState = z.infer<typeof receiptState>;
export const receiptLabels: Record<ReceiptState, string> = {
  AWAITING_CONFIRMATION: 'Chờ người nhận xác nhận',
  RECEIVED: 'Thành viên đã xác nhận nhận tiền',
  NOT_RECEIVED: 'Thành viên báo chưa nhận tiền',
  UNDER_REVIEW: 'Đang đối soát phản ánh',
  AWAITING_RECONFIRMATION: 'Đã phản hồi, chờ xác nhận lại',
};
const schema = z.object({
  transferEntryId: apiId,
  refundRequestId: apiId,
  amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  source: z.enum(['MANUAL', 'SEPAY_SANDBOX']),
  version: apiVersion,
  state: receiptState,
  allowedStates: z.array(receiptState),
  history: z.array(
    z.object({
      id: apiId,
      actorId: apiId,
      state: receiptState,
      reason: z.string().nullish(),
      recordedAt: z.string(),
      proofId: apiId.nullish(),
    }),
  ),
});
export type ReceiptCommand = {
  expectedVersion: number;
  state: ReceiptState;
  reason?: string;
  proofId?: number;
};
export function receiptPath(donation: number, transfer: number) {
  return `/donations/${pathId(donation)}/refund-transfers/${pathId(transfer)}/receipt`;
}
export async function readReceipt(
  donation: number,
  transfer: number,
  request: number,
  signal?: AbortSignal,
) {
  const result = await apiDataRequest(receiptPath(donation, transfer), schema, { signal });
  if (result.transferEntryId !== transfer || result.refundRequestId !== request)
    throw new Error('Phản hồi xác nhận không khớp giao dịch hoàn tiền.');
  return result;
}
export async function writeReceipt(
  donation: number,
  transfer: number,
  request: number,
  body: ReceiptCommand,
  key: string,
) {
  const result = await apiDataRequest(receiptPath(donation, transfer), schema, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Idempotency-Key': key },
  });
  if (result.transferEntryId !== transfer || result.refundRequestId !== request)
    throw new Error('Phản hồi xác nhận không khớp giao dịch hoàn tiền.');
  return result;
}

export function disputeProofApi(donation: number, transfer: number) {
  const path = receiptPath(donation, transfer);
  return {
    reserve: (_id: number, _kind: 'receipt' | 'proof', body: Record<string, unknown>) =>
      apiDataRequest(`${path}/proof-uploads`, proofTicketSchema, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    finalize: (_id: number, _kind: 'receipt' | 'proof', ticket: number, expectedVersion: number) =>
      apiDataRequest(
        `${path}/proof-uploads/${pathId(ticket)}/finalize`,
        proofSchema.extend({ purpose: z.literal('REFUND_DISPUTE') }),
        { method: 'POST', body: JSON.stringify({ expectedVersion }) },
      ),
    download: (id: number) =>
      apiDataRequest(`${path}/proofs/${pathId(id)}/download`, proofTicketSchema),
  };
}

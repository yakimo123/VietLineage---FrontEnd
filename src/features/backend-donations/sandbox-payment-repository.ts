import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import { apiId, apiVersion, pathId } from './model';

export const sandboxSender = z
  .string()
  .regex(/^[0-9]{6,32}$/, 'Nhập từ 6 đến 32 chữ số cho số tài khoản người chuyển.');
export const sandboxPaymentSchema = z.object({
  id: apiId,
  status: z.enum(['SUBMITTING', 'SUBMITTED', 'UNKNOWN']),
  senderAccountNumber: sandboxSender,
  amount: z.number().int().positive().max(999999999999),
  issuedAt: z.string().min(1),
});
const stateSchema = z.object({
  enabled: z.boolean(),
  environment: z.enum(['SANDBOX', 'LIVE']),
  attempt: sandboxPaymentSchema.nullable(),
});
const bodySchema = z
  .object({ expectedVersion: apiVersion, senderAccountNumber: sandboxSender })
  .strict();
export const sandboxPaymentPath = (id: number) => `/donations/${pathId(id)}/sandbox-payments`;
export const sandboxPaymentApi = {
  state: (id: number, signal?: AbortSignal) =>
    apiDataRequest(sandboxPaymentPath(id), stateSchema, { signal }),
  submit: (id: number, body: z.infer<typeof bodySchema>, key: string) =>
    apiDataRequest(sandboxPaymentPath(id), sandboxPaymentSchema, {
      method: 'POST',
      body: JSON.stringify(bodySchema.parse(body)),
      headers: { 'Idempotency-Key': key },
    }),
};

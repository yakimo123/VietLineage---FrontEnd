import { z } from 'zod';

const emailHandoffSchema = z
  .object({
    flow: z.enum(['verify-email', 'login-email']),
    email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  })
  .strict();

type EmailHandoff = z.infer<typeof emailHandoffSchema>;

/** A form hint in this history entry, never evidence of verification or a signed-in session. */
export function emailHandoff(flow: EmailHandoff['flow'], email: string): EmailHandoff {
  return emailHandoffSchema.parse({ flow, email });
}

/** Ignore unrelated or malformed history state; direct links still allow manual email entry. */
export function readEmailHandoff(state: unknown, flow: EmailHandoff['flow']): string {
  const parsed = emailHandoffSchema.safeParse(state);
  return parsed.success && parsed.data.flow === flow ? parsed.data.email : '';
}

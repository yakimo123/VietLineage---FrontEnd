import { uploadSignedFile } from '@/shared/api/signed-transfer';
import { donationApi } from './repository';

/** The server keeps JPG, PNG or WebP images of up to 5 MB as donation evidence. */
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const DONATION_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/** Why an image cannot be sent, in plain words; empty when it can. Nothing is sent before this. */
export function donationImageProblem(file: File | null | undefined): string {
  if (!file) return 'Hãy chọn một ảnh.';
  if (!imageTypes.has(file.type)) return 'Ảnh cần là tệp JPG, PNG hoặc WebP.';
  if (file.size < 1 || file.size > DONATION_IMAGE_MAX_BYTES) return 'Ảnh cần nhỏ hơn 5 MB.';
  return '';
}

/**
 * Keeps one image with a donation: the donor's transfer receipt (`receipt`) or a manager's bank
 * statement checked before confirming (`proof`). The server hands out a one-time storage link,
 * the image goes there without the app's sign-in, and only then is it recorded. Returns the
 * recorded image, whose id a confirmation names.
 */
export async function sendDonationImage(
  donation: { id: number; version: number },
  kind: 'receipt' | 'proof',
  file: File,
) {
  const problem = donationImageProblem(file);
  if (problem) throw new Error(problem);
  const ticket = await donationApi.reserveProof(donation.id, kind, {
    expectedVersion: donation.version,
    mime: file.type,
    sizeBytes: file.size,
    // A manager's image is evidence for the review; the donor's is always their receipt.
    ...(kind === 'proof' ? { purpose: 'REVIEW' } : {}),
  });
  await uploadSignedFile(ticket, file);
  return donationApi.finalizeProof(donation.id, kind, ticket.ticketId, donation.version);
}

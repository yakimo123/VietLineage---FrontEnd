import { describe, expect, it } from 'vitest';
import { DONATION_IMAGE_MAX_BYTES, donationImageProblem } from './donation-images';

const file = (type: string, size: number) =>
  new File([new Uint8Array(Math.min(size, 16))], 'anh', { type }) as File & { size: number };
const sized = (type: string, size: number) => {
  const value = file(type, size);
  Object.defineProperty(value, 'size', { value: size });
  return value;
};

describe('donationImageProblem', () => {
  it('takes JPG, PNG or WebP images up to 5 MB, as the server does', () => {
    expect(donationImageProblem(sized('image/png', 1200))).toBe('');
    expect(donationImageProblem(sized('image/webp', DONATION_IMAGE_MAX_BYTES))).toBe('');
  });
  it('says plainly why an image cannot be sent, before anything is sent', () => {
    expect(donationImageProblem(null)).toBe('Hãy chọn một ảnh.');
    expect(donationImageProblem(sized('application/pdf', 1200))).toBe(
      'Ảnh cần là tệp JPG, PNG hoặc WebP.',
    );
    expect(donationImageProblem(sized('image/jpeg', DONATION_IMAGE_MAX_BYTES + 1))).toBe(
      'Ảnh cần nhỏ hơn 5 MB.',
    );
    expect(donationImageProblem(sized('image/jpeg', 0))).toBe('Ảnh cần nhỏ hơn 5 MB.');
  });
});

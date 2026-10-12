import { useEffect, useRef, useState } from 'react';
import { readImageFile } from '@/shared/lib/image-file';

/** Member portraits stay local until a real profile-upload API is available. */
export function useMemberPortrait(initialValue = '') {
  const [portrait, setPortraitValue] = useState(initialValue);
  const [portraitError, setPortraitError] = useState('');
  const [portraitPending, setPortraitPending] = useState(false);
  const sequence = useRef(0);

  useEffect(
    () => () => {
      sequence.current += 1;
    },
    [],
  );

  const replacePortrait = (value: string) => {
    sequence.current += 1;
    setPortraitValue(value);
    setPortraitError('');
    setPortraitPending(false);
  };

  const selectPortrait = async (file: File) => {
    const request = ++sequence.current;
    setPortraitError('');
    if (
      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
      !file.size ||
      file.size > 1024 * 1024
    ) {
      setPortraitError('Chọn ảnh PNG, JPG hoặc WebP không rỗng, tối đa 1 MB để lưu cục bộ.');
      setPortraitPending(false);
      return;
    }
    setPortraitPending(true);
    try {
      const result = await readImageFile(file);
      if (sequence.current === request) setPortraitValue(result);
    } catch (error) {
      if (sequence.current === request)
        setPortraitError(error instanceof Error ? error.message : 'Không đọc được ảnh.');
    } finally {
      if (sequence.current === request) setPortraitPending(false);
    }
  };

  return { portrait, portraitError, portraitPending, selectPortrait, replacePortrait };
}

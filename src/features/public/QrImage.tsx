import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export function useQrImage(value: string) {
  const [result, setResult] = useState({ value: '', image: '', error: '' });
  useEffect(() => {
    let mounted = true;
    void QRCode.toDataURL(value, {
      width: 384,
      margin: 4,
      errorCorrectionLevel: 'M',
      color: { dark: '#012D1D', light: '#FFFFFF' },
    })
      .then((image) => {
        if (mounted) setResult({ value, image, error: '' });
      })
      .catch(() => {
        if (mounted)
          setResult({ value, image: '', error: 'Không thể tạo mã QR. Vui lòng thử lại.' });
      });
    return () => {
      mounted = false;
    };
  }, [value]);
  return result.value === value ? result : { value, image: '', error: '' };
}

export function QrImage({ value, label }: { value: string; label: string }) {
  const { image, error } = useQrImage(value);
  return error ? (
    <p role="alert">{error}</p>
  ) : image ? (
    <img className="public-qr-image" width="240" height="240" src={image} alt={label} />
  ) : (
    <p role="status">Đang tạo mã QR…</p>
  );
}

export async function copyPublicLink(value: string) {
  if (!navigator.clipboard)
    throw new Error(
      'Trình duyệt không cho phép sao chép tự động. Bạn có thể chọn và sao chép liên kết hiển thị.',
    );
  await navigator.clipboard.writeText(value);
}

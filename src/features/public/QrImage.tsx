import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** `dark` is the colour of the code's modules, as #RRGGBB; keep it dark, phones read the contrast. */
export function useQrImage(value: string, dark = '#012D1D') {
  const [result, setResult] = useState({ value: '', image: '', error: '' });
  useEffect(() => {
    let mounted = true;
    void QRCode.toDataURL(value, {
      width: 384,
      margin: 4,
      errorCorrectionLevel: 'M',
      color: { dark, light: '#FFFFFF' },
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
  }, [value, dark]);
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

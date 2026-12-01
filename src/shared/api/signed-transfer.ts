/** Storage URLs are capabilities. Never forward application JWT/cookies or print the URL. */
type SignedTransfer = {
  url: string;
  httpMethod: string;
  expiresAt: string;
  requiredHeaders?: Record<string, string> | null;
};
function validate(ticket: SignedTransfer, method: 'PUT' | 'GET') {
  let url: URL;
  try {
    url = new URL(ticket.url);
  } catch {
    throw new Error('Chưa nhận được đường dẫn tải tệp hợp lệ. Chưa có tệp nào được gửi.');
  }
  const local =
    url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  const configured = (import.meta.env.VITE_STORAGE_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((entry: string) => entry.trim())
    .filter(Boolean);
  const api = new URL(
    import.meta.env.VITE_API_BASE_URL || '/api/v1',
    typeof window === 'undefined' ? 'http://localhost' : window.location.origin,
  ).origin;
  const allowed = new Set([api, ...configured]);
  if (
    (!local && url.protocol !== 'https:') ||
    url.username ||
    url.password ||
    url.hash ||
    !allowed.has(url.origin)
  )
    throw new Error(
      'Kho lưu trữ tệp này chưa được cho phép trên trang nên chưa tải tệp. Hãy báo người quản lý hệ thống kiểm tra cấu hình lưu trữ.',
    );
  if (ticket.httpMethod !== method)
    throw new Error('Đường dẫn tệp không đúng phương thức. Chưa có tệp nào được gửi.');
  if (!Number.isFinite(Date.parse(ticket.expiresAt)) || Date.parse(ticket.expiresAt) <= Date.now())
    throw new Error('Đường dẫn tệp đã hết hạn. Hãy thử lại để nhận đường dẫn mới.');
  const headers = new Headers(ticket.requiredHeaders ?? {});
  for (const name of headers.keys())
    if (
      [
        'authorization',
        'cookie',
        'proxy-authorization',
        'host',
        'origin',
        'referer',
        'set-cookie',
      ].includes(name.toLowerCase())
    )
      throw new Error('Chưa chuẩn bị được việc tải tệp lên. Chưa có tệp nào được gửi.');
  return { url: url.href, headers };
}
export function signedDownloadUrl(ticket: SignedTransfer): string {
  return validate(ticket, 'GET').url;
}
export async function uploadSignedFile(ticket: SignedTransfer, file: Blob, signal?: AbortSignal) {
  const { url, headers } = validate(ticket, 'PUT');
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'PUT',
      headers,
      body: file,
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(60_000)])
        : AbortSignal.timeout(60_000),
    });
  } catch {
    throw new Error('Chưa tải được tệp lên kho lưu trữ. Hãy kiểm tra kết nối mạng rồi thử lại.');
  }
  if (!response.ok)
    throw new Error(
      `Chưa xác nhận lưu tệp: kho lưu trữ chưa nhận (mã ${response.status}). Hãy thử lại; nếu vẫn lỗi, báo người quản lý hệ thống.`,
    );
}
export async function downloadSignedFile(
  ticket: SignedTransfer,
  signal?: AbortSignal,
): Promise<Blob> {
  const { url, headers } = validate(ticket, 'GET');
  let response: Response;
  try {
    response = await fetch(url, {
      headers,
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(30_000)])
        : AbortSignal.timeout(30_000),
    });
  } catch {
    throw new Error('Chưa tải được tệp về. Hãy kiểm tra kết nối mạng rồi thử lại.');
  }
  if (!response.ok)
    throw new Error(`Kho lưu trữ chưa trả tệp (mã ${response.status}). Hãy thử lại sau.`);
  if (Number(response.headers.get('Content-Length') ?? 0) > 50 * 1024 * 1024)
    throw new Error('Tệp vượt giới hạn tải trên trình duyệt (50 MB).');
  const blob = await response.blob();
  if (blob.size > 50 * 1024 * 1024)
    throw new Error('Tệp vượt giới hạn tải trên trình duyệt (50 MB).');
  return blob;
}

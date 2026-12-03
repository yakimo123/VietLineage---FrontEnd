import type { z } from 'zod';
import type { evidenceFileSchema } from './model';
type Ticket = z.infer<typeof evidenceFileSchema>;
/** Messages people see on the records page: plain words, never a raw browser error. */
export function validateEvidenceTicket(ticket: Ticket, method: 'GET' | 'PUT') {
  let url: URL;
  try {
    url = new URL(ticket.url);
  } catch {
    throw new Error('Chưa nhận được đường dẫn lưu trữ hợp lệ. Chưa có tệp nào được gửi.');
  }
  if (
    url.username ||
    url.password ||
    url.hash ||
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)))
  )
    throw new Error('Địa chỉ lưu trữ không an toàn.');
  if (
    ticket.httpMethod !== method ||
    !Number.isFinite(Date.parse(ticket.expiresAt)) ||
    Date.parse(ticket.expiresAt) <= Date.now()
  )
    throw new Error('Đường dẫn lưu trữ đã hết hạn hoặc không đúng thao tác. Hãy thử lại.');
  const blocked = ['authorization', 'cookie', 'proxy-authorization'];
  if (Object.keys(ticket.requiredHeaders).some((h) => blocked.includes(h.toLowerCase())))
    throw new Error('Đường dẫn lưu trữ đòi gửi kèm thông tin xác thực nên chưa gửi tệp.');
  return ticket;
}
/** Browser-managed headers must not be set by script. Signed values repeat under mixed case. */
export function transferHeaders(required: Record<string, string>) {
  const merged = new Map<string, string>();
  for (const [name, value] of Object.entries(required)) {
    const key = name.toLowerCase();
    if (['host', 'content-length', 'origin', 'referer', 'set-cookie'].includes(key)) continue;
    const existing = merged.get(key);
    if (existing !== undefined && existing !== value)
      throw new Error('Đường dẫn lưu trữ có thông tin tải lên không nhất quán. Chưa gửi tệp.');
    merged.set(key, value);
  }
  return Object.fromEntries(merged);
}
export async function putEvidenceFile(ticket: Ticket, file: File) {
  validateEvidenceTicket(ticket, 'PUT');
  const headers = transferHeaders(ticket.requiredHeaders);
  let response: Response;
  try {
    response = await fetch(ticket.url, {
      method: 'PUT',
      headers,
      body: file,
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    throw new Error(
      'Chưa tải được tệp lên kho lưu trữ. Hãy kiểm tra kết nối mạng rồi thử lại; thông tin nguồn vẫn được giữ.',
    );
  }
  if (!response.ok)
    throw new Error(
      `Chưa tải tệp lên kho lưu trữ${response.status ? ` (mã ${response.status})` : ''}. Thông tin nguồn vẫn được giữ; hãy thử đính kèm lại.`,
    );
}
export async function downloadEvidenceFile(ticket: Ticket) {
  validateEvidenceTicket(ticket, 'GET');
  const headers = transferHeaders(ticket.requiredHeaders);
  let response: Response;
  try {
    response = await fetch(ticket.url, {
      method: 'GET',
      headers,
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    throw new Error('Chưa tải được tệp nguồn về. Hãy kiểm tra kết nối mạng rồi thử lại.');
  }
  if (!response.ok) throw new Error('Chưa tải được tệp nguồn.');
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'vietlineage-evidence';
  anchor.rel = 'noopener noreferrer';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

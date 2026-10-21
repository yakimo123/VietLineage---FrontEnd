import type { z } from 'zod';
import type { evidenceFileSchema } from './model';
type Ticket = z.infer<typeof evidenceFileSchema>;
export function validateEvidenceTicket(ticket: Ticket, method: 'GET' | 'PUT') {
  const url = new URL(ticket.url);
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
    throw new Error('Phiếu lưu trữ đã hết hạn hoặc không đúng thao tác.');
  const blocked = ['authorization', 'cookie', 'proxy-authorization'];
  if (Object.keys(ticket.requiredHeaders).some((h) => blocked.includes(h.toLowerCase())))
    throw new Error('Phiếu lưu trữ yêu cầu header xác thực không được phép.');
  return ticket;
}
export async function putEvidenceFile(ticket: Ticket, file: File) {
  validateEvidenceTicket(ticket, 'PUT');
  const response = await fetch(ticket.url, {
    method: 'PUT',
    headers: ticket.requiredHeaders,
    body: file,
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok)
    throw new Error('Chưa tải tệp lên kho lưu trữ. Không có xác nhận verify từ BE.');
}
export async function downloadEvidenceFile(ticket: Ticket) {
  validateEvidenceTicket(ticket, 'GET');
  const response = await fetch(ticket.url, {
    method: 'GET',
    headers: ticket.requiredHeaders,
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(120_000),
  });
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

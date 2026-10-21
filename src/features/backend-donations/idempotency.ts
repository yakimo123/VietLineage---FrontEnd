import { ApiError } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
type PendingCommand = { hash: string; key: string };
const prefix = 'vietlineage:financial-pending:v1:';
const inFlight = new Map<string, { body: string; epoch: number; promise: Promise<unknown> }>();
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value != null && typeof value === 'object')
    return `{${Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
      .join(',')}}`;
  const result = JSON.stringify(value);
  if (result === undefined || (typeof value === 'number' && !Number.isFinite(value)))
    throw new Error('Nội dung yêu cầu tài chính không hợp lệ.');
  return result;
}
/** Persist only opaque request fingerprints/keys, never payment data or session tokens. */
export async function financialCommand<T>(
  identity: string,
  path: string,
  body: unknown,
  send: (key: string) => Promise<T>,
): Promise<T> {
  const epoch = tokenSessionEpoch();
  const slot = `${prefix}${encodeURIComponent(identity)}:${encodeURIComponent(path)}`;
  const serializedBody = canonical(body);
  const running = inFlight.get(slot);
  if (running) {
    if (running.epoch !== epoch) throw new Error('Phiên tài khoản đã thay đổi. Chưa gửi yêu cầu.');
    if (running.body !== serializedBody)
      throw new Error('Yêu cầu trước đang được xử lý. Chưa gửi nội dung khác.');
    return running.promise as Promise<T>;
  }
  // Reserve the slot synchronously, before fingerprinting yields. Otherwise a duplicate's
  // digest can finish after the first response clears the key and create a second write.
  // The canonical body is memory-only; Web Storage still receives only the opaque hash/key.
  const task = Promise.resolve()
    .then(async () => {
      const bytes = new TextEncoder().encode(serializedBody);
      const hash = Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
        (part) => part.toString(16).padStart(2, '0'),
      ).join('');
      if (tokenSessionEpoch() !== epoch)
        throw new Error('Phiên tài khoản đã thay đổi. Chưa gửi yêu cầu.');
      let pending: PendingCommand;
      try {
        const saved: unknown = JSON.parse(sessionStorage.getItem(slot) ?? 'null');
        if (
          saved !== null &&
          (typeof saved !== 'object' ||
            !('hash' in saved) ||
            !('key' in saved) ||
            typeof saved.hash !== 'string' ||
            typeof saved.key !== 'string' ||
            !/^[a-f0-9]{64}$/.test(saved.hash) ||
            !/^[A-Za-z0-9._:-]{1,128}$/.test(saved.key))
        )
          throw new Error(
            'Mã chống trùng đang lưu không hợp lệ. Chưa gửi yêu cầu; hãy đối chiếu lịch sử trước khi giải phóng mã.',
          );
        pending = (saved as PendingCommand | null) ?? { hash, key: crypto.randomUUID() };
        if (pending.hash !== hash)
          throw new Error(
            'Yêu cầu trước chưa có kết quả chắc chắn. Giữ nguyên nội dung để thử lại cùng mã chống trùng, hoặc kiểm tra lịch sử trước khi bắt đầu yêu cầu khác.',
          );
        sessionStorage.setItem(slot, JSON.stringify(pending));
      } catch (error) {
        throw error instanceof Error && error.message
          ? error
          : new Error('Trình duyệt chưa lưu được mã chống gửi trùng. Chưa gửi yêu cầu tài chính.');
      }
      try {
        const result = await Promise.resolve().then(() => {
          if (tokenSessionEpoch() !== epoch)
            throw new Error('Phiên tài khoản đã thay đổi. Chưa gửi yêu cầu.');
          return send(pending.key);
        });
        if (tokenSessionEpoch() !== epoch)
          throw new Error('Phiên tài khoản đã thay đổi. Kết quả cũ không được áp dụng.');
        // Storage failure must not turn a confirmed write into a failed command. Retaining
        // its opaque key is safe: an exact retry replays instead of creating another entry.
        try {
          sessionStorage.removeItem(slot);
        } catch {
          /* Preserve confirmed result. */
        }
        return result;
      } catch (error) {
        // A timeout/invalid success body/5xx/409 is ambiguous. Retry exact request + key.
        if (
          tokenSessionEpoch() === epoch &&
          error instanceof ApiError &&
          [400, 403, 404, 415, 422].includes(error.status)
        ) {
          try {
            sessionStorage.removeItem(slot);
          } catch {
            /* Keep the safe existing key. */
          }
        }
        throw error;
      }
    })
    .finally(() => {
      if (inFlight.get(slot)?.promise === task) inFlight.delete(slot);
    });
  inFlight.set(slot, { body: serializedBody, epoch, promise: task });
  return task;
}
export function clearReconciledCommand(identity: string, path: string) {
  const slot = `${prefix}${encodeURIComponent(identity)}:${encodeURIComponent(path)}`;
  if (inFlight.has(slot))
    throw new Error('Yêu cầu đang được xử lý. Không thể giải phóng mã lúc này.');
  sessionStorage.removeItem(slot);
}

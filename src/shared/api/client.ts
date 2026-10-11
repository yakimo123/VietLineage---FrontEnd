import { z } from 'zod';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Shared transport. Feature adapters own endpoints and runtime response schemas. */
export async function apiRequest<T>(
  path: string,
  schema: z.ZodType<T>,
  options: RequestInit = {},
): Promise<T> {
  const base = import.meta.env.VITE_API_BASE_URL?.trim();
  if (!base) throw new ApiError('Chưa cấu hình địa chỉ API.', 0);
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('://'))
    throw new ApiError('Đường dẫn API không hợp lệ.', 0);
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  if (options.body && !(options.body instanceof FormData))
    headers.set('Content-Type', 'application/json');
  let response: Response;
  try {
    response = await fetch(`${base.replace(/\/$/, '')}${path}`, {
      ...options,
      headers,
      credentials: 'include',
      signal: options.signal ?? AbortSignal.timeout(15_000),
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError(
      'Không thể kết nối máy chủ hoặc yêu cầu quá thời gian. Vui lòng thử lại.',
      0,
    );
  }
  if (!response.ok)
    throw new ApiError(
      response.status === 401
        ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
        : response.status === 403
          ? 'Bạn chưa có quyền thực hiện thao tác này.'
          : response.status === 409
            ? 'Dữ liệu đã thay đổi. Hãy tải lại trước khi lưu.'
            : response.status === 429
              ? 'Bạn thao tác quá nhanh. Vui lòng thử lại sau.'
              : `Yêu cầu không thành công (${response.status}).`,
      response.status,
    );
  let data: unknown;
  try {
    data = response.status === 204 ? undefined : await response.json();
  } catch {
    throw new ApiError('Máy chủ chưa trả về dữ liệu JSON hợp lệ.', response.status);
  }
  const result = schema.safeParse(data);
  if (!result.success)
    throw new ApiError('Dữ liệu phản hồi không đúng định dạng.', response.status);
  return result.data;
}

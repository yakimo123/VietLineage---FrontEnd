import { useEffect } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router-dom';

const CHUNK_RELOAD_KEY = 'vietlineage.route.chunkReload';

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : '';
  // The built site fetches a page's stylesheet before its script, so that one fails first.
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk|Unable to preload CSS/i.test(
    message,
  );
}

function readReloadPath() {
  try {
    return window.sessionStorage.getItem(CHUNK_RELOAD_KEY);
  } catch {
    return null;
  }
}

function writeReloadPath(value: string | null) {
  try {
    if (value) window.sessionStorage.setItem(CHUNK_RELOAD_KEY, value);
    else window.sessionStorage.removeItem(CHUNK_RELOAD_KEY);
  } catch {
    // Private browsing or blocked storage: fall back to showing the reload button immediately.
  }
}

/**
 * Friendly Vietnamese route error screen for React Router (`errorElement`).
 * Automatically retries a dynamic-import chunk failure once per path before showing a reload card,
 * so flaky Wi-Fi or a fresh deployment never exposes React Router's English developer screen.
 */
export function RouteError() {
  const error = useRouteError();
  const chunkError = isChunkLoadError(error);
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const currentPath =
    typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : '';
  const shouldAutoReload =
    !offline && chunkError && Boolean(currentPath) && readReloadPath() !== currentPath;

  useEffect(() => {
    if (!shouldAutoReload) return;
    writeReloadPath(currentPath);
    window.location.reload();
  }, [shouldAutoReload, currentPath]);

  useEffect(() => {
    if (!shouldAutoReload && !offline) console.error('VietLineage route error', error);
  }, [shouldAutoReload, offline, error]);

  if (shouldAutoReload) {
    return (
      <main className="empty-state" role="status">
        <h1>Đang tải lại trang…</h1>
        <p>Hệ thống vừa cập nhật hoặc mất kết nối thoáng qua. Đang thử mở lại trang cho bạn.</p>
      </main>
    );
  }

  const routeStatus = isRouteErrorResponse(error) ? error.status : null;
  const title = offline
    ? 'Mất kết nối mạng'
    : chunkError
      ? 'Mất kết nối khi mở trang'
      : routeStatus === 404
        ? 'Không tìm thấy trang này'
        : 'Có lỗi khi hiển thị trang này';
  const description = offline
    ? 'Kiểm tra Wi-Fi rồi bấm Tải lại.'
    : chunkError
      ? 'Không thể tải nội dung trang. Hãy kiểm tra kết nối mạng rồi bấm Tải lại. Dữ liệu đã lưu không bị ảnh hưởng.'
      : routeStatus === 404
        ? 'Đường dẫn có thể đã thay đổi hoặc không còn tồn tại.'
        : `Trang gặp sự cố bất ngờ${routeStatus ? ` (mã ${routeStatus})` : ''}. Hãy tải lại trang hoặc quay về Bảng điều khiển.`;

  return (
    <main className="empty-state" role="alert">
      <h1>{title}</h1>
      <p>{description}</p>
      <div className="inline-actions">
        <button
          type="button"
          className="button button-primary"
          onClick={() => {
            writeReloadPath(null);
            window.location.reload();
          }}
        >
          Tải lại
        </button>
        <a
          className="button button-secondary"
          href="/dashboard"
          onClick={() => writeReloadPath(null)}
        >
          Về Bảng điều khiển
        </a>
      </div>
    </main>
  );
}

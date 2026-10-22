import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { isMockMode } from '@/shared/config/env';

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('VietLineage render error', error, info);
  }
  render() {
    if (!this.state.error) return this.props.children;
    // With server data the session lives in memory: a reload signs the person out, so offer a
    // retry first and say what a reload means.
    const api = !isMockMode;
    return (
      <main className="empty-state">
        <h1>Không thể mở nội dung</h1>
        <p>
          {api
            ? 'Trang gặp lỗi khi hiển thị. Hãy thử lại; nếu vẫn lỗi, tải lại trang rồi đăng nhập lại. Dữ liệu đã lưu không bị ảnh hưởng.'
            : 'Hãy tải lại trang để thử lại. Dữ liệu demo đã lưu không bị xóa.'}
        </p>
        <div className="inline-actions">
          {api && (
            <button
              className="button button-primary"
              onClick={() => this.setState({ error: false })}
            >
              Thử lại
            </button>
          )}
          <button
            className={`button ${api ? 'button-secondary' : 'button-primary'}`}
            onClick={() => window.location.reload()}
          >
            Tải lại trang
          </button>
        </div>
      </main>
    );
  }
}

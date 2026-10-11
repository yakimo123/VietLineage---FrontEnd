import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('VietLineage render error', error, info);
  }
  render() {
    if (this.state.error)
      return (
        <main className="empty-state">
          <h1>Không thể mở nội dung</h1>
          <p>Hãy tải lại trang để thử lại. Dữ liệu demo đã lưu không bị xóa.</p>
          <button className="button button-primary" onClick={() => window.location.reload()}>
            Tải lại trang
          </button>
        </main>
      );
    return this.props.children;
  }
}

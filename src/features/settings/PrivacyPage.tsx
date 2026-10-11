import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  CalendarDays,
  Check,
  Eye,
  FileText,
  Info,
  LockKeyhole,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { readDemo, writeDemo } from '@/shared/lib/demo-storage';
import { useSession } from '@/features/auth/session';
import './settings.css';

type Visibility = 'members' | 'code' | 'public';
interface PrivacyPreferences {
  contentVisibility: Visibility;
  eventVisibility: 'members' | 'public';
  hideLivingDetails: boolean;
  notifyEvents: boolean;
  notifyContent: boolean;
  updatedAt: string | null;
}

const defaults: PrivacyPreferences = {
  contentVisibility: 'members',
  eventVisibility: 'members',
  hideLivingDetails: true,
  notifyEvents: true,
  notifyContent: true,
  updatedAt: null,
};
const visibilityLabels: Record<Visibility, string> = {
  members: 'Chỉ thành viên',
  code: 'Mã truy cập',
  public: 'Công khai',
};

function isPrivacyPreferences(value: unknown): value is PrivacyPreferences {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Partial<PrivacyPreferences>;
  return (
    ['members', 'code', 'public'].includes(String(item.contentVisibility)) &&
    ['members', 'public'].includes(String(item.eventVisibility)) &&
    typeof item.hideLivingDetails === 'boolean' &&
    typeof item.notifyEvents === 'boolean' &&
    typeof item.notifyContent === 'boolean' &&
    (item.updatedAt === null ||
      (typeof item.updatedAt === 'string' && !Number.isNaN(Date.parse(item.updatedAt))))
  );
}

function PreferenceToggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="privacy-toggle-row">
      <span>
        <strong>{label}</strong>
        <small>{description}</small>
      </span>
      <span className="privacy-toggle">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span aria-hidden="true" />
      </span>
    </label>
  );
}

export function PrivacyPage() {
  const { session } = useSession();
  const storageKey = `privacy-preferences:${session?.user.id ?? 'guest'}`;
  const [saved, setSaved] = useState(() =>
    readDemo<PrivacyPreferences>(storageKey, defaults, isPrivacyPreferences),
  );
  const [preferences, setPreferences] = useState(saved);
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean } | null>(null);
  const dirty = JSON.stringify(saved) !== JSON.stringify(preferences);

  function update<K extends keyof PrivacyPreferences>(key: K, value: PrivacyPreferences[K]) {
    setPreferences((current) => ({ ...current, [key]: value }));
    setFeedback(null);
  }

  function savePreferences() {
    const next = { ...preferences, updatedAt: new Date().toISOString() };
    if (!writeDemo(storageKey, next)) {
      setFeedback({
        error: true,
        message: 'Trình duyệt chưa lưu được tùy chọn. Vui lòng thử lại.',
      });
      return;
    }
    setSaved(next);
    setPreferences(next);
    setFeedback({ message: 'Đã lưu tùy chọn riêng tư trên trình duyệt này.' });
  }

  return (
    <div className="privacy-page">
      <header className="privacy-header">
        <div>
          <div className="privacy-eyebrow">
            <span>AN TOÀN DỮ LIỆU</span>
            <i aria-hidden="true">•</i>
            <span>Dòng họ Nguyễn Đình</span>
          </div>
          <h1>Cài đặt riêng tư</h1>
          <p>Tùy chỉnh phạm vi hiển thị và thông báo cho trải nghiệm dòng họ.</p>
        </div>
        <div className="privacy-header-actions">
          <span className={`privacy-save-badge ${dirty ? 'privacy-save-pending' : ''}`}>
            <i aria-hidden="true" />
            {dirty ? 'Chưa lưu' : saved.updatedAt ? 'Đã lưu' : 'Mặc định'}
          </span>
          <Link className="button button-secondary" to="/families/nguyen-dinh">
            <Eye size={16} aria-hidden="true" />
            Xem trang công khai
          </Link>
        </div>
      </header>
      <div className="privacy-demo-notice">
        <Info size={18} aria-hidden="true" />
        <p>
          Tùy chọn được lưu cho tài khoản này trên thiết bị. Quyền công bố nội dung của dòng họ do
          quản trị viên quyết định; các lựa chọn cá nhân không tự công khai hồ sơ hay gửi email.
        </p>
      </div>
      <div className="privacy-layout">
        <div className="privacy-main">
          <section className="card privacy-section">
            <div className="privacy-section-heading">
              <span className="privacy-section-icon">
                <Eye size={21} aria-hidden="true" />
              </span>
              <div>
                <h2>Quyền xem gia phả</h2>
                <p>Chọn phạm vi chia sẻ mong muốn cho nội dung của dòng họ.</p>
              </div>
            </div>
            <fieldset className="privacy-visibility-options">
              <legend className="privacy-visually-hidden">Phạm vi chia sẻ gia phả mong muốn</legend>
              {[
                {
                  value: 'members' as const,
                  title: 'Riêng tư',
                  description: 'Ưu tiên chia sẻ nội dung với các thành viên trong dòng họ.',
                },
                {
                  value: 'code' as const,
                  title: 'Chia sẻ bằng mã truy cập',
                  description:
                    'Ưu tiên hình thức chia sẻ có mã khi hệ thống hỗ trợ quyền truy cập.',
                },
                {
                  value: 'public' as const,
                  title: 'Công khai',
                  description:
                    'Ưu tiên giới thiệu những nội dung đã được chọn để chia sẻ công khai.',
                },
              ].map((option) => (
                <label
                  className={`privacy-visibility-option ${preferences.contentVisibility === option.value ? 'privacy-visibility-selected' : ''}`}
                  key={option.value}
                >
                  <input
                    type="radio"
                    name="contentVisibility"
                    value={option.value}
                    checked={preferences.contentVisibility === option.value}
                    onChange={() => update('contentVisibility', option.value)}
                  />
                  <span>
                    <strong>{option.title}</strong>
                    <small>{option.description}</small>
                  </span>
                  {preferences.contentVisibility === option.value && (
                    <Check size={18} aria-hidden="true" />
                  )}
                </label>
              ))}
            </fieldset>
          </section>
          <section className="card privacy-section">
            <div className="privacy-section-heading">
              <span className="privacy-section-icon">
                <ShieldCheck size={21} aria-hidden="true" />
              </span>
              <div>
                <h2>Thông tin và sự kiện</h2>
                <p>Thiết lập các lựa chọn hiển thị ưu tiên của bạn.</p>
              </div>
            </div>
            <PreferenceToggle
              label="Ưu tiên ẩn thông tin người còn sống"
              description="Ghi nhận lựa chọn không hiển thị ngày sinh, địa chỉ và thông tin liên hệ với khách."
              checked={preferences.hideLivingDetails}
              onChange={(value) => update('hideLivingDetails', value)}
            />
            <div className="privacy-field">
              <label htmlFor="privacy-event-visibility">Phạm vi hiển thị sự kiện mong muốn</label>
              <select
                className="select"
                id="privacy-event-visibility"
                value={preferences.eventVisibility}
                onChange={(event) =>
                  update('eventVisibility', event.target.value as 'members' | 'public')
                }
              >
                <option value="members">Chỉ thành viên dòng họ</option>
                <option value="public">Các sự kiện được chọn công khai</option>
              </select>
            </div>
            <div className="privacy-detail-list">
              <div>
                <h3>Nội dung giới thiệu</h3>
                <p>
                  <Check size={16} aria-hidden="true" />
                  Câu chuyện và truyền thống dòng họ
                </p>
                <p>
                  <Check size={16} aria-hidden="true" />
                  Hình ảnh được chọn để chia sẻ
                </p>
              </div>
              <div>
                <h3>Thông tin cần cân nhắc</h3>
                <p>
                  <LockKeyhole size={15} aria-hidden="true" />
                  Ngày sinh, địa chỉ cá nhân
                </p>
                <p>
                  <LockKeyhole size={15} aria-hidden="true" />
                  Thông tin liên hệ và tư liệu riêng
                </p>
              </div>
            </div>
          </section>
          <section className="card privacy-section">
            <div className="privacy-section-heading">
              <span className="privacy-section-icon">
                <Bell size={21} aria-hidden="true" />
              </span>
              <div>
                <h2>Tùy chọn thông báo</h2>
                <p>Lưu sở thích nhận thông báo của bạn cho lần sử dụng sau.</p>
              </div>
            </div>
            <div className="privacy-notification-options">
              <PreferenceToggle
                label="Nhắc lịch sự kiện"
                description="Ngày giỗ, cuộc họp và các hoạt động sum họp của dòng họ."
                checked={preferences.notifyEvents}
                onChange={(value) => update('notifyEvents', value)}
              />
              <PreferenceToggle
                label="Nội dung mới của dòng họ"
                description="Bài viết, hình ảnh và tư liệu được bổ sung vào thư viện."
                checked={preferences.notifyContent}
                onChange={(value) => update('notifyContent', value)}
              />
            </div>
          </section>
        </div>
        <aside className="privacy-sidebar">
          <section className="card privacy-summary">
            <h2>Tóm tắt tùy chọn</h2>
            <dl>
              <div>
                <dt>Gia phả và nội dung</dt>
                <dd>{visibilityLabels[preferences.contentVisibility]}</dd>
              </div>
              <div>
                <dt>Sự kiện</dt>
                <dd>{visibilityLabels[preferences.eventVisibility]}</dd>
              </div>
              <div>
                <dt>Thông tin người còn sống</dt>
                <dd>{preferences.hideLivingDetails ? 'Ưu tiên ẩn' : 'Chưa chọn ẩn'}</dd>
              </div>
              <div>
                <dt>Nhắc lịch sự kiện</dt>
                <dd>{preferences.notifyEvents ? 'Bật tùy chọn' : 'Tắt tùy chọn'}</dd>
              </div>
              <div>
                <dt>Thông báo nội dung</dt>
                <dd>{preferences.notifyContent ? 'Bật tùy chọn' : 'Tắt tùy chọn'}</dd>
              </div>
            </dl>
          </section>
          <section className="card privacy-links">
            <h2>Không gian dòng họ</h2>
            <p>Khám phá gia phả, hoạt động và tư liệu của dòng họ.</p>
            <Link className="button button-secondary" to="/tree">
              <Eye size={16} aria-hidden="true" />
              Xem cây gia phả
            </Link>
            <Link className="button button-secondary" to="/events">
              <CalendarDays size={16} aria-hidden="true" />
              Xem sự kiện dòng họ
            </Link>
            <Link className="button button-primary" to="/heritage">
              <FileText size={16} aria-hidden="true" />
              Mở thư viện di sản
            </Link>
          </section>
          <button
            className="privacy-reset"
            type="button"
            onClick={() => {
              setPreferences({ ...defaults, updatedAt: saved.updatedAt });
              setFeedback(null);
            }}
          >
            <RotateCcw size={16} aria-hidden="true" />
            Khôi phục tùy chọn mặc định
          </button>
          <p className="privacy-reset-note">
            Chỉ đặt lại các tùy chọn trên trang này. Hồ sơ, tư liệu và phản hồi sự kiện vẫn được giữ
            nguyên.
          </p>
        </aside>
      </div>
      {feedback && (
        <p
          className={`privacy-feedback ${feedback.error ? 'privacy-feedback-error' : ''}`}
          role={feedback.error ? 'alert' : 'status'}
        >
          {feedback.message}
        </p>
      )}
      <footer className="privacy-action-bar">
        <p>
          {saved.updatedAt
            ? `Đã lưu trên thiết bị: ${new Date(saved.updatedAt).toLocaleString('vi-VN')}`
            : 'Chưa có thay đổi được lưu trên thiết bị này.'}
        </p>
        <div>
          <button
            className="button button-secondary"
            type="button"
            disabled={!dirty}
            onClick={() => {
              setPreferences(saved);
              setFeedback(null);
            }}
          >
            Hủy thay đổi
          </button>
          <button
            className="button button-primary"
            type="button"
            disabled={!dirty}
            onClick={savePreferences}
          >
            Lưu thay đổi
          </button>
        </div>
      </footer>
    </div>
  );
}

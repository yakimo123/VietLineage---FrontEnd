import { useRef, useState } from 'react';
import { GitFork, MapPin } from 'lucide-react';
import { Badge } from '@/shared/ui';
import { readImageFile } from '@/shared/lib/image-file';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { SitePreview } from './SitePreview';

const imageTypes = ['image/png', 'image/jpeg', 'image/webp'];

const themes = [
  { id: 'heritage', name: 'Truyền thống', note: 'Đầu trang xanh rừng trên ảnh nhà thờ họ' },
  { id: 'garden', name: 'Xanh thanh nhã', note: 'Đầu trang xanh nhạt, chữ xanh đậm' },
  { id: 'rong-phuong', name: 'Rồng phượng', note: 'Rồng chầu cuốn thư trên nền son đỏ' },
  { id: 'rong-may', name: 'Rồng mây rực rỡ', note: 'Rồng xanh, cuốn thư đỏ trên nền kem' },
  { id: 'co-trang', name: 'Cổ trang sơn son', note: 'Song long, đèn lồng, hoa đào bay' },
] as const;
type Theme = (typeof themes)[number]['id'];

function PreviewImage({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [error, setError] = useState('');
  const selection = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  async function load(file: File) {
    const attempt = ++selection.current;
    setError('');
    onChange('');
    if (!imageTypes.includes(file.type) || file.size > 5 * 1024 * 1024) {
      if (input.current) input.current.value = '';
      setError('Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB.');
      return;
    }
    try {
      const source = await readImageFile(file);
      if (attempt === selection.current) onChange(source);
    } catch (cause) {
      if (attempt === selection.current) {
        if (input.current) input.current.value = '';
        setError(cause instanceof Error ? cause.message : 'Chưa đọc được ảnh.');
      }
    }
  }
  return (
    <div className="api-site-appearance-image">
      <label className="field">
        {label}
        <input
          className="input"
          ref={input}
          type="file"
          accept={imageTypes.join(',')}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void load(file);
          }}
        />
      </label>
      {value && (
        <button
          type="button"
          className="button button-ghost"
          aria-label={`Bỏ ${label.toLowerCase()}`}
          onClick={() => {
            selection.current++;
            if (input.current) input.current.value = '';
            setError('');
            onChange('');
          }}
        >
          Bỏ ảnh
        </button>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

type PreviewPosts = Parameters<typeof SitePreview>[0]['posts'];

export function WebsiteAppearancePreview({
  clanName,
  title,
  description,
  posts = [],
  onClose,
}: {
  clanName: string;
  title: string;
  description: string;
  /** Posts already published, so each theme shows the page as members will read it. */
  posts?: PreviewPosts;
  onClose: () => void;
}) {
  const [theme, setTheme] = useState<Theme>('heritage');
  const [logo, setLogo] = useState('');
  const [cover, setCover] = useState('');
  const [introImage, setIntroImage] = useState('');
  const [location, setLocation] = useState('');
  const [showTree, setShowTree] = useState(false);
  return (
    <PanelDialog
      title="Xem thử giao diện website"
      subtitle={clanName}
      wide
      className="api-site-appearance-dialog"
      onClose={onClose}
      footer={
        <button type="button" className="button button-secondary" onClick={onClose}>
          Đóng
        </button>
      }
    >
      <div className="api-site-appearance-note">
        <Badge tone="gold">Đang hoàn thiện</Badge>
        <p className="muted">
          Thay đổi trong hộp này chỉ dùng để xem trước. Bạn có thể thử ảnh, mẫu giao diện và các
          khối nội dung ngay tại đây.
        </p>
      </div>
      <fieldset className="api-site-theme-picker">
        <legend>Mẫu giao diện</legend>
        {themes.map((option) => (
          <label key={option.id} className={theme === option.id ? 'is-selected' : undefined}>
            {/* The card shows the real page in this theme, with the clan's own name and images. */}
            <span
              className={`api-site-theme-shot api-site-appearance-canvas is-${option.id}`}
              aria-hidden="true"
            >
              <span className="api-site-theme-page">
                <SitePreview
                  clanName={clanName}
                  title={title}
                  description={description}
                  posts={posts}
                  mode="desktop"
                  appearance={{ logo, cover, introImage, sections: null }}
                />
              </span>
            </span>
            <span className="api-site-theme-caption">
              <span>
                <strong>{option.name}</strong>
                <small>{option.note}</small>
              </span>
              <input
                type="radio"
                name="website-preview-theme"
                value={option.id}
                checked={theme === option.id}
                onChange={() => setTheme(option.id)}
              />
            </span>
          </label>
        ))}
      </fieldset>
      <div className="api-site-appearance-layout">
        <div className="api-site-appearance-controls">
          <PreviewImage label="Logo" value={logo} onChange={setLogo} />
          <PreviewImage label="Ảnh bìa" value={cover} onChange={setCover} />
          <PreviewImage label="Ảnh lời giới thiệu" value={introImage} onChange={setIntroImage} />
          <label className="field">
            Địa chỉ hiển thị trên bản đồ
            <input
              className="input"
              placeholder="Ví dụ: Nhà thờ họ, Nghi Xuân, Hà Tĩnh"
              maxLength={255}
              value={location}
              onChange={(event) => setLocation(event.target.value)}
            />
          </label>
          <label className="api-inline-check">
            <input
              type="checkbox"
              checked={showTree}
              onChange={(event) => setShowTree(event.target.checked)}
            />
            Hiện mục cây gia phả
          </label>
        </div>
        <div className={`api-site-appearance-canvas is-${theme}`}>
          <SitePreview
            clanName={clanName}
            title={title}
            description={description}
            posts={posts}
            mode="desktop"
            appearance={{
              logo,
              cover,
              introImage,
              sections: (
                <>
                  {location.trim() && (
                    <div className="api-site-appearance-block">
                      <span className="api-site-appearance-map" aria-hidden="true">
                        <MapPin size={21} />
                      </span>
                      <div>
                        <strong>Bản đồ dòng họ</strong>
                        <p>{location.trim()}</p>
                        <small>Vị trí minh họa</small>
                      </div>
                    </div>
                  )}
                  {showTree && (
                    <div className="api-site-appearance-block">
                      <GitFork size={19} aria-hidden="true" />
                      <div>
                        <strong>Cây gia phả</strong>
                        <p>Vị trí mục cây trên website</p>
                      </div>
                    </div>
                  )}
                </>
              ),
            }}
          />
        </div>
      </div>
    </PanelDialog>
  );
}

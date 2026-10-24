import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eye,
  Image,
  LayoutList,
  Link as LinkIcon,
  Monitor,
  Palette,
  QrCode,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tablet,
  Upload,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/shared/ui';
import { preferredScrollBehavior } from '@/shared/lib/motion';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useGlide } from '@/shared/lib/glide';
import { QrImage, copyPublicLink } from '@/features/public/QrImage';
import {
  AdministrationFeedback,
  AdministrationHeader,
  AdminDialog,
  AdminLoading,
  formatAdministrationDate,
} from './components';
import { defaultPublicPage, publicStylePresets } from './data';
import { publicPageSchema, useAdministration, useAdministrationMutation } from './repository';
import type { PublicPageConfig, PublicSection, PublicStyle } from './types';
import { readPublicImage } from './public-image';
import './administration.css';

const coverLibrary = [
  { src: '/assets/stitch-hero-temple.jpg', label: 'Từ đường truyền thống' },
  { src: '/assets/stitch-login-house.jpg', label: 'Nếp nhà xưa' },
  { src: '/assets/ceremony-01.jpg', label: 'Tư liệu nghi lễ' },
  { src: '/assets/ceremony-03.jpg', label: 'Không gian cúng tế' },
];
const patterns = {
  none: 'Không họa tiết',
  dragon: 'Rồng phượng',
  drum: 'Trống đồng',
  cloud: 'Mây cuộn',
  lotus: 'Hoa sen',
  paper: 'Giấy gia phả cổ',
} as const;
const aiPrompts = {
  'Từ đường truyền thống':
    'A Vietnamese ancestral temple courtyard in warm golden-hour light, symmetrical composition, traditional carved wooden architecture, respectful heritage atmosphere, generous central negative space, no people, no letters, no text, no logo, no watermark. Wide 3:1 composition.',
  'Rồng phượng vàng son':
    'Vietnamese ancestral heritage cover, subtle gold dragon and phoenix carvings on dark vermilion wood, warm light, elegant symmetrical composition, empty central space for website title, no people, no letters, no text, no logo, no watermark. Wide 3:1 composition.',
  'Bảo tàng số':
    'Vietnamese digital heritage museum cover, jade green and ivory palette, layered antique paper, delicate Dong Son bronze drum motifs, archival elegance, no people, no letters, no text, no logo, no watermark. Wide 3:1 composition.',
  'Trang nhã tối giản':
    'Minimal Vietnamese ancestral heritage cover, warm ivory paper, subtle lotus ornament and antique gold border, calm elegant atmosphere, empty central space, no people, no letters, no text, no logo, no watermark. Wide 3:1 composition.',
};
const validatedEditorFields = new Set([
  'name',
  'slogan',
  'description',
  'foundedYear',
  'hometown',
  'slug',
]);
type EditorError = { field: string; message: string };

function focusEditorField(field: string) {
  requestAnimationFrame(() => document.getElementById(`public-editor-${field}`)?.focus());
}

function EditorSection({
  id,
  number,
  title,
  icon,
  children,
}: {
  id: string;
  number: number;
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="card public-editor-section">
      <h2>
        {icon}
        <span>
          {number}. {title}
        </span>
      </h2>
      {children}
    </section>
  );
}

export function PublicPagePreview({
  config,
  mode = 'desktop',
}: {
  config: PublicPageConfig;
  mode?: 'desktop' | 'tablet' | 'mobile';
}) {
  const visible = config.sections.filter((section) => section.visible);
  const style = {
    '--preview-primary': config.primaryColor,
    '--preview-accent': config.accentColor,
    '--preview-bg': config.backgroundColor,
    '--preview-radius': `${config.radius}px`,
    '--preview-pattern-opacity': config.patternOpacity / 100,
  } as CSSProperties;
  return (
    <div
      className={`public-editor-preview public-editor-preview-${mode} public-preview-pattern-${config.pattern} ${config.titleStyle === 'classic' ? 'public-preview-classic' : ''}`}
      style={style}
      aria-label="Bản xem trước trực tiếp"
    >
      <header>
        <span>{config.name}</span>
        <span>Di sản • Gia phả • Kết nối</span>
      </header>
      <div
        className="public-preview-hero"
        style={{
          backgroundImage: `linear-gradient(#00180d${Math.round(config.overlay * 2.55)
            .toString(16)
            .padStart(2, '0')}, #00180d${Math.round(config.overlay * 2.55)
            .toString(16)
            .padStart(2, '0')}), url("${config.cover || '/assets/stitch-hero-temple.jpg'}")`,
          backgroundPosition: config.focalPoint,
        }}
      >
        {config.showHeroLogo && config.logo && (
          <img src={config.logo} alt="Gia huy trong bản xem trước" />
        )}
        <small>Tộc phả truyền gia</small>
        <h3>{config.name}</h3>
        <p>
          Khởi lập năm {config.foundedYear || '…'} • {config.hometown}
        </p>
        <blockquote>“{config.slogan}”</blockquote>
      </div>
      <div className="public-preview-body">
        <p>{config.description}</p>
        {visible.map((section) => (
          <section key={section.id}>
            <h4>{section.label}</h4>
            <p>{section.content}</p>
            {section.id === 'committee' && (
              <div className="public-preview-people">
                <span>
                  Trần Thị Lan<small>Trưởng tộc</small>
                </span>
                <span>
                  Nguyễn Đình Hùng<small>Trưởng ban liên lạc</small>
                </span>
              </div>
            )}
            {section.id === 'heritage' && (
              <div className="public-preview-images">
                <img src="/assets/ceremony-01.jpg" alt="Tư liệu nghi lễ mẫu" />
                <img src="/assets/ceremony-03.jpg" alt="Không gian di sản mẫu" />
              </div>
            )}
          </section>
        ))}
      </div>
      {config.showBadge && <footer>Không gian di sản được thiết kế với VietLineage</footer>}
    </div>
  );
}

function PublicEditorForm({
  initialConfig,
  initiallyPublished,
  onFeedback,
}: {
  initialConfig: PublicPageConfig;
  initiallyPublished: PublicPageConfig;
  onFeedback: (message: string, error?: boolean) => void;
}) {
  const mutation = useAdministrationMutation();
  const [config, setConfig] = useState(() => structuredClone(initialConfig));
  const [saved, setSaved] = useState(() => structuredClone(initialConfig));
  const [published, setPublished] = useState(() => structuredClone(initiallyPublished));
  const [errors, setErrors] = useState<EditorError[]>([]);
  const [previewMode, setPreviewMode] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const sizeGlide = useGlide<HTMLDivElement>(previewMode);
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [prompt, setPrompt] = useState<string>(aiPrompts['Từ đường truyền thống']);
  const [editSection, setEditSection] = useState<PublicSection | null>(null);
  const imageSequence = useRef({ logo: 0, cover: 0 });
  // A ref closes the same-tick/double-submit gap before React Query renders
  // its pending state. Never reset the mutation observer while a save is queued.
  const savingRef = useRef(false);
  const [pendingImages, setPendingImages] = useState({ logo: false, cover: false });
  const readingImage = pendingImages.logo || pendingImages.cover;
  const dirty = JSON.stringify(config) !== JSON.stringify(saved);
  const unpublished = JSON.stringify(config) !== JSON.stringify(published);
  const editingSection =
    editSection !== null &&
    editSection.content !==
      config.sections.find((section) => section.id === editSection.id)?.content;
  const { markClean } = useUnsavedChanges({
    dirty: dirty || readingImage || editingSection,
    pending: mutation.isPending,
    description: 'Bản nháp trang dòng họ có thay đổi chưa lưu trên thiết bị này.',
  });
  // Sharing actions must target the applied page, not an unsaved/unapplied slug.
  const publicUrl = `${window.location.origin}/families/${published.slug}`;
  const draftUrl = `${window.location.origin}/families/${config.slug}`;
  useEffect(() => {
    const sequence = imageSequence.current;
    return () => {
      sequence.logo += 1;
      sequence.cover += 1;
    };
  }, []);

  function cancelImage(field: 'logo' | 'cover') {
    if (savingRef.current) return;
    imageSequence.current[field] += 1;
    setPendingImages((current) => ({ ...current, [field]: false }));
  }

  function update<K extends keyof PublicPageConfig>(key: K, value: PublicPageConfig[K]) {
    if (savingRef.current) return;
    setConfig((current) => ({ ...current, [key]: value }));
    setErrors((current) => current.filter((error) => error.field !== key));
    mutation.reset();
  }
  function selectStyle(style: PublicStyle) {
    if (savingRef.current) return;
    const preset = publicStylePresets[style];
    setConfig((current) => ({
      ...current,
      style,
      primaryColor: preset.primaryColor,
      accentColor: preset.accentColor,
      backgroundColor: preset.backgroundColor,
    }));
  }
  async function save(publish: boolean) {
    if (savingRef.current || mutation.isPending || readingImage) return;
    const parsed = publicPageSchema.safeParse(config);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((issue) => ({
        field: String(issue.path[0] ?? ''),
        message: issue.message,
      }));
      setErrors(issues);
      setPublishOpen(false);
      const firstField = issues.find((issue) => validatedEditorFields.has(issue.field));
      if (firstField) focusEditorField(firstField.field);
      else window.scrollTo({ top: 0, behavior: preferredScrollBehavior() });
      return;
    }
    setErrors([]);
    savingRef.current = true;
    try {
      const state = await mutation.mutateAsync({ action: 'public', config: parsed.data, publish });
      setSaved(structuredClone(state.draft));
      setConfig(structuredClone(state.draft));
      if (publish) setPublished(structuredClone(state.published));
      markClean();
      setPublishOpen(false);
      onFeedback(
        publish
          ? 'Đã áp dụng cấu hình vào trang công khai xem trước trên trình duyệt này. Chưa xuất bản lên Internet.'
          : 'Đã lưu bản nháp vào trình duyệt này. Trang công khai xem trước chưa thay đổi.',
      );
    } catch {
      /* Mutation error is rendered inline. */
    } finally {
      savingRef.current = false;
    }
  }
  async function resetDefault() {
    if (savingRef.current || mutation.isPending || readingImage) return;
    cancelImage('logo');
    cancelImage('cover');
    savingRef.current = true;
    try {
      const state = await mutation.mutateAsync({ action: 'reset-public' });
      setConfig(structuredClone(state.draft));
      setSaved(structuredClone(state.draft));
      markClean();
      setErrors([]);
      setResetOpen(false);
      onFeedback('Đã khôi phục bản nháp mặc định; bản xem trước đã áp dụng được giữ nguyên.');
    } catch {
      /* Inline mutation error. */
    } finally {
      savingRef.current = false;
    }
  }
  async function chooseImage(file: File | undefined, field: 'logo' | 'cover') {
    if (!file || savingRef.current) return;
    const sequence = ++imageSequence.current[field];
    setPendingImages((current) => ({ ...current, [field]: true }));
    try {
      const value = await readPublicImage(file);
      if (imageSequence.current[field] !== sequence) return;
      update(field, value);
      onFeedback(
        'Đã chọn ảnh cho bản nháp. Nhấn Lưu bản nháp hoặc Áp dụng xem trước để lưu trên máy này.',
      );
    } catch (error) {
      if (imageSequence.current[field] !== sequence) return;
      onFeedback(
        error instanceof Error ? error.message : 'Không đọc được ảnh. Vui lòng chọn lại.',
        true,
      );
    } finally {
      if (imageSequence.current[field] === sequence)
        setPendingImages((current) => ({ ...current, [field]: false }));
    }
  }
  function moveSection(index: number, direction: -1 | 1) {
    if (savingRef.current) return;
    setConfig((current) => {
      const next = [...current.sections];
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return { ...current, sections: next };
    });
  }
  async function copy(value: string, label: string) {
    try {
      await copyPublicLink(value);
      onFeedback(`Đã sao chép ${label}.`);
    } catch (error) {
      onFeedback(error instanceof Error ? error.message : 'Chưa sao chép được nội dung.', true);
    }
  }
  function whenEditable(action: () => void) {
    if (!savingRef.current) action();
  }
  function fieldProps(field: string) {
    const invalid = errors.some((error) => error.field === field);
    return {
      id: `public-editor-${field}`,
      'aria-invalid': invalid,
      'aria-describedby': invalid ? `public-editor-${field}-error` : undefined,
    };
  }
  function fieldError(field: string) {
    const error = errors.find((item) => item.field === field);
    return error ? (
      <span className="field-error" id={`public-editor-${field}-error`}>
        {error.message}
      </span>
    ) : null;
  }

  return (
    <>
      {errors.length > 0 && (
        <div className="admin-feedback admin-feedback-error" role="alert">
          <strong>Kiểm tra lại thông tin trước khi lưu:</strong>
          <ul>
            {errors.map((error, index) => (
              <li key={`${error.field}-${index}`}>
                {validatedEditorFields.has(error.field) ? (
                  <a
                    href={`#public-editor-${error.field}`}
                    onClick={(event) => {
                      event.preventDefault();
                      focusEditorField(error.field);
                    }}
                  >
                    {error.message}
                  </a>
                ) : (
                  error.message
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {mutation.error && <AdministrationFeedback error message={mutation.error.message} />}
      <div className="public-editor-layout">
        <fieldset
          className="public-editor-fields"
          aria-label="Tùy chỉnh bản nháp trang dòng họ"
          aria-busy={mutation.isPending}
          disabled={mutation.isPending}
          style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}
        >
          <EditorSection
            id="public-identity"
            number={1}
            title="Nhận diện dòng họ"
            icon={<ShieldCheck size={23} />}
          >
            <div className="public-editor-logo">
              <div>
                {config.logo ? (
                  <img src={config.logo} alt="Gia huy đang chọn" />
                ) : (
                  <ShieldCheck size={40} />
                )}
              </div>
              <section>
                <strong>Gia huy dòng họ</strong>
                <div className="inline-actions">
                  <label className="button button-secondary admin-file-label">
                    <Upload size={16} />
                    Đổi gia huy
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      aria-label="Chọn ảnh gia huy"
                      disabled={mutation.isPending}
                      onChange={(event) => {
                        void chooseImage(event.target.files?.[0], 'logo');
                        event.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    className="button button-ghost"
                    onClick={() => {
                      if (savingRef.current) return;
                      cancelImage('logo');
                      update('logo', '');
                    }}
                  >
                    Gỡ ảnh
                  </button>
                </div>
                <p>PNG, JPG, WebP • tối đa 2 MB • khuyên dùng ảnh vuông 800 × 800 px.</p>
              </section>
            </div>
            <div className="form-grid">
              <label className="field">
                Tên hiển thị dòng họ
                <input
                  {...fieldProps('name')}
                  aria-label="Tên hiển thị dòng họ"
                  className="input"
                  maxLength={100}
                  value={config.name}
                  onChange={(event) => update('name', event.target.value)}
                />
                {fieldError('name')}
              </label>
              <label className="field">
                Slogan / Câu đối dòng họ
                <input
                  {...fieldProps('slogan')}
                  aria-label="Slogan / Câu đối dòng họ"
                  className="input"
                  maxLength={180}
                  value={config.slogan}
                  onChange={(event) => update('slogan', event.target.value)}
                />
                {fieldError('slogan')}
              </label>
            </div>
            <label className="field">
              Mô tả ngắn công khai
              <textarea
                {...fieldProps('description')}
                aria-label="Mô tả ngắn công khai"
                className="textarea"
                maxLength={600}
                value={config.description}
                onChange={(event) => update('description', event.target.value)}
              />
              {fieldError('description')}
            </label>
            <div className="form-grid">
              <label className="field">
                Năm khởi lập
                <input
                  {...fieldProps('foundedYear')}
                  aria-label="Năm khởi lập"
                  className="input"
                  type="number"
                  min={1}
                  max={new Date().getFullYear()}
                  value={config.foundedYear || ''}
                  onChange={(event) => update('foundedYear', Number(event.target.value))}
                />
                {fieldError('foundedYear')}
              </label>
              <label className="field">
                Địa danh gốc / Quê quán
                <input
                  {...fieldProps('hometown')}
                  aria-label="Địa danh gốc / Quê quán"
                  className="input"
                  maxLength={150}
                  value={config.hometown}
                  onChange={(event) => update('hometown', event.target.value)}
                />
                {fieldError('hometown')}
              </label>
            </div>
            <label className="admin-check-setting">
              <input
                type="checkbox"
                checked={config.showBadge}
                onChange={(event) => update('showBadge', event.target.checked)}
              />
              <span>
                <strong>Hiển thị thương hiệu VietLineage</strong>
                <small>Gắn tên nền tảng ở chân trang; không phải huy hiệu xác minh dữ liệu.</small>
              </span>
            </label>
          </EditorSection>
          <EditorSection
            id="public-cover"
            number={2}
            title="Ảnh bìa trang dòng họ"
            icon={<Image size={23} />}
          >
            <div
              className="public-editor-cover"
              style={{
                backgroundImage: `url("${config.cover || '/assets/stitch-hero-temple.jpg'}")`,
                backgroundPosition: config.focalPoint,
              }}
            >
              <span>Từ đường dòng họ • Ảnh bìa tỷ lệ 3:1</span>
              <Badge tone="neutral">Lớp phủ: {config.overlay}%</Badge>
            </div>
            <div className="inline-actions">
              <label className="button button-secondary admin-file-label">
                <Upload size={16} />
                Tải ảnh bìa lên
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  aria-label="Chọn ảnh bìa"
                  disabled={mutation.isPending}
                  onChange={(event) => {
                    void chooseImage(event.target.files?.[0], 'cover');
                    event.target.value = '';
                  }}
                />
              </label>
              <button
                className="button button-secondary"
                onClick={() => whenEditable(() => setLibraryOpen(true))}
              >
                <Image size={16} />
                Chọn từ thư viện
              </button>
              <button
                className="button button-secondary"
                onClick={() => whenEditable(() => setAiOpen(true))}
              >
                <Sparkles size={16} />
                Gợi ý tạo ảnh AI
              </button>
            </div>
            <p className="muted small">
              Khuyên dùng 1920 × 640 px • tệp ảnh không quá 2 MB trong bản lưu cục bộ.
            </p>
            <div className="form-grid">
              <fieldset className="public-editor-choice">
                <legend>Vị trí ảnh</legend>
                {(['left', 'center', 'right'] as const).map((value) => (
                  <label key={value}>
                    <input
                      type="radio"
                      name="cover-focal-point"
                      checked={config.focalPoint === value}
                      onChange={() => update('focalPoint', value)}
                    />
                    {value === 'left' ? 'Trái' : value === 'center' ? 'Giữa' : 'Phải'}
                  </label>
                ))}
              </fieldset>
              <label className="field">
                Độ đậm lớp phủ: {config.overlay}%
                <input
                  type="range"
                  min={0}
                  max={70}
                  value={config.overlay}
                  onChange={(event) => update('overlay', Number(event.target.value))}
                />
                <span className="public-editor-range-caption">
                  <span>0% (Sáng rõ)</span>
                  <span>70% (Tương phản cao)</span>
                </span>
              </label>
            </div>
            <label className="admin-check-setting">
              <input
                type="checkbox"
                checked={config.showHeroLogo}
                onChange={(event) => update('showHeroLogo', event.target.checked)}
              />
              <span>
                <strong>Hiển thị gia huy trên ảnh bìa</strong>
                <small>Gia huy xuất hiện trong phần mở đầu trang dòng họ.</small>
              </span>
            </label>
          </EditorSection>
          <EditorSection
            id="public-style"
            number={3}
            title="Phong cách trang công khai"
            icon={<Palette size={23} />}
          >
            <div className="public-editor-style-grid">
              {Object.entries(publicStylePresets).map(([key, preset]) => (
                <button
                  type="button"
                  className={config.style === key ? 'selected' : ''}
                  aria-pressed={config.style === key}
                  onClick={() => selectStyle(key as PublicStyle)}
                  key={key}
                >
                  <span
                    className="public-style-swatch"
                    style={{
                      backgroundColor: preset.backgroundColor,
                      borderTopColor: preset.primaryColor,
                    }}
                  >
                    <i style={{ backgroundColor: preset.accentColor }} />
                  </span>
                  <strong>{preset.label}</strong>
                  <small>{preset.description}</small>
                  {config.style === key && <Check size={17} />}
                </button>
              ))}
            </div>
            <div className="public-editor-color-grid">
              {(
                [
                  ['primaryColor', 'Màu chủ đạo'],
                  ['accentColor', 'Màu nhấn'],
                  ['backgroundColor', 'Màu nền'],
                ] as const
              ).map(([key, label]) => (
                <label className="field" key={key}>
                  {label}
                  <span>
                    <input
                      type="color"
                      aria-label={label}
                      value={config[key]}
                      onChange={(event) => update(key, event.target.value)}
                    />
                    <code>{config[key].toUpperCase()}</code>
                  </span>
                </label>
              ))}
            </div>
            <div className="form-grid">
              <label className="field">
                Mức độ họa tiết
                <select
                  className="select"
                  value={config.ornament}
                  onChange={(event) =>
                    update('ornament', event.target.value as PublicPageConfig['ornament'])
                  }
                >
                  <option value="light">Nhẹ</option>
                  <option value="medium">Vừa (Đề xuất)</option>
                  <option value="strong">Đậm nét</option>
                </select>
              </label>
              <label className="field">
                Kiểu tiêu đề
                <select
                  className="select"
                  value={config.titleStyle}
                  onChange={(event) =>
                    update('titleStyle', event.target.value as PublicPageConfig['titleStyle'])
                  }
                >
                  <option value="classic">Cổ điển truyền thống</option>
                  <option value="modern">Hiện đại tinh giản</option>
                </select>
              </label>
              <label className="field">
                Bo góc giao diện
                <select
                  className="select"
                  value={config.radius}
                  onChange={(event) => update('radius', Number(event.target.value) as 0 | 8 | 14)}
                >
                  <option value={0}>Vuông truyền thống (0 px)</option>
                  <option value={8}>Nhẹ (8 px)</option>
                  <option value={14}>Tròn thanh lịch (14 px)</option>
                </select>
              </label>
            </div>
          </EditorSection>
          <EditorSection
            id="public-background"
            number={4}
            title="Nền trang công khai"
            icon={<Palette size={23} />}
          >
            <fieldset className="public-editor-patterns">
              <legend>Họa tiết di sản</legend>
              {Object.entries(patterns).map(([key, label]) => (
                <label key={key} className={config.pattern === key ? 'selected' : ''}>
                  <input
                    type="radio"
                    name="public-background-pattern"
                    checked={config.pattern === key}
                    onChange={() => update('pattern', key as PublicPageConfig['pattern'])}
                  />
                  <span className={`public-pattern-thumb public-pattern-thumb-${key}`} />
                  {label}
                </label>
              ))}
            </fieldset>
            <div className="form-grid">
              <label className="field">
                Độ mờ họa tiết: {config.patternOpacity}%
                <input
                  type="range"
                  min={0}
                  max={30}
                  value={config.patternOpacity}
                  onChange={(event) => update('patternOpacity', Number(event.target.value))}
                />
              </label>
              <label className="field">
                Kiểu hiển thị
                <select
                  className="select"
                  value={config.patternMode}
                  onChange={(event) =>
                    update('patternMode', event.target.value as PublicPageConfig['patternMode'])
                  }
                >
                  <option value="repeat">Lặp lại liền mạch</option>
                  <option value="cover">Trải rộng toàn khung</option>
                </select>
              </label>
            </div>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={config.fixedBackground}
                onChange={(event) => update('fixedBackground', event.target.checked)}
              />
              Cố định nền khi cuộn
            </label>
            <p className="muted small">
              Họa tiết là trang trí giao diện, không chứa nội dung gia phả hoặc ảnh thành viên.
            </p>
          </EditorSection>
          <EditorSection
            id="public-sections"
            number={5}
            title="Nội dung xuất hiện trên trang công khai"
            icon={<LayoutList size={23} />}
          >
            <p className="muted">
              Bật/tắt từng phần và dùng mũi tên để thay đổi thứ tự. Chỉ soạn nội dung được phép công
              khai.
            </p>
            <div className="public-editor-section-list">
              {config.sections.map((section, index) => (
                <div key={section.id}>
                  <div className="public-editor-order">
                    <button
                      type="button"
                      className="icon-button"
                      disabled={index === 0}
                      aria-label={`Đưa ${section.label} lên`}
                      onClick={() => moveSection(index, -1)}
                    >
                      <ArrowUp size={15} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      disabled={index === config.sections.length - 1}
                      aria-label={`Đưa ${section.label} xuống`}
                      onClick={() => moveSection(index, 1)}
                    >
                      <ArrowDown size={15} />
                    </button>
                  </div>
                  <label>
                    <input
                      type="checkbox"
                      checked={section.visible}
                      onChange={(event) =>
                        update(
                          'sections',
                          config.sections.map((item) =>
                            item.id === section.id
                              ? { ...item, visible: event.target.checked }
                              : item,
                          ),
                        )
                      }
                    />
                    <span>
                      <strong>{section.label}</strong>
                      <small>{section.visible ? 'Đang hiển thị' : 'Đang ẩn'}</small>
                    </span>
                  </label>
                  <button
                    type="button"
                    className="button button-ghost"
                    onClick={() => whenEditable(() => setEditSection(structuredClone(section)))}
                  >
                    Chỉnh sửa nội dung
                  </button>
                </div>
              ))}
            </div>
            <div className="notice">
              <ShieldCheck size={21} />
              <div>
                <strong>Thông tin được phép công khai</strong>
                <p>
                  Tên dòng họ, lịch sử, bài viết đã duyệt, sự kiện công khai và ảnh di sản. Không
                  đưa ngày sinh chi tiết, địa chỉ, email hoặc số điện thoại cá nhân của người đang
                  sống vào các ô nội dung này.
                </p>
                <Link className="text-link" to="/settings/privacy">
                  Quản lý lựa chọn riêng tư →
                </Link>
              </div>
            </div>
          </EditorSection>
          <EditorSection
            id="public-url"
            number={6}
            title="Đường dẫn trang dòng họ"
            icon={<LinkIcon size={23} />}
          >
            <label className="field">
              Định danh (slug)
              <div className="public-editor-slug">
                <span>/families/</span>
                <input
                  {...fieldProps('slug')}
                  className="input"
                  aria-label="Định danh trang dòng họ"
                  maxLength={80}
                  value={config.slug}
                  onChange={(event) => update('slug', event.target.value)}
                />
              </div>
              {fieldError('slug')}
            </label>
            <p className="public-editor-url">{publicUrl}</p>
            {config.slug !== published.slug && (
              <p className="muted small">
                Đường dẫn bản nháp chưa áp dụng: {draftUrl}. Sao chép và QR vẫn dùng đường dẫn đã áp
                dụng ở trên.
              </p>
            )}
            <div className="inline-actions">
              <button
                className="button button-secondary"
                onClick={() => void copy(publicUrl, 'liên kết xem trước')}
              >
                <Copy size={16} />
                Sao chép liên kết
              </button>
              <button
                className="button button-secondary"
                onClick={() => whenEditable(() => setQrOpen(true))}
              >
                <QrCode size={16} />
                Tạo mã QR
              </button>
              <Link className="button button-secondary" to={`/families/${published.slug}`}>
                <Eye size={16} />
                Xem bản đã áp dụng
              </Link>
            </div>
            <p className="muted small">
              Địa chỉ local chỉ hoạt động khi máy chủ FE đang chạy. Đổi slug cần áp dụng bản xem
              trước; chưa đăng ký tên miền hoặc xuất bản Internet.
            </p>
          </EditorSection>
        </fieldset>
        <aside className="public-editor-preview-column">
          <div className="public-editor-preview-sticky">
            <div className="public-editor-preview-header">
              <h2>Xem trước trực tiếp</h2>
              <div ref={sizeGlide.ref} role="group" aria-label="Kích thước xem trước">
                {(
                  [
                    { key: 'desktop', label: 'Máy tính', icon: Monitor },
                    { key: 'tablet', label: 'Máy tính bảng', icon: Tablet },
                    { key: 'mobile', label: 'Điện thoại', icon: Smartphone },
                  ] as const
                ).map(({ key, label, icon: Icon }) => (
                  <button
                    className="icon-button"
                    key={key}
                    aria-label={label}
                    aria-pressed={previewMode === key}
                    onClick={() => setPreviewMode(key)}
                  >
                    <Icon size={18} />
                  </button>
                ))}
                {sizeGlide.pill}
              </div>
            </div>
            <div className="public-editor-preview-scroll">
              <PublicPagePreview config={config} mode={previewMode} />
            </div>
            <p className="muted small">
              Bản nháp cập nhật ngay trong khung này. Chưa thay đổi trang công khai đã áp dụng.
            </p>
            <button
              className="button button-secondary full-width"
              onClick={() => setPreviewExpanded(true)}
            >
              <Eye size={17} />
              Mở xem trước đầy đủ
            </button>
          </div>
        </aside>
      </div>
      <div className="public-editor-savebar">
        <span role="status" aria-live="polite">
          <i className={dirty ? 'pending' : ''} />
          {mutation.isPending
            ? mutation.isPaused
              ? 'Đang chờ kết nối để lưu bản nháp…'
              : 'Đang lưu bản nháp…'
            : readingImage
              ? 'Đang kiểm tra ảnh đã chọn…'
              : dirty
                ? 'Có thay đổi chưa lưu'
                : unpublished
                  ? 'Bản nháp chưa áp dụng'
                  : 'Đã đồng bộ bản xem trước'}
        </span>
        <div className="inline-actions">
          <button
            className="button button-ghost"
            disabled={mutation.isPending || readingImage}
            onClick={() => whenEditable(() => setResetOpen(true))}
          >
            <RotateCcw size={15} />
            Khôi phục mặc định
          </button>
          <button
            className="button button-secondary"
            disabled={(!dirty && !readingImage) || mutation.isPending}
            onClick={() => {
              if (savingRef.current) return;
              cancelImage('logo');
              cancelImage('cover');
              setConfig(structuredClone(saved));
              setErrors([]);
              mutation.reset();
            }}
          >
            Hủy thay đổi
          </button>
          <button
            className="button button-secondary"
            disabled={mutation.isPending || readingImage}
            onClick={() => void save(false)}
          >
            <Save size={16} />
            Lưu bản nháp
          </button>
          <button
            className="button button-primary"
            disabled={mutation.isPending || readingImage || !unpublished}
            onClick={() => whenEditable(() => setPublishOpen(true))}
          >
            <Check size={16} />
            Áp dụng xem trước
          </button>
        </div>
      </div>
      {libraryOpen && (
        <AdminDialog
          wide
          title="Chọn ảnh từ thư viện di sản"
          busy={mutation.isPending}
          onClose={() => whenEditable(() => setLibraryOpen(false))}
        >
          <p className="muted">Các ảnh nguồn Stitch và tư liệu mẫu đã lưu trong dự án.</p>
          <div className="public-editor-library">
            {coverLibrary.map((image) => (
              <button
                key={image.src}
                disabled={mutation.isPending}
                onClick={() => {
                  if (savingRef.current) return;
                  cancelImage('cover');
                  update('cover', image.src);
                  setLibraryOpen(false);
                }}
              >
                <img src={image.src} alt={image.label} />
                <strong>{image.label}</strong>
              </button>
            ))}
          </div>
        </AdminDialog>
      )}
      {publishOpen && (
        <AdminDialog
          title="Áp dụng bản xem trước trang dòng họ?"
          busy={mutation.isPending}
          onClose={() => whenEditable(() => setPublishOpen(false))}
        >
          <p>
            Nhận diện, màu sắc và các phần nội dung đã chọn sẽ được áp dụng vào trang công khai{' '}
            <strong>trên trình duyệt này</strong>.
          </p>
          <dl className="admin-export-summary">
            <div>
              <dt>Tên hiển thị</dt>
              <dd>{config.name}</dd>
            </div>
            <div>
              <dt>Phong cách</dt>
              <dd>{publicStylePresets[config.style].label}</dd>
            </div>
            <div>
              <dt>Nội dung hiển thị</dt>
              <dd>{config.sections.filter((section) => section.visible).length} phần</dd>
            </div>
          </dl>
          <p className="muted">
            Chưa công bố lên máy chủ hoặc Internet. Cần backend kiểm tra quyền và lưu trữ để xuất
            bản thật.
          </p>
          {mutation.error && <AdministrationFeedback error message={mutation.error.message} />}
          <div className="admin-footer-actions">
            <button
              className="button button-secondary"
              disabled={mutation.isPending}
              onClick={() => whenEditable(() => setPublishOpen(false))}
            >
              Quay lại chỉnh sửa
            </button>
            <button
              className="button button-primary"
              disabled={mutation.isPending}
              onClick={() => void save(true)}
            >
              {mutation.isPending ? 'Đang lưu…' : 'Xác nhận áp dụng'}
            </button>
          </div>
        </AdminDialog>
      )}
      {resetOpen && (
        <AdminDialog
          title="Khôi phục bản nháp mặc định?"
          busy={mutation.isPending}
          onClose={() => whenEditable(() => setResetOpen(false))}
        >
          <p>
            Thao tác sẽ thay thế bản nháp hiện tại, gồm ảnh tự chọn, màu và nội dung. Bản xem trước
            đã áp dụng được giữ nguyên.
          </p>
          <div className="admin-footer-actions">
            <button
              className="button button-secondary"
              disabled={mutation.isPending}
              onClick={() => whenEditable(() => setResetOpen(false))}
            >
              Giữ bản nháp
            </button>
            <button
              className="button button-primary"
              disabled={mutation.isPending}
              onClick={() => void resetDefault()}
            >
              Khôi phục bản nháp
            </button>
          </div>
        </AdminDialog>
      )}
      {editSection && (
        <AdminDialog
          title={`Chỉnh sửa: ${editSection.label}`}
          busy={mutation.isPending}
          onClose={() => whenEditable(() => setEditSection(null))}
        >
          <label className="field">
            Nội dung công khai
            <textarea
              className="textarea public-editor-content-textarea"
              maxLength={2000}
              value={editSection.content}
              disabled={mutation.isPending}
              onChange={(event) =>
                whenEditable(() => setEditSection({ ...editSection, content: event.target.value }))
              }
            />
          </label>
          <p className="muted small">
            {editSection.content.length}/2.000 ký tự • Không nhập dữ liệu cá nhân nhạy cảm.
          </p>
          <div className="admin-footer-actions">
            <button
              className="button button-secondary"
              disabled={mutation.isPending}
              onClick={() => whenEditable(() => setEditSection(null))}
            >
              Hủy
            </button>
            <button
              className="button button-primary"
              disabled={mutation.isPending}
              onClick={() => {
                if (savingRef.current) return;
                update(
                  'sections',
                  config.sections.map((section) =>
                    section.id === editSection.id ? editSection : section,
                  ),
                );
                setEditSection(null);
              }}
            >
              Cập nhật bản nháp
            </button>
          </div>
        </AdminDialog>
      )}
      {aiOpen && (
        <AdminDialog wide title="Gợi ý tạo ảnh bìa AI di sản" onClose={() => setAiOpen(false)}>
          <p className="muted">
            Chuẩn bị prompt để dùng với công cụ tạo ảnh. FE chưa có API tạo ảnh và không tự sinh ảnh
            giả.
          </p>
          <div className="admin-reason-suggestions">
            {Object.entries(aiPrompts).map(([label, value]) => (
              <button key={label} onClick={() => setPrompt(value)}>
                {label}
              </button>
            ))}
          </div>
          <label className="field">
            Prompt tạo ảnh
            <textarea
              className="textarea public-editor-content-textarea"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              maxLength={2000}
            />
          </label>
          <p className="muted small">
            Sau khi tạo ảnh, tải về và dùng “Tải ảnh bìa lên”. Không dùng ảnh có mặt Duy hoặc người
            thật chưa được đồng ý.
          </p>
          <div className="admin-footer-actions">
            <button className="button button-secondary" onClick={() => setAiOpen(false)}>
              Đóng
            </button>
            <button
              className="button button-primary"
              onClick={() => void copy(prompt, 'prompt tạo ảnh')}
            >
              <Copy size={16} />
              Sao chép prompt
            </button>
          </div>
        </AdminDialog>
      )}
      {qrOpen && (
        <AdminDialog title="QR liên kết trang dòng họ" onClose={() => setQrOpen(false)}>
          <div className="admin-qr-preview">
            <QrImage value={publicUrl} label={`Mã QR dẫn tới ${publicUrl}`} />
            <code>{publicUrl}</code>
          </div>
          <p className="muted">
            QR chứa liên kết local. Điện thoại không mở được 127.0.0.1 của máy tính; cần URL triển
            khai thật hoặc địa chỉ LAN phù hợp.
          </p>
          <button className="button button-primary full-width" onClick={() => setQrOpen(false)}>
            Đóng
          </button>
        </AdminDialog>
      )}
      {previewExpanded && (
        <AdminDialog
          wide
          title="Xem trước trang dòng họ (bản nháp)"
          onClose={() => setPreviewExpanded(false)}
        >
          <PublicPagePreview config={config} mode={previewMode} />
          <button
            className="button button-primary full-width"
            onClick={() => setPreviewExpanded(false)}
          >
            Quay lại chỉnh sửa
          </button>
        </AdminDialog>
      )}
    </>
  );
}

export function PublicPageEditorPage() {
  const query = useAdministration();
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean } | null>(null);
  if (!query.data)
    return (
      <AdminLoading
        pending={query.isPending}
        message={query.error?.message}
        retry={() => void query.refetch()}
      />
    );
  return (
    <div className="administration-page public-editor-page">
      <AdministrationHeader
        title="Tùy chỉnh trang dòng họ công khai"
        description={`Thiết kế nhận diện và quản lý nội dung hiển thị trên trang dòng họ.${query.data.draftSavedAt ? ` Bản nháp lưu: ${formatAdministrationDate(query.data.draftSavedAt)}.` : ''}`}
        actions={
          <Link className="button button-secondary" to={`/families/${query.data.published.slug}`}>
            <Eye size={17} />
            Xem trang công khai
          </Link>
        }
      />
      {feedback && <AdministrationFeedback error={feedback.error} message={feedback.message} />}
      <PublicEditorForm
        initialConfig={query.data.draft ?? defaultPublicPage}
        initiallyPublished={query.data.published}
        onFeedback={(message, error) => setFeedback({ message, error })}
      />
    </div>
  );
}

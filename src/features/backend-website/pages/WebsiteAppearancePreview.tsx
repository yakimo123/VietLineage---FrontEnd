import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, GitFork, MapPin } from 'lucide-react';
import { readImageFile } from '@/shared/lib/image-file';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { themeLook } from '../model';
import { useWebsiteThemes } from '../queries';
import { backendWebsiteRepository as repository } from '../repository';
import { SitePreview } from './SitePreview';

const imageTypes = ['image/png', 'image/jpeg', 'image/webp'];

/** How each look reads on its card; the server's own name stays the title. */
const lookNotes: Record<string, string> = {
  default: 'Hiện đại tối giản, nền sáng & xanh ngọc tinh gọn',
  heritage: 'Banner nhà thờ họ, xanh rừng – vàng kim cổ điển',
  garden: 'Hiện đại thanh nhã, xanh lá dịu & thanh kính mờ',
  'rong-phuong': 'Sơn son thếp vàng, song long chầu cuốn thư',
  'rong-may': 'Giấy gấm kem lễ hội, song long & cuốn thư đỏ',
  'co-trang': 'Song long, đèn lồng, hoa đào bay',
};
type Choice = { code: string; name: string; note: string; look: string; previewOnly: boolean };
/** Drawn in this app with full lacquer artwork & motion; unlocks for saving once BE activates CO_TRANG. */
const previewOnly: Choice[] = [
  {
    code: 'CO_TRANG',
    name: 'Cổ trang sơn son',
    note: lookNotes['co-trang']!,
    look: 'co-trang',
    previewOnly: true,
  },
];
/** Shown only when the server's list cannot be read: every look stays a preview. */
const offline: Choice[] = [
  { code: 'DEFAULT', name: 'Mặc định', look: 'default' },
  { code: 'HERITAGE', name: 'Truyền thống', look: 'heritage' },
  { code: 'GARDEN', name: 'Xanh thanh nhã', look: 'garden' },
  { code: 'RONG_PHUONG', name: 'Rồng phượng', look: 'rong-phuong' },
  { code: 'RONG_MAY', name: 'Rồng mây rực rỡ', look: 'rong-may' },
].map((item) => ({ ...item, note: lookNotes[item.look]!, previewOnly: true }));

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
  clanId,
  clanName,
  title,
  description,
  theme: current,
  version,
  posts = [],
  onClose,
}: {
  clanId: number;
  clanName: string;
  title: string;
  description: string;
  /** The theme the server holds for this page now, and the page's version to save against. */
  theme: string;
  version: number;
  /** Posts already published, so each theme shows the page as members will read it. */
  posts?: PreviewPosts;
  onClose: () => void;
}) {
  const { userId } = useApiClan();
  const client = useQueryClient();
  const offered = useWebsiteThemes(true);
  const choices: Choice[] = offered.isError
    ? [...offline, ...previewOnly]
    : [
        ...(offered.data ?? [])
          .filter((item) => item.active)
          .map((item) => ({
            item,
            look: themeLook(item.configuration.layout) ?? themeLook(item.code),
          }))
          // Only show themes the server actively supports and this app draws natively.
          .filter((entry): entry is { item: (typeof entry)['item']; look: string } =>
            Boolean(entry.look),
          )
          .map(({ item, look }) => ({
            code: item.code,
            name: item.name,
            note: item.description,
            look,
            previewOnly: false,
          })),
        // Keep Cổ trang sơn son visible as an interactive preview until BE adds CO_TRANG.
        ...previewOnly.filter((extra) => !offered.data?.some((item) => item.code === extra.code)),
      ];
  const [picked, setPicked] = useState<string | null>(null);
  const selected =
    choices.find((choice) => choice.code === (picked ?? current)) ?? choices[0] ?? null;
  const [logo, setLogo] = useState('');
  const [cover, setCover] = useState('');
  const [introImage, setIntroImage] = useState('');
  const [location, setLocation] = useState('');
  const [showTree, setShowTree] = useState(false);
  const [saved, setSaved] = useState('');
  const apply = useMutation({
    mutationFn: (code: string) => repository.setTheme(clanId, version, code),
    onSuccess: (site) => {
      client.setQueryData(['api', userId, 'website', clanId], site);
      void client.invalidateQueries({ queryKey: ['api', userId, 'site', clanId] });
      setSaved(choices.find((choice) => choice.code === site.theme)?.name ?? site.theme);
    },
    // A newer copy (or a theme switched off meanwhile) is read again before the next try.
    onError: () => void client.invalidateQueries({ queryKey: ['api', userId, 'website', clanId] }),
  });
  const inUse = selected?.code === current;
  const look = selected?.look ?? 'default';
  return (
    <PanelDialog
      title="Xem thử giao diện website"
      subtitle={clanName}
      wide
      className="api-site-appearance-dialog"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="button button-secondary" onClick={onClose}>
            Đóng
          </button>
          <button
            type="button"
            className="button button-primary"
            disabled={!selected || selected.previewOnly || inUse || apply.isPending}
            onClick={() => {
              if (!selected) return;
              setSaved('');
              apply.mutate(selected.code);
            }}
          >
            {apply.isPending ? 'Đang đổi mẫu…' : 'Dùng mẫu này'}
          </button>
        </>
      }
    >
      <div className="api-site-appearance-note">
        <p className="muted">
          Chọn một mẫu để xem trước, rồi bấm “Dùng mẫu này” để đổi trang dòng họ cho cả dòng họ.
        </p>
      </div>
      {offered.isPending && <p role="status">Đang tải danh sách mẫu…</p>}
      {offered.isError && (
        <WorkspaceProblem
          error={offered.error}
          scope="danh sách mẫu giao diện"
          description="Chưa đọc được các mẫu của hệ thống, nên chỉ xem thử được, chưa đổi được mẫu."
          retry={() => void offered.refetch()}
          compact
        />
      )}
      <fieldset className="api-site-theme-picker">
        <legend>Mẫu giao diện</legend>
        {choices.map((option) => (
          <label
            key={option.code}
            className={selected?.code === option.code ? 'is-selected' : undefined}
          >
            {/* The card shows the real page in this theme, with the clan's own name and images. */}
            <span
              className={`api-site-theme-shot api-site-appearance-canvas is-${option.look}`}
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
                {option.code === current && !option.previewOnly && (
                  <small className="api-site-theme-current">
                    <Check size={13} aria-hidden="true" /> Đang dùng
                  </small>
                )}
                {option.previewOnly && (
                  <small className="api-site-theme-preview-tag">Xem trước động</small>
                )}
              </span>
              <input
                type="radio"
                name="website-preview-theme"
                value={option.code}
                checked={selected?.code === option.code}
                onChange={() => {
                  setPicked(option.code);
                  setSaved('');
                  apply.reset();
                }}
              />
            </span>
          </label>
        ))}
      </fieldset>
      <div className="api-site-theme-status" aria-live="polite">
        {saved ? (
          <p role="status">Đã đổi trang dòng họ sang mẫu “{saved}”.</p>
        ) : selected?.previewOnly ? (
          <p className="muted">
            {offered.isError
              ? 'Chưa đọc được danh sách mẫu, nên mẫu này chỉ để xem thử.'
              : 'Mẫu động Cổ trang sơn son đang ở chế độ xem trước; sẽ mở lưu ngay khi máy chủ kích hoạt mã CO_TRANG.'}
          </p>
        ) : inUse ? (
          <p className="muted">Trang dòng họ đang dùng mẫu này.</p>
        ) : null}
        {apply.isError && (
          <WorkspaceProblem
            error={apply.error}
            scope="mẫu giao diện"
            description="Chưa đổi được mẫu. Trang đã được tải lại; hãy chọn mẫu và bấm lại."
            compact
          />
        )}
      </div>
      <div className="api-site-appearance-layout is-preview-first">
        <div key={look} className={`api-site-appearance-canvas is-${look}`}>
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
        <details className="api-site-appearance-extras">
          <summary>Thử ghép logo, ảnh bìa hoặc địa chỉ bản đồ (chỉ xem trước)</summary>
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
        </details>
      </div>
    </PanelDialog>
  );
}

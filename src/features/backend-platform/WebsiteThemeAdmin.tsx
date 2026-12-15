import { useId, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RefreshCw } from 'lucide-react';
import { useSession } from '@/features/auth/session';
import { ApiError } from '@/shared/api/client';
import { EmptyState } from '@/shared/ui';
import { NativeNotice, NativePager, useNativeCommand } from '@/features/backend-common';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { themeLabel, type WebsiteTheme } from '@/features/backend-website/model';
import {
  themeDraftSchema,
  themeLayouts,
  themeRepository,
  type ThemeDraft,
} from './theme-repository';
import { Table } from './ui';
import './website-theme-admin.css';

const newTheme: ThemeDraft = {
  code: '',
  name: '',
  description: '',
  previewImageUrl: null,
  active: true,
  configuration: {
    layout: 'DEFAULT',
    font: 'BE_VIETNAM_PRO',
    primaryColor: '#174538',
    backgroundColor: '#FFF9EE',
    textColor: '#172D24',
    accentColor: '#B58A42',
    backgroundImageUrl: null,
  },
};
const colors = [
  ['primaryColor', 'Màu chủ đạo'],
  ['backgroundColor', 'Màu nền'],
  ['textColor', 'Màu chữ'],
  ['accentColor', 'Màu nhấn'],
] as const;

export function WebsiteThemeAdmin() {
  const { session } = useSession();
  const userId = session?.user.id ?? 'anonymous';
  const client = useQueryClient();
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [notice, setNotice] = useState('');
  const themes = useQuery({
    queryKey: ['api', userId, 'platform', 'themes', page],
    queryFn: ({ signal }) => themeRepository.list(page, signal),
    retry: false,
  });
  function saved(theme: WebsiteTheme) {
    setEditing(null);
    setNotice(`Đã lưu theme “${theme.name}”.`);
    void client.invalidateQueries({ queryKey: ['api', userId] });
  }
  return (
    <>
      <div className="api-platform-block-head">
        <div>
          <h2>Mẫu trang dòng họ</h2>
          <p className="api-platform-sub">
            Quản lý các mẫu giao diện để dòng họ lựa chọn khi tùy chỉnh website.
          </p>
        </div>
        <div className="inline-actions">
          <button
            className="button button-secondary"
            disabled={themes.isFetching}
            onClick={() => void themes.refetch()}
          >
            <RefreshCw size={16} aria-hidden="true" />
            Làm mới
          </button>
          <button
            className="button button-primary"
            onClick={() => {
              setNotice('');
              setEditing('new');
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Tạo theme
          </button>
        </div>
      </div>
      {notice && <NativeNotice success>{notice}</NativeNotice>}
      {themes.isPending ? (
        <WorkspaceSkeleton rows={4} label="Đang tải theme website…" />
      ) : themes.isError ? (
        <WorkspaceProblem
          error={themes.error}
          scope="theme website"
          retry={() => void themes.refetch()}
        />
      ) : (
        <>
          {!themes.data.content.length ? (
            <EmptyState
              title="Chưa có theme"
              description="Tạo mẫu giao diện đầu tiên cho website dòng họ."
            />
          ) : (
            <Table
              caption="Danh sách theme website"
              head={['Theme', 'Bố cục', 'Bảng màu', 'Trạng thái', 'Thao tác']}
            >
              {themes.data.content.map((theme) => (
                <tr key={theme.id}>
                  <td>
                    <strong>{theme.name}</strong>
                    <div className="api-platform-sub">{theme.code}</div>
                    <p className="api-theme-description">{theme.description}</p>
                  </td>
                  <td>{themeLabel(theme.configuration.layout)}</td>
                  <td>
                    <div className="api-theme-swatches">
                      {colors.map(([key, label]) => (
                        <span
                          key={key}
                          style={{
                            backgroundColor: /^#[0-9a-f]{6}$/i.test(theme.configuration[key])
                              ? theme.configuration[key]
                              : undefined,
                          }}
                          title={`${label}: ${theme.configuration[key]}`}
                        />
                      ))}
                    </div>
                  </td>
                  <td>{theme.active ? 'Đang bật' : 'Đã tắt'}</td>
                  <td>
                    <button
                      className="button button-secondary"
                      aria-label={`Chỉnh sửa ${theme.name}`}
                      onClick={() => {
                        setNotice('');
                        setEditing(theme.id);
                      }}
                    >
                      Chỉnh sửa
                    </button>
                  </td>
                </tr>
              ))}
            </Table>
          )}
          <NativePager
            page={page}
            last={themes.data.last}
            busy={themes.isFetching}
            onChange={setPage}
          />
        </>
      )}
      {editing !== null && (
        <ThemeDialog
          key={editing}
          id={editing}
          userId={userId}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
    </>
  );
}

function ThemeDialog({
  id,
  userId,
  onClose,
  onSaved,
}: {
  id: number | 'new';
  userId: string;
  onClose: () => void;
  onSaved: (theme: WebsiteTheme) => void;
}) {
  const [reloadCount, setReloadCount] = useState(0);
  const detail = useQuery({
    queryKey: ['api', userId, 'platform', 'theme', id],
    queryFn: ({ signal }) => themeRepository.detail(id as number, signal),
    enabled: id !== 'new',
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (id !== 'new' && (detail.isPending || detail.isError))
    return (
      <PanelDialog title="Chỉnh sửa theme" onClose={onClose}>
        {detail.isError ? (
          <WorkspaceProblem
            error={detail.error}
            scope="theme"
            retry={() => void detail.refetch()}
          />
        ) : (
          <WorkspaceSkeleton rows={3} />
        )}
      </PanelDialog>
    );
  return (
    <ThemeForm
      key={reloadCount}
      theme={id === 'new' ? undefined : detail.data}
      onClose={onClose}
      onSaved={onSaved}
      reload={() => {
        void detail.refetch().then((result) => {
          if (result.isSuccess) setReloadCount((count) => count + 1);
        });
      }}
    />
  );
}

function ThemeForm({
  theme,
  onClose,
  onSaved,
  reload,
}: {
  theme?: WebsiteTheme;
  onClose: () => void;
  onSaved: (theme: WebsiteTheme) => void;
  reload: () => void;
}) {
  const formId = useId();
  const [draft, setDraft] = useState<ThemeDraft>(() =>
    theme
      ? {
          code: theme.code,
          name: theme.name,
          description: theme.description,
          previewImageUrl: theme.previewImageUrl ?? null,
          active: theme.active,
          configuration: {
            ...theme.configuration,
            backgroundImageUrl: theme.configuration.backgroundImageUrl ?? null,
          } as ThemeDraft['configuration'],
        }
      : newTheme,
  );
  const [validation, setValidation] = useState('');
  const command = useNativeCommand();
  const conflict =
    command.error instanceof ApiError && command.error.errorCode === 'WEBSITE_VERSION_CONFLICT';
  const duplicate =
    command.error instanceof ApiError && command.error.errorCode === 'WEBSITE_THEME_CODE_CONFLICT';
  const forbidden = command.error instanceof ApiError && command.error.status === 403;
  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = themeDraftSchema.safeParse(draft);
    if (!parsed.success) {
      setValidation(parsed.error.issues[0]?.message ?? 'Kiểm tra các ô đã nhập.');
      return;
    }
    setValidation('');
    void command.run(
      () =>
        theme
          ? themeRepository.update(theme.id, theme.version, parsed.data)
          : themeRepository.create(parsed.data),
      onSaved,
    );
  }
  const config = draft.configuration;
  const setConfig = (key: keyof ThemeDraft['configuration'], value: string | null) =>
    setDraft({ ...draft, configuration: { ...config, [key]: value } });
  return (
    <PanelDialog
      wide
      title={theme ? 'Chỉnh sửa theme' : 'Tạo theme website'}
      subtitle="Cấu hình mẫu dùng chung cho website các dòng họ."
      busy={command.pending}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="button button-secondary"
            disabled={command.pending}
            onClick={onClose}
          >
            Hủy
          </button>
          <button
            type="submit"
            form={formId}
            className="button button-primary"
            disabled={command.pending || conflict || forbidden}
          >
            {command.pending ? 'Đang lưu…' : 'Lưu theme'}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="api-platform-stack">
        <fieldset disabled={command.pending} className="api-theme-fields">
          <div className="api-platform-form-grid">
            <label className="field">
              Mã theme
              <input
                className="input"
                required
                maxLength={64}
                value={draft.code}
                disabled={!!theme}
                placeholder="VD: TRUYEN_THONG_XANH"
                onChange={(event) => setDraft({ ...draft, code: event.target.value })}
              />
              <small>
                {theme
                  ? 'Mã không thể thay đổi sau khi tạo.'
                  : 'Chữ in hoa, số và dấu gạch dưới; bắt đầu bằng chữ.'}
              </small>
            </label>
            <label className="field">
              Tên theme
              <input
                className="input"
                required
                maxLength={120}
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </label>
          </div>
          <label className="field">
            Mô tả
            <textarea
              className="input"
              required
              maxLength={1000}
              rows={2}
              value={draft.description}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            />
          </label>
          <div className="api-platform-form-grid">
            <label className="field">
              Bố cục
              <select
                className="input"
                value={config.layout}
                onChange={(event) => setConfig('layout', event.target.value)}
              >
                {themeLayouts.map((layout) => (
                  <option key={layout} value={layout}>
                    {themeLabel(layout)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Phông chữ
              <select
                className="input"
                value={config.font}
                onChange={(event) => setConfig('font', event.target.value)}
              >
                <option value="BE_VIETNAM_PRO">Be Vietnam Pro</option>
                <option value="SERIF">Có chân (Serif)</option>
              </select>
            </label>
          </div>
          <div className="api-theme-colors">
            {colors.map(([key, label]) => (
              <label className="field" key={key}>
                {label}
                <span className="api-theme-color-input">
                  <input
                    type="color"
                    aria-label={`Chọn ${label.toLowerCase()}`}
                    value={/^#[0-9a-f]{6}$/i.test(config[key]) ? config[key] : '#000000'}
                    onChange={(event) => setConfig(key, event.target.value)}
                  />
                  <input
                    className="input"
                    aria-label={label}
                    required
                    pattern="#[0-9a-fA-F]{6}"
                    maxLength={7}
                    value={config[key]}
                    onChange={(event) => setConfig(key, event.target.value)}
                  />
                </span>
              </label>
            ))}
          </div>
          <label className="field">
            URL ảnh giới thiệu
            <input
              type="url"
              className="input"
              maxLength={2048}
              placeholder="https://…"
              value={draft.previewImageUrl ?? ''}
              onChange={(event) =>
                setDraft({ ...draft, previewImageUrl: event.target.value || null })
              }
            />
            <small>Không bắt buộc. Xóa địa chỉ để gỡ ảnh giới thiệu.</small>
          </label>
          <label className="field">
            URL ảnh nền
            <input
              type="url"
              className="input"
              maxLength={2048}
              placeholder="https://…"
              value={config.backgroundImageUrl ?? ''}
              onChange={(event) => setConfig('backgroundImageUrl', event.target.value || null)}
            />
            <small>Không bắt buộc. Dùng địa chỉ ảnh HTTPS.</small>
          </label>
          <label className="api-theme-active">
            <input
              type="checkbox"
              checked={draft.active}
              disabled={draft.code === 'DEFAULT'}
              onChange={(event) => setDraft({ ...draft, active: event.target.checked })}
            />
            Cho phép dòng họ chọn theme này
          </label>
          {draft.code === 'DEFAULT' && (
            <p className="api-platform-sub">Theme mặc định luôn phải bật.</p>
          )}
        </fieldset>
        <section aria-label="Minh họa màu và phông chữ">
          <p className="api-platform-sub">
            Minh họa màu và phông chữ; bố cục thực tế phụ thuộc mẫu website.
          </p>
          <div
            className="api-theme-preview"
            style={{
              backgroundColor: config.backgroundColor,
              color: config.textColor,
              borderColor: config.accentColor,
              fontFamily:
                config.font === 'SERIF' ? 'Georgia, serif' : '"Be Vietnam Pro", sans-serif',
            }}
          >
            <span style={{ color: config.primaryColor }}>DI SẢN DÒNG HỌ</span>
            <h3 style={{ color: config.primaryColor }}>{draft.name || 'Gìn giữ cội nguồn'}</h3>
            <p>Nối tiếp truyền thống, gắn kết các thế hệ.</p>
            <span
              className="api-theme-preview-accent"
              style={{ backgroundColor: config.accentColor }}
            />
          </div>
        </section>
        {validation && (
          <p role="alert" className="api-theme-validation">
            {validation}
          </p>
        )}
        {!!command.error && (
          <WorkspaceProblem
            error={command.error}
            title="Chưa lưu được theme"
            description={
              conflict
                ? 'Theme vừa được người khác sửa. Tải lại bản mới sẽ thay nội dung đang nhập; hãy sao chép phần cần giữ trước.'
                : duplicate
                  ? 'Mã theme đã tồn tại. Hãy nhập mã khác.'
                  : undefined
            }
          />
        )}
        {conflict && (
          <button type="button" className="button button-secondary" onClick={reload}>
            Bỏ bản nháp và tải bản mới
          </button>
        )}
      </form>
    </PanelDialog>
  );
}

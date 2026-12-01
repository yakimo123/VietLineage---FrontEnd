import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { ZodError } from 'zod';
import { NativeNotice, NativePager, useNativeCommand } from '@/features/backend-common';
import { themeLabel, type WebsiteTheme } from '@/features/backend-website/model';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { ApiError } from '@/shared/api/client';
import {
  usePlatformWebsiteTheme,
  usePlatformWebsiteThemes,
  useRefreshWebsiteThemes,
} from './queries';
import { platformRepository as repository } from './repository';
import { Table } from './ui';
import {
  themeChanges,
  themeColors,
  themeCreateInput,
  themeFonts,
  themeLayouts,
} from './website-theme-input';

const primaryColors = {
  primaryColor: '#164734',
  backgroundColor: '#FFF9EE',
  textColor: '#172D24',
  accentColor: '#B58A42',
};
const colorKeys = Object.keys(themeColors) as (keyof typeof themeColors)[];
const fontLabels = { BE_VIETNAM_PRO: 'Be Vietnam Pro', SERIF: 'Chữ có chân' };

function themeError(error: unknown) {
  if (error instanceof ZodError)
    return error.issues[0]?.message || 'Hãy kiểm tra thông tin giao diện.';
  if (error instanceof ApiError) {
    switch (error.errorCode) {
      case 'WEBSITE_THEME_CODE_CONFLICT':
        return 'Mã giao diện đã được dùng. Hãy nhập mã khác.';
      case 'WEBSITE_VERSION_CONFLICT':
        return 'Giao diện vừa được cập nhật. Hãy tải bản mới trước khi sửa tiếp.';
      case 'WEBSITE_STATE_CONFLICT':
        return 'Không thể đổi trạng thái của giao diện này. Giao diện mặc định phải luôn bật.';
      case 'WEBSITE_INVALID_REQUEST':
        return 'Thông tin giao diện chưa hợp lệ. Hãy kiểm tra các trường rồi thử lại.';
    }
    return error.message;
  }
  return error instanceof Error ? error.message : 'Chưa lưu được giao diện.';
}

export function WebsiteThemeAdmin() {
  const [page, setPage] = useState(0);
  const [selection, setSelection] = useState<'create' | number | null>(null);
  const [notice, setNotice] = useState('');
  const themes = usePlatformWebsiteThemes(page);
  const denied = themes.error instanceof ApiError && themes.error.status === 403;

  return (
    <section className="api-platform-block">
      <div className="api-platform-block-head">
        <h2>Giao diện website</h2>
        <button
          type="button"
          className="button button-primary"
          disabled={denied}
          onClick={() => {
            setNotice('');
            setSelection('create');
          }}
        >
          <Plus size={16} aria-hidden="true" /> Thêm giao diện
        </button>
      </div>
      {notice && <NativeNotice success>{notice}</NativeNotice>}
      {themes.isPending ? (
        <WorkspaceSkeleton label="Đang tải danh sách giao diện…" />
      ) : themes.isError ? (
        <WorkspaceProblem
          error={themes.error}
          scope="danh sách giao diện"
          description={denied ? 'Thao tác này dành cho quản trị viên hệ thống.' : undefined}
          retry={() => void themes.refetch()}
        />
      ) : (
        <>
          {themes.data.content.length ? (
            <Table
              caption="Danh sách giao diện website"
              head={['Tên giao diện', 'Mã', 'Bố cục', 'Trạng thái', 'Thao tác']}
            >
              {themes.data.content.map((theme) => (
                <tr key={theme.id}>
                  <td>{theme.name}</td>
                  <td>{theme.code}</td>
                  <td>{themeLabel(theme.configuration.layout)}</td>
                  <td>
                    <span className="api-platform-badge">
                      {theme.active ? 'Đang bật' : 'Đã tắt'}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="button button-secondary"
                      aria-label={`Sửa ${theme.name}`}
                      disabled={themes.isPlaceholderData}
                      onClick={() => {
                        setNotice('');
                        setSelection(theme.id);
                      }}
                    >
                      Chi tiết
                    </button>
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <p className="api-platform-empty">Chưa có giao diện ở trang này.</p>
          )}
          {(page > 0 || !themes.data.last) && (
            <NativePager
              page={page}
              last={themes.data.last}
              busy={themes.isFetching}
              onChange={setPage}
            />
          )}
        </>
      )}
      {selection !== null && (
        <ThemeDialog
          themeId={selection === 'create' ? null : selection}
          onClose={() => setSelection(null)}
          onSave={(theme) => {
            setNotice(
              `Đã ${selection === 'create' ? 'tạo' : 'cập nhật'} giao diện “${theme.name}”.`,
            );
            setSelection(null);
          }}
        />
      )}
    </section>
  );
}

function ThemeDialog({
  themeId,
  onClose,
  onSave,
}: {
  themeId: number | null;
  onClose: () => void;
  onSave: (theme: WebsiteTheme) => void;
}) {
  const detail = usePlatformWebsiteTheme(themeId);
  const command = useNativeCommand();
  const refresh = useRefreshWebsiteThemes();
  const [revision, setRevision] = useState(0);
  const [reloading, setReloading] = useState(false);
  const [reloadError, setReloadError] = useState('');
  const [unchanged, setUnchanged] = useState(false);
  const theme = detail.data;
  const busy = command.pending || reloading;
  const conflict =
    command.error instanceof ApiError && command.error.errorCode === 'WEBSITE_VERSION_CONFLICT';

  async function reload() {
    setReloading(true);
    setReloadError('');
    try {
      await detail.refetch({ throwOnError: true });
      command.clear();
      setRevision((value) => value + 1);
    } catch (error) {
      setReloadError(themeError(error));
    } finally {
      setReloading(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || conflict) return;
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? '').trim();
    const fields = {
      code: value('code'),
      name: value('name'),
      description: value('description'),
      previewImageUrl: value('previewImageUrl') || null,
      active: theme?.code === 'DEFAULT' || data.has('active'),
      configuration: {
        layout: value('layout'),
        font: value('font'),
        primaryColor: value('primaryColor'),
        backgroundColor: value('backgroundColor'),
        textColor: value('textColor'),
        accentColor: value('accentColor'),
        backgroundImageUrl: value('backgroundImageUrl') || null,
      },
    };
    setUnchanged(false);
    setReloadError('');
    void command.run(
      async () => {
        const parsed = themeCreateInput.parse(fields);
        const changes = theme ? themeChanges(theme, parsed) : null;
        if (theme && !changes) return null;
        const result =
          theme && changes
            ? await repository.updateWebsiteTheme(theme.id, changes)
            : await repository.createWebsiteTheme(parsed);
        void refresh();
        return result;
      },
      (result) => {
        if (result) onSave(result);
        else setUnchanged(true);
      },
    );
  }

  return (
    <PanelDialog
      title={themeId === null ? 'Thêm giao diện' : 'Chi tiết giao diện'}
      wide
      busy={busy}
      onClose={onClose}
    >
      {themeId !== null && !theme ? (
        detail.isError ? (
          <WorkspaceProblem
            error={detail.error}
            scope="giao diện này"
            description={
              detail.error instanceof ApiError && detail.error.status === 403
                ? 'Thao tác này dành cho quản trị viên hệ thống.'
                : undefined
            }
            retry={() => void detail.refetch()}
          />
        ) : (
          <WorkspaceSkeleton label="Đang tải chi tiết giao diện…" />
        )
      ) : (
        <form key={revision} className="api-platform-form" onSubmit={submit}>
          <fieldset className="api-platform-theme-fields" disabled={busy}>
            <div className="api-platform-form-grid">
              <label className="field">
                <span>Mã giao diện</span>
                <input
                  name="code"
                  defaultValue={theme?.code}
                  readOnly={Boolean(theme)}
                  required
                  maxLength={64}
                  pattern="[A-Z][A-Z0-9_]{0,63}"
                  title="Bắt đầu bằng chữ in hoa, dùng chữ in hoa, số hoặc dấu gạch dưới."
                />
              </label>
              <label className="field">
                <span>Tên giao diện</span>
                <input name="name" defaultValue={theme?.name} required maxLength={120} />
              </label>
            </div>
            <label className="field">
              <span>Mô tả</span>
              <textarea
                name="description"
                rows={2}
                defaultValue={theme?.description}
                required
                maxLength={1000}
              />
            </label>
            <label className="field">
              <span>Đường dẫn ảnh xem trước</span>
              <input
                name="previewImageUrl"
                type="url"
                defaultValue={theme?.previewImageUrl ?? ''}
                maxLength={2048}
                placeholder="https://"
              />
            </label>
            <label>
              <input
                name="active"
                type="checkbox"
                defaultChecked={theme?.active ?? true}
                disabled={theme?.code === 'DEFAULT'}
              />{' '}
              Cho phép dòng họ chọn
            </label>
            {theme?.code === 'DEFAULT' && (
              <p className="api-platform-sub">Giao diện mặc định luôn bật.</p>
            )}
            <fieldset className="api-platform-fieldset">
              <legend>Kiểu hiển thị</legend>
              <div className="api-platform-form-grid">
                <label className="field">
                  <span>Bố cục</span>
                  <select name="layout" defaultValue={theme?.configuration.layout ?? 'DEFAULT'}>
                    {themeLayouts.map((item) => (
                      <option key={item} value={item}>
                        {themeLabel(item)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Phông chữ</span>
                  <select name="font" defaultValue={theme?.configuration.font ?? 'BE_VIETNAM_PRO'}>
                    {themeFonts.map((item) => (
                      <option key={item} value={item}>
                        {fontLabels[item]}
                      </option>
                    ))}
                  </select>
                </label>
                {colorKeys.map((key) => (
                  <label key={key} className="field">
                    <span>{themeColors[key]}</span>
                    <input
                      name={key}
                      defaultValue={theme?.configuration[key] ?? primaryColors[key]}
                      required
                      maxLength={7}
                      pattern="#[0-9A-Fa-f]{6}"
                      title="Nhập theo dạng #RRGGBB, ví dụ #164734."
                    />
                  </label>
                ))}
              </div>
              <label className="field">
                <span>Đường dẫn ảnh nền</span>
                <input
                  name="backgroundImageUrl"
                  type="url"
                  defaultValue={theme?.configuration.backgroundImageUrl ?? ''}
                  maxLength={2048}
                  placeholder="https://"
                />
              </label>
            </fieldset>
          </fieldset>
          {command.error != null && (
            <p className="field-error" role="alert">
              {themeError(command.error)}
            </p>
          )}
          {reloadError && (
            <p className="field-error" role="alert">
              {reloadError}
            </p>
          )}
          {unchanged && <p role="status">Chưa có thay đổi để lưu.</p>}
          {conflict && (
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={() => void reload()}
            >
              Tải bản mới và bỏ bản đang nhập
            </button>
          )}
          <div className="inline-actions">
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={onClose}
            >
              Hủy
            </button>
            <button type="submit" className="button button-primary" disabled={busy || conflict}>
              {command.pending ? 'Đang lưu…' : theme ? 'Lưu thay đổi' : 'Tạo giao diện'}
            </button>
          </div>
        </form>
      )}
    </PanelDialog>
  );
}

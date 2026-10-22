import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Copy,
  Eye,
  Globe2,
  KeyRound,
  LayoutTemplate,
  Link as LinkIcon,
  LockKeyhole,
  Monitor,
  Newspaper,
  Palette,
  Save,
  ShieldCheck,
  Smartphone,
  Tablet,
  Undo2,
  Users,
} from 'lucide-react';
import { Badge } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { AdminDialog } from '@/features/administration/components';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import {
  DevelopingNote,
  WorkspaceProblem,
  WorkspaceSkeleton,
  problemKind,
} from '@/features/backend-workspace/WorkspaceStates';
import { ApiAdminHeader, OwnerOnly } from '@/features/backend-admin/AdminFrame';
import { backendWebsiteRepository as repository } from '../repository';
import type { BackendWebsite } from '../model';
import { useManagedPosts, useManagedWebsite } from '../queries';
import { SitePreview, type PreviewMode } from './SitePreview';
import { WebsitePosts } from './WebsitePosts';
import { slugProblem, slugify } from './website-text';
import './api-website.css';

export function ApiWebsiteEditorPage() {
  return (
    <OwnerOnly>
      <Editor />
    </OwnerOnly>
  );
}

function Editor() {
  const { clanId } = useActiveClan();
  const site = useManagedWebsite(clanId);
  return (
    <div className="administration-page public-editor-page api-website-editor">
      <ApiAdminHeader
        title="Tùy chỉnh trang dòng họ"
        description="Lời giới thiệu và bài viết để cả dòng họ cùng đọc, cùng nhớ."
        actions={
          site.data?.isPublished ? (
            <Link className="button button-secondary" to="/website">
              <Eye size={17} aria-hidden="true" />
              Xem trang như thành viên
            </Link>
          ) : undefined
        }
      />
      {site.isPending ? (
        <WorkspaceSkeleton rows={4} variant="cards" label="Đang tải trang dòng họ…" />
      ) : site.isError ? (
        <WorkspaceProblem
          error={site.error}
          scope="trang dòng họ"
          retry={() => void site.refetch()}
        />
      ) : site.data ? (
        <WebsiteEditor key={site.data.id} site={site.data} />
      ) : (
        <CreateWebsite />
      )}
    </div>
  );
}

function CopyLink({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  return (
    <button
      type="button"
      className="button button-secondary"
      onClick={() =>
        void navigator.clipboard
          ?.writeText(text)
          .then(() => setState('done'))
          .catch(() => setState('failed'))
      }
    >
      {state === 'done' ? (
        <Check size={15} aria-hidden="true" />
      ) : (
        <Copy size={15} aria-hidden="true" />
      )}
      {state === 'done' ? 'Đã sao chép' : state === 'failed' ? 'Hãy chọn và sao chép' : 'Sao chép'}
    </button>
  );
}

function EditorSection({
  number,
  title,
  icon,
  children,
}: {
  number: number;
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="card public-editor-section">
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

function TextFields({
  title,
  description,
  setTitle,
  setDescription,
  disabled,
  tried,
}: {
  title: string;
  description: string;
  setTitle: (value: string) => void;
  setDescription: (value: string) => void;
  disabled?: boolean;
  tried: boolean;
}) {
  const titleProblem = !title.trim()
    ? 'Hãy đặt tên cho trang.'
    : title.trim().length > 255
      ? 'Tên trang tối đa 255 ký tự.'
      : '';
  const descriptionProblem = !description.trim()
    ? 'Hãy viết vài dòng giới thiệu dòng họ.'
    : description.trim().length > 5000
      ? 'Lời giới thiệu tối đa 5.000 ký tự.'
      : '';
  return (
    <>
      <label className="field">
        <span className="api-field-head">
          Tên trang
          <span className={`api-char-count ${title.trim().length > 255 ? 'is-over' : ''}`}>
            {title.trim().length}/255
          </span>
        </span>
        <input
          className="input"
          value={title}
          maxLength={300}
          disabled={disabled}
          aria-invalid={tried && Boolean(titleProblem)}
          onChange={(event) => setTitle(event.target.value)}
        />
        {tried && titleProblem && <span className="field-error">{titleProblem}</span>}
      </label>
      <label className="field">
        <span className="api-field-head">
          Lời giới thiệu
          <span className={`api-char-count ${description.trim().length > 5000 ? 'is-over' : ''}`}>
            {description.trim().length.toLocaleString('vi-VN')}/5.000
          </span>
        </span>
        <textarea
          className="textarea"
          value={description}
          disabled={disabled}
          placeholder="Nguồn gốc dòng họ, quê hương, truyền thống và lời nhắn gửi con cháu…"
          aria-invalid={tried && Boolean(descriptionProblem)}
          onChange={(event) => setDescription(event.target.value)}
        />
        {tried && descriptionProblem && <span className="field-error">{descriptionProblem}</span>}
      </label>
    </>
  );
}

const textsValid = (title: string, description: string) =>
  Boolean(
    title.trim() &&
    title.trim().length <= 255 &&
    description.trim() &&
    description.trim().length <= 5000,
  );

function CreateWebsite() {
  const { clan, clanId, userId } = useActiveClan();
  const client = useQueryClient();
  const [title, setTitle] = useState(clan.name);
  const [description, setDescription] = useState(
    clan.description?.trim() ||
      `Nơi lưu giữ nguồn cội, hoạt động và những câu chuyện của ${clan.name}.`,
  );
  const [slug, setSlug] = useState(
    () => slugify(clan.name, 48) || slugify(clan.code ?? '', 48) || 'trang-dong-ho',
  );
  const [tried, setTried] = useState(false);
  const slugIssue = slugProblem(slug);
  const create = useMutation({
    mutationFn: () =>
      repository.create(clanId, { slug, title: title.trim(), description: description.trim() }),
    onSuccess: (site) => client.setQueryData(['api', userId, 'website', clanId], site),
  });
  const conflict =
    create.error instanceof ApiError && create.error.errorCode === 'WEBSITE_SLUG_CONFLICT';
  return (
    <div className="public-editor-layout">
      <form
        className="public-editor-fields"
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (textsValid(title, description) && !slugIssue) create.mutate();
        }}
      >
        <section className="card public-editor-section">
          <h2>
            <LayoutTemplate size={23} aria-hidden="true" />
            <span>Tạo trang dòng họ</span>
          </h2>
          <p className="muted">
            Trang dòng họ là nơi đăng lời giới thiệu và các bài viết cho thành viên. Trang mới tạo
            chỉ quản trị viên thấy cho tới khi bạn xuất bản.
          </p>
          <TextFields
            title={title}
            description={description}
            setTitle={setTitle}
            setDescription={setDescription}
            disabled={create.isPending}
            tried={tried}
          />
          <label className="field">
            Địa chỉ trang
            <div className="public-editor-slug">
              <span>/families/</span>
              <input
                className="input"
                value={slug}
                maxLength={63}
                disabled={create.isPending}
                aria-invalid={(tried && Boolean(slugIssue)) || conflict}
                onChange={(event) => setSlug(event.target.value.toLowerCase())}
              />
            </div>
            {tried && slugIssue ? (
              <span className="field-error">{slugIssue}</span>
            ) : (
              <span className="muted small">
                Không đổi được sau khi tạo. Chỉ dùng chữ thường không dấu, số và dấu gạch ngang.
              </span>
            )}
          </label>
          {create.isError && (
            <WorkspaceProblem error={create.error} scope="trang dòng họ" compact />
          )}
          <div className="inline-actions">
            <button type="submit" className="button button-primary" disabled={create.isPending}>
              <LayoutTemplate size={16} aria-hidden="true" />
              {create.isPending ? 'Đang tạo…' : 'Tạo trang dòng họ'}
            </button>
          </div>
        </section>
      </form>
      <aside className="public-editor-preview-column">
        <div className="public-editor-preview-sticky">
          <div className="public-editor-preview-header">
            <h2>Xem trước</h2>
          </div>
          <div className="public-editor-preview-scroll">
            <SitePreview
              clanName={clan.name}
              title={title}
              description={description}
              posts={[]}
              mode="desktop"
            />
          </div>
        </div>
      </aside>
    </div>
  );
}

function WebsiteEditor({ site }: { site: BackendWebsite }) {
  const { clan, clanId, userId } = useActiveClan();
  const client = useQueryClient();
  const [title, setTitle] = useState(site.title);
  const [description, setDescription] = useState(site.description);
  const [tried, setTried] = useState(false);
  const [mode, setMode] = useState<PreviewMode>('desktop');
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const [dialog, setDialog] = useState<'publish' | 'republish' | 'unpublish' | null>(null);
  const published = useManagedPosts(clanId, 'PUBLISHED');
  const publishedPosts = published.data?.pages.flatMap((page) => page.content) ?? [];
  const dirty = title.trim() !== site.title || description.trim() !== site.description;
  const valid = textsValid(title, description);
  const remember = (next: BackendWebsite) =>
    client.setQueryData(['api', userId, 'website', clanId], next);
  const refreshSite = () => {
    void client.invalidateQueries({ queryKey: ['api', userId, 'website', clanId] });
    void client.invalidateQueries({ queryKey: ['api', userId, 'site', clanId] });
    // The editor's own lists (every status) and what members read.
    void client.invalidateQueries({ queryKey: ['api', userId, 'website-posts', clanId] });
    void client.invalidateQueries({ queryKey: ['api', userId, 'site-post-list', clanId] });
    void client.invalidateQueries({ queryKey: ['api', userId, 'site-post', clanId] });
  };
  const save = useMutation({
    mutationFn: async () => {
      const input = {
        title: title.trim(),
        description: description.trim(),
        visibility: site.visibility,
      };
      if (!site.isPublished) return repository.update(clanId, site.version, input);
      // A published page is read-only on the server: take it down, save, and put it back at once.
      const hidden = await repository.unpublish(clanId, site.version);
      let updated: BackendWebsite;
      try {
        updated = await repository.update(clanId, hidden.version, input);
      } catch (error) {
        await repository.publish(clanId, hidden.version, true).catch(() => undefined);
        throw error;
      }
      return repository.publish(clanId, updated.version, true);
    },
    onSuccess: (next) => {
      remember(next);
      markClean();
      setDialog(null);
      setFeedback({
        text: site.isPublished ? 'Đã lưu và xuất bản lại trang dòng họ.' : 'Đã lưu thay đổi.',
      });
      refreshSite();
    },
    onError: () => refreshSite(),
  });
  const saveProblemRef = useRef<HTMLDivElement>(null);
  const saveFailed = save.isError && dialog === null;
  useEffect(() => {
    // The save bar sits at the bottom; bring the explanation next to the fields into view.
    if (saveFailed) saveProblemRef.current?.scrollIntoView({ block: 'nearest' });
  }, [saveFailed, save.error]);
  const publish = useMutation({
    mutationFn: () => repository.publish(clanId, site.version, true),
    onSuccess: (next) => {
      remember(next);
      setDialog(null);
      setFeedback({
        text: 'Đã xuất bản trang dòng họ. Thành viên đang hoạt động có thể xem ngay.',
      });
      refreshSite();
    },
  });
  const unpublish = useMutation({
    mutationFn: () => repository.unpublish(clanId, site.version),
    onSuccess: (next) => {
      remember(next);
      setDialog(null);
      setFeedback({
        text: 'Đã gỡ xuất bản. Trang và bài viết tạm ẩn với thành viên; nội dung vẫn được giữ.',
      });
      refreshSite();
    },
  });
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty,
    pending: save.isPending,
    description: 'Tên hoặc lời giới thiệu trang dòng họ chưa được lưu.',
  });
  const busy = save.isPending || publish.isPending || unpublish.isPending;
  const requestSave = () => {
    setTried(true);
    if (!valid || !dirty) return;
    if (site.isPublished) setDialog('republish');
    else save.mutate();
  };
  const memberLink = `${window.location.origin}/website`;
  const publicLink = `${window.location.origin}/families/${site.slug}`;
  return (
    <>
      {feedback && (
        <p
          className={`admin-feedback ${feedback.error ? 'admin-feedback-error' : ''}`}
          role="status"
        >
          {feedback.text}
        </p>
      )}
      <section className="card api-website-status">
        <span className="api-website-status-icon" aria-hidden="true">
          <LayoutTemplate size={26} />
        </span>
        <div>
          <h2>
            {site.title}
            <Badge tone={site.isPublished ? 'green' : 'gold'}>
              {site.isPublished ? 'Đang hiển thị cho thành viên' : 'Chưa xuất bản'}
            </Badge>
          </h2>
          <p>
            {site.isPublished
              ? 'Thành viên đang hoạt động của dòng họ đăng nhập là đọc được trang và các bài đã đăng.'
              : 'Chỉ quản trị viên thấy trang này. Xuất bản khi lời giới thiệu và bài viết đã sẵn sàng.'}
          </p>
        </div>
        <dl>
          <div>
            <dt>Bài đã đăng</dt>
            <dd>{published.data ? (published.data.pages[0]?.totalElements ?? 0) : '—'}</dd>
          </div>
          <div>
            <dt>Ai được xem</dt>
            <dd>Nội bộ dòng họ</dd>
          </div>
        </dl>
      </section>
      <div className="public-editor-layout">
        <div className="public-editor-fields">
          <EditorSection
            number={1}
            title="Lời giới thiệu"
            icon={<ShieldCheck size={23} aria-hidden="true" />}
          >
            <TextFields
              title={title}
              description={description}
              setTitle={(value) => {
                setTitle(value);
                setFeedback(null);
              }}
              setDescription={(value) => {
                setDescription(value);
                setFeedback(null);
              }}
              disabled={busy}
              tried={tried}
            />
            {saveFailed && (
              <div ref={saveProblemRef} className="api-save-problem">
                <WorkspaceProblem
                  error={save.error}
                  scope="trang dòng họ"
                  compact
                  title={
                    problemKind(save.error) === 'conflict' ? undefined : 'Chưa lưu được thay đổi'
                  }
                  description={
                    problemKind(save.error) === 'conflict'
                      ? 'Trang vừa được cập nhật ở nơi khác và đã được tải lại. Nội dung bạn nhập vẫn giữ nguyên; hãy đối chiếu rồi bấm “Lưu thay đổi” lần nữa.'
                      : undefined
                  }
                />
              </div>
            )}
            {site.isPublished && (
              <p className="api-published-lock">
                <Globe2 size={16} aria-hidden="true" />
                Trang đang hiển thị. Khi lưu thay đổi, trang được gỡ trong giây lát rồi xuất bản lại
                với nội dung mới.
              </p>
            )}
          </EditorSection>
          <EditorSection
            number={2}
            title="Bài viết"
            icon={<Newspaper size={23} aria-hidden="true" />}
          >
            <WebsitePosts
              site={site}
              onChanged={(text) => {
                setFeedback({ text });
                refreshSite();
              }}
            />
          </EditorSection>
          <EditorSection
            number={3}
            title="Ai được xem trang"
            icon={<Users size={23} aria-hidden="true" />}
          >
            <fieldset className="api-audience-grid">
              <legend className="sr-only">Phạm vi hiển thị</legend>
              <label className="api-audience-card is-selected">
                <input type="radio" name="website-audience" checked readOnly />
                <Users size={20} aria-hidden="true" />
                <strong>Nội bộ dòng họ</strong>
                <small>Thành viên đang hoạt động đăng nhập để xem.</small>
              </label>
              <label className="api-audience-card is-disabled">
                <input type="radio" name="website-audience" disabled />
                <Globe2 size={20} aria-hidden="true" />
                <strong>Công khai</strong>
                <small>Ai có địa chỉ trang cũng xem được.</small>
                <Badge tone="gold">Đang hoàn thiện</Badge>
              </label>
              <label className="api-audience-card is-disabled">
                <input type="radio" name="website-audience" disabled />
                <KeyRound size={20} aria-hidden="true" />
                <strong>Bằng mã truy cập</strong>
                <small>Khách cần mã do dòng họ cấp.</small>
                <Badge tone="gold">Đang hoàn thiện</Badge>
              </label>
            </fieldset>
            <p className="muted small">
              Chia sẻ trang ra ngoài dòng họ đang được hoàn thiện cùng chính sách bảo vệ thông tin
              người đang sống.
            </p>
          </EditorSection>
          <EditorSection
            number={4}
            title="Địa chỉ trang"
            icon={<LinkIcon size={23} aria-hidden="true" />}
          >
            <div className="api-link-rows">
              <div className="api-link-row">
                <div>
                  <strong>
                    <LockKeyhole size={15} aria-hidden="true" />
                    Liên kết cho thành viên
                  </strong>
                  <code>{memberLink}</code>
                  <small>
                    {site.isPublished
                      ? 'Gửi cho người thân trong dòng họ; họ đăng nhập để đọc.'
                      : 'Liên kết hoạt động sau khi trang được xuất bản.'}
                  </small>
                </div>
                <CopyLink text={memberLink} />
              </div>
              <div className="api-link-row">
                <div>
                  <strong>
                    <Globe2 size={15} aria-hidden="true" />
                    Địa chỉ công khai
                    <Badge tone="gold">Đang hoàn thiện</Badge>
                  </strong>
                  <code>{publicLink}</code>
                  <small>Dùng được khi chia sẻ ra ngoài dòng họ được mở.</small>
                </div>
              </div>
            </div>
          </EditorSection>
          <EditorSection
            number={5}
            title="Giao diện trang"
            icon={<Palette size={23} aria-hidden="true" />}
          >
            <p className="muted">
              Trang đang dùng giao diện truyền thống mặc định của VietLineage: nền giấy dó, xanh rêu
              và vàng đồng.
            </p>
            <DevelopingNote>
              Đang hoàn thiện: gia huy, ảnh bìa và màu sắc riêng cho từng dòng họ.
            </DevelopingNote>
          </EditorSection>
        </div>
        <aside className="public-editor-preview-column">
          <div className="public-editor-preview-sticky">
            <div className="public-editor-preview-header">
              <h2>Xem trước trực tiếp</h2>
              <div role="group" aria-label="Kích thước xem trước">
                {(
                  [
                    { key: 'desktop', label: 'Máy tính', icon: Monitor },
                    { key: 'tablet', label: 'Máy tính bảng', icon: Tablet },
                    { key: 'mobile', label: 'Điện thoại', icon: Smartphone },
                  ] as const
                ).map(({ key, label, icon: Icon }) => (
                  <button
                    type="button"
                    className="icon-button"
                    key={key}
                    aria-label={label}
                    aria-pressed={mode === key}
                    onClick={() => setMode(key)}
                  >
                    <Icon size={18} aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
            <div className="public-editor-preview-scroll">
              <SitePreview
                clanName={clan.name}
                title={title}
                description={description}
                posts={publishedPosts}
                mode={mode}
              />
            </div>
            <p className="muted small">
              Khung xem trước cập nhật ngay khi bạn gõ; thành viên chỉ thấy nội dung đã lưu.
            </p>
          </div>
        </aside>
      </div>
      <div className="public-editor-savebar">
        <span role="status" aria-live="polite">
          <i className={dirty ? 'pending' : ''} />
          {busy
            ? 'Đang lưu…'
            : dirty
              ? save.isError
                ? 'Chưa lưu được · nội dung bạn nhập vẫn còn'
                : 'Có thay đổi chưa lưu'
              : site.isPublished
                ? 'Đã lưu · đang hiển thị'
                : 'Đã lưu · chưa xuất bản'}
        </span>
        <div className="inline-actions">
          <button
            type="button"
            className="button button-ghost"
            disabled={!dirty || busy}
            onClick={() =>
              confirmDiscard(() => {
                setTitle(site.title);
                setDescription(site.description);
                setTried(false);
              })
            }
          >
            <Undo2 size={15} aria-hidden="true" />
            Hủy thay đổi
          </button>
          <button
            type="button"
            className="button button-secondary"
            disabled={!dirty || busy}
            onClick={requestSave}
          >
            <Save size={16} aria-hidden="true" />
            Lưu thay đổi
          </button>
          {site.isPublished ? (
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={() => setDialog('unpublish')}
            >
              Gỡ xuất bản
            </button>
          ) : (
            <button
              type="button"
              className="button button-primary"
              disabled={busy || dirty}
              title={dirty ? 'Lưu thay đổi trước khi xuất bản' : undefined}
              onClick={() => setDialog('publish')}
            >
              <Globe2 size={16} aria-hidden="true" />
              Xuất bản cho thành viên
            </button>
          )}
        </div>
      </div>
      {(dialog === 'publish' || dialog === 'republish') && (
        <PublishSiteDialog
          republish={dialog === 'republish'}
          site={site}
          pending={dialog === 'publish' ? publish.isPending : save.isPending}
          error={dialog === 'publish' ? publish.error : save.error}
          onConfirm={() => (dialog === 'publish' ? publish.mutate() : save.mutate())}
          onClose={() => {
            setDialog(null);
            publish.reset();
            save.reset();
          }}
        />
      )}
      <ConfirmDialog
        open={dialog === 'unpublish'}
        title="Gỡ xuất bản trang dòng họ?"
        confirmLabel="Gỡ xuất bản"
        danger
        pending={unpublish.isPending}
        error={unpublish.isError ? unpublish.error : undefined}
        onConfirm={() => unpublish.mutate()}
        onClose={() => {
          setDialog(null);
          unpublish.reset();
        }}
      >
        <p>
          Thành viên sẽ tạm không xem được trang và các bài viết. Nội dung vẫn được giữ nguyên; bạn
          có thể xuất bản lại bất cứ lúc nào.
        </p>
      </ConfirmDialog>
    </>
  );
}

function PublishSiteDialog({
  republish,
  site,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  republish: boolean;
  site: BackendWebsite;
  pending: boolean;
  error: unknown;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const [acknowledged, setAcknowledged] = useState(false);
  return (
    <AdminDialog
      title={republish ? 'Lưu và xuất bản lại?' : 'Xuất bản trang dòng họ?'}
      onClose={onClose}
      busy={pending}
    >
      <div className="api-decision-summary">
        <strong>{site.title}</strong>
        <span>
          {republish
            ? 'Trang sẽ được gỡ trong giây lát rồi xuất bản lại với tên và lời giới thiệu mới.'
            : 'Trang cùng các bài đã đăng sẽ hiển thị cho thành viên đang hoạt động của dòng họ.'}
        </span>
      </div>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={acknowledged}
          disabled={pending}
          onChange={(event) => setAcknowledged(event.target.checked)}
        />
        <span>
          Tôi hiểu trang hiển thị với mọi thành viên đang hoạt động của dòng họ và đã kiểm tra không
          có thông tin riêng tư của người đang sống.
        </span>
      </label>
      {Boolean(error) && <WorkspaceProblem error={error} scope="trang dòng họ" compact />}
      <div className="admin-footer-actions">
        <button
          type="button"
          className="button button-secondary"
          disabled={pending}
          onClick={onClose}
        >
          Để sau
        </button>
        <button
          type="button"
          className="button button-primary"
          disabled={!acknowledged || pending}
          onClick={onConfirm}
        >
          <Globe2 size={16} aria-hidden="true" />
          {pending ? 'Đang xuất bản…' : republish ? 'Lưu và xuất bản lại' : 'Xuất bản'}
        </button>
      </div>
    </AdminDialog>
  );
}

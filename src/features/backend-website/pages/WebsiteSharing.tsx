import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Copy,
  Globe2,
  KeyRound,
  LockKeyhole,
  RefreshCw,
  Ticket,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { Badge } from '@/shared/ui';
import { isUnavailableFeature } from '@/shared/api/client';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { AdminDialog } from '@/features/administration/components';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import {
  WorkspaceProblem,
  WorkspaceSkeleton,
  problemKind,
} from '@/features/backend-workspace/WorkspaceStates';
import { backendWebsiteRepository as repository } from '../repository';
import { codesEndedAt, rememberCodesEnded } from '../code-reset';
import { postsWithStatus, republishPosts } from '../republish-posts';
import { revokeCode } from '../revoke-code';
import {
  GRANT_MINUTES,
  MAX_CODE_USES,
  audienceReaders,
  codeState,
  type Audience,
  type BackendWebsite,
} from '../model';
import { useAccessCodes, useSharingOpen } from '../queries';

/** Copies a text, then says so (or asks to copy by hand when the browser refuses). */
export function CopyButton({ text, label = 'Sao chép' }: { text: string; label?: string }) {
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
      {state === 'done' ? 'Đã sao chép' : state === 'failed' ? 'Hãy chọn và sao chép' : label}
    </button>
  );
}

/** The owner's confirmation before the page reaches the chosen readers. */
export function publishAcknowledgement(audience: Audience) {
  return audience === 'PRIVATE'
    ? 'Tôi hiểu trang hiển thị với mọi thành viên đang hoạt động của dòng họ và đã kiểm tra không có thông tin riêng tư của người đang sống.'
    : audience === 'PROTECTED'
      ? 'Tôi hiểu trang hiển thị với thành viên dòng họ và cả người ngoài có mã truy cập, và đã kiểm tra không có thông tin riêng tư của người đang sống.'
      : 'Tôi hiểu bất kỳ ai có địa chỉ trang đều đọc được trang và các bài đã đăng, và đã kiểm tra không có thông tin riêng tư của người đang sống.';
}

const choices: { value: Audience; icon: LucideIcon; title: string; text: string }[] = [
  {
    value: 'PRIVATE',
    icon: Users,
    title: 'Nội bộ dòng họ',
    text: 'Thành viên đang hoạt động đăng nhập để xem.',
  },
  {
    value: 'PUBLIC',
    icon: Globe2,
    title: 'Công khai',
    text: 'Ai có địa chỉ trang cũng xem được.',
  },
  {
    value: 'PROTECTED',
    icon: KeyRound,
    title: 'Bằng mã truy cập',
    text: 'Khách nhập mã do dòng họ cấp; thành viên vẫn xem như cũ.',
  },
];
const choiceTitle = (audience: Audience) =>
  choices.find((choice) => choice.value === audience)!.title;

/**
 * Section 3 of the editor: who reads the page. Outside readers are offered only when the system
 * has sharing switched on; changing the readers is confirmed first because the server then hides
 * the posts already published and ends the access codes given out earlier.
 */
export function AudienceSection({
  site,
  publishedCount,
  busy,
  onChanged,
}: {
  site: BackendWebsite;
  publishedCount?: number;
  busy: boolean;
  onChanged: (next: BackendWebsite, text: string) => void;
}) {
  const sharing = useSharingOpen(site.slug);
  const [target, setTarget] = useState<Audience | null>(null);
  const open = sharing.data === true;
  return (
    <>
      <fieldset className="api-audience-grid" disabled={busy}>
        <legend className="sr-only">Phạm vi hiển thị</legend>
        {choices.map(({ value, icon: Icon, title, text }) => {
          const outside = value !== 'PRIVATE';
          const selected = site.visibility === value;
          const disabled = outside && !open && !selected;
          return (
            <label
              key={value}
              className={`api-audience-card ${selected ? 'is-selected' : ''} ${disabled ? 'is-disabled' : ''}`}
            >
              <input
                type="radio"
                name="website-audience"
                checked={selected}
                disabled={disabled}
                onChange={() => setTarget(value)}
              />
              <Icon size={20} aria-hidden="true" />
              <strong>{title}</strong>
              <small>{text}</small>
              {outside && sharing.data === false && <Badge tone="gold">Chưa bật</Badge>}
            </label>
          );
        })}
      </fieldset>
      {sharing.isPending ? (
        <p className="muted small">Đang kiểm tra việc chia sẻ ra ngoài dòng họ…</p>
      ) : sharing.isError ? (
        <p className="muted small api-sharing-note">
          Chưa kiểm tra được việc chia sẻ ra ngoài dòng họ.
          <button type="button" className="text-link" onClick={() => void sharing.refetch()}>
            <RefreshCw size={14} aria-hidden="true" />
            Thử lại
          </button>
        </p>
      ) : open ? (
        <p className="muted small">
          Đổi người xem sẽ chuyển các bài đã đăng sang ẩn và làm mã truy cập đã cấp hết hiệu lực;
          bạn đăng lại những bài muốn chia sẻ.
        </p>
      ) : (
        <p className="muted small">
          Chia sẻ trang ra ngoài dòng họ chưa được bật trên hệ thống này. Trang vẫn chỉ dành cho
          thành viên.
        </p>
      )}
      {target && target !== site.visibility && (
        <ChangeAudienceDialog
          site={site}
          target={target}
          publishedCount={publishedCount}
          onClose={() => setTarget(null)}
          onDone={(next, text) => {
            setTarget(null);
            onChanged(next, text);
          }}
        />
      )}
    </>
  );
}

function ChangeAudienceDialog({
  site,
  target,
  publishedCount = 0,
  onClose,
  onDone,
}: {
  site: BackendWebsite;
  target: Audience;
  publishedCount?: number;
  onClose: () => void;
  onDone: (next: BackendWebsite, text: string) => void;
}) {
  const { clanId, userId } = useActiveClan();
  const client = useQueryClient();
  const [acknowledged, setAcknowledged] = useState(false);
  // The server hides every published post when the readers change; by default they go back on
  // show for the new readers, which this dialog names.
  const [shareAgain, setShareAgain] = useState(true);
  // Codes exist only on a page shared by code; once the page changes they all end.
  const endsCodes = () =>
    site.visibility === 'PROTECTED' ? rememberCodesEnded(userId, clanId) : Promise.resolve();
  const changeReaders = async () => {
    const input = { title: site.title, description: site.description, visibility: target };
    if (!site.isPublished) {
      const updated = await repository.update(clanId, site.version, input);
      await endsCodes();
      return updated;
    }
    // A published page cannot be edited: take it down, change the readers, put it back.
    const hidden = await repository.unpublish(clanId, site.version);
    await endsCodes();
    let updated: BackendWebsite;
    try {
      updated = await repository.update(clanId, hidden.version, input);
    } catch (error) {
      await repository.publish(clanId, hidden.version, true).catch(() => undefined);
      throw error;
    }
    return repository.publish(clanId, updated.version, true);
  };
  const change = useMutation({
    mutationFn: async () => {
      const republish = shareAgain && publishedCount > 0;
      // Which posts are on show now, read before the change hides them.
      const showing = republish
        ? (await postsWithStatus(clanId, 'PUBLISHED')).map((post) => post.id)
        : [];
      const next = await changeReaders();
      const again = republish ? await republishPosts(clanId, showing) : undefined;
      return { next, again };
    },
    onSuccess: ({ next, again }) =>
      onDone(
        next,
        [
          target === 'PRIVATE'
            ? 'Đã đổi người xem: chỉ thành viên dòng họ.'
            : target === 'PROTECTED'
              ? next.isPublished
                ? 'Đã đổi người xem: thành viên và người có mã truy cập. Tạo mã ở mục “Địa chỉ trang” để mời khách.'
                : 'Đã đổi người xem: thành viên và người có mã truy cập.'
              : 'Đã đổi người xem: công khai.',
          !publishedCount
            ? ''
            : !again
              ? 'Các bài đã đăng đã chuyển sang ẩn; hãy đăng lại bài muốn chia sẻ.'
              : again.left
                ? `Đã đăng lại ${again.shared}/${again.shared + again.left} bài; bài còn lại vẫn ẩn, hãy đăng lại ở mục “Bài viết”.`
                : again.shared
                  ? `Đã đăng lại ${again.shared} bài cho người xem mới.`
                  : '',
        ]
          .filter(Boolean)
          .join(' '),
      ),
    // Whatever happened on the way, show the page and its posts as the server now holds them.
    onError: () => {
      void client.invalidateQueries({ queryKey: ['api', userId, 'website', clanId] });
      void client.invalidateQueries({ queryKey: ['api', userId, 'website-codes', clanId] });
      void client.invalidateQueries({ queryKey: ['api', userId, 'website-posts', clanId] });
    },
  });
  const publicRefused = target === 'PUBLIC' && isUnavailableFeature(change.error);
  return (
    <AdminDialog title="Đổi người xem trang?" onClose={onClose} busy={change.isPending}>
      <div className="api-decision-summary">
        <strong>
          {choiceTitle(site.visibility)} → {choiceTitle(target)}
        </strong>
        <span>Sau khi đổi, trang hiển thị với {audienceReaders[target]}.</span>
      </div>
      <ul className="api-consequences">
        {target === 'PUBLIC' && (
          <li>
            Ai có địa chỉ trang đều đọc được trang và các bài đã đăng mà không cần đăng nhập
            {site.isPublished ? '.' : ', khi trang được xuất bản.'}
          </li>
        )}
        {target === 'PRIVATE' && <li>Khách bên ngoài sẽ không mở được trang nữa.</li>}
        {publishedCount > 0 && (
          <li>
            {publishedCount} bài đã đăng sẽ chuyển sang ẩn
            {shareAgain
              ? ', rồi được đăng lại cho người xem mới.'
              : '. Hãy đăng lại những bài muốn chia sẻ.'}
          </li>
        )}
        {site.visibility === 'PROTECTED' && <li>Các mã truy cập đã cấp sẽ hết hiệu lực.</li>}
        {site.isPublished && (
          <li>Trang được gỡ trong giây lát rồi xuất bản lại cho người xem mới.</li>
        )}
        {target === 'PROTECTED' && (
          <li>
            {site.isPublished
              ? 'Sau đó, tạo mã truy cập ở mục “Địa chỉ trang” để gửi cho khách.'
              : 'Khi trang được xuất bản, bạn tạo mã truy cập ở mục “Địa chỉ trang” để gửi cho khách.'}
          </li>
        )}
      </ul>
      {publishedCount > 0 && (
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={shareAgain}
            disabled={change.isPending}
            onChange={(event) => setShareAgain(event.target.checked)}
          />
          <span>Đăng lại {publishedCount} bài ngay sau khi đổi, cho người xem mới.</span>
        </label>
      )}
      {site.isPublished && (
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={acknowledged}
            disabled={change.isPending}
            onChange={(event) => setAcknowledged(event.target.checked)}
          />
          <span>{publishAcknowledgement(target)}</span>
        </label>
      )}
      {change.isError && (
        <WorkspaceProblem
          error={change.error}
          scope="người xem trang"
          compact
          title={
            publicRefused
              ? 'Hệ thống chưa cho phép trang công khai'
              : problemKind(change.error) === 'other'
                ? 'Chưa đổi được người xem'
                : undefined
          }
          description={
            publicRefused
              ? `Người xem của trang chưa thay đổi. Bạn vẫn có thể chọn “Bằng mã truy cập”.${
                  site.isPublished && site.visibility === 'PROTECTED'
                    ? ' Mã truy cập đã cấp không còn dùng được; hãy tạo mã mới cho khách.'
                    : ''
                }`
              : undefined
          }
        />
      )}
      <div className="admin-footer-actions">
        <button
          type="button"
          className="button button-secondary"
          disabled={change.isPending}
          onClick={onClose}
        >
          Để sau
        </button>
        <button
          type="button"
          className="button button-primary"
          disabled={change.isPending || (site.isPublished && !acknowledged)}
          onClick={() => change.mutate()}
        >
          {change.isPending ? 'Đang đổi…' : 'Đổi người xem'}
        </button>
      </div>
    </AdminDialog>
  );
}

/** The address a guest opens, described for the current readers. */
export function GuestAddress({ site, link }: { site: BackendWebsite; link: string }) {
  const sharing = useSharingOpen(site.slug);
  const closed = sharing.data === false;
  const usable = site.visibility !== 'PRIVATE' && site.isPublished && !closed;
  return (
    <div className="api-link-row">
      <div>
        <strong>
          <Globe2 size={15} aria-hidden="true" />
          {site.visibility === 'PROTECTED' ? 'Địa chỉ cho khách có mã' : 'Địa chỉ cho khách'}
          {site.visibility === 'PRIVATE' && <Badge tone="neutral">Chưa dùng</Badge>}
        </strong>
        <code>{link}</code>
        <small>
          {closed
            ? 'Chia sẻ ra ngoài dòng họ chưa được bật trên hệ thống này.'
            : site.visibility === 'PRIVATE'
              ? 'Dùng khi bạn chọn cho người ngoài dòng họ xem (mục 3).'
              : !site.isPublished
                ? 'Liên kết hoạt động sau khi trang được xuất bản.'
                : site.visibility === 'PROTECTED'
                  ? 'Khách mở địa chỉ này rồi nhập mã truy cập bạn gửi.'
                  : 'Ai có địa chỉ này đều đọc được trang khi trang đang xuất bản.'}
        </small>
      </div>
      {usable && <CopyButton text={link} />}
    </div>
  );
}

const validity = [
  { days: 1, label: '1 ngày' },
  { days: 3, label: '3 ngày' },
  { days: 7, label: '7 ngày' },
  { days: 14, label: '14 ngày' },
  { days: 30, label: '30 ngày' },
];
/** Seven days is the server's own default; thirty stays a little inside its limit. */
const expiryFor = (days: number) =>
  days === 7
    ? undefined
    : new Date(Date.now() + days * 86_400_000 - (days === 30 ? 10 * 60_000 : 0)).toISOString();
const stateLabels = {
  active: 'Đang dùng',
  expired: 'Hết hạn',
  used: 'Hết lượt',
  ended: 'Hết hiệu lực',
  revoked: 'Đã thu hồi',
};

/**
 * Access codes for a page shared by code: issue one (shown once, to copy and send), see how each
 * is used, and revoke it. Codes work only while the page stays published; the editor remounts
 * this part whenever the page changes, so a code shown once never outlives it.
 */
export function AccessCodes({ site, link }: { site: BackendWebsite; link: string }) {
  const { clanId, userId } = useActiveClan();
  const client = useQueryClient();
  const codes = useAccessCodes(clanId, site.isPublished);
  const [days, setDays] = useState(7);
  const [uses, setUses] = useState('20');
  const [tried, setTried] = useState(false);
  const [fresh, setFresh] = useState<{
    code: string;
    maxUses: number;
    expiresAt?: string | null;
  }>();
  const [revoking, setRevoking] = useState<{ id: number; version: number } | null>(null);
  const refresh = () =>
    void client.invalidateQueries({ queryKey: ['api', userId, 'website-codes', clanId] });
  const maxUses = Number(uses);
  const usesProblem =
    uses && Number.isInteger(maxUses) && maxUses >= 1 && maxUses <= MAX_CODE_USES
      ? ''
      : `Số lượt dùng từ 1 đến ${MAX_CODE_USES.toLocaleString('vi-VN')}.`;
  const issue = useMutation({
    mutationFn: () => repository.issueCode(clanId, maxUses, expiryFor(days)),
    onSuccess: (created) => {
      setFresh({
        code: created.code,
        maxUses: created.metadata.maxUses ?? maxUses,
        expiresAt: created.metadata.expiresAt,
      });
      setTried(false);
      refresh();
    },
  });
  const revoke = useMutation({
    mutationFn: (code: { id: number; version: number }) => revokeCode(clanId, code),
    onSuccess: () => setRevoking(null),
    // Show the codes as the server now holds them, whatever the answer was.
    onSettled: refresh,
  });
  if (!site.isPublished)
    return (
      <p className="muted small api-codes-note">
        <LockKeyhole size={15} aria-hidden="true" />
        Xuất bản trang để tạo mã truy cập cho khách.
      </p>
    );
  const endedAt = codesEndedAt(userId, clanId);
  const list = (codes.data?.pages.flatMap((page) => page.content) ?? []).map((code) => ({
    code,
    state: codeState(code, Date.now(), endedAt),
  }));
  const until = formatServerDateTime(fresh?.expiresAt, 'utc');
  const invitation = fresh
    ? `Mời bạn xem trang dòng họ “${site.title}”: ${link}\nMã truy cập: ${fresh.code}\nMã dùng được ${fresh.maxUses} lần${until ? `, đến ${until}` : ''}.`
    : '';
  const issueMissing = problemKind(issue.error) === 'missing';
  return (
    <div className="api-codes">
      <h3>
        <KeyRound size={17} aria-hidden="true" />
        Mã truy cập cho khách
      </h3>
      <form
        className="api-code-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (!usesProblem) issue.mutate();
        }}
      >
        <label className="field">
          Hiệu lực
          <select
            className="select"
            value={days}
            disabled={issue.isPending}
            onChange={(event) => setDays(Number(event.target.value))}
          >
            {validity.map((item) => (
              <option key={item.days} value={item.days}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Số lượt dùng
          <input
            className="input"
            inputMode="numeric"
            value={uses}
            disabled={issue.isPending}
            aria-invalid={tried && Boolean(usesProblem)}
            onChange={(event) => setUses(event.target.value.replace(/\D/g, '').slice(0, 4))}
          />
          {tried && usesProblem && <span className="field-error">{usesProblem}</span>}
        </label>
        <button type="submit" className="button button-primary" disabled={issue.isPending}>
          <Ticket size={16} aria-hidden="true" />
          {issue.isPending ? 'Đang tạo mã…' : 'Tạo mã'}
        </button>
      </form>
      <p className="muted small">
        Mỗi lần khách nhập mã tính một lượt và mở trang trong {GRANT_MINUTES} phút. Gỡ xuất bản, đổi
        người xem hoặc lưu lại lời giới thiệu sẽ làm mọi mã đã cấp hết hiệu lực.
      </p>
      {issue.isError && (
        <WorkspaceProblem
          error={issue.error}
          scope="mã truy cập"
          compact
          title={issueMissing ? 'Chưa tạo được mã' : undefined}
          description={
            issueMissing
              ? 'Trang cần đang xuất bản và chia sẻ bằng mã truy cập. Hãy tải lại trang để xem trạng thái mới nhất.'
              : undefined
          }
        />
      )}
      {fresh && (
        <div className="api-code-fresh" role="status">
          <strong>
            <KeyRound size={16} aria-hidden="true" />
            Mã truy cập mới — chỉ hiện một lần
          </strong>
          <code>{fresh.code}</code>
          <p>
            Hãy sao chép và gửi ngay; rời trang này là không xem lại được mã. Mã dùng được{' '}
            {fresh.maxUses} lần{until ? `, đến ${until}` : ''}.
          </p>
          <div className="inline-actions">
            <CopyButton text={fresh.code} label="Sao chép mã" />
            <CopyButton text={invitation} label="Sao chép lời mời" />
            <button
              type="button"
              className="button button-ghost"
              onClick={() => setFresh(undefined)}
            >
              Đã gửi xong
            </button>
          </div>
        </div>
      )}
      {codes.isPending ? (
        <WorkspaceSkeleton rows={2} label="Đang tải mã truy cập…" />
      ) : codes.isError && !list.length ? (
        <WorkspaceProblem
          error={codes.error}
          scope="mã truy cập"
          retry={() => void codes.refetch()}
          compact
        />
      ) : list.length ? (
        <>
          <ul className="api-code-list" aria-label="Mã truy cập đã cấp">
            {list.map(({ code, state }) => (
              <li key={code.id}>
                <span className="api-code-name">
                  <Ticket size={16} aria-hidden="true" />
                  Mã #{code.id}
                </span>
                <Badge tone={state === 'active' ? 'green' : 'neutral'}>{stateLabels[state]}</Badge>
                <small>
                  <span>
                    Đã dùng {code.usedCount ?? 0}/{code.maxUses ?? '—'} lượt
                  </span>
                  {code.expiresAt && (
                    <span> · hạn {formatServerDateTime(code.expiresAt, 'utc')}</span>
                  )}
                </small>
                {state === 'active' ? (
                  <button
                    type="button"
                    className="button button-ghost"
                    onClick={() => setRevoking({ id: code.id, version: code.version })}
                  >
                    Thu hồi
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {list.some(({ state }) => state === 'ended') && (
            <p className="muted small">
              “Hết hiệu lực”: mã được cấp trước lần gỡ trang, đổi người xem hoặc lưu lại lời giới
              thiệu gần nhất, nên khách không dùng được nữa.
            </p>
          )}
        </>
      ) : (
        <p className="muted small">Chưa có mã nào được cấp.</p>
      )}
      {codes.hasNextPage && (
        <button
          type="button"
          className="button button-secondary"
          disabled={codes.isFetchingNextPage}
          onClick={() => void codes.fetchNextPage()}
        >
          {codes.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm mã'}
        </button>
      )}
      <ConfirmDialog
        open={Boolean(revoking)}
        title={revoking ? `Thu hồi mã #${revoking.id}?` : 'Thu hồi mã?'}
        confirmLabel="Thu hồi mã"
        danger
        pending={revoke.isPending}
        error={revoke.isError ? revoke.error : undefined}
        onConfirm={() => revoking && revoke.mutate(revoking)}
        onClose={() => {
          setRevoking(null);
          revoke.reset();
        }}
      >
        <p>
          Mã ngừng hoạt động ngay: khách chưa nhập mã sẽ không mở được trang, và người đang xem bằng
          mã này cũng không mở thêm được trang hay bài nào.
        </p>
      </ConfirmDialog>
    </div>
  );
}

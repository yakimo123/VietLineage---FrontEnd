import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { BookOpenText, Flag, Globe2, Network, ShieldCheck, UserRound, X } from 'lucide-react';
import { ApiError } from '@/shared/api/client';
import { cycleDialogFocus, useLockedDialogFocus } from '@/shared/lib/dialog-focus';
import { useDialogExit } from '@/shared/lib/dialog-exit';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, problemKind } from '@/features/backend-workspace/WorkspaceStates';
import { MemberPicker } from '@/features/backend-members/MemberPicker';
import { useTreeFacts } from '@/features/backend-members/queries';
import { relationSentence } from '@/features/backend-admin/proposal-view';
import { useSiteContent, useSitePosts } from '@/features/backend-website/queries';
import { backendReportsRepository as repository } from '../repository';
import type { ReportDetail } from '../model';
import {
  closingOutcomes,
  descriptionLimits,
  descriptionProblem,
  outcomeTexts,
  reasonTexts,
  reasonsFor,
  reviewBlocker,
  targetTexts,
  type ReportTarget,
  type TargetType,
} from './report-text';

/** The Stitch requests dialog frame; Escape never interrupts a request in flight. */
export function RequestsDialog({
  icon,
  eyebrow,
  title,
  intro,
  busy = false,
  closing = false,
  onClose,
  children,
}: {
  icon: ReactNode;
  eyebrow?: string;
  title: string;
  intro?: ReactNode;
  busy?: boolean;
  /** Settling out before the page removes it (useDialogExit in the caller). */
  closing?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = ref.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!element?.open) element?.showModal();
    return () => {
      element?.close();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  useLockedDialogFocus(ref, busy);
  return (
    <dialog
      ref={ref}
      className="requests-dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      aria-busy={busy}
      data-closing={closing ? '' : undefined}
      inert={closing || undefined}
      onKeyDown={cycleDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="requests-dialog-top">
        <span aria-hidden="true">{icon}</span>
        <button
          className="button button-ghost"
          type="button"
          aria-label="Đóng"
          disabled={busy}
          onClick={onClose}
        >
          <X size={21} aria-hidden="true" />
        </button>
      </div>
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h2 id={titleId}>{title}</h2>
      {intro && <p className="muted">{intro}</p>}
      {children}
    </dialog>
  );
}

const kinds: { type: TargetType; icon: typeof UserRound; note: string }[] = [
  { type: 'FAMILY_MEMBER', icon: UserRound, note: 'Thông tin một người trong cây' },
  { type: 'FAMILY_RELATIONSHIP', icon: Network, note: 'Cha mẹ – con, vợ chồng…' },
  { type: 'CLAN_WEBSITE', icon: Globe2, note: 'Nội dung trang giới thiệu' },
  { type: 'POST', icon: BookOpenText, note: 'Một bài viết đã đăng' },
];
/** No record was written for these answers, so the next attempt may use a new request. */
const definite = new Set([400, 403, 404, 415, 422, 503]);
const reportClosed = new ApiError('', 503, 'REPORT_POLICY_UNAVAILABLE');
/** No answer, or a failure after the request may have been kept: resend the same request. */
const uncertain = (error: unknown) =>
  error instanceof ApiError &&
  (error.status === 0 || (error.status >= 500 && !definite.has(error.status)));

function sendProblem(error: unknown) {
  if (!(error instanceof ApiError)) return undefined;
  if (error.errorCode === 'REPORT_ALREADY_OPEN')
    return 'Bạn đã có một phản ánh đang chờ cho nội dung này. Hãy đợi kết quả trước khi gửi thêm.';
  if (error.errorCode === 'REPORT_TARGET_UNAVAILABLE' || error.status === 404)
    return 'Không tìm thấy nội dung được phản ánh — có thể đã được ẩn hoặc xóa.';
  if (error.status === 403) return 'Bạn cần là thành viên dòng họ để gửi phản ánh.';
  return undefined;
}

/**
 * A member points at what looks wrong and explains why. Sending never changes the family tree;
 * corrections still go through a reviewed proposal.
 */
export function ReportDialog({
  initialMemberId,
  knownClosed = false,
  onClose,
  onSent,
  onClosedChannel,
}: {
  initialMemberId?: number | null;
  knownClosed?: boolean;
  onClose: () => void;
  onSent: (text: string, reportId: number) => void;
  onClosedChannel: () => void;
}) {
  const exit = useDialogExit(onClose);
  const { clanId, tree } = useActiveClan();
  const facts = useTreeFacts(tree?.id);
  const site = useSiteContent(clanId);
  const [type, setType] = useState<TargetType>('FAMILY_MEMBER');
  const posts = useSitePosts(clanId, type === 'POST' && Boolean(site.data));
  const [memberId, setMemberId] = useState<number | null>(initialMemberId ?? null);
  const [relationshipId, setRelationshipId] = useState<number | null>(null);
  const [postSlug, setPostSlug] = useState('');
  const [reason, setReason] = useState(reasonsFor('FAMILY_MEMBER')[0]!);
  const [description, setDescription] = useState('');
  const [concernsOwner, setConcernsOwner] = useState(false);
  const [problem, setProblem] = useState('');
  const [closed, setClosed] = useState(knownClosed);
  const requestId = useRef(crypto.randomUUID());
  const people = useMemo(
    () => (facts.facts?.graph.nodes ?? []).filter((node) => !node.archived && !node.mergedIntoId),
    [facts.facts],
  );
  const relations = useMemo(() => {
    const byId = facts.facts?.byId;
    const nameOf = (id: number) => byId?.get(id)?.fullName ?? 'Người trong cây';
    const genderOf = (id: number) => byId?.get(id)?.gender;
    return (facts.facts?.graph.edges ?? [])
      .filter((edge) => edge.fromMemberId === memberId || edge.toMemberId === memberId)
      .map((edge) => ({
        id: edge.id,
        text: relationSentence(
          {
            fromMemberId: edge.fromMemberId,
            toMemberId: edge.toMemberId,
            relationshipType: edge.type,
            parentRole: edge.role,
            parentageKind: edge.kind,
            partnershipState: edge.partnershipState,
          },
          nameOf,
          genderOf,
        ),
      }));
  }, [facts.facts, memberId]);
  const postList = posts.data?.pages.flatMap((page) => page.content) ?? [];
  const dirty = Boolean(
    description.trim() || (memberId && memberId !== initialMemberId) || postSlug,
  );
  const send = useMutation({
    mutationFn: () => {
      const target: ReportTarget =
        type === 'FAMILY_MEMBER'
          ? { type, treeId: tree!.id, memberId: memberId! }
          : type === 'FAMILY_RELATIONSHIP'
            ? { type, treeId: tree!.id, relationshipId: relationshipId! }
            : type === 'POST'
              ? { type, postSlug }
              : { type };
      return repository.create(clanId, {
        requestId: requestId.current,
        target,
        reasonCode: reason,
        description: description.trim(),
        concernsOwner,
      });
    },
    onSuccess: (saved) => {
      markClean();
      onSent('Đã gửi phản ánh. Bạn có thể theo dõi kết quả ở mục “Phản ánh của tôi”.', saved.id);
    },
    onError: (error) => {
      if (error instanceof ApiError && definite.has(error.status))
        requestId.current = crypto.randomUUID();
      if (error instanceof ApiError && error.errorCode === 'REPORT_POLICY_UNAVAILABLE') {
        setClosed(true);
        onClosedChannel();
      }
    },
  });
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty: dirty && !closed,
    pending: send.isPending,
    description: 'Phản ánh chưa được gửi.',
  });
  const pick = (next: TargetType) => {
    setType(next);
    setReason(reasonsFor(next)[0]!);
    setRelationshipId(null);
    setProblem('');
  };
  const siteMissing = site.isSuccess && !site.data;
  const submit = () => {
    setProblem('');
    if ((type === 'FAMILY_MEMBER' || type === 'FAMILY_RELATIONSHIP') && !tree)
      return setProblem('Dòng họ chưa có cây gia phả.');
    if (type === 'FAMILY_MEMBER' && !memberId) return setProblem('Hãy chọn hồ sơ cần phản ánh.');
    if (type === 'FAMILY_RELATIONSHIP' && !relationshipId)
      return setProblem('Hãy chọn người rồi chọn quan hệ cần phản ánh.');
    if (type === 'POST' && !postSlug) return setProblem('Hãy chọn bài viết cần phản ánh.');
    if ((type === 'POST' || type === 'CLAN_WEBSITE') && siteMissing)
      return setProblem('Dòng họ chưa có trang để phản ánh.');
    const text = descriptionProblem(description);
    if (text) return setProblem(text);
    send.mutate();
  };
  const length = description.trim().length;
  return (
    <RequestsDialog
      closing={exit.closing}
      icon={<Flag size={24} />}
      eyebrow="Cùng gìn giữ thông tin chính xác"
      title="Gửi phản ánh"
      intro="Báo điều bạn thấy chưa đúng để quản trị viên dòng họ kiểm tra. Phản ánh không tự sửa hồ sơ hay cây gia phả."
      busy={send.isPending}
      onClose={() => (closed ? exit.requestClose() : confirmDiscard(exit.requestClose))}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <fieldset
          disabled={send.isPending || closed}
          hidden={knownClosed}
          className="api-report-fields"
        >
          <div className="api-report-kinds" role="radiogroup" aria-label="Bạn muốn phản ánh về">
            {kinds.map(({ type: value, icon: Icon, note }) => (
              <label key={value} className={type === value ? 'is-selected' : undefined}>
                <input
                  type="radio"
                  name="report-kind"
                  checked={type === value}
                  onChange={() => pick(value)}
                />
                <Icon size={18} aria-hidden="true" />
                <strong>{targetTexts[value]}</strong>
                <small>{note}</small>
              </label>
            ))}
          </div>
          {(type === 'FAMILY_MEMBER' || type === 'FAMILY_RELATIONSHIP') &&
            (tree ? (
              <MemberPicker
                label={type === 'FAMILY_MEMBER' ? 'Hồ sơ cần đối chiếu' : 'Người trong quan hệ'}
                value={memberId}
                onChange={(id) => {
                  setMemberId(id);
                  setRelationshipId(null);
                  setProblem('');
                }}
                people={people}
                generations={facts.facts?.generations.of}
                helper={facts.isPending ? 'Đang tải cây gia phả…' : undefined}
                required
              />
            ) : (
              <p className="api-report-hint">Dòng họ chưa có cây gia phả.</p>
            ))}
          {type === 'FAMILY_RELATIONSHIP' && memberId && (
            <div className="field">
              <span className="api-report-label">Quan hệ cần phản ánh *</span>
              {relations.length ? (
                <div className="api-report-relations" role="radiogroup" aria-label="Quan hệ">
                  {relations.map((relation) => (
                    <label key={relation.id}>
                      <input
                        type="radio"
                        name="report-relation"
                        checked={relationshipId === relation.id}
                        onChange={() => setRelationshipId(relation.id)}
                      />
                      <span>{relation.text}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <p className="api-report-hint">Người này chưa có quan hệ nào trong cây.</p>
              )}
            </div>
          )}
          {type === 'POST' && (
            <label className="field">
              Bài viết
              <select
                className="select"
                value={postSlug}
                disabled={!postList.length}
                onChange={(event) => setPostSlug(event.target.value)}
              >
                <option value="">
                  {posts.isPending && site.data
                    ? 'Đang tải bài viết…'
                    : postList.length
                      ? 'Chọn bài viết'
                      : 'Chưa có bài viết nào được đăng'}
                </option>
                {postList.map((post) => (
                  <option key={post.slug} value={post.slug}>
                    {post.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {(type === 'CLAN_WEBSITE' || type === 'POST') && siteMissing && (
            <p className="api-report-hint">
              Dòng họ chưa có trang giới thiệu nên chưa có gì để phản ánh.
            </p>
          )}
          <label className="field">
            Lý do
            <select
              className="select"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            >
              {reasonsFor(type).map((value) => (
                <option key={value} value={value}>
                  {reasonTexts[value]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Điều bạn thấy chưa đúng
            <textarea
              className="textarea"
              rows={4}
              maxLength={descriptionLimits.max}
              value={description}
              placeholder="Ví dụ: Năm sinh ghi 1950 nhưng theo phả ký gia đình (trang 12) là 1948."
              onChange={(event) => setDescription(event.target.value)}
            />
            <small className="api-report-count">
              {length < descriptionLimits.min
                ? `Tối thiểu ${descriptionLimits.min} ký tự`
                : `${length.toLocaleString('vi-VN')}/4.000 ký tự`}
            </small>
          </label>
          <label className="requests-consent">
            <input
              type="checkbox"
              checked={concernsOwner}
              onChange={(event) => setConcernsOwner(event.target.checked)}
            />
            <span>
              Phản ánh này liên quan đến chủ dòng họ. Chủ dòng họ và người quản lý có thể xem và xử
              lý phản ánh.
            </span>
          </label>
        </fieldset>
        {!knownClosed && (
          <div className="requests-dialog-note">
            <ShieldCheck size={18} aria-hidden="true" />
            <p>
              Muốn sửa hồ sơ, hãy dùng “Đề xuất cập nhật” trong trang hồ sơ: thay đổi chỉ được áp
              dụng sau khi quản trị viên duyệt.
            </p>
          </div>
        )}
        {problem && (
          <p className="form-error" role="alert">
            {problem}
          </p>
        )}
        {(send.isError || closed) && (
          <WorkspaceProblem
            error={closed ? reportClosed : send.error}
            scope="phản ánh"
            compact
            title={
              closed
                ? 'Gửi phản ánh trực tuyến đang hoàn thiện'
                : uncertain(send.error)
                  ? 'Chưa rõ phản ánh đã được ghi nhận'
                  : 'Chưa gửi được phản ánh'
            }
            description={
              closed
                ? 'Kênh tiếp nhận phản ánh của VietLineage chưa được phê duyệt nên phản ánh chưa thể gửi. Chưa có gì được ghi lại; bạn có thể báo trực tiếp với quản trị viên dòng họ.'
                : uncertain(send.error)
                  ? 'Kết nối bị gián đoạn hoặc hệ thống đang bận nên chưa nhận được xác nhận. Hãy bấm “Gửi phản ánh” lại: lần gửi lặp được nhận ra nên phản ánh không bị ghi hai lần.'
                  : sendProblem(send.error)
            }
          />
        )}
        <div className="requests-dialog-actions">
          <button
            className="button button-secondary"
            type="button"
            disabled={send.isPending}
            onClick={() => (closed ? exit.requestClose() : confirmDiscard(exit.requestClose))}
          >
            {closed ? 'Đóng' : 'Để sau'}
          </button>
          {!closed && (
            <button className="button button-primary" type="submit" disabled={send.isPending}>
              <Flag size={16} aria-hidden="true" />
              {send.isPending ? 'Đang gửi…' : 'Gửi phản ánh'}
            </button>
          )}
        </div>
      </form>
    </RequestsDialog>
  );
}

/**
 * An authorized reviewer starts looking at a report, then closes it with an outcome. Recording a verified
 * correction needs the server's action check, which is still being completed. A conflict reads
 * the report again (and the list behind it) while the typed note stays in place.
 */
export function ReviewDialog({
  report: initial,
  mode,
  onClose,
  onDone,
  onChanged,
}: {
  report: ReportDetail;
  mode: 'start' | 'conclude';
  onClose: () => void;
  onDone: (text: string, reportId: number) => void;
  /** The report changed elsewhere: refresh what the page shows behind the dialog. */
  onChanged?: () => void;
}) {
  const exit = useDialogExit(onClose);
  const { clanId, userId } = useActiveClan();
  const live = useQuery({
    queryKey: ['api', userId, 'report', clanId, initial.id, 'review', mode, initial.version],
    queryFn: ({ signal }) => repository.detail(initial.id, clanId, signal),
    initialData: initial,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  const report = live.data;
  const [outcome, setOutcome] = useState(closingOutcomes[0]!);
  const [note, setNote] = useState('');
  const targetVersion = report.review?.currentTargetVersion ?? 0;
  const run = useMutation({
    mutationFn: () =>
      mode === 'start'
        ? repository.start(clanId, report.id, report.version, targetVersion)
        : repository.conclude(clanId, report.id, {
            expectedVersion: report.version,
            expectedTargetVersion: targetVersion,
            decision: 'REJECTED',
            outcomeCode: outcome as
              'NO_VIOLATION' | 'NOT_SUBSTANTIATED' | 'INSUFFICIENT_INFORMATION',
            note: note.trim(),
          }),
    onSuccess: (saved) => {
      markClean();
      onDone(
        mode === 'start'
          ? 'Đã nhận xem xét phản ánh. Người gửi sẽ thấy trạng thái “Đang xem xét”.'
          : 'Đã lưu kết quả xem xét.',
        saved.id,
      );
    },
    onError: (error) => {
      if (!(error instanceof ApiError) || ![404, 409].includes(error.status)) return;
      void live.refetch();
      onChanged?.();
    },
  });
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty: mode === 'conclude' && Boolean(note.trim()),
    pending: run.isPending,
    description: 'Kết luận chưa được lưu.',
  });
  const blocked = reviewBlocker(report, mode, userId);
  const reloading = live.isFetching;
  const close = () => confirmDiscard(exit.requestClose);
  const content = report.submittedContent;
  return (
    <RequestsDialog
      closing={exit.closing}
      icon={<ShieldCheck size={24} />}
      title={mode === 'start' ? 'Nhận xem xét phản ánh' : 'Kết luận phản ánh'}
      intro={
        mode === 'start'
          ? 'Bạn sẽ là người xem xét và kết luận phản ánh này.'
          : 'Ghi rõ kết quả kiểm tra. Kết luận không tự sửa dữ liệu gia phả.'
      }
      busy={run.isPending}
      onClose={close}
    >
      {content && (
        <blockquote>
          {reasonTexts[content.reasonCode] ?? 'Phản ánh'} — {content.description}
        </blockquote>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (blocked || reloading || (mode === 'conclude' && note.trim().length < 10)) return;
          run.mutate();
        }}
      >
        {mode === 'conclude' && (
          <fieldset disabled={run.isPending} className="api-report-fields">
            <label className="field">
              Kết quả
              <select
                className="select"
                value={outcome}
                onChange={(event) => setOutcome(event.target.value)}
              >
                {closingOutcomes.map((value) => (
                  <option key={value} value={value}>
                    {outcomeTexts[value]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Ghi chú kết luận
              <textarea
                className="textarea"
                rows={4}
                maxLength={2000}
                value={note}
                placeholder="Nêu nguồn đã đối chiếu và kết quả kiểm tra (ít nhất 10 ký tự)."
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
            <p className="api-report-hint">
              Người gửi thấy kết quả bạn chọn; ghi chú này chỉ người xem xét đọc được. Bản này chưa
              ghi được kết luận “đã điều chỉnh theo phản ánh”: nếu phản ánh đúng và hồ sơ được sửa,
              phản ánh sẽ ở lại trạng thái “Đang xem xét”.
            </p>
          </fieldset>
        )}
        {run.isError && (
          <WorkspaceProblem
            error={run.error}
            scope="phản ánh"
            compact
            title={
              problemKind(run.error) === 'conflict'
                ? undefined
                : mode === 'start'
                  ? 'Chưa nhận xem xét được'
                  : 'Chưa lưu được kết luận'
            }
            description={
              run.error instanceof ApiError && run.error.status === 403
                ? 'Bạn không có quyền xử lý hoặc phản ánh đã do người khác nhận xem xét.'
                : undefined
            }
          />
        )}
        {reloading ? (
          <p className="api-report-hint" role="status">
            Đang tải lại phản ánh…
          </p>
        ) : (
          blocked && (
            <p className="api-report-blocked" role="status">
              {blocked}
            </p>
          )
        )}
        {live.isError && !reloading && (
          <WorkspaceProblem
            error={live.error}
            scope="phản ánh"
            compact
            retry={() => void live.refetch()}
          />
        )}
        <div className="requests-dialog-actions">
          <button
            className="button button-secondary"
            type="button"
            disabled={run.isPending}
            onClick={close}
          >
            Quay lại
          </button>
          <button
            className="button button-primary"
            type="submit"
            disabled={
              run.isPending ||
              reloading ||
              Boolean(blocked) ||
              (mode === 'conclude' && note.trim().length < 10)
            }
          >
            {run.isPending ? 'Đang lưu…' : mode === 'start' ? 'Nhận xem xét' : 'Lưu kết luận'}
          </button>
        </div>
      </form>
    </RequestsDialog>
  );
}

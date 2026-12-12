import { relationshipReviewText } from '../relationship-review';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, GitMerge, ShieldCheck, X } from 'lucide-react';
import { ApiError } from '@/shared/api/client';
import { Avatar } from '@/shared/ui';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { useDialogExit } from '@/shared/lib/dialog-exit';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import type { BackendNode } from '@/features/backend-workspace/model';
import { lifeYears } from '@/features/backend-genealogy/lineage';
import { memberValue } from '@/features/backend-admin/proposal-view';
import { sourceTypeLabel, sourceTypes } from '@/features/backend-members/sources';
import { visibilityTexts } from '@/features/backend-members/labels';
import { genealogyRepository as repository } from '../repository';
import { putEvidenceFile } from '../evidence-transfer';
import type { NativeMember } from '../model';
import type { z } from 'zod';
import type { evidenceSchema, mergePreviewSchema, privacySchema } from '../model';
import { useDuplicatePreview } from './queries';
import {
  mergeFieldTexts,
  mergeWarningTexts,
  referenceTexts,
  reviewTexts,
  signalTexts,
  warningTexts,
} from './record-facts';

type Evidence = z.infer<typeof evidenceSchema>;
type Privacy = z.infer<typeof privacySchema>;
type MergePreview = z.infer<typeof mergePreviewSchema>;
type Visibility = 'MEMBERS_ONLY' | 'RESTRICTED';
export type RelationOption = { id: number; text: string };

/** The Stitch “hồ sơ mở rộng” dialog: header, body and a sticky footer. */
export function RecordDialog({
  eyebrow,
  title,
  subtitle,
  busy = false,
  closing = false,
  onClose,
  onSubmit,
  footer,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  busy?: boolean;
  /** Settling out before the page removes it (useDialogExit in the caller). */
  closing?: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  footer: ReactNode;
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
  return (
    <dialog
      ref={ref}
      className="fr-dialog"
      aria-labelledby={titleId}
      aria-busy={busy}
      data-closing={closing ? '' : undefined}
      inert={closing || undefined}
      onKeyDown={cycleDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form noValidate onSubmit={onSubmit}>
        <header>
          <div>
            <p className="eyebrow">{eyebrow}</p>
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button
            type="button"
            className="fr-icon-button"
            aria-label="Đóng"
            disabled={busy}
            onClick={onClose}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className="fr-dialog-body">{children}</div>
        <footer>{footer}</footer>
      </form>
    </dialog>
  );
}

const allowedFiles = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const maxFile = 25 * 1024 * 1024;
export function fileProblem(file: File | null) {
  if (!file) return null;
  if (!allowedFiles.includes(file.type)) return 'Chỉ nhận tệp PDF hoặc ảnh JPG, PNG, WEBP.';
  if (file.size > maxFile) return 'Tệp tối đa 25 MB.';
  return null;
}
function urlProblem(value: string) {
  if (!value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
      throw new Error();
    return null;
  } catch {
    return 'Liên kết cần bắt đầu bằng http:// hoặc https://.';
  }
}

/** Attaches a file to a source: ask for a slot, send the file straight to storage, then seal it. */
export async function attachFile(treeId: number, evidence: Evidence, file: File) {
  const ticket = await repository.evidenceUpload(treeId, evidence.id, evidence.version, file);
  await putEvidenceFile(ticket, file);
  return repository.evidenceVerify(
    treeId,
    evidence.id,
    ticket.evidenceVersion ?? evidence.version + 1,
  );
}
const storageClosed = (error: unknown) =>
  error instanceof ApiError && (error.status === 503 || error.errorCode === 'SERVICE_UNAVAILABLE');

/** Add or edit one source for a profile; a file can be attached when storage is available. */
export function EvidenceDialog({
  treeId,
  person,
  evidence,
  relations,
  onClose,
  onSaved,
}: {
  treeId: number;
  person: BackendNode;
  evidence: Evidence | null;
  relations: RelationOption[];
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const exit = useDialogExit(onClose);
  const [title, setTitle] = useState(evidence?.title ?? '');
  const [sourceType, setSourceType] = useState(evidence?.sourceType ?? 'GIA_PHA');
  const [description, setDescription] = useState(evidence?.description ?? '');
  const [sourceUrl, setSourceUrl] = useState(evidence?.sourceUrl ?? '');
  const [visibility, setVisibility] = useState<Visibility>(evidence?.visibility ?? 'MEMBERS_ONLY');
  const [linked, setLinked] = useState<number[]>(evidence?.relationshipIds ?? []);
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = evidence
    ? title !== evidence.title ||
      sourceType !== evidence.sourceType ||
      description !== (evidence.description ?? '') ||
      sourceUrl !== (evidence.sourceUrl ?? '') ||
      visibility !== evidence.visibility ||
      linked.join() !== evidence.relationshipIds.join() ||
      Boolean(file)
    : Boolean(title.trim() || description.trim() || sourceUrl.trim() || file);
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty,
    pending: busy,
    description: 'Nguồn tư liệu chưa được lưu.',
  });
  const save = useMutation({
    onMutate: () => setBusy(true),
    onSettled: () => setBusy(false),
    mutationFn: async () => {
      const unchanged = evidence && !dirty;
      const saved = unchanged
        ? evidence
        : await repository.saveEvidence(
            treeId,
            {
              memberId: person.id,
              title: title.trim(),
              description: description.trim(),
              sourceType,
              sourceUrl: sourceUrl.trim(),
              visibility,
              relationshipIds: linked,
              ...(evidence ? { expectedVersion: evidence.version } : {}),
            },
            evidence?.id,
          );
      if (!file) return { saved, fileText: '' };
      try {
        await attachFile(treeId, saved, file);
        return { saved, fileText: ' Tệp đính kèm đã được lưu.' };
      } catch (error) {
        if (storageClosed(error))
          return {
            saved,
            fileText: ' Lưu tệp đính kèm đang hoàn thiện nên tệp chưa được tải lên.',
          };
        return {
          saved,
          fileText: ' Tệp chưa tải lên được, bạn có thể đính kèm lại sau.',
        };
      }
    },
    onSuccess: ({ fileText }) => {
      markClean();
      onSaved(`${evidence ? 'Đã cập nhật nguồn tư liệu.' : 'Đã thêm nguồn tư liệu.'}${fileText}`);
    },
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim()) return setProblem('Hãy đặt tên cho nguồn tư liệu.');
    const link = urlProblem(sourceUrl);
    if (link) return setProblem(link);
    const fileText = fileProblem(file);
    if (fileText) return setProblem(fileText);
    setProblem('');
    save.mutate();
  };
  const knownType = sourceTypes.some((type) => type.code === sourceType);
  return (
    <RecordDialog
      closing={exit.closing}
      eyebrow="NGUỒN TƯ LIỆU"
      title={evidence ? 'Sửa nguồn tư liệu' : 'Thêm nguồn tư liệu'}
      subtitle={person.fullName}
      busy={busy}
      onClose={() => confirmDiscard(exit.requestClose)}
      onSubmit={submit}
      footer={
        <>
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={() => confirmDiscard(exit.requestClose)}
          >
            Hủy
          </button>
          <button type="submit" className="button button-primary" disabled={busy || !dirty}>
            {busy ? 'Đang lưu…' : evidence ? 'Lưu thay đổi' : 'Thêm nguồn'}
          </button>
        </>
      }
    >
      <p className="fr-form-note">
        <ShieldCheck size={17} aria-hidden="true" />
        Ghi rõ nguồn để người sau đối chiếu được. Nguồn “chỉ quản trị viên xem” không hiện với thành
        viên khác.
      </p>
      <fieldset disabled={busy} className="api-records-fields">
        <label>
          Tên nguồn *
          <input
            value={title}
            maxLength={255}
            placeholder="Ví dụ: Gia phả họ Lê Đình bản chép tay năm 1990"
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <div className="fr-form-grid">
          <label>
            Loại nguồn
            <select value={sourceType} onChange={(event) => setSourceType(event.target.value)}>
              {!knownType && <option value={sourceType}>{sourceTypeLabel(sourceType)}</option>}
              {sourceTypes.map((type) => (
                <option key={type.code} value={type.code}>
                  {type.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Liên kết (không bắt buộc)
            <input
              value={sourceUrl}
              maxLength={2000}
              inputMode="url"
              placeholder="https://…"
              onChange={(event) => setSourceUrl(event.target.value)}
            />
          </label>
        </div>
        <label>
          Mô tả
          <textarea
            rows={3}
            maxLength={10000}
            value={description}
            placeholder="Ai đang giữ bản gốc, trang nào ghi thông tin, đã đối chiếu những gì…"
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <div className="api-records-choice" role="radiogroup" aria-label="Ai được xem nguồn này">
          {(['MEMBERS_ONLY', 'RESTRICTED'] as const).map((value) => (
            <label key={value} className={visibility === value ? 'is-selected' : undefined}>
              <input
                type="radio"
                name="evidence-visibility"
                checked={visibility === value}
                onChange={() => setVisibility(value)}
              />
              <span>{visibilityTexts[value]}</span>
            </label>
          ))}
        </div>
        {relations.length > 0 && (
          <div className="api-records-relations">
            <span>Dùng làm căn cứ cho quan hệ (không bắt buộc)</span>
            {relations.map((relation) => (
              <label key={relation.id} className="fr-checkbox">
                <input
                  type="checkbox"
                  checked={linked.includes(relation.id)}
                  onChange={(event) =>
                    setLinked((current) =>
                      event.target.checked
                        ? [...current, relation.id].slice(0, 30)
                        : current.filter((id) => id !== relation.id),
                    )
                  }
                />
                {relation.text}
              </label>
            ))}
          </div>
        )}
        {evidence?.fileState !== 'VERIFIED' && (
          <label>
            Tệp đính kèm (không bắt buộc)
            <input
              type="file"
              accept={allowedFiles.join(',')}
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
            <small className="api-records-hint">PDF hoặc ảnh JPG, PNG, WEBP, tối đa 25 MB.</small>
          </label>
        )}
      </fieldset>
      {problem && (
        <p className="fr-error" role="alert">
          {problem}
        </p>
      )}
      {save.isError && <WorkspaceProblem error={save.error} scope="nguồn tư liệu" compact />}
    </RecordDialog>
  );
}

/** Record that one child was born before another, with the source saying so. */
export function SiblingDialog({
  treeId,
  parent,
  kids,
  onClose,
  onSaved,
}: {
  treeId: number;
  parent: BackendNode;
  kids: BackendNode[];
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const exit = useDialogExit(onClose);
  const [older, setOlder] = useState<number | ''>(kids[0]?.id ?? '');
  const [younger, setYounger] = useState<number | ''>(kids[1]?.id ?? '');
  const [note, setNote] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('MEMBERS_ONLY');
  const [problem, setProblem] = useState('');
  const save = useMutation({
    mutationFn: () =>
      repository.addSibling(treeId, {
        parentId: parent.id,
        olderMemberId: Number(older),
        youngerMemberId: Number(younger),
        sourceNote: note.trim(),
        visibility,
      }),
    onSuccess: () => onSaved('Đã ghi thứ bậc giữa các con.'),
  });
  const name = (id: number | '') => kids.find((kid) => kid.id === id)?.fullName ?? '';
  return (
    <RecordDialog
      closing={exit.closing}
      eyebrow="THỨ BẬC ANH CHỊ EM"
      title="Ghi thứ bậc giữa các con"
      subtitle={`Các con của ${parent.fullName}`}
      busy={save.isPending}
      onClose={exit.requestClose}
      onSubmit={(event) => {
        event.preventDefault();
        if (!older || !younger || older === younger)
          return setProblem('Hãy chọn hai người con khác nhau.');
        if (!note.trim()) return setProblem('Hãy ghi nguồn cho biết ai sinh trước.');
        setProblem('');
        save.mutate();
      }}
      footer={
        <>
          <button type="button" className="button button-secondary" onClick={exit.requestClose}>
            Hủy
          </button>
          <button type="submit" className="button button-primary" disabled={save.isPending}>
            {save.isPending ? 'Đang lưu…' : 'Lưu thứ bậc'}
          </button>
        </>
      }
    >
      <div className="fr-form-grid">
        <label>
          Người sinh trước
          <select value={older} onChange={(event) => setOlder(Number(event.target.value))}>
            {kids.map((kid) => (
              <option key={kid.id} value={kid.id}>
                {kid.fullName}
              </option>
            ))}
          </select>
        </label>
        <label>
          Người sinh sau
          <select value={younger} onChange={(event) => setYounger(Number(event.target.value))}>
            {kids.map((kid) => (
              <option key={kid.id} value={kid.id}>
                {kid.fullName}
              </option>
            ))}
          </select>
        </label>
      </div>
      {older && younger && older !== younger && (
        <p className="fr-form-note">
          <CheckCircle2 size={17} aria-hidden="true" />
          {name(older)} là anh/chị của {name(younger)}.
        </p>
      )}
      <label>
        Nguồn ghi nhận *
        <textarea
          rows={2}
          maxLength={2000}
          value={note}
          placeholder="Ví dụ: Gia phả năm 1990 ghi anh Minh là con trưởng."
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      <div className="api-records-choice" role="radiogroup" aria-label="Ai được xem thứ bậc này">
        {(['MEMBERS_ONLY', 'RESTRICTED'] as const).map((value) => (
          <label key={value} className={visibility === value ? 'is-selected' : undefined}>
            <input
              type="radio"
              name="sibling-visibility"
              checked={visibility === value}
              onChange={() => setVisibility(value)}
            />
            <span>{visibilityTexts[value]}</span>
          </label>
        ))}
      </div>
      {problem && (
        <p className="fr-error" role="alert">
          {problem}
        </p>
      )}
      {save.isError && <WorkspaceProblem error={save.error} scope="thứ bậc" compact />}
    </RecordDialog>
  );
}

/** Ask the owner to remove a person's identifying details (names, dates, sources, photos). */
export function PrivacyRequestDialog({
  treeId,
  person,
  self,
  onClose,
  onSaved,
}: {
  treeId: number;
  person: BackendNode;
  self: boolean;
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const exit = useDialogExit(onClose);
  const [reason, setReason] = useState('');
  const [agreed, setAgreed] = useState(false);
  const send = useMutation({
    mutationFn: () => repository.requestPrivacy(treeId, person.id, reason.trim()),
    onSuccess: () =>
      onSaved('Đã gửi yêu cầu. Quản trị viên dòng họ sẽ xem xét trước khi xóa thông tin.'),
  });
  return (
    <RecordDialog
      closing={exit.closing}
      eyebrow="QUYỀN RIÊNG TƯ"
      title="Yêu cầu xóa thông tin định danh"
      subtitle={self ? `${person.fullName} · hồ sơ của bạn` : person.fullName}
      busy={send.isPending}
      onClose={exit.requestClose}
      onSubmit={(event) => {
        event.preventDefault();
        if (reason.trim() && agreed) send.mutate();
      }}
      footer={
        <>
          <button type="button" className="button button-secondary" onClick={exit.requestClose}>
            Để sau
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={send.isPending || !reason.trim() || !agreed}
          >
            {send.isPending ? 'Đang gửi…' : 'Gửi yêu cầu'}
          </button>
        </>
      }
    >
      <p className="fr-form-note">
        <ShieldCheck size={17} aria-hidden="true" />
        Gửi yêu cầu chưa xóa gì cả. Khi quản trị viên xử lý, họ tên, ngày tháng, nguồn tư liệu và
        ảnh của hồ sơ sẽ bị xóa; sơ đồ quan hệ được giữ lại.
      </p>
      <label>
        Lý do *
        <textarea
          rows={3}
          maxLength={2000}
          value={reason}
          placeholder="Ví dụ: Theo mong muốn của gia đình, không lưu thông tin cá nhân của bà."
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      <label className="fr-checkbox">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(event) => setAgreed(event.target.checked)}
        />
        Tôi hiểu việc xóa không thể hoàn tác sau khi được xử lý.
      </label>
      {send.isError && <WorkspaceProblem error={send.error} scope="yêu cầu riêng tư" compact />}
    </RecordDialog>
  );
}

/** Owner carries out an erasure request; typing the name guards against a wrong profile. */
export function PrivacyProcessDialog({
  treeId,
  person,
  profile,
  request,
  onClose,
  onSaved,
}: {
  treeId: number;
  person: BackendNode;
  profile: NativeMember | undefined;
  request: Privacy;
  onClose: () => void;
  onSaved: (result: Privacy) => void;
}) {
  const exit = useDialogExit(onClose);
  const [typed, setTyped] = useState('');
  const [copies, setCopies] = useState(false);
  const run = useMutation({
    mutationFn: () =>
      repository.processPrivacy(
        treeId,
        request.id,
        request.version,
        profile?.version ?? request.memberVersion,
        copies,
        'REMOVE_DIRECT_IDENTIFIERS',
      ),
    onSuccess: onSaved,
  });
  const matches = typed.trim().normalize('NFC') === person.fullName.normalize('NFC');
  const continuing = request.status === 'PROCESSING';
  return (
    <RecordDialog
      closing={exit.closing}
      eyebrow="QUYỀN RIÊNG TƯ · KHÔNG THỂ HOÀN TÁC"
      title={continuing ? 'Hoàn tất xóa thông tin' : 'Xóa thông tin định danh'}
      subtitle={person.fullName}
      busy={run.isPending}
      onClose={exit.requestClose}
      onSubmit={(event) => {
        event.preventDefault();
        if (continuing || matches) run.mutate();
      }}
      footer={
        <>
          <button type="button" className="button button-secondary" onClick={exit.requestClose}>
            Quay lại
          </button>
          <button
            type="submit"
            className="button button-danger"
            disabled={run.isPending || (!continuing && !matches)}
          >
            {run.isPending ? 'Đang xử lý…' : continuing ? 'Hoàn tất' : 'Xóa thông tin'}
          </button>
        </>
      }
    >
      <div className="api-records-danger">
        <AlertTriangle size={18} aria-hidden="true" />
        <div>
          <strong>Những gì sẽ bị xóa</strong>
          <p>
            Họ tên, ngày sinh – mất, tiểu sử, nguồn tư liệu và tệp đính kèm, ảnh, liên kết tài khoản
            và nội dung đề xuất liên quan. Hồ sơ được lưu trữ, sơ đồ quan hệ vẫn còn nên không bảo
            đảm ẩn danh tuyệt đối.
          </p>
        </div>
      </div>
      {!continuing && (
        <>
          <label className="fr-checkbox">
            <input
              type="checkbox"
              checked={copies}
              onChange={(event) => setCopies(event.target.checked)}
            />
            Đã thu hồi các bản sao bên ngoài (ảnh, tài liệu đã chia sẻ). Nếu chưa, hồ sơ sẽ chuyển
            sang “Cần xử lý thủ công”.
          </label>
          <label>
            Gõ đúng họ tên “{person.fullName}” để xác nhận
            <input
              value={typed}
              autoComplete="off"
              onChange={(event) => setTyped(event.target.value)}
            />
          </label>
        </>
      )}
      {run.isError && <WorkspaceProblem error={run.error} scope="yêu cầu riêng tư" compact />}
    </RecordDialog>
  );
}

function PersonCell({ member }: { member: BackendNode }) {
  return (
    <div className="api-records-person">
      <Avatar name={member.fullName} size="sm" />
      <div>
        <strong>{member.fullName}</strong>
        <small>{lifeYears(member) || 'Chưa rõ năm sinh'}</small>
      </div>
    </div>
  );
}

/**
 * Look at two profiles side by side and record whether they are the same person; merging is a
 * separate, deliberate step afterwards.
 */
export function DuplicateDialog({
  treeId,
  person,
  other,
  onClose,
  onDone,
  onMerged,
}: {
  treeId: number;
  person: BackendNode;
  other: BackendNode;
  onClose: () => void;
  onDone: (text: string) => void;
  onMerged: (targetId: number, text: string) => void;
}) {
  const exit = useDialogExit(onClose);
  const preview = useDuplicatePreview(treeId, person.id, other.id);
  const [merging, setMerging] = useState<'later' | 'now' | null>(null);
  const decide = useMutation({
    mutationFn: (action: 'CONFIRM' | 'DISMISS' | 'REOPEN') =>
      repository.decideDuplicate(treeId, preview.data!, action),
    onSuccess: (review) => {
      if (review.status === 'CONFIRMED') setMerging('later');
      else
        onDone(
          review.status === 'REJECTED'
            ? `Đã ghi nhận ${person.fullName} và ${other.fullName} là hai người khác nhau.`
            : 'Đã mở lại để xem xét.',
        );
    },
  });
  if (merging)
    return (
      <MergeDialog
        treeId={treeId}
        person={person}
        other={other}
        onClose={() =>
          merging === 'later'
            ? onDone(
                `Đã ghi nhận ${person.fullName} và ${other.fullName} là cùng một người. Bạn có thể gộp hai hồ sơ sau.`,
              )
            : onClose()
        }
        onMerged={onMerged}
      />
    );
  const data = preview.data;
  const allowed = data?.allowedActions ?? [];
  // A decision still valid for the current records is not offered again (the server would refuse).
  const current = data?.review?.currentness === 'CURRENT' ? data.review.status : undefined;
  const offer = (action: 'REOPEN' | 'DISMISS' | 'CONFIRM') =>
    allowed.includes(action) &&
    current !== { REOPEN: 'PENDING', DISMISS: 'REJECTED', CONFIRM: 'CONFIRMED' }[action];
  return (
    <RecordDialog
      closing={exit.closing}
      eyebrow="RÀ SOÁT HỒ SƠ TRÙNG"
      title="Đây có phải cùng một người?"
      subtitle="Chỉ ghi nhận kết luận, chưa gộp hay thay đổi hồ sơ nào."
      busy={decide.isPending}
      onClose={exit.requestClose}
      onSubmit={(event) => event.preventDefault()}
      footer={
        <>
          <button type="button" className="button button-secondary" onClick={exit.requestClose}>
            Đóng
          </button>
          {offer('REOPEN') && (
            <button
              type="button"
              className="button button-secondary"
              disabled={decide.isPending}
              onClick={() => decide.mutate('REOPEN')}
            >
              Mở lại
            </button>
          )}
          {offer('DISMISS') && (
            <button
              type="button"
              className="button button-secondary"
              disabled={decide.isPending}
              onClick={() => decide.mutate('DISMISS')}
            >
              Hai người khác nhau
            </button>
          )}
          {offer('CONFIRM') && (
            <button
              type="button"
              className="button button-primary"
              disabled={decide.isPending}
              onClick={() => decide.mutate('CONFIRM')}
            >
              Là cùng một người
            </button>
          )}
          {current === 'CONFIRMED' && (
            <button
              type="button"
              className="button button-primary"
              onClick={() => setMerging('now')}
            >
              <GitMerge size={16} aria-hidden="true" />
              Gộp hồ sơ
            </button>
          )}
        </>
      }
    >
      <div className="api-records-pair">
        <PersonCell member={person} />
        <span aria-hidden="true">≈</span>
        <PersonCell member={other} />
      </div>
      {preview.isPending ? (
        <WorkspaceSkeleton rows={2} label="Đang đối chiếu hai hồ sơ…" />
      ) : preview.isError ? (
        <WorkspaceProblem error={preview.error} scope="hai hồ sơ" compact />
      ) : (
        <>
          {data?.match ? (
            <div className="api-records-signals">
              {data.match.signals.map((signal) => (
                <span key={signal} className="is-match">
                  {signalTexts[signal] ?? 'Điểm giống khác'}
                </span>
              ))}
              {data.match.warnings.map((warning) => (
                <span key={warning} className="is-warning">
                  {warningTexts[warning] ?? 'Cần kiểm tra thêm'}
                </span>
              ))}
            </div>
          ) : (
            <p className="api-records-hint">Hai hồ sơ hiện không còn được xem là giống nhau.</p>
          )}
          {data?.review && (
            <p className="fr-form-note">
              <ShieldCheck size={17} aria-hidden="true" />
              Kết luận trước: {reviewTexts[data.review.status] ?? 'Đã xem xét'}
              {data.review.currentness !== 'CURRENT' ? ' (hồ sơ đã thay đổi sau đó)' : ''}.
            </p>
          )}
        </>
      )}
      {decide.isError && <WorkspaceProblem error={decide.error} scope="kết luận" compact />}
    </RecordDialog>
  );
}

const mergeFields = Object.keys(mergeFieldTexts);
function fieldText(key: string, value: unknown) {
  if (key === 'avatarUrl') return value ? 'Có ảnh' : 'Không có ảnh';
  return memberValue(key, value);
}

/** Keep one profile and fold the other into it, choosing field by field; cannot be undone. */
function MergeDialog({
  treeId,
  person,
  other,
  onClose,
  onMerged,
}: {
  treeId: number;
  person: BackendNode;
  other: BackendNode;
  onClose: () => void;
  onMerged: (targetId: number, text: string) => void;
}) {
  const exit = useDialogExit(onClose);
  const [keep, setKeep] = useState(person.id);
  const [take, setTake] = useState<string[]>([]);
  const [agreed, setAgreed] = useState(false);
  const [revoke, setRevoke] = useState(false);
  const source = keep === person.id ? other : person;
  const target = keep === person.id ? person : other;
  const [preview, setPreview] = useState<MergePreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setProblem(null);
    repository
      .mergePreview(treeId, source.id, target.id, take, controller.signal)
      .then(setPreview, (error: unknown) => {
        if (!controller.signal.aborted) setProblem(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [treeId, source.id, target.id, take]);
  const merge = useMutation({
    mutationFn: () => repository.merge(treeId, preview!, take, revoke),
    onSuccess: () =>
      onMerged(
        target.id,
        source.fullName === target.fullName
          ? `Đã gộp hai hồ sơ ${target.fullName} thành một. Hồ sơ còn lại được lưu trữ, không xóa hẳn.`
          : `Đã gộp hồ sơ ${source.fullName} vào ${target.fullName}. Hồ sơ cũ được lưu trữ, không xóa hẳn.`,
      ),
  });
  const differing = preview
    ? mergeFields.filter(
        (key) =>
          fieldText(key, (preview.source as Record<string, unknown>)[key]) !==
          fieldText(key, (preview.target as Record<string, unknown>)[key]),
      )
    : [];
  const blocked = Boolean(preview?.conflicts.length);
  const needsRevoke = Boolean(preview?.consentRevocationRequired);
  return (
    <RecordDialog
      closing={exit.closing}
      eyebrow="GỘP HỒ SƠ · KHÔNG THỂ HOÀN TÁC"
      title="Gộp hai hồ sơ"
      subtitle="Chọn hồ sơ giữ lại và thông tin muốn lấy từ hồ sơ còn lại."
      busy={merge.isPending}
      onClose={exit.requestClose}
      onSubmit={(event) => {
        event.preventDefault();
        if (preview && agreed && !blocked && (!needsRevoke || revoke)) merge.mutate();
      }}
      footer={
        <>
          <button type="button" className="button button-secondary" onClick={exit.requestClose}>
            Để sau
          </button>
          <button
            type="submit"
            className="button button-danger"
            disabled={
              merge.isPending ||
              loading ||
              !preview ||
              !agreed ||
              blocked ||
              (needsRevoke && !revoke)
            }
          >
            <GitMerge size={16} aria-hidden="true" />
            {merge.isPending ? 'Đang gộp…' : 'Gộp hồ sơ'}
          </button>
        </>
      }
    >
      <div className="api-records-choice" role="radiogroup" aria-label="Hồ sơ giữ lại">
        {[person, other].map((item) => (
          <label key={item.id} className={keep === item.id ? 'is-selected' : undefined}>
            <input
              type="radio"
              name="merge-keep"
              checked={keep === item.id}
              onChange={() => {
                setKeep(item.id);
                setTake([]);
              }}
            />
            <span className="api-records-keep">
              Giữ hồ sơ {item.fullName}
              <small>
                {lifeYears(item) || 'Chưa rõ năm sinh'}
                {item.id === person.id ? ' · đang xem' : ''}
              </small>
            </span>
          </label>
        ))}
      </div>
      {loading && !preview ? (
        <WorkspaceSkeleton rows={2} label="Đang xem trước kết quả gộp…" />
      ) : problem ? (
        <WorkspaceProblem error={problem} scope="bản xem trước" compact />
      ) : preview ? (
        <>
          {differing.length > 0 ? (
            <div className="api-records-merge-table">
              <div className="is-head">
                <span>Thông tin</span>
                <span>Giữ ({target.fullName})</span>
                <span>Lấy từ {source.fullName}</span>
              </div>
              {differing.map((key) => (
                <div key={key}>
                  <span>{mergeFieldTexts[key]}</span>
                  <label>
                    <input
                      type="radio"
                      name={`merge-${key}`}
                      checked={!take.includes(key)}
                      onChange={() => setTake((current) => current.filter((item) => item !== key))}
                    />
                    {fieldText(key, (preview.target as Record<string, unknown>)[key])}
                  </label>
                  <label>
                    <input
                      type="radio"
                      name={`merge-${key}`}
                      checked={take.includes(key)}
                      onChange={() => setTake((current) => [...current, key])}
                    />
                    {fieldText(key, (preview.source as Record<string, unknown>)[key])}
                  </label>
                </div>
              ))}
            </div>
          ) : (
            <p className="api-records-hint">Hai hồ sơ có thông tin giống nhau.</p>
          )}
          <p className="api-records-hint">
            Sẽ chuyển sang hồ sơ giữ lại:{' '}
            {Object.entries(preview.referenceCounts)
              .filter(([, count]) => count > 0)
              .map(([key, count]) => `${count} ${referenceTexts[key] ?? 'mục khác'}`)
              .join(', ') || 'không có mục nào'}
            .
          </p>
          {blocked && (
            <div className="api-records-danger">
              <AlertTriangle size={18} aria-hidden="true" />
              <div>
                <strong>Chưa gộp được</strong>
                <p>
                  Quan hệ hoặc thứ bậc của hai hồ sơ đang mâu thuẫn. Hãy chỉnh lại quan hệ trong cây
                  rồi thử lại.
                </p>
              </div>
            </div>
          )}
          <ul className="api-records-warnings">
            {preview.warnings.map((warning) => (
              <li key={warning}>{mergeWarningTexts[warning] ?? relationshipReviewText(warning)}</li>
            ))}
          </ul>
          {needsRevoke && (
            <label className="fr-checkbox">
              <input
                type="checkbox"
                checked={revoke}
                onChange={(event) => setRevoke(event.target.checked)}
              />
              Hồ sơ {source.fullName} đang liên kết với một tài khoản; gỡ liên kết đó khi gộp.
            </label>
          )}
          <label className="fr-checkbox">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(event) => setAgreed(event.target.checked)}
            />
            Tôi đã đối chiếu và hiểu việc gộp không có nút hoàn tác.
          </label>
        </>
      ) : null}
      {merge.isError && <WorkspaceProblem error={merge.error} scope="gộp hồ sơ" compact />}
    </RecordDialog>
  );
}
